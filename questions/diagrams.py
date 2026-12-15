"""
Generate the diagram a question needs, as a real image.

Models will happily "draw" with pipes and hyphens if you let them, which
looks broken on a printed paper. The assessment prompt forbids that and asks
for a description instead; this turns the description into an image.

Generate once, store forever. A diagram is tied to a sub-strand and a topic,
not to a particular paper, so the same leaf section is reused by every
assessment that needs it rather than being paid for again.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import time

from django.conf import settings
from django.db.models import F

from questions.generation import _log_call

logger = logging.getLogger("generation")

IMAGE_MODEL = "gpt-image-2.6-flare"
IMAGE_SIZE = "1024x1024"

# Cost per image, for the ApiCall log. Image models are not billed per token,
# so this is recorded as output "tokens" of 0 with the price carried here.
IMAGE_COST_USD = 0.04

STYLE = (
    "A clean black-and-white educational diagram for a Kenyan school "
    "textbook. Simple clear line art on a plain white background. Black "
    "outlines only, no colour, no shading, no gradients, no photorealism, "
    "no decorative borders or background scenery. Each labelled part has a "
    "straight thin leader line to a horizontal label in a plain sans-serif "
    "font. Spelling must be exact. Nothing else written on the image: no "
    "title, no caption, no question text, no watermark."
)


def _prompt(spec: dict) -> str:
    subject = (spec.get("subject") or "").strip()
    labels = [str(l).strip() for l in (spec.get("labels") or []) if str(l).strip()]
    parts = [STYLE, f"Draw: {subject}."]
    if labels:
        parts.append("Label exactly these parts, spelled this way: "
                     + "; ".join(labels) + ".")
    return " ".join(parts)


def diagram_key(spec: dict) -> str:
    """Stable id for a diagram, so the same one is never generated twice."""
    raw = _prompt(spec).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:32]


def generate_diagram(spec: dict, *, user=None) -> str | None:
    """Render the diagram and return a stored URL, or None if it failed.

    Never raises: a paper without its picture is still a usable paper, and a
    failed image must not lose the questions that were already generated.
    """
    if not spec or not (spec.get("subject") or "").strip():
        return None
    # Model-drawn pictures are off: the tutor and the papers use the bank's
    # own (questions/bank_pictures.py).
    if not getattr(settings, "DRAW_DIAGRAMS", False):
        return None

    # Same prompt, same picture: if we have drawn it before, hand back the
    # stored one and pay nothing.
    key = diagram_key(spec)
    from .models import Diagram
    existing = Diagram.objects.filter(key=key).only("key").first()
    if existing:
        Diagram.objects.filter(pk=existing.pk).update(
            times_used=F("times_used") + 1)
        logger.info("diagram cache hit %s", key)
        return existing.url

    # Whoever can draw right now: Gemini's image model (a billed key), then
    # OpenAI's, then Gemini writing the line art as SVG (the free key can).
    # OpenRouter draws the same line art when Gemini's allowance is used up.
    # Real pictures there cost money, so only when a model for them is set.
    for draw in (_draw_openrouter_image, _draw_gemini_image, _draw_openai, _draw_gemini_svg, _draw_openrouter_svg):
        url = draw(spec, key, user)
        if url:
            return url
    return None


def _gemini_client():
    key = getattr(settings, "GEMINI_API_KEY", "")
    if not key:
        return None
    from google import genai
    return genai.Client(api_key=key)


def _draw_gemini_image(spec, key, user):
    client = _gemini_client()
    model = getattr(settings, "GEMINI_IMAGE_MODEL", "")
    if not client or not model:
        return None
    started = time.time()
    try:
        from google.genai import types
        r = client.models.generate_content(
            model=model, contents=_prompt(spec),
            config=types.GenerateContentConfig(response_modalities=["IMAGE", "TEXT"]))
        data = next((p.inline_data.data for p in (r.candidates[0].content.parts or [])
                     if getattr(p, "inline_data", None) and p.inline_data.data), None)
        if not data:
            raise RuntimeError("no image in the reply")
        _log_call(task="diagram", provider="gemini", model=model, user=user, tokens_in=0,
                  tokens_out=0, error="", ms=int((time.time() - started) * 1000))
        return _store(data, key, spec, model=model)
    except Exception as e:
        # A free key has no image quota (429, limit 0): quiet, the next one draws.
        logger.info("gemini image diagram failed: %s", str(e)[:200])
        return None


SVG_SYSTEM = (
    "You draw clean black-and-white educational diagrams for a school textbook as SVG. "
    "Reply with ONE complete <svg> element only: no prose, no markdown fences. "
    'Use viewBox="0 0 800 600" and a white background rect. Black strokes, stroke-width 2 to 3, '
    "no colour, no gradients, no shading, no images, no scripts, no links. "
    "Draw the subject accurately, as a textbook would: real proportions and recognisable shapes "
    "made from paths and curves, not just boxes. Every part that is named must really be drawn. "
    "Each label is plain horizontal text (font-family Arial, font-size 22, fill black) in the "
    "margins, with a thin straight leader line (stroke-width 1) ending exactly on the part it names. "
    "Labels never overlap the drawing or each other, and every letter stays at least 20 units "
    "inside the viewBox: labels on the left use text-anchor=\"end\" at x of 200 or more. "
    "Spell labels exactly as given. "
    "No title, caption or any other text."
)


def _clean_svg(text: str) -> bytes | None:
    """The <svg> in a model reply, with anything that could run or fetch removed."""
    import re
    m = re.search(r"<svg\b[\s\S]*</svg>", text or "", re.I)
    if not m:
        return None
    svg = m.group(0)
    svg = re.sub(r"<(script|foreignObject|iframe|object|embed|image|use|a)\b[\s\S]*?(</\1\s*>|/>)", "", svg, flags=re.I)
    svg = re.sub(r"<(script|foreignObject|iframe|object|embed|image|use|a)\b[^>]*>", "", svg, flags=re.I)
    svg = re.sub(r"\s(on\w+|href|xlink:href)\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", svg, flags=re.I)
    svg = re.sub(r"url\(\s*['\"]?(?!#)[^)]*\)", "none", svg, flags=re.I)
    if "xmlns=" not in svg[:300]:
        svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"', 1)
    if svg.count("<") < 6:          # not a drawing
        return None
    return svg.encode("utf-8")


def _draw_gemini_svg(spec, key, user):
    client = _gemini_client()
    models = [m.strip() for m in (getattr(settings, "GEMINI_SVG_MODEL", "") or "").split(",") if m.strip()]
    if not client or not models:
        return None
    for model in models:
        url = _svg_on(client, model, spec, key, user)
        if url:
            return url
    return None


def _draw_openrouter_svg(spec, key, user):
    """Backup line art through OpenRouter (OPENROUTER_SVG_MODEL)."""
    def draw(model):
        from questions.generation import _call_openrouter
        labels = [str(l).strip() for l in (spec.get("labels") or []) if str(l).strip()]
        ask = f"Draw: {(spec.get('subject') or '').strip()}."
        if labels:
            ask += " Label exactly these parts: " + "; ".join(labels) + "."
        text, tin, tout = _call_openrouter(SVG_SYSTEM, ask, model, 8000, False, temperature=0.3)
        svg = _clean_svg(text)
        if not svg:
            raise RuntimeError("no SVG in the reply")
        return _store(svg, key, spec, model=model, content_type="image/svg+xml", cost=0), tin, tout
    return _on_openrouter("OPENROUTER_SVG_MODEL", draw, user)


def _draw_openrouter_image(spec, key, user):
    """A real picture through OpenRouter; off until OPENROUTER_IMAGE_MODEL is set."""
    def draw(model):
        from questions.generation import openrouter_chat
        d = openrouter_chat({"model": model, "modalities": ["image", "text"],
                             "messages": [{"role": "user", "content": _prompt(spec)}]})
        images = d["choices"][0]["message"].get("images") or []
        url = ((images[0].get("image_url") or {}).get("url") or "") if images else ""
        if not url.startswith("data:image/") or "," not in url:
            raise RuntimeError("no image in the reply")
        u = d.get("usage") or {}
        return (_store(base64.b64decode(url.split(",", 1)[1]), key, spec, model=model),
                u.get("prompt_tokens", 0), u.get("completion_tokens", 0))
    return _on_openrouter("OPENROUTER_IMAGE_MODEL", draw, user)


def _on_openrouter(setting, draw, user):
    model = getattr(settings, setting, "")
    if not model or not getattr(settings, "OPENROUTER_API_KEY", ""):
        return None
    started, err, tin, tout = time.time(), "", 0, 0
    try:
        url, tin, tout = draw(model)
        return url
    except Exception as e:
        err = f"{type(e).__name__}: {e}"[:400]
        logger.warning("openrouter diagram failed: %s", err)
        return None
    finally:
        _log_call(task="diagram", provider="openrouter", model=model, user=user, tokens_in=tin,
                  tokens_out=tout, error=err, ms=int((time.time() - started) * 1000))


def _svg_on(client, model, spec, key, user):
    from google.genai import types
    labels = [str(l).strip() for l in (spec.get("labels") or []) if str(l).strip()]
    ask = f"Draw: {(spec.get('subject') or '').strip()}."
    if labels:
        ask += " Label exactly these parts: " + "; ".join(labels) + "."
    started, err = time.time(), ""
    try:
        for wait in (0, 3):                       # the free tier is busy now and then
            time.sleep(wait)
            try:
                r = client.models.generate_content(
                    model=model, contents=ask,
                    config=types.GenerateContentConfig(
                        system_instruction=SVG_SYSTEM, max_output_tokens=24000,
                        http_options=types.HttpOptions(timeout=150_000)))
                break
            except Exception as busy:
                if wait or not any(s in str(busy) for s in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED")):
                    raise
        svg = _clean_svg(getattr(r, "text", "") or "")
        if not svg:
            raise RuntimeError("no SVG in the reply")
        return _store(svg, key, spec, model=model, content_type="image/svg+xml", cost=0)
    except Exception as e:
        err = f"{type(e).__name__}: {e}"[:400]
        logger.warning("gemini svg diagram failed: %s", err)
        return None
    finally:
        _log_call(task="diagram", provider="gemini", model=model, user=user, tokens_in=0,
                  tokens_out=0, error=err, ms=int((time.time() - started) * 1000))


def _draw_openai(spec, key, user):
    if not getattr(settings, "OPENAI_API_KEY", ""):
        return None
    started = time.time()
    try:
        from openai import OpenAI

        # The SDK defaults to a 600 second timeout and retries on top. A
        # hung image call therefore blocks for ten minutes and then tries
        # again, which is how a paper took a quarter of an hour. A drawing
        # either arrives inside 90 seconds or it is not worth waiting for.
        client = OpenAI(api_key=settings.OPENAI_API_KEY,
                        timeout=90.0, max_retries=1)
        r = client.images.generate(
            model=IMAGE_MODEL,
            prompt=_prompt(spec),
            size=IMAGE_SIZE,
            n=1,
        )
        b64 = getattr(r.data[0], "b64_json", None)
        if b64:
            data = base64.b64decode(b64)
        else:
            import requests
            data = requests.get(r.data[0].url, timeout=90).content
        return _store(data, key, spec)
    except Exception as e:
        logger.exception("diagram generation failed")
        _log_call(task="diagram", provider="openai", model=IMAGE_MODEL,
                  user=user, tokens_in=0, tokens_out=0,
                  error=f"{type(e).__name__}: {e}"[:400],
                  ms=int((time.time() - started) * 1000))
        return None
    finally:
        pass


def _compress_line_art(data: bytes) -> bytes:
    """Black-and-white line art as an 8-grey PNG: ~40 KB instead of ~1 MB,
    which matters to a learner on mobile data. Near-white is snapped to white
    and near-black to black first, so the image model's faint noise does not
    cost bytes. Any problem: keep the original."""
    try:
        import io
        from PIL import Image
        im = Image.open(io.BytesIO(data)).convert("L")
        im = im.point(lambda v: 255 if v > 200 else (0 if v < 70 else v))
        out = io.BytesIO()
        im.convert("P", palette=Image.Palette.ADAPTIVE, colors=8).save(out, "PNG", optimize=True)
        small = out.getvalue()
        return small if 0 < len(small) < len(data) else data
    except Exception:
        return data


def _store(data: bytes, key: str, spec: dict, *, model: str = IMAGE_MODEL,
           content_type: str = "image/png", cost: float = IMAGE_COST_USD) -> str | None:
    """Keep the PNG in the database and return the URL that serves it.

    Not the filesystem: Railway rebuilds the container on every deploy, so a
    file written to media/ is gone by the next push and the picture would be
    paid for again - and Django does not serve MEDIA_URL at all when DEBUG is
    off, which is why these came out as broken images.
    """
    from .models import Diagram

    if not data:
        return None
    if content_type == "image/png":
        data = _compress_line_art(data)
    d, _ = Diagram.objects.get_or_create(
        key=key,
        defaults={
            "data": data,
            "content_type": content_type,
            "byte_size": len(data),
            "prompt": _prompt(spec)[:4000],
            "alt": (spec.get("alt") or spec.get("subject") or "")[:1000],
            "labels": [str(l) for l in (spec.get("labels") or [])],
            "model_used": model,
            "cost_usd": cost,
        },
    )
    return d.url


def attach_plot(q: dict) -> bool:
    """Draw a mathematical figure exactly, from numbers. Free and instant.

    An image model cannot put a point at (3, 7) - asked for a coordinate grid
    it draws a picture OF a grid, which is worthless to a question that says
    "use the diagram above". Anything where position carries meaning is
    rendered by questions.plots instead.
    """
    from questions.plots import PlotError, plot_key, render_plot

    spec = q.get("plot")
    if not isinstance(spec, dict) or not spec.get("type"):
        q.pop("plot", None)
        return False
    try:
        svg, alt = render_plot(spec)
    except PlotError as e:
        logger.info("plot spec could not be drawn (%s): %s", e, spec)
        q.pop("plot", None)
        return False

    from .models import Diagram
    key = plot_key(spec)
    Diagram.objects.get_or_create(
        key=key,
        defaults={"data": svg, "content_type": "image/svg+xml",
                  "byte_size": len(svg), "alt": alt[:1000],
                  "prompt": json.dumps(spec, sort_keys=True, default=str)[:4000],
                  "model_used": "plots.py", "cost_usd": 0},
    )
    q.pop("plot", None)
    q.pop("diagram", None)          # a plotted figure replaces any drawn one
    q["diagram"] = {"url": f"/api/diagrams/{key}.svg", "alt": alt,
                    "exact": True}
    return True


def attach_plots(payload: dict) -> dict:
    """Draw every mathematical figure. Milliseconds, and free.

    Plots are rendered from numbers by questions.plots, so they are done
    before the paper is handed over. Only pictures from the image model are
    slow enough to be worth waiting for separately.
    """
    for q in payload.get("questions", []):
        attach_plot(q)
    return payload


def mark_image_pending(payload: dict) -> dict:
    """Hold back the drawn pictures so the paper can be read immediately.

    A picture takes the better part of a minute, and a facilitator was
    staring at "Drawing the diagram..." with a finished paper behind it. The
    spec is parked on the question and the paper goes out now; the picture
    is drawn afterwards and dropped into place.
    """
    pending = 0
    for q in payload.get("questions", []):
        spec = q.get("diagram")
        if not isinstance(spec, dict) or not spec.get("subject"):
            continue
        if "url" in spec or spec.get("pending"):
            continue
        q["diagram"] = {
            "pending": True,
            "alt": spec.get("alt") or spec.get("subject") or "",
            "spec": {k: spec.get(k) for k in ("subject", "labels", "alt")},
        }
        pending += 1
    payload["diagrams_pending"] = pending
    return payload


def draw_pending(output_id, *, user=None) -> int:
    """Draw the held-back pictures, saving the paper after each one.

    Saving per picture rather than at the end means the page shows each
    diagram the moment it exists, instead of all of them at once at the end.
    """
    from .models import GeneratedOutput

    drawn = 0
    while True:
        out = GeneratedOutput.objects.filter(pk=output_id).first()
        if not out:
            return drawn
        payload = out.payload or {}
        target = next(
            (q for q in payload.get("questions", [])
             if isinstance(q.get("diagram"), dict)
             and q["diagram"].get("pending")), None)
        if target is None:
            if payload.get("diagrams_pending"):
                payload["diagrams_pending"] = 0
                GeneratedOutput.objects.filter(pk=output_id).update(
                    payload=payload)
            return drawn

        spec = target["diagram"].get("spec") or {}
        alt = target["diagram"].get("alt") or ""
        started = time.time()
        url = generate_diagram(spec, user=user)
        if url:
            _log_call(task="diagram", provider="openai", model=IMAGE_MODEL,
                      user=user, tokens_in=0, tokens_out=0, error="",
                      ms=int((time.time() - started) * 1000))
            target["diagram"] = {"url": url, "alt": alt or spec.get("subject", "")}
            drawn += 1
        else:
            # Keep the description: the question says "the diagram above".
            target["diagram"] = {"url": "", "alt": alt}
            payload.setdefault("warnings", []).append(
                f"Q{target.get('number')}: the diagram could not be drawn - "
                f"the description is shown instead.")

        payload["diagrams_pending"] = sum(
            1 for q in payload.get("questions", [])
            if isinstance(q.get("diagram"), dict) and q["diagram"].get("pending"))
        GeneratedOutput.objects.filter(pk=output_id).update(payload=payload)


def attach_diagrams(payload: dict, *, user=None) -> dict:
    """Give every question that needs one its figure.

    Mathematical figures are plotted from their spec, which costs nothing and
    is exact. Everything else - a leaf section, an apparatus set-up - goes to
    the image model, where being approximate is fine.
    """
    for q in payload.get("questions", []):
        if attach_plot(q):
            continue
        spec = q.get("diagram")
        if isinstance(spec, dict) and "url" in spec:
            continue                    # already has its picture
        if not isinstance(spec, dict) or not spec.get("subject"):
            q.pop("diagram", None)
            continue
        started = time.time()
        url = generate_diagram(spec, user=user)
        if url:
            _log_call(task="diagram", provider="openai", model=IMAGE_MODEL,
                      user=user, tokens_in=0, tokens_out=0, error="",
                      ms=int((time.time() - started) * 1000))
            q["diagram"] = {
                "url": url,
                "alt": spec.get("alt") or spec.get("subject", "Diagram"),
            }
        else:
            # Keep the description. The question says "the diagram above", so
            # dropping it silently leaves a question referring to nothing -
            # a teacher can at least sketch from the words.
            q["diagram"] = {
                "url": "",
                "alt": spec.get("alt") or spec.get("subject") or "",
            }
            payload.setdefault("warnings", []).append(
                f"Q{q.get('number')}: the diagram could not be drawn - the "
                f"description is shown instead.")
    return payload
