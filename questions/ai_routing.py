"""Which AI model handles which StadiSpace service - in one place.

Defaults keep today's behaviour exactly, so deploying this changes nothing.
Railway settings switch it:

  AI_PROFILE=deepseek      the benchmarked routes below (docs: "StadiSpace AI
                           Provider Benchmark", 19 Nov 2026)
  AI_TUTOR_PILOT=true      the tutor too (off unless set: supervised pilot)
  AI_ROUTE_<SERVICE>=provider:model[:think]
                           override one service, e.g.
                           AI_ROUTE_MARKING=anthropic:claude-sonnet-4-6

Services: scheme, lesson_plan, assessment (writing, checking, replacing),
pdf (reading and curriculum mapping), marking, marking_kiswahili, tutor (the
chat), tutor_lessons (tutor lessons and flash cards).

A route that fails falls back once (to OpenAI Terra; a route already on
Terra falls back to DeepSeek) so a provider outage never blocks a teacher or
a learner.

Anthropic is optional (Nov 28 2026: no longer paid for). With no
ANTHROPIC_API_KEY, any route that names anthropic - a default, a fallback or
an AI_ROUTE_* override - runs on OpenAI Terra instead, so nothing dies
silently. Set the key and routes that ask for Claude use it again.
"""
from __future__ import annotations

from dataclasses import dataclass

from django.conf import settings

SERVICES = ("scheme", "lesson_plan", "assessment", "pdf", "marking", "marking_kiswahili", "tutor",
            "tutor_lessons")


@dataclass(frozen=True)
class Route:
    provider: str
    model: str
    thinking: bool = False

    def __str__(self):
        return f"{self.provider}:{self.model}{':think' if self.thinking else ''}"


def parse(spec: str | None) -> Route | None:
    """'deepseek:deepseek-flash:think' -> Route. Empty or malformed -> None."""
    parts = [p.strip() for p in (spec or "").split(":") if p.strip()]
    if len(parts) < 2:
        return None
    return Route(parts[0].lower(), parts[1], len(parts) > 2 and parts[2].lower() in ("think", "thinking"))


TERRA = Route("openai", "gpt-6.1-terra")
# What a route naming anthropic runs on when there is no Anthropic key.
NO_ANTHROPIC = TERRA
FREE_GEMINI = Route("gemini", "gemini-2.5-flash", thinking=True)

# Today's production behaviour. None = the generation default (GEN_PROVIDER / GEN_MODEL).
CURRENT = {
    "scheme": None,
    "lesson_plan": None,
    # Papers are the product. They were on Claude Opus 5.5 (Nov 24 2026);
    # Anthropic is no longer paid for (Nov 28 2026), so OpenAI Terra writes them.
    "assessment": TERRA,
    "pdf": None,
    "marking": Route("anthropic", "claude-sonnet-4-6"),   # Terra when there is no Anthropic key
    "marking_kiswahili": TERRA,
    # The tutor runs on DeepSeek (Nov 22 2026), Claude as the fallback. Chat
    # without thinking - a learner is waiting on every reply; lessons and
    # flash cards with thinking - they are written in the background, once.
    "tutor": Route("deepseek", "deepseek-flash"),
    "tutor_lessons": Route("deepseek", "deepseek-flash", thinking=True),
}

# What the benchmark recommended.
DEEPSEEK = {
    "scheme": Route("deepseek", "deepseek-flash"),
    "lesson_plan": Route("deepseek", "deepseek-flash"),
    "assessment": TERRA,              # quality first (was Claude Opus 5.5)
    "pdf": Route("deepseek", "deepseek-flash", thinking=True),
    "marking": Route("deepseek", "deepseek-flash", thinking=True),
    "marking_kiswahili": TERRA,       # was Claude Opus; DeepSeek is not trusted with Kiswahili
    "tutor": Route("deepseek", "deepseek-flash"),
    "tutor_lessons": Route("deepseek", "deepseek-flash", thinking=True),
}
TUTOR_PILOT = Route("deepseek", "deepseek-flash", thinking=True)

FALLBACK = {
    "scheme": TERRA,
    "lesson_plan": TERRA,
    "assessment": Route("deepseek", "deepseek-flash", thinking=True),
    "pdf": TERRA,
    "marking": TERRA,
    "marking_kiswahili": Route("deepseek", "deepseek-flash", thinking=True),
    "tutor": TERRA,
    "tutor_lessons": TERRA,
}
# The fallback for a route that is already on OpenAI.
OFF_OPENAI = Route("deepseek", "deepseek-flash")


def usable(route: Route | None) -> Route | None:
    """The route itself, unless it needs a key that is not there."""
    if route and (route.provider == "groq" or
                  (route.provider == "openrouter" and not getattr(settings, "OPENROUTER_API_KEY", ""))):
        return FREE_GEMINI              # Groq is no longer used; OpenRouter waits for its key
    if route and route.provider == "anthropic" and not getattr(settings, "ANTHROPIC_API_KEY", ""):
        return NO_ANTHROPIC
    return route


def vision() -> Route:
    """Who reads pictures (photos of working, tutor attachments): DeepSeek
    cannot. AI_ROUTE_VISION=gemini:gemini-2.5-flash moves it off OpenAI."""
    return usable(parse((getattr(settings, "AI_ROUTE_OVERRIDES", {}) or {}).get("vision"))) or TERRA


def route_for(service: str) -> Route | None:
    """The route for a service right now (None = generation default)."""
    override = parse((getattr(settings, "AI_ROUTE_OVERRIDES", {}) or {}).get(service))
    if override:
        return usable(override)
    if service == "tutor" and getattr(settings, "AI_TUTOR_PILOT", False):
        return TUTOR_PILOT
    profile = (getattr(settings, "AI_PROFILE", "") or "").strip().lower()
    return usable((DEEPSEEK if profile == "deepseek" else CURRENT).get(service))


def set_backup() -> Route | None:
    """The backup named in AI_FALLBACK, or None when there is none to use."""
    fb = parse(getattr(settings, "AI_FALLBACK", ""))
    return fb if fb and usable(fb) == fb else None


def fallback_for(service: str, used: Route | None) -> Route | None:
    """A different, working route to retry on (None if there is none).
    AI_FALLBACK=deepseek:deepseek-flash makes that the backup for every
    service (e.g. while OpenAI, the usual backup, has no credit)."""
    if parse(getattr(settings, "AI_FALLBACK", "")):
        fb = set_backup()               # named but without its key: no backup
    else:
        fb = usable(FALLBACK.get(service))
    if used and fb == used and used.provider == "openai":
        fb = OFF_OPENAI
    return fb if fb and fb != used else None


def service_for_task(task: str) -> str | None:
    """Map a generation task name (as logged in ApiCall) to its service."""
    t = (task or "").lower()
    if t.startswith("studio-scheme"):
        return "scheme"
    if t.startswith("studio-lesson-plan"):
        return "lesson_plan"
    if t.startswith("assessment"):
        return "assessment"
    if t.startswith("library_extract"):
        return "pdf"
    return None
