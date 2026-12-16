"""
Content generation for teacher tools - assessments, lesson plans, notes.

DELIBERATELY SEPARATE FROM ai_grading.py
Grading marks a learner with nobody in between, so it stays on the model it
was tuned against. Generation is read by a teacher before it reaches anyone,
so it can run on the cheapest model that writes well. Which model that is is
a setting, not a code change, so they can be compared on real output:

    GEN_PROVIDER = openai | anthropic | gemini | openrouter
    GEN_MODEL    = gpt-6-luna | claude-haiku-4-5 | gemini-3.8-flash | ...

Every call is logged to ApiCall with tokens and cost. That is rule 5 of the
plan: if the bill spikes you have a bug, not a business - and you cannot see
a spike you never recorded.
"""
from __future__ import annotations

import json
import logging
import re
import time

from django.conf import settings

logger = logging.getLogger("generation")

# USD per token (input, output). Keep in sync with the providers' pricing
# pages; wrong numbers here mean a cost dashboard that lies.
PRICES = {
    # DeepSeek - peak-hour rates (off-peak is half). Cache hits bill far lower.
    "deepseek-flash":      (0.30 / 1e6, 1.20 / 1e6),
    "deepseek-v4-pro":     (1.32 / 1e6, 3.96 / 1e6),
    # OpenAI
    "gpt-6-luna":          (0.10 / 1e6, 0.50 / 1e6),
    "gpt-6.1-terra":       (1.00 / 1e6, 5.00 / 1e6),
    "gpt-6.1-sol":         (2.00 / 1e6, 10.00 / 1e6),
    "gpt-6-astra":         (10.00 / 1e6, 50.00 / 1e6),
    # Anthropic
    "claude-haiku-4-5":    (1.00 / 1e6, 5.00 / 1e6),
    "claude-sonnet-4-6":   (3.00 / 1e6, 15.00 / 1e6),
    "claude-opus-4-8":     (5.00 / 1e6, 25.00 / 1e6),
    "claude-opus-5-5":     (4.00 / 1e6, 20.00 / 1e6),
    "claude-sonnet-5-5":   (2.00 / 1e6, 10.00 / 1e6),
    # Google
    "gemini-3.8-flash":    (0.75 / 1e6, 3.75 / 1e6),
    "gemini-3.1-flash-lite": (0.25 / 1e6, 1.50 / 1e6),
    "gemini-2.5-flash":    (0.30 / 1e6, 2.50 / 1e6),
    # OpenRouter (its own model names)
    "openai/gpt-6.1-terra": (1.00 / 1e6, 5.00 / 1e6),
    "google/gemini-3.8-flash": (0.825 / 1e6, 4.125 / 1e6),
    "google/gemini-3.6-flash": (0.75 / 1e6, 3.75 / 1e6),
    "google/gemini-3.5-flash-lite": (0.30 / 1e6, 2.50 / 1e6),
    "google/gemini-2.5-flash-lite": (0.10 / 1e6, 0.40 / 1e6),
}

DEFAULT_MODEL = {
    # Not the cheapest tier. Side by side on the same sub-strand, the same
    # prompt and the same rules, gpt-6-luna wrote "which of the following is
    # the increase in height" with four plain lengths, ignored the rule to
    # write money as Ksh, and never used the item types a real paper uses.
    # gpt-6.1-terra wrote a negative rate with a sign trap and a reciprocal
    # trap among its options, printed the marks inline the way KNEC does,
    # and set an equation in implicit form to be rearranged. Ten times the
    # price of luna is still a fraction of a shilling a paper, and the paper
    # is the product.
    "openai": "gpt-6.1-terra",
    "anthropic": "claude-haiku-4-5",
    "gemini": "gemini-2.5-flash",
    "openrouter": "google/gemini-3.6-flash",
    "deepseek": "deepseek-flash",
}


class GenerationError(RuntimeError):
    """Raised when a provider fails or returns something unusable."""


def _provider() -> str:
    return (getattr(settings, "GEN_PROVIDER", "") or "openai").strip().lower()


def _model(override: str | None = None) -> str:
    if override:
        return override
    configured = (getattr(settings, "GEN_MODEL", "") or "").strip()
    return configured or DEFAULT_MODEL.get(_provider(), "gpt-6-luna")


def cost_usd(model: str, tokens_in: int, tokens_out: int) -> float:
    pin, pout = PRICES.get(model, (0.0, 0.0))
    return tokens_in * pin + tokens_out * pout


# ── providers ─────────────────────────────────────────────────────────────
# `images` is an optional list of PNG bytes (e.g. rendered PDF pages) sent
# alongside the prompt. Every provider here can read images; calls that pass
# none are byte-for-byte what they were before. An entry may also be a whole
# PDF (bytes starting %PDF): OpenAI, Anthropic and Gemini read those as a
# document; DeepSeek cannot. A routed call that carries images or PDFs runs
# on OpenAI rather than DeepSeek (generate below).
def _b64(data: bytes) -> str:
    import base64
    return base64.b64encode(data).decode("ascii")


def _is_pdf(data: bytes) -> bool:
    return data[:4] == b"%PDF"


def _image_mime(data: bytes) -> str:
    if _is_pdf(data):
        return "application/pdf"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:3] == b"GIF":
        return "image/gif"
    return "image/png"


def openai_file_part(data_b64: str, filename: str = "document.pdf") -> dict:
    """A base64 PDF as an OpenAI chat content part."""
    return {"type": "file", "file": {"filename": filename or "document.pdf",
                                     "file_data": f"data:application/pdf;base64,{data_b64}"}}


def _openai_content(prompt, images):
    if not images:
        return prompt
    return [{"type": "text", "text": prompt}] + [
        openai_file_part(_b64(im)) if _is_pdf(im) else
        {"type": "image_url", "image_url": {"url": f"data:{_image_mime(im)};base64,{_b64(im)}"}}
        for im in images]


def _call_openai(system, prompt, model, max_tokens, want_json, images=None, reasoning_effort=None):
    from openai import OpenAI

    # The SDK's default is a 600 second timeout with retries on top, so a
    # single stalled call can hold a paper for ten minutes and then start
    # again. Fail fast and let the caller report it.
    client = OpenAI(api_key=settings.OPENAI_API_KEY,
                    timeout=150.0, max_retries=1)
    kwargs = {
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": _openai_content(prompt, images)},
        ],
        # Terra is a reasoning model: reasoning is billed against this budget,
        # and a small one (marking, explanations) can be used up entirely,
        # leaving an empty answer. Leave it the same room as the others.
        "max_completion_tokens": openai_budget(max_tokens),
    }
    if reasoning_effort:
        kwargs["reasoning_effort"] = reasoning_effort
    if want_json:
        kwargs["response_format"] = {"type": "json_object"}
    r = client.chat.completions.create(**kwargs)
    u = r.usage
    return (r.choices[0].message.content or "",
            getattr(u, "prompt_tokens", 0), getattr(u, "completion_tokens", 0))


def _call_anthropic(system, prompt, model, max_tokens, want_json, images=None, thinking=False):
    import anthropic

    client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY,
                                 timeout=150.0, max_retries=1)
    kwargs = {
        "model": model,
        # Current Claude models think by default, and thinking is billed
        # against max_tokens. The first run of Haiku 5.5 spent most of the
        # budget reasoning and the JSON came back cut off mid-object, so
        # leave room for both.
        "max_tokens": max_tokens * 3,
        # Cache the system prompt: it is identical for every generation of a
        # given tool, so the prefix bills at ~10% after the first call.
        "system": [{"type": "text", "text": system,
                    "cache_control": {"type": "ephemeral"}}],
        "messages": [{"role": "user", "content": prompt if not images else [
            {"type": "document" if _is_pdf(im) else "image",
             "source": {"type": "base64", "media_type": _image_mime(im), "data": _b64(im)}}
            for im in images
        ] + [{"type": "text", "text": prompt}]}],
    }

    # Effort is chosen per service in questions/ai_routing.py: a route marked
    # "thinking" (assessment papers) gets high effort - working answers out,
    # checking marks add up - everything else stays low. Streamed, because a
    # large max_tokens is refused without streaming (it could outlast the
    # HTTP timeout). Older SDKs without the parameter fall back.
    effort = "high" if thinking else "low"
    try:
        with client.messages.stream(output_config={"effort": effort}, **kwargs) as stream:
            r = stream.get_final_message()
    except TypeError:
        with client.messages.stream(**kwargs) as stream:
            r = stream.get_final_message()

    text = "".join(b.text for b in r.content if b.type == "text")
    return text, r.usage.input_tokens, r.usage.output_tokens


def _call_gemini(system, prompt, model, max_tokens, want_json, images=None, thinking=False, temperature=0.4,
                 waiting=False):
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=settings.GEMINI_API_KEY)
    # Gemini 2.5's hidden thinking is paid out of max_output_tokens: left on
    # with a tight budget it returns nothing (why Gemini was once pulled from
    # grading). Off unless the route asks for it; then it gets its own room.
    cfg = types.GenerateContentConfig(
        system_instruction=system or None,
        max_output_tokens=max_tokens + (THINKING_HEADROOM if thinking else 0),
        temperature=temperature,
        response_mime_type="application/json" if want_json else "text/plain",
        thinking_config=types.ThinkingConfig(thinking_budget=-1 if thinking else 0),
    )
    contents = prompt if not images else [
        types.Part.from_bytes(data=im, mime_type=_image_mime(im)) for im in images] + [prompt]
    # 'High demand' (503) and rate limits (429) clear in seconds: try again,
    # then a second Gemini model (its own free quota), before any backup.
    spare = getattr(settings, "GEMINI_SPARE_MODEL", "") or ""
    tries = [(model, 0), (model, 2), (spare, 0), (model, 3), (spare, 3)] if spare and spare != model \
        else [(model, 0), (model, 2), (model, 3), (model, 5)]
    # Gemini 3.x models reject thinking_budget=0; they get their default thinking.
    spare_cfg = types.GenerateContentConfig(
        system_instruction=system or None, max_output_tokens=max_tokens + THINKING_HEADROOM, temperature=temperature,
        response_mime_type="application/json" if want_json else "text/plain")
    # With a backup marker ready (AI_FALLBACK, e.g. OpenRouter), a used-up allowance
    # (429) goes straight to it: retrying other Gemini models only burns the
    # same free daily pool. 'High demand' (503) gets one quick retry.
    from questions.ai_routing import set_backup
    backup = set_backup()
    if backup:
        # A learner waiting for a mark goes straight to the backup instead.
        tries = [(model, 0)] if waiting else [(model, 0), (model, 2)]
    for i, (m, wait) in enumerate(tries):
        time.sleep(wait)
        try:
            r = client.models.generate_content(model=m, contents=contents,
                                               config=cfg if m.startswith("gemini-2.5") else spare_cfg)
            break
        except Exception as e:
            busy = any(s in str(e) for s in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED", "overloaded"))
            used_up = any(s in str(e) for s in ("429", "RESOURCE_EXHAUSTED"))
            if not busy or i == len(tries) - 1 or (used_up and backup):
                raise
            logger.warning("gemini %s busy (%s); trying %s", m, str(e)[:80], tries[i + 1][0])
    # Gemini returns an empty candidate when a safety filter trips. Treat that
    # as an error rather than silently producing nothing - the same failure
    # that got Gemini pulled from grading (commits 4bde1e35, 53b5cfbe).
    text = (getattr(r, "text", "") or "").strip()
    if not text:
        raise GenerationError(
            "Gemini returned an empty response (safety filter or overload)")
    um = getattr(r, "usage_metadata", None)
    return (text,
            getattr(um, "prompt_token_count", 0) if um else 0,
            getattr(um, "candidates_token_count", 0) if um else 0)


def openrouter_chat(body: dict) -> dict:
    """POST one chat request to OpenRouter and return its JSON."""
    import requests

    if not str(body.get("model", "")).startswith("google/"):
        # The backup must not depend on Google, which the main marker runs on.
        body = {**body, "provider": {"ignore": ["google-vertex", "google-ai-studio"], **(body.get("provider") or {})}}
    r = requests.post("https://openrouter.ai/api/v1/chat/completions",
                      headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"},
                      json=body, timeout=90)
    if r.status_code != 200:
        raise GenerationError(f"OpenRouter HTTP {r.status_code}: {r.text[:600]}")
    d = r.json()
    if not d.get("choices"):            # an error can come back with a 200
        raise GenerationError(f"OpenRouter: {str(d.get('error') or d)[:200]}")
    return d


def _call_openrouter(system, prompt, model, max_tokens, want_json, images=None, thinking=False, temperature=0.4):
    # Newer Gemini models always think, and thinking is paid from max_tokens:
    # keep it low and give it its own room, or the answer is cut off.
    d = openrouter_chat({
        "model": model,
        "messages": ([{"role": "system", "content": system}] if system else [])
                    + [{"role": "user", "content": _openai_content(prompt, images)}],
        "max_tokens": max_tokens + THINKING_HEADROOM,
        "temperature": temperature,
        "reasoning": {"effort": "medium" if thinking else "low"},
        **({"response_format": {"type": "json_object"}} if want_json else {}),
    })
    u = d.get("usage") or {}
    return (d["choices"][0]["message"].get("content") or "",
            u.get("prompt_tokens", 0), u.get("completion_tokens", 0))


def deepseek_client():
    from openai import OpenAI
    return OpenAI(api_key=settings.DEEPSEEK_API_KEY, base_url="https://api.deepseek.com",
                  timeout=180.0, max_retries=1)


# Thinking tokens are billed as output and count against max_tokens, so a
# thinking call gets this much extra room or its answer is cut off.
THINKING_HEADROOM = 8000


def openai_budget(max_tokens: int) -> int:
    """max_completion_tokens for an OpenAI reasoning model (unused budget is not billed)."""
    return max_tokens + THINKING_HEADROOM


def _call_deepseek(system, prompt, model, max_tokens, want_json, images=None, thinking=False):
    """DeepSeek speaks the OpenAI API. Thinking is chosen per service in
    questions/ai_routing.py (the benchmark found it helps question writing,
    PDF reading and marking, and is wasted on schemes and lesson plans)."""
    client = deepseek_client()
    kwargs = {
        "model": model,
        "messages": ([{"role": "system", "content": system}] if system else []) + [
            {"role": "user", "content": _openai_content(prompt, images)},
        ],
        "max_tokens": max_tokens + (THINKING_HEADROOM if thinking else 0),
        "extra_body": {"thinking": {"type": "enabled" if thinking else "disabled"}},
    }
    if want_json:
        kwargs["response_format"] = {"type": "json_object"}
    r = client.chat.completions.create(**kwargs)
    u = r.usage
    return (r.choices[0].message.content or "",
            getattr(u, "prompt_tokens", 0), getattr(u, "completion_tokens", 0))


_PROVIDERS = {
    "openai": _call_openai,
    "anthropic": _call_anthropic,
    "gemini": _call_gemini,
    "openrouter": _call_openrouter,
    "deepseek": _call_deepseek,
}


# ── public API ────────────────────────────────────────────────────────────
def _attempt(prov, mdl, thinking, system, prompt, max_tokens, want_json, images, task, user,
             reasoning_effort=None):
    """One call to one provider, always logged."""
    if prov == "anthropic" and not getattr(settings, "ANTHROPIC_API_KEY", ""):
        # No Anthropic key (not paid for): run on OpenAI rather than fail.
        from questions import ai_routing
        prov, mdl, thinking = (ai_routing.NO_ANTHROPIC.provider, ai_routing.NO_ANTHROPIC.model,
                               ai_routing.NO_ANTHROPIC.thinking)
    fn = _PROVIDERS.get(prov)
    if not fn:
        raise GenerationError(f"Unknown provider {prov!r}")
    kw = {}
    if images:
        kw["images"] = images
    if prov in ("deepseek", "anthropic", "gemini", "openrouter"):
        kw["thinking"] = thinking
    if prov == "openai" and reasoning_effort:
        kw["reasoning_effort"] = reasoning_effort
    if prov in ("gemini", "openrouter") and task.startswith("marking"):
        kw["temperature"] = 0           # the same answer must always get the same mark
    if prov == "gemini" and task.startswith("marking"):
        kw["waiting"] = True
    started = time.time()
    text, tin, tout, err = "", 0, 0, ""
    try:
        text, tin, tout = fn(system, prompt, mdl, max_tokens, want_json, **kw)
        if not (text or "").strip():
            raise GenerationError(f"{prov}/{mdl} returned an empty response")
        return text
    except Exception as e:
        err = f"{type(e).__name__}: {e}"[:1500]
        logger.error("generation failed task=%s %s/%s: %s", task, prov, mdl, err)
        raise
    finally:
        _log_call(task=task, provider=prov, model=mdl, user=user,
                  tokens_in=tin, tokens_out=tout, error=err,
                  ms=int((time.time() - started) * 1000))


def generate(prompt: str, system: str = "", *, max_tokens: int = 4000,
             want_json: bool = False, model: str | None = None,
             provider: str | None = None, task: str = "generate",
             user=None, images: list | None = None, thinking: bool = False,
             reasoning_effort: str | None = None) -> str:
    """Generate text and return the raw string.

    The model comes from questions/ai_routing.py for the service this task
    belongs to; an explicit provider/model overrides that. A routed call that
    fails is retried once on the service's fallback (Terra). Every attempt is
    logged to ApiCall, so spend and failures are visible.

    `reasoning_effort` (OpenAI only; None = the model's default) is for short,
    waited-on calls such as marking.
    """
    from questions import ai_routing

    if provider or model:
        prov = (provider or _provider()).strip().lower()
        return _attempt(prov, _model(model), thinking, system, prompt, max_tokens,
                        want_json, images, task, user, reasoning_effort)

    service = ai_routing.service_for_task(task)
    route = ai_routing.route_for(service) if service else None
    if route is None:
        return _attempt(_provider(), _model(), False, system, prompt, max_tokens,
                        want_json, images, task, user, reasoning_effort)
    if images and route.provider == "deepseek":
        route = ai_routing.TERRA        # images and PDFs are read by OpenAI
    try:
        return _attempt(route.provider, route.model, route.thinking, system, prompt,
                        max_tokens, want_json, images, task, user, reasoning_effort)
    except Exception as first:
        fb = ai_routing.fallback_for(service, route)
        if images and fb and fb.provider == "deepseek":
            fb = None
        if not fb:
            raise
        logger.warning("task=%s: %s failed (%s); falling back to %s", task, route, first, fb)
        return _attempt(fb.provider, fb.model, fb.thinking, system, prompt, max_tokens,
                        want_json, images, task, user, reasoning_effort)


def generate_json(prompt: str, system: str = "", **kw) -> dict | list:
    """Generate and parse JSON, tolerating a fenced or chatty response."""
    kw.setdefault("want_json", True)
    raw = generate(prompt, system, **kw)
    return parse_json(raw)


def parse_json(raw: str):
    """Parse JSON from a model response that may be fenced or padded."""
    s = (raw or "").strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s, flags=re.I | re.S).strip()
    try:
        return json.loads(s)
    except json.JSONDecodeError:
        pass
    # Fall back to the outermost object/array in the text.
    for opener, closer in (("{", "}"), ("[", "]")):
        i, j = s.find(opener), s.rfind(closer)
        if i != -1 and j > i:
            try:
                return json.loads(s[i:j + 1])
            except json.JSONDecodeError:
                continue
    raise GenerationError(f"Could not parse JSON from response: {s[:200]}")


def _log_call(*, task, provider, model, user, tokens_in, tokens_out, error, ms):
    """Record every call. Never let logging break a request."""
    try:
        from questions.models import ApiCall
        ApiCall.objects.create(
            user=user if getattr(user, "pk", None) else None,
            task=task, provider=provider, model=model,
            tokens_in=tokens_in or 0, tokens_out=tokens_out or 0,
            cost_usd=cost_usd(model, tokens_in or 0, tokens_out or 0),
            response_time_ms=ms, error=error or "",
        )
    except Exception:
        logger.exception("could not record ApiCall (task=%s)", task)
    from questions import marker_alerts
    marker_alerts.note(provider, error)
