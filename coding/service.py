"""StadiSpace Code: what a player sees, what they can open, and what a pass is worth.

Mazes are checked here (the server re-runs the block program). Python and web
lessons run in the player's browser - Python in a sandboxed worker, web pages
in a sandboxed frame - and report their test results; the code is stored with
the attempt.
"""
from __future__ import annotations

import datetime
import json

from django.core.cache import cache
from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from trivia import engine

from . import maze
from .models import CodingCertificate, CodingLesson, CodingProgress, CodingTrack

DAILY_GOAL = 2                  # lessons a day for the goal ring
HINTS_PER_DAY = 30
STAR_XP = 5                     # extra XP per star on the first pass


class CodingError(Exception):
    def __init__(self, message, status=400, extra=None):
        super().__init__(message)
        self.status = status
        self.extra = extra or {}


def is_premium(user) -> bool:
    from library.entitlements import has_student_premium, is_platform_admin
    return has_student_premium(user) or is_platform_admin(user)


def locked(lesson: CodingLesson, premium: bool) -> bool:
    return not premium and lesson.order > lesson.track.free_lessons


def _today():
    return engine.local_today()


def _passed_days(user) -> set:
    """Local (Nairobi) days on which the player passed at least one lesson."""
    since = timezone.now() - datetime.timedelta(days=400)
    stamps = CodingProgress.objects.filter(user=user, passed=True, first_passed_at__gte=since)         .values_list("first_passed_at", flat=True)
    return {timezone.localtime(d, engine._tz()).date() for d in stamps if d}


def streak(user) -> int:
    days = _passed_days(user)
    today = _today()
    d = today if today in days else today - datetime.timedelta(days=1)
    n = 0
    while d in days:
        n += 1
        d -= datetime.timedelta(days=1)
    return n


def _lesson_row(lesson, prog, premium):
    return {"id": lesson.id, "order": lesson.order, "title": lesson.title, "unit": lesson.unit, "kind": lesson.kind,
            "xp": lesson.xp, "passed": bool(prog and prog.passed), "stars": prog.stars if prog else 0,
            "locked": locked(lesson, premium), "free": lesson.order <= lesson.track.free_lessons}


def _recommended(grade, tracks):
    g = int(grade or 0)
    for t in tracks:
        if t.grade_min <= g <= t.grade_max:
            return t.key
    return tracks[0].key if tracks else None


def home(user) -> dict:
    premium = is_premium(user)
    tracks = list(CodingTrack.objects.filter(is_active=True).order_by("order"))
    lessons = list(CodingLesson.objects.filter(track__in=tracks, is_active=True).select_related("track").order_by("order"))
    progs = {p.lesson_id: p for p in CodingProgress.objects.filter(user=user, lesson__in=lessons)}
    certs = {c.track_id: c.code for c in CodingCertificate.objects.filter(user=user)}
    out = []
    for t in tracks:
        rows = [_lesson_row(l, progs.get(l.id), premium) for l in lessons if l.track_id == t.id]
        nxt = next((r for r in rows if not r["passed"]), None)
        out.append({"key": t.key, "title": t.title, "tagline": t.tagline, "description": t.description, "emoji": t.emoji,
                    "color": t.color, "grade_min": t.grade_min, "grade_max": t.grade_max, "free_lessons": t.free_lessons,
                    "lessons": rows, "done": sum(r["passed"] for r in rows), "total": len(rows),
                    "stars": sum(r["stars"] for r in rows), "next": nxt["id"] if nxt else None,
                    "certificate": certs.get(t.id)})
    today_start = engine.local_day_start(_today())
    today = CodingProgress.objects.filter(user=user, passed=True, first_passed_at__gte=today_start).count()
    rec = _recommended(getattr(user, "grade", None), tracks)
    cont = None
    rec_track = next((t for t in out if t["key"] == rec), None)
    started = [t for t in out if t["done"] and t["next"]]
    pick = started[0] if started else rec_track
    if pick and pick["next"]:
        row = next(r for r in pick["lessons"] if r["id"] == pick["next"])
        cont = {"track": pick["key"], **row}
    return {"tracks": out, "recommended": rec, "continue": cont, "premium": premium, "streak": streak(user),
            "today": today, "goal": DAILY_GOAL,
            "xp": engine.xp_since(user, "coding", timezone.now() - datetime.timedelta(days=3650)),
            "certificates": len(certs)}


def _public_payload(lesson):
    p = dict(lesson.payload or {})
    p.pop("solution", None)
    return p


def lesson(user, lesson_id) -> dict:
    l = CodingLesson.objects.select_related("track").filter(pk=lesson_id, is_active=True, track__is_active=True).first()
    if not l:
        raise CodingError("That lesson wasn't found.", 404)
    premium = is_premium(user)
    siblings = list(CodingLesson.objects.filter(track=l.track, is_active=True).order_by("order").values_list("id", flat=True))
    i = siblings.index(l.id)
    info = {"id": l.id, "order": l.order, "title": l.title, "unit": l.unit, "kind": l.kind, "xp": l.xp,
            "track": {"key": l.track.key, "title": l.track.title, "color": l.track.color, "emoji": l.track.emoji,
                      "free_lessons": l.track.free_lessons},
            "position": i + 1, "count": len(siblings),
            "prev": siblings[i - 1] if i else None, "next": siblings[i + 1] if i + 1 < len(siblings) else None}
    if locked(l, premium):
        raise CodingError(f"Lessons after {l.track.free_lessons} in {l.track.title} are part of Premium.", 402, {"lesson": info})
    prog = CodingProgress.objects.filter(user=user, lesson=l).first()
    return {**info, "payload": _public_payload(l),
            "progress": {"passed": prog.passed, "stars": prog.stars, "attempts": prog.attempts, "code": prog.code,
                         "hints": prog.hints} if prog else None}


def _stars_for(kind, attempts, hints):
    if attempts <= 1 and hints == 0:
        return 3
    if attempts <= 3 and hints <= 1:
        return 2
    return 1


def _certify(user, track):
    total = CodingLesson.objects.filter(track=track, is_active=True).count()
    done = CodingProgress.objects.filter(user=user, lesson__track=track, lesson__is_active=True, passed=True).count()
    if total and done >= total:
        name = (f"{user.first_name} {user.last_name}".strip() or user.username)[:120]
        cert, _ = CodingCertificate.objects.get_or_create(user=user, track=track, defaults={"name": name})
        return cert
    return None


def submit(user, lesson_id, data) -> dict:
    l = CodingLesson.objects.select_related("track").filter(pk=lesson_id, is_active=True).first()
    if not l:
        raise CodingError("That lesson wasn't found.", 404)
    if locked(l, is_premium(user)):
        raise CodingError("This lesson is part of Premium.", 402)
    data = data or {}
    if l.kind == CodingLesson.MAZE:
        program = data.get("program")
        if not isinstance(program, list):
            raise CodingError("Send the block program.")
        res = maze.run(l.payload, program)
        passed, reason = res["ok"], res["reason"]
        code = json.dumps(program)[:20000]
    else:
        passed = bool(data.get("passed"))
        reason = str(data.get("reason") or "")[:300]
        code = str(data.get("code") or "")[:20000]
        res = {}

    with transaction.atomic():
        prog, _ = CodingProgress.objects.select_for_update().get_or_create(user=user, lesson=l)
        first = passed and not prog.passed
        if not prog.passed:
            prog.attempts += 1
        prog.code = code
        stars = 0
        if passed:
            stars = res["stars"] if l.kind == CodingLesson.MAZE else _stars_for(l.kind, prog.attempts, prog.hints)
            prog.stars = max(prog.stars, stars)
            if first:
                prog.passed = True
                prog.first_passed_at = timezone.now()
        prog.save()

    xp = 0
    if first:
        xp = engine.award_xp(user, l.xp + STAR_XP * stars, "coding", f"coding:{l.pk}")
    cert = _certify(user, l.track) if first else None
    nxt = CodingLesson.objects.filter(track=l.track, is_active=True, order__gt=l.order).order_by("order").first()
    premium = is_premium(user)
    return {"passed": passed, "reason": reason, "stars": stars, "best_stars": prog.stars, "first_pass": first, "xp": xp,
            "blocks": res.get("blocks"), "par": l.payload.get("par") if l.kind == CodingLesson.MAZE else None,
            "next": ({"id": nxt.id, "title": nxt.title, "locked": locked(nxt, premium)} if nxt else None),
            "certificate": cert.code if cert else None, "streak": streak(user),
            "today": CodingProgress.objects.filter(user=user, passed=True,
                                                   first_passed_at__gte=engine.local_day_start(_today())).count(),
            "goal": DAILY_GOAL}


HINT_SYSTEM = (
    "You are a coding coach for school students. Give ONE short hint (max 2 sentences) that nudges the student "
    "towards fixing their code. Point at the line or idea that's wrong. Never write the full solution or the "
    "corrected code. No greetings, no praise padding. Plain English a 12-year-old understands."
)


def hint(user, lesson_id, code: str, error: str) -> dict:
    l = CodingLesson.objects.select_related("track").filter(pk=lesson_id, is_active=True).first()
    if not l:
        raise CodingError("That lesson wasn't found.", 404)
    if locked(l, is_premium(user)):
        raise CodingError("This lesson is part of Premium.", 402)
    key = f"coding-hints:{user.pk}:{_today().isoformat()}"
    used = cache.get(key, 0)
    if used >= HINTS_PER_DAY:
        raise CodingError("That's all the coach hints for today. Try the lesson's own hints, or come back tomorrow.", 429)
    prog, _ = CodingProgress.objects.get_or_create(user=user, lesson=l)
    p = l.payload or {}
    static = p.get("hints") or []
    text = ""
    if l.kind != CodingLesson.MAZE:
        try:
            from questions.generation import generate
            prompt = (f"Lesson: {l.title}\nTask: {p.get('task', '')}\n\nStudent's code:\n```\n{(code or '')[:4000]}\n```\n\n"
                      f"What went wrong when they ran it:\n{(error or 'No error - the checks failed.')[:1500]}")
            text = (generate(prompt, HINT_SYSTEM, max_tokens=200, task="coding_hint") or "").strip()
        except Exception:
            text = ""
    if not text:
        text = static[min(prog.hints, len(static) - 1)] if static else "Read the task again, then run your code one line at a time in your head."
    cache.set(key, used + 1, 60 * 60 * 26)
    CodingProgress.objects.filter(pk=prog.pk).update(hints=prog.hints + 1)
    return {"hint": text[:400], "left_today": HINTS_PER_DAY - used - 1}


def board(user) -> dict:
    """Lessons passed this week."""
    from django.contrib.auth import get_user_model
    from trivia.views import display_name
    today = _today()
    start = engine.local_day_start(today - datetime.timedelta(days=today.weekday()))
    rows = list(CodingProgress.objects.filter(passed=True, first_passed_at__gte=start)
                .values("user_id").annotate(n=Count("id")).order_by("-n")[:50])
    users = {u.pk: u for u in get_user_model().objects.filter(pk__in=[r["user_id"] for r in rows])}
    return {"rows": [{"rank": i, "name": display_name(users[r["user_id"]]) if r["user_id"] in users else "Coder",
                      "value": r["n"], "you": r["user_id"] == user.pk} for i, r in enumerate(rows, start=1)]}


def certificate(code: str) -> dict:
    c = CodingCertificate.objects.select_related("track").filter(code=(code or "").upper()).first()
    if not c:
        raise CodingError("That certificate doesn't exist.", 404)
    return {"code": c.code, "name": c.name, "track": c.track.title, "emoji": c.track.emoji, "color": c.track.color,
            "lessons": CodingLesson.objects.filter(track=c.track, is_active=True).count(),
            "issued": c.issued_at.date().isoformat()}
