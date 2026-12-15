"""Tell the owner the moment a marker runs out or refuses - not the learners.

Every marking call is recorded by generation._log_call, which passes the
outcome here. Each event sends ONE email (MARKER_ALERT_EMAIL) and shows on the
admin page until it clears:

  gemini_done       today's free Gemini allowance is used up (until it resets)
  openrouter_low    the prepaid balance is under MARKER_LOW_BALANCE dollars
  openrouter_empty  the balance is finished
  gemini_down / openrouter_down   refusing or failing, with the reason

State lives in the shared 'grades' cache, so every worker sees the same thing
and only one of them sends the email.
"""
import logging
import re
import threading
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.cache import caches
from django.core.mail import send_mail
from django.utils import timezone

logger = logging.getLogger("generation")
WATCHED = ("gemini", "openrouter")
NAMES = {"gemini": "Free Gemini", "openrouter": "OpenRouter (paid backup)"}
FAILS_BEFORE_ALERT = 3          # in a row, so one hiccup is not an emergency
BALANCE_EVERY = 300             # seconds between balance checks
WEEK = 7 * 86400
ANSWER_COST = 0.0065            # dollars, measured on 15 Dec 2026


def _cache():
    return caches["grades"]


def _key(event):
    return f"marker-alert:{event}"


def _until_gemini_resets() -> int:
    """Google's free allowance starts again at midnight Pacific time."""
    now = timezone.now().astimezone(ZoneInfo("America/Los_Angeles"))
    midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return max(60, int((midnight - now).total_seconds()))


def _mail(subject, body):
    to = [a.strip() for a in (getattr(settings, "MARKER_ALERT_EMAIL", "") or "").split(",") if a.strip()]
    if not to:
        logger.warning("marker alert with nobody to send to: %s", subject)
        return

    def go():
        try:
            send_mail(f"StadiSpace: {subject}", body, settings.DEFAULT_FROM_EMAIL, to, fail_silently=False)
        except Exception as e:
            logger.error("marker alert email failed: %s", e)
    if getattr(settings, "MARKER_ALERT_SYNC", False):
        go()
    else:
        threading.Thread(target=go, daemon=True, name="marker-alert").start()


def _raise(event, subject, body, ttl=WEEK):
    """Show it on the admin page and email it, once, until it clears."""
    row = {"event": event, "subject": subject, "body": body, "at": timezone.now().isoformat()}
    if _cache().add(_key(event), row, ttl):
        _mail(subject, body)


def _clear(event) -> bool:
    if _cache().get(_key(event)) is None:
        return False
    _cache().delete(_key(event))
    return True


def balance(fresh=False):
    """Dollars left on OpenRouter, or None when it cannot be read. Free to ask."""
    if not getattr(settings, "OPENROUTER_API_KEY", ""):
        return None
    c = _cache()
    if not fresh and (got := c.get("marker-alert:balance")) is not None:
        return got
    try:
        import requests
        d = requests.get("https://openrouter.ai/api/v1/credits", timeout=10,
                         headers={"Authorization": f"Bearer {settings.OPENROUTER_API_KEY}"}).json()["data"]
        left = round(float(d["total_credits"]) - float(d["total_usage"]), 2)
    except Exception as e:
        logger.warning("OpenRouter balance could not be read: %s", e)
        return None
    c.set("marker-alert:balance", left, BALANCE_EVERY)
    return left


def check_balance(fresh=False):
    left = balance(fresh)
    if left is None:
        return None
    low = float(getattr(settings, "MARKER_LOW_BALANCE", 2))
    if left <= 0.02:
        _raise("openrouter_empty", "OpenRouter money is finished",
               "The OpenRouter balance is finished. When free Gemini is also used up, written answers "
               "cannot be marked.\n\nTop up now: https://openrouter.ai/settings/credits\n"
               "Marking starts again by itself after you top up.")
    elif left < low:
        _raise("openrouter_low", f"OpenRouter is low: ${left:.2f} left",
               f"${left:.2f} is left on OpenRouter, about {int(left / ANSWER_COST)} written answers.\n\n"
               "Top up before it finishes: https://openrouter.ai/settings/credits")
    if left >= low:
        _clear("openrouter_low")
    if left > 0.02 and _clear("openrouter_empty"):
        _mail("OpenRouter is working again", f"The top-up arrived. Balance: ${left:.2f}.")
    return left


def _reason(error):
    m = re.search(r'\\?"message\\?":\s*\\?"((?!Provider returned error)[^"\\]{8,200})', error)
    return (m.group(1) if m else error)[:300]


def note(provider, error):
    """One call finished. Never raises: an alert must not break marking."""
    if provider not in WATCHED:
        return
    try:
        _note(provider, str(error or ""))
    except Exception as e:
        logger.warning("marker alert skipped: %s", e)


def _note(provider, error):
    c = _cache()
    fails = f"marker-alert:fails:{provider}"
    if not error:
        if c.get(fails):
            c.delete(fails)
        if _clear(f"{provider}_down"):
            _mail(f"{NAMES[provider]} is working again", f"{NAMES[provider]} is marking answers again.")
        if provider == "openrouter" and c.get("marker-alert:balance") is None:
            check_balance()
        return
    if provider == "gemini" and re.search(r"per ?day", error, re.I) and re.search(r"429|RESOURCE_EXHAUSTED", error):
        if c.get(_key("gemini_done")) is None:
            left = balance()
            money = f" Balance: ${left:.2f}." if left is not None else ""
            _raise("gemini_done", "Free Gemini is finished for today",
                   f"Today's free Gemini allowance is used up. The paid backup is marking now.{money}\n\n"
                   "Free Gemini comes back by itself at about 11 am Kenya time.", _until_gemini_resets())
        return
    if provider == "openrouter" and re.search(r"HTTP 402|insufficient credits", error, re.I):
        check_balance(fresh=True)
        _raise("openrouter_empty", "OpenRouter money is finished",
               "OpenRouter refused an answer because the balance is finished.\n\n"
               "Top up now: https://openrouter.ai/settings/credits")
        return
    n = (c.get(fails) or 0) + 1
    c.set(fails, n, 900)
    if n >= FAILS_BEFORE_ALERT:
        _raise(f"{provider}_down", f"{NAMES[provider]} is refusing answers",
               f"{NAMES[provider]} failed {n} times in a row.\n\nReason given: {_reason(error)}")


def status() -> dict:
    """For the admin page."""
    from questions.ai_grading import marking_models
    from questions.ai_routing import set_backup
    left = check_balance()
    c = _cache()
    rows = [c.get(_key(e)) for e in ("openrouter_empty", "openrouter_down", "openrouter_low",
                                     "gemini_down", "gemini_done")]
    return {"balance": left, "answers_left": int(left / ANSWER_COST) if left else 0,
            "main": marking_models()["marking"], "backup": str(set_backup() or ""),
            "alerts": [r for r in rows if r]}
