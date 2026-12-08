"""StadiSpace Code: what a player sees, what they can open, and what a pass is worth.

Mazes are checked here (the server re-runs the block program). Python and web
lessons run in the player's browser - Python in a sandboxed worker, web pages
in a sandboxed frame - and report their test results; the code is stored with
the attempt.
"""
from __future__ import annotations

import datetime
import json
import math
import random

from django.core.cache import cache
from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from trivia import engine

from . import maze
from .models import CodingCertificate, CodingLesson, CodingProgress, CodingShowcase, CodingTrack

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


def can_skip(user) -> bool:
    """Admins and teachers can open any lesson to preview it."""
    from library.entitlements import is_platform_admin
    return is_platform_admin(user) or getattr(user, "role", "") == "teacher"


def access(lessons, passed_ids, skip=False) -> dict:
    """Lessons open in order. A lesson opens once you've reached it: everything up to
    one past the furthest lesson you've passed. A unit's checkpoint quiz can be taken
    early ("test out") once the unit's first lesson is open - passing it opens the whole
    unit and the next one. Returns {lesson_id: "open" | "testout" | "blocked"}."""
    if skip:
        return {l.id: "open" for l in lessons}
    ends, start = {}, 0                       # index of the last lesson in each lesson's unit
    for i in range(1, len(lessons) + 1):
        if i == len(lessons) or lessons[i].unit != lessons[i - 1].unit:
            for k in range(start, i):
                ends[k] = i - 1
            start = i
    frontier = 0
    for i, l in enumerate(lessons):
        if l.id in passed_ids:                 # a passed checkpoint opens the rest of its unit
            frontier = max(frontier, (ends[i] if l.kind == CodingLesson.QUIZ else i) + 1)
    out, unit_start = {}, 0
    for i, l in enumerate(lessons):
        if i and l.unit != lessons[i - 1].unit:
            unit_start = i
        if i <= frontier:
            out[l.id] = "open"
        elif l.kind == CodingLesson.QUIZ and unit_start <= frontier:
            out[l.id] = "testout"
        else:
            out[l.id] = "blocked"
    return out


def _track_access(user, track):
    lessons = list(CodingLesson.objects.filter(track=track, is_active=True).order_by("order", "id"))
    passed = set(CodingProgress.objects.filter(user=user, lesson__in=lessons, passed=True).values_list("lesson_id", flat=True))
    return lessons, access(lessons, passed, can_skip(user)), passed


def _gate(user, l):
    """Raise if the player hasn't reached this lesson yet."""
    lessons, acc, passed = _track_access(user, l.track)
    if acc.get(l.id) == "blocked":
        need = next((x for x in lessons if acc[x.id] == "open" and x.id not in passed), None)
        raise CodingError("Finish the lessons before this one first.", 423,
                          {"need": {"id": need.id, "title": need.title} if need else None})
    return acc.get(l.id)


def _today():
    return engine.local_today()


def _passed_days(user) -> set:
    """Local (Nairobi) days on which the player passed at least one lesson."""
    since = timezone.now() - datetime.timedelta(days=400)
    stamps = CodingProgress.objects.filter(user=user, passed=True, first_passed_at__gte=since).values_list("first_passed_at", flat=True)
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


def _lesson_row(lesson, prog, premium, state="open"):
    return {"id": lesson.id, "order": lesson.order, "title": lesson.title, "unit": lesson.unit, "kind": lesson.kind,
            "xp": lesson.xp, "passed": bool(prog and prog.passed), "stars": prog.stars if prog else 0,
            "locked": locked(lesson, premium), "free": lesson.order <= lesson.track.free_lessons,
            "blocked": state == "blocked", "testout": state == "testout"}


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
    skip = can_skip(user)
    for t in tracks:
        mine = [l for l in lessons if l.track_id == t.id]
        acc = access(mine, {l.id for l in mine if progs.get(l.id) and progs[l.id].passed}, skip)
        rows = [_lesson_row(l, progs.get(l.id), premium, acc[l.id]) for l in mine]
        nxt = next((r for r in rows if not r["passed"] and not r["blocked"] and not r["testout"]), None)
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


def _public_questions(qs):
    return [{k: v for k, v in q.items() if k not in ("answer", "explain")} for q in qs or []]


def _pieces(lesson):
    """Parsons pieces in a fixed shuffled order (never already solved)."""
    p = lesson.payload or {}
    lines = list(p.get("lines") or [])
    pieces = lines + list(p.get("distractors") or [])
    rng = random.Random(lesson.pk or 7)
    for _ in range(8):
        rng.shuffle(pieces)
        if pieces[:len(lines)] != lines:
            break
    return pieces


def _public_payload(lesson):
    p = dict(lesson.payload or {})
    p.pop("solution", None)
    if lesson.kind == CodingLesson.QUIZ:
        p["questions"] = _public_questions(p.get("questions"))
    elif lesson.kind == CodingLesson.PARSONS:
        p["pieces"] = _pieces(lesson)
        for k in ("lines", "distractors", "also"):
            p.pop(k, None)
    elif lesson.kind == CodingLesson.PROJECT:
        p["steps"] = [{**{k: v for k, v in s.items() if k != "solution"},
                       **({"questions": _public_questions(s.get("questions"))} if s.get("type") == "quiz" else {})}
                      for s in p.get("steps") or []]
    return p


def _need(questions):
    return max(1, math.ceil(0.75 * len(questions)))


def grade_quiz(questions, answers):
    """Returns (correct, results). Answers are option indexes, in question order."""
    answers = answers if isinstance(answers, list) else []
    results, correct = [], 0
    for i, q in enumerate(questions or []):
        a = answers[i] if i < len(answers) else None
        ok = isinstance(a, int) and a == q.get("answer")
        correct += ok
        results.append({"ok": ok, "picked": a, "answer": q.get("answer"), "explain": q.get("explain", "")})
    return correct, results


def check_parsons(payload, order):
    """Returns (passed, lines_right_from_the_top)."""
    order = [str(x) for x in order] if isinstance(order, list) else []
    best = 0
    for sol in [payload.get("lines") or []] + list(payload.get("also") or []):
        if order == sol:
            return True, len(sol)
        n = 0
        for a, b in zip(order, sol):
            if a != b:
                break
            n += 1
        best = max(best, n)
    return False, best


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
    try:
        state = _gate(user, l)
    except CodingError as e:
        e.extra["lesson"] = info
        raise
    prog = CodingProgress.objects.filter(user=user, lesson=l).first()
    return {**info, "testout": state == "testout", "payload": _public_payload(l),
            "progress": {"passed": prog.passed, "stars": prog.stars, "attempts": prog.attempts, "code": prog.code,
                         "hints": prog.hints, "meta": prog.meta or {}} if prog else None}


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


def _after_pass(user, l):
    nxt = CodingLesson.objects.filter(track=l.track, is_active=True, order__gt=l.order).order_by("order").first()
    premium = is_premium(user)
    return {"next": ({"id": nxt.id, "title": nxt.title, "kind": nxt.kind, "locked": locked(nxt, premium)} if nxt else None),
            "streak": streak(user), "goal": DAILY_GOAL,
            "today": CodingProgress.objects.filter(user=user, passed=True,
                                                   first_passed_at__gte=engine.local_day_start(_today())).count()}


def submit(user, lesson_id, data) -> dict:
    l = CodingLesson.objects.select_related("track").filter(pk=lesson_id, is_active=True).first()
    if not l:
        raise CodingError("That lesson wasn't found.", 404)
    if locked(l, is_premium(user)):
        raise CodingError("This lesson is part of Premium.", 402)
    _gate(user, l)
    data = data or {}
    if l.kind == CodingLesson.PROJECT:
        return _submit_project(user, l, data)
    extra = {}
    if l.kind == CodingLesson.QUIZ:
        qs = l.payload.get("questions") or []
        correct, results = grade_quiz(qs, data.get("answers"))
        passed = correct >= _need(qs)
        reason = "" if passed else f"{correct}/{len(qs)} right - you need {_need(qs)}."
        code = json.dumps(data.get("answers"))[:2000]
        res = {}
        extra = {"results": results, "correct": correct, "total": len(qs)}
    elif l.kind == CodingLesson.PARSONS:
        passed, right = check_parsons(l.payload, data.get("order"))
        reason = "" if passed else (f"The first {right} line{'s are' if right != 1 else ' is'} right. Look again from there."
                                    if right else "The very first line isn't right yet.")
        code = json.dumps(data.get("order"))[:20000]
        res = {}
        extra = {"right": right}
    elif l.kind == CodingLesson.MAZE:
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
            if l.kind == CodingLesson.MAZE:
                stars = res["stars"]
            elif l.kind == CodingLesson.QUIZ:
                stars = 3 if extra["correct"] == extra["total"] and prog.attempts <= 1 else 2 if prog.attempts <= 2 else 1
            else:
                stars = _stars_for(l.kind, prog.attempts, prog.hints)
            prog.stars = max(prog.stars, stars)
            if first:
                prog.passed = True
                prog.first_passed_at = timezone.now()
        prog.save()

    xp = 0
    if first:
        xp = engine.award_xp(user, l.xp + STAR_XP * stars, "coding", f"coding:{l.pk}")
    cert = _certify(user, l.track) if first else None
    return {"passed": passed, "reason": reason, "stars": stars, "best_stars": prog.stars, "first_pass": first, "xp": xp,
            "blocks": res.get("blocks"), "par": l.payload.get("par") if l.kind == CodingLesson.MAZE else None,
            "certificate": cert.code if cert else None, **extra, **_after_pass(user, l)}


# ───────────────────────── Capstone projects ─────────────────────────
REVIEW_SYSTEM = (
    "You are an experienced coding teacher reviewing a school student's finished project. Be warm but honest, and be "
    "specific to THEIR code - name real things in it (variables, functions, tags). Reply with JSON only, no other text: "
    '{"works": ["...", "..."], "better": ["...", "..."], "stretch": "..."} - two short things that work well, two short, '
    "concrete improvements, and one challenge to try next. Plain English a 13-year-old understands. No greetings."
)


def _review(l, code):
    """Teacher-style feedback on a finished capstone. Falls back to a useful generic review."""
    p = l.payload or {}
    fallback = {"works": ["Your project passes every check - it does everything the brief asked for.",
                          "You built it step by step, testing as you went. That's exactly how professionals work."],
                "better": ["Read your code from top to bottom and rename anything unclear so it explains itself.",
                           "Add a short comment above each part saying what it does - future you will thank you."],
                "stretch": p.get("stretch") or "Add one feature nobody asked for, then show it to someone.", "ai": False}
    try:
        from questions.generation import generate
        prompt = (f"Project: {l.title}\nBrief: {p.get('brief', '')}\nLanguage: {p.get('lang')}\n\n"
                  f"Student's final code:\n```\n{(code or '')[:6000]}\n```")
        raw = generate(prompt, REVIEW_SYSTEM, max_tokens=500, task="coding_review") or ""
        d = json.loads(raw[raw.index("{"):raw.rindex("}") + 1])
        works = [str(x)[:220] for x in d.get("works", []) if str(x).strip()][:3]
        better = [str(x)[:220] for x in d.get("better", []) if str(x).strip()][:3]
        stretch = str(d.get("stretch") or "")[:220]
        if works and better and stretch:
            return {"works": works, "better": better, "stretch": stretch, "ai": True}
    except Exception:
        pass
    return fallback


def _showcase(user, l, code):
    s, created = CodingShowcase.objects.get_or_create(user=user, lesson=l, defaults={"lang": l.payload.get("lang", "python"), "code": code})
    if not created and s.code != code:
        s.code = code
        s.save(update_fields=["code", "updated_at"])
    return s.slug


def _submit_project(user, l, data):
    steps = l.payload.get("steps") or []
    try:
        i = int(data.get("step"))
    except (TypeError, ValueError):
        raise CodingError("Say which step this is.")
    if not 0 <= i < len(steps):
        raise CodingError("That step doesn't exist.")
    st = steps[i]
    results = None
    with transaction.atomic():
        prog, _ = CodingProgress.objects.select_for_update().get_or_create(user=user, lesson=l)
        meta = dict(prog.meta or {})
        done = int(meta.get("done", 0))
        if i > done:
            raise CodingError("Finish the earlier steps first.", 409)
        if st.get("type") == "quiz":
            qs = st.get("questions") or []
            correct, results = grade_quiz(qs, data.get("answers"))
            ok = correct >= _need(qs)
            reason = "" if ok else f"{correct}/{len(qs)} right - you need {_need(qs)}."
        else:
            ok = bool(data.get("passed"))
            reason = str(data.get("reason") or "")[:300]
            prog.code = str(data.get("code") or "")[:40000]
        if not prog.passed:
            prog.attempts += 1
        if ok and i == done:
            meta["done"] = done = done + 1
        finished = done >= len(steps)
        first = finished and not prog.passed
        stars = 0
        if first:
            extra = prog.attempts - len(steps)
            stars = 3 if extra <= 1 and prog.hints == 0 else 2 if extra <= 4 and prog.hints <= 2 else 1
            prog.passed, prog.stars, prog.first_passed_at = True, stars, timezone.now()
        prog.meta = meta
        prog.save()

    xp, cert, review, slug = 0, None, meta.get("review"), meta.get("showcase")
    completed_now = finished and ok and i == len(steps) - 1
    if first:
        xp = engine.award_xp(user, l.xp + STAR_XP * stars, "coding", f"coding:{l.pk}")
        cert = _certify(user, l.track)
    if completed_now:
        if first or not review:
            review = _review(l, prog.code)
        slug = _showcase(user, l, prog.code)
        meta.update(review=review, showcase=slug)
        CodingProgress.objects.filter(pk=prog.pk).update(meta=meta)
    return {"passed": completed_now, "step": i, "step_passed": ok, "steps_done": done, "steps": len(steps), "reason": reason,
            "results": results, "stars": prog.stars if completed_now else 0, "best_stars": prog.stars, "first_pass": first,
            "xp": xp, "review": review if completed_now else None, "showcase": slug if completed_now else None,
            "certificate": cert.code if cert else None, **_after_pass(user, l)}


def showcase(slug: str) -> dict:
    from trivia.views import display_name
    s = CodingShowcase.objects.select_related("lesson__track", "user").filter(slug=(slug or "").lower(), is_public=True).first()
    if not s:
        raise CodingError("That project page doesn't exist (or was taken down).", 404)
    t = s.lesson.track
    return {"slug": s.slug, "title": s.lesson.title.replace("Capstone: ", ""), "brief": (s.lesson.payload or {}).get("brief", ""),
            "lang": s.lang, "code": s.code, "by": display_name(s.user), "grade": getattr(s.user, "grade", None),
            "track": {"title": t.title, "emoji": t.emoji, "color": t.color}, "updated": s.updated_at.date().isoformat()}


HINT_SYSTEM = (
    "You are a coding coach for school students. Give ONE short hint (max 2 sentences) that nudges the student "
    "towards fixing their code. Point at the line or idea that's wrong. Never write the full solution or the "
    "corrected code. No greetings, no praise padding. Plain English a 12-year-old understands."
)


def hint(user, lesson_id, code: str, error: str, step=None) -> dict:
    l = CodingLesson.objects.select_related("track").filter(pk=lesson_id, is_active=True).first()
    if not l:
        raise CodingError("That lesson wasn't found.", 404)
    if locked(l, is_premium(user)):
        raise CodingError("This lesson is part of Premium.", 402)
    _gate(user, l)
    key = f"coding-hints:{user.pk}:{_today().isoformat()}"
    used = cache.get(key, 0)
    if used >= HINTS_PER_DAY:
        raise CodingError("That's all the coach hints for today. Try the lesson's own hints, or come back tomorrow.", 429)
    prog, _ = CodingProgress.objects.get_or_create(user=user, lesson=l)
    p = l.payload or {}
    if l.kind == CodingLesson.PROJECT:
        steps = p.get("steps") or []
        try:
            p = {**steps[int(step)], "task": f"{p.get('brief', '')}\nThis step: {steps[int(step)].get('task', '')}"}
        except (TypeError, ValueError, IndexError):
            p = {"task": p.get("brief", ""), "hints": []}
    static = p.get("hints") or []
    text = ""
    if l.kind in (CodingLesson.PYTHON, CodingLesson.WEB, CodingLesson.PROJECT):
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
