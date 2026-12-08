"""Admin endpoints: /api/admin/coding/... (existing admin permission)."""
import datetime

from django.db.models import Avg, Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from questions.permissions import IsAdminUser

from . import maze
from .models import CodingCertificate, CodingLesson, CodingProgress, CodingShowcase, CodingTrack

TRACK_FIELDS = ("title", "tagline", "description", "emoji", "color")
KINDS = {k for k, _ in CodingLesson.KINDS}


def _int(v, default=None):
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def _track(t, stats=None):
    return {"id": t.id, "key": t.key, "title": t.title, "tagline": t.tagline, "description": t.description,
            "emoji": t.emoji, "color": t.color, "grade_min": t.grade_min, "grade_max": t.grade_max,
            "free_lessons": t.free_lessons, "order": t.order, "is_active": t.is_active, **(stats or {})}


def _lesson(l, stats=None):
    return {"id": l.id, "track": l.track_id, "order": l.order, "title": l.title, "kind": l.kind, "unit": l.unit,
            "payload": l.payload, "xp": l.xp, "is_active": l.is_active, **(stats or {})}


def _check_questions(qs, where="The quiz"):
    if not isinstance(qs, list) or not qs:
        raise ValueError(f"{where} needs at least one question.")
    for n, q in enumerate(qs, start=1):
        opts = q.get("options") if isinstance(q, dict) else None
        if not isinstance(opts, list) or len(opts) < 2 or not str(q.get("q") or "").strip():
            raise ValueError(f"{where}: question {n} needs a question (q) and at least 2 options.")
        if not isinstance(q.get("answer"), int) or not 0 <= q["answer"] < len(opts):
            raise ValueError(f"{where}: question {n} needs answer = the index of the right option (0 is the first).")


def _check_payload(kind, p):
    """Catch broken lessons before players see them."""
    if not isinstance(p, dict):
        raise ValueError("The lesson content must be an object.")
    if kind == "quiz":
        _check_questions(p.get("questions"))
        return p
    if kind == "parsons":
        lines = p.get("lines")
        if not isinstance(lines, list) or len(lines) < 2 or not all(isinstance(x, str) and x.strip() for x in lines):
            raise ValueError("A put-it-in-order puzzle needs lines: at least 2, in the correct order.")
        for alt in p.get("also") or []:
            if sorted(alt) != sorted(lines):
                raise ValueError("Each extra correct order (also) must use exactly the same lines.")
        return p
    if kind == "project":
        if p.get("lang") not in ("python", "web"):
            raise ValueError("A project needs lang: python or web.")
        steps = p.get("steps")
        if not isinstance(steps, list) or not steps:
            raise ValueError("A project needs at least one step.")
        for n, st in enumerate(steps, start=1):
            if not isinstance(st, dict) or not str(st.get("title") or "").strip():
                raise ValueError(f"Step {n} needs a title.")
            if st.get("type") == "quiz":
                _check_questions(st.get("questions"), f"Step {n}")
            elif not st.get("task") or not (st.get("tests") if p["lang"] == "python" else st.get("checks")):
                raise ValueError(f"Step {n} needs a task and at least one {'test' if p['lang'] == 'python' else 'check'}.")
        return p
    if kind == "maze":
        grid = p.get("grid") or []
        if not grid or sum(r.count("S") for r in grid) != 1 or sum(r.count("G") for r in grid) != 1:
            raise ValueError("A maze needs exactly one S (start) and one G (goal).")
        if p.get("solution"):
            res = maze.run(p, p["solution"])
            if not res["ok"]:
                raise ValueError(f"The reference solution doesn't solve the maze: {res['reason']}")
            p["par"] = _int(p.get("par")) or res["blocks"]
    elif kind == "python":
        if not p.get("task") or not isinstance(p.get("tests"), list) or not p["tests"]:
            raise ValueError("A Python lesson needs a task and at least one test.")
    elif kind == "web":
        if not p.get("task") or not isinstance(p.get("checks"), list) or not p["checks"]:
            raise ValueError("A web lesson needs a task and at least one check.")
    return p


@api_view(["GET"])
@permission_classes([IsAdminUser])
def tracks(request):
    week = timezone.now() - datetime.timedelta(days=7)
    out = []
    for t in CodingTrack.objects.order_by("order"):
        lp = CodingProgress.objects.filter(lesson__track=t)
        out.append(_track(t, {
            "lessons": t.lessons.count(), "live": t.lessons.filter(is_active=True).count(),
            "learners": lp.values("user").distinct().count(),
            "learners_7d": lp.filter(updated_at__gte=week).values("user").distinct().count(),
            "passes_7d": lp.filter(first_passed_at__gte=week).count(),
            "certificates": CodingCertificate.objects.filter(track=t).count(),
            "at_paywall": lp.filter(lesson__order=t.free_lessons, passed=True).values("user").distinct().count(),
        }))
    return Response(out)


@api_view(["PATCH"])
@permission_classes([IsAdminUser])
def track_detail(request, pk):
    t = get_object_or_404(CodingTrack, pk=pk)
    d = request.data or {}
    for f in TRACK_FIELDS:
        if f in d:
            setattr(t, f, str(d[f]).strip()[:CodingTrack._meta.get_field(f).max_length or 2000])
    for f in ("grade_min", "grade_max", "free_lessons", "order"):
        if f in d and _int(d[f]) is not None:
            setattr(t, f, max(0, _int(d[f])))
    if "is_active" in d:
        t.is_active = bool(d["is_active"])
    if t.grade_min > t.grade_max:
        return Response({"error": "The lowest grade can't be above the highest."}, status=400)
    t.save()
    return Response(_track(t))


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def lessons(request):
    if request.method == "POST":
        d = request.data or {}
        t = get_object_or_404(CodingTrack, pk=_int(d.get("track")))
        kind = d.get("kind")
        if kind not in KINDS:
            return Response({"error": "Pick a lesson type."}, status=400)
        try:
            payload = _check_payload(kind, d.get("payload") or {})
        except ValueError as e:
            return Response({"error": str(e)}, status=400)
        last = t.lessons.order_by("-order").values_list("order", flat=True).first() or 0
        l = CodingLesson.objects.create(track=t, kind=kind, title=str(d.get("title") or "New lesson")[:80],
                                        unit=str(d.get("unit") or "")[:60], payload=payload, order=last + 1,
                                        xp=_int(d.get("xp"), 30), is_active=bool(d.get("is_active", False)))
        return Response(_lesson(l), status=201)
    t = get_object_or_404(CodingTrack, pk=_int(request.query_params.get("track")))
    rows = t.lessons.order_by("order").annotate(
        started=Count("progress"), passed=Count("progress", filter=Q(progress__passed=True)),
        avg_attempts=Avg("progress__attempts", filter=Q(progress__passed=True)),
        avg_hints=Avg("progress__hints"))
    return Response([_lesson(l, {"started": l.started, "passed_n": l.passed,
                                 "pass_rate": round(100 * l.passed / l.started) if l.started else None,
                                 "avg_attempts": round(l.avg_attempts or 0, 1), "avg_hints": round(l.avg_hints or 0, 1)})
                     for l in rows])


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([IsAdminUser])
def lesson_detail(request, pk):
    l = get_object_or_404(CodingLesson, pk=pk)
    if request.method == "GET":
        return Response(_lesson(l))
    if request.method == "DELETE":
        if l.progress.filter(passed=True).exists():
            return Response({"error": "Students have passed this lesson - switch it off instead."}, status=409)
        l.delete()
        return Response(status=204)
    d = request.data or {}
    try:
        if "payload" in d:
            l.payload = _check_payload(d.get("kind", l.kind), d["payload"])
    except ValueError as e:
        return Response({"error": str(e)}, status=400)
    if "kind" in d and d["kind"] in KINDS:
        l.kind = d["kind"]
    for f, n in (("title", 80), ("unit", 60)):
        if f in d:
            setattr(l, f, str(d[f])[:n])
    if "xp" in d and _int(d["xp"]) is not None:
        l.xp = max(0, _int(d["xp"]))
    if "is_active" in d:
        l.is_active = bool(d["is_active"])
    l.save()
    return Response(_lesson(l))


@api_view(["GET"])
@permission_classes([IsAdminUser])
def showcases(request):
    """Recent student project pages, so admins can take down anything inappropriate."""
    from trivia.views import display_name
    rows = CodingShowcase.objects.select_related("user", "lesson").order_by("-updated_at")[:200]
    return Response([{"id": s.id, "slug": s.slug, "by": display_name(s.user), "lesson": s.lesson.title, "lang": s.lang,
                      "is_public": s.is_public, "updated": s.updated_at.isoformat()} for s in rows])


@api_view(["PATCH"])
@permission_classes([IsAdminUser])
def showcase_detail(request, pk):
    s = get_object_or_404(CodingShowcase, pk=pk)
    if "is_public" in (request.data or {}):
        s.is_public = bool(request.data["is_public"])
        s.save(update_fields=["is_public", "updated_at"])
    return Response({"id": s.id, "is_public": s.is_public})


@api_view(["POST"])
@permission_classes([IsAdminUser])
def reorder(request):
    t = get_object_or_404(CodingTrack, pk=_int((request.data or {}).get("track")))
    ids = [_int(x) for x in (request.data or {}).get("ids") or []]
    mine = set(t.lessons.values_list("id", flat=True))
    if set(ids) != mine:
        return Response({"error": "Send every lesson of the track once."}, status=400)
    for i, lid in enumerate(ids, start=1):
        CodingLesson.objects.filter(pk=lid).update(order=i)
    return Response({"ok": True})
