"""Learning areas (subjects), managed from the admin panel.

    GET    /api/admin/learning-areas/                   all of them, per grade, + designs waiting
    POST   /api/admin/learning-areas/      {name, grades, slug?}   add one (loads waiting designs)
    PATCH  /api/admin/learning-areas/<id>/ {name?, grades?}
    DELETE /api/admin/learning-areas/<id>/              only when nothing hangs off it
    POST   /api/admin/learning-areas/<id>/design/       multipart {file, grade}: upload a KICD design
    GET    /api/admin/learning-areas/uploads/           recent design uploads and how they went
    POST   /api/admin/learning-areas/uploads/<id>/      {action}: undo, move, keep, remove_empty, replace

A learning area shows wherever subjects are listed once it exists. In a grade
it shows when it has strands there or the admin ticked that grade. Strands,
sub-strands and outcomes come from the KICD design: either one already parsed
in kicd_parsed/ (loaded when its learning area is added) or a PDF uploaded
here, which is parsed in its own process exactly like ingest_kicd. An uploaded
design replaces the old one for that grade (design_refresh.py).
"""
import io
import json
import logging
import os
import re
import subprocess
import sys
import tempfile
import threading
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.management import call_command
from django.db import close_old_connections, connection, transaction
from django.db.models import BooleanField, Case, Count, Q, Value, When
from django.utils import timezone
from django.utils.text import slugify
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from . import design_refresh
from .models import DesignUpload, Question, Subject, Substrand, Topic
from .permissions import IsAdminUser

log = logging.getLogger(__name__)
GRADES = list(range(1, 13))
MAX_PDF_MB = 40
STUCK = timedelta(minutes=45)      # a reading cut short by a restart never finishes


def _sync():
    return getattr(settings, "LEARNING_AREAS_SYNC", False)


def _run(fn, *args):
    if _sync():
        fn(*args)
    else:
        threading.Thread(target=_bg, args=(fn, *args), daemon=True).start()


def _bg(fn, *args):
    close_old_connections()
    try:
        fn(*args)
    except Exception:
        log.exception("learning area job failed")
    finally:
        connection.close()


def _grades(v):
    out = set()
    for g in (v or []):
        try:
            g = int(g)
        except (TypeError, ValueError):
            continue
        if g in GRADES:
            out.add(g)
    return sorted(out)


# ── designs already parsed but not loaded ──────────────────────────────────
def _waiting():
    """kicd_parsed designs whose learning area does not exist yet."""
    from .management.commands.load_kicd import DESIGN_SUBJECT_ALIASES, PARSED_DIR, SUBJECT_NAMES
    have = set(Subject.objects.values_list("slug", flat=True))
    found = {}
    for f in sorted(PARSED_DIR.glob("grade*.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except Exception:
            continue
        slug = DESIGN_SUBJECT_ALIASES.get(d.get("subject"), d.get("subject"))
        if not slug or slug in have:
            continue
        row = found.setdefault(slug, {"slug": slug, "grades": [],
                                      "name": SUBJECT_NAMES.get(slug, slug.replace("-", " ").title())})
        row["grades"].append(d.get("grade"))
    for r in found.values():
        r["grades"] = sorted(g for g in r["grades"] if g)
    return sorted(found.values(), key=lambda r: r["name"])


def _load_waiting(slug):
    out = io.StringIO()
    call_command("load_kicd", only_subject=slug, separate_ambiguous=True, stdout=out, stderr=out)
    log.info("Loaded parsed designs for %s:\n%s", slug, out.getvalue()[-2000:])


# ── listing ────────────────────────────────────────────────────────────────
def _rows():
    per = {}
    for r in (Topic.objects.values("subject_id", "grade")
              .annotate(strands=Count("id", distinct=True),
                        substrands=Count("substrands", filter=~Q(substrands__learning_outcomes=[]),
                                         distinct=True))):
        per.setdefault(r["subject_id"], {})[r["grade"]] = {"strands": r["strands"], "substrands": r["substrands"]}
    qs = dict(Question.objects.values_list("topic__subject_id").annotate(n=Count("id")))
    rows = []
    for s in Subject.objects.all().order_by("name"):
        grades = per.get(s.id, {})
        rows.append({
            "id": s.id, "name": s.name, "slug": s.slug,
            "grades": s.grades or [],
            "offered": sorted(set(s.grades or []) | set(grades)),
            "per_grade": {str(g): v for g, v in sorted(grades.items())},
            "questions": qs.get(s.id, 0),
        })
    return rows


def _upload_row(u):
    res = u.result or {}
    row = {"id": u.id, "subject": u.subject.name, "subject_id": u.subject_id, "grade": u.grade,
           "filename": u.filename, "status": u.status, "strands": u.strands, "substrands": u.substrands,
           "problems": u.problems[:20], "created_at": u.created_at, "finished_at": u.finished_at,
           "can_undo": u.status == DesignUpload.DONE and bool(u.has_before if hasattr(u, "has_before") else u.before),
           "moved": res.get("moved", [])[:60], "removed": res.get("removed", [])[:60],
           "partly": res.get("partly", False), "other": res.get("other", {}), "review": [], "targets": {}}
    review = res.get("review", []) if u.status == DesignUpload.DONE else []
    if review:
        loaded = res.get("loaded", [])
        subs = Substrand.objects.filter(pk__in=loaded, topic__grade=u.grade).select_related("topic").order_by(
            "topic__kicd_code", "topic_id", "order")
        still = {"substrand": set(Substrand.objects.filter(pk__in=[x["id"] for x in review if x["kind"] == "substrand"])
                                  .values_list("pk", flat=True)),
                 "strand": set(Topic.objects.filter(pk__in=[x["id"] for x in review if x["kind"] == "strand"])
                               .values_list("pk", flat=True))}
        row["review"] = [x for x in review if x["id"] in still[x["kind"]]]
        row["targets"] = {"substrand": [{"id": s.pk, "name": s.name, "strand": s.topic.name} for s in subs],
                          "strand": [{"id": k, "name": v, "strand": ""}
                                     for k, v in {s.topic_id: s.topic.name for s in subs}.items()]}
    return row


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def learning_areas(request):
    if request.method == "POST":
        d = request.data or {}
        name = (d.get("name") or "").strip()[:100]
        if not name:
            return Response({"error": "Give the learning area a name."}, status=400)
        if Subject.objects.filter(name__iexact=name).exists():
            return Response({"error": f"{name} is already a learning area."}, status=400)
        waiting = {w["slug"]: w for w in _waiting()}
        slug = (d.get("slug") or "").strip()
        if slug and slug not in waiting:
            return Response({"error": "Those designs are not waiting any more. Refresh."}, status=400)
        slug = slug or slugify(name)[:100] or "learning-area"
        base, n = slug, 2
        while Subject.objects.filter(slug=slug).exists():
            slug, n = f"{base}-{n}", n + 1
        Subject.objects.create(name=name, slug=slug, grades=_grades(d.get("grades")))
        if slug in waiting:
            _run(_load_waiting, slug)
    return Response({"results": _rows(), "waiting": _waiting(), "grades": GRADES})


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAdminUser])
def learning_area(request, pk):
    s = Subject.objects.filter(pk=pk).first()
    if not s:
        return Response({"error": "Not found."}, status=404)
    if request.method == "DELETE":
        if Question.objects.filter(topic__subject=s).exists() or not _only_curriculum(s):
            return Response({"error": "It has questions, quizzes or other content. Move or delete those first."},
                            status=409)
        s.delete()
        return Response(status=204)
    d = request.data or {}
    if "name" in d:
        name = (d.get("name") or "").strip()[:100]
        if not name:
            return Response({"error": "The name can't be empty."}, status=400)
        if Subject.objects.filter(name__iexact=name).exclude(pk=s.pk).exists():
            return Response({"error": f"{name} is already a learning area."}, status=400)
        s.name = name
    if "grades" in d:
        s.grades = _grades(d.get("grades"))
    s.save()
    return Response({"results": _rows(), "waiting": _waiting(), "grades": GRADES})


def _only_curriculum(subject):
    """Deleting it would remove nothing but its own strands and sub-strands."""
    from django.db import router
    from django.db.models.deletion import Collector
    c = Collector(using=router.db_for_write(Subject))
    c.collect([subject])
    labels = {m._meta.label for m, objs in c.data.items() if objs}
    fast = [q for q in c.fast_deletes if q.exists()]
    return labels <= {"questions.Subject", "questions.Topic", "questions.Substrand",
                      "questions.DesignUpload"} and not fast


# ── uploading a design ─────────────────────────────────────────────────────
@api_view(["POST"])
@permission_classes([IsAdminUser])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def upload_design(request, pk):
    s = Subject.objects.filter(pk=pk).first()
    if not s:
        return Response({"error": "Not found."}, status=404)
    f = request.FILES.get("file")
    try:
        grade = int(request.data.get("grade"))
    except (TypeError, ValueError):
        grade = None
    if grade not in GRADES:
        return Response({"error": "Pick the grade this design is for."}, status=400)
    if not f or not f.name.lower().endswith(".pdf"):
        return Response({"error": "Upload the design as a PDF."}, status=400)
    if f.size > MAX_PDF_MB * 1024 * 1024:
        return Response({"error": f"The PDF is over {MAX_PDF_MB} MB."}, status=400)
    _unstick()
    if DesignUpload.objects.filter(subject=s, grade=grade, status=DesignUpload.RUNNING).exists():
        return Response({"error": "That design is still being read. Wait for it to finish."}, status=409)
    u = DesignUpload.objects.create(subject=s, grade=grade, filename=f.name[:200], uploaded_by=request.user)
    if grade not in (s.grades or []):
        s.grades = sorted(set(s.grades or []) | {grade})
        s.save(update_fields=["grades"])
    data = f.read()
    _start_reading(u.pk, data)
    u.refresh_from_db()
    return Response(_upload_row(u), status=201)


def _unstick():
    DesignUpload.objects.filter(status=DesignUpload.RUNNING, created_at__lt=timezone.now() - STUCK).update(
        status=DesignUpload.FAILED, finished_at=timezone.now(),
        problems=["Reading was cut short, most likely by a restart. Nothing changed. Upload it again."])


def _start_reading(upload_id, data):
    """A long design takes minutes of work: it is read in its own process, so
    learners never wait behind it."""
    if _sync():
        _parse_and_load(upload_id, data)
        return
    fd, path = tempfile.mkstemp(suffix=".pdf")
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    manage = Path(settings.BASE_DIR) / "manage.py"
    subprocess.Popen([sys.executable, str(manage), "read_design", str(upload_id), path],
                     cwd=str(settings.BASE_DIR), stdin=subprocess.DEVNULL, start_new_session=True)


_WORDS = {"four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
          "nne": 4, "tano": 5, "sita": 6, "saba": 7, "nane": 8, "tisa": 9, "kumi": 10}


def _wrong_grade(data, grade):
    """The grade printed on the cover when it is not the one picked, else None."""
    try:
        import fitz
        with fitz.open(stream=data, filetype="pdf") as doc:
            cover = " ".join(doc[i].get_text() for i in range(min(2, doc.page_count)))
    except Exception:
        return None
    said = set()
    for m in re.finditer(r"\b(?:grades?|gredi)\s*(?:ya\s+)?(\d{1,2}|[a-z]+)\b", cover, re.I):
        w = m.group(1).lower()
        g = int(w) if w.isdigit() else _WORDS.get(w)
        if g in GRADES:
            said.add(g)
    return min(said) if said and grade not in said else None


def _parse_and_load(upload_id, data):
    from .management.commands.ingest_kicd import design_json, parse_file
    u = DesignUpload.objects.select_related("subject").get(pk=upload_id)
    out = io.StringIO()
    try:
        printed = _wrong_grade(data, u.grade)
        if printed:
            u.status = DesignUpload.FAILED
            u.problems = [f"This PDF says Grade {printed}, but you picked Grade {u.grade}. Nothing changed. "
                          "Pick the right grade and upload it again."]
            return
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / f"grade{u.grade}-{u.subject.slug}.pdf"
            src.write_bytes(data)
            use_ai = bool(getattr(settings, "GEMINI_API_KEY", ""))
            p = parse_file(src, use_ai, out)
            doc = design_json(p, u.filename or src.name)
            doc["subject"] = u.subject.slug
            # Where each sub-strand came from: this file, not just this subject.
            label = f"{(u.filename or src.name)[:110]} [{u.pk}]"
            for st in doc["strands"]:
                for sub in st["substrands"]:
                    page = str(sub.get("kicd_source") or "").split("#p")[-1]
                    sub["kicd_source"] = f"{label}#p{page}" if page.isdigit() else f"{label}#p"
            subs = sum(len(st["substrands"]) for st in doc["strands"])
            u.parsed, u.strands, u.substrands = doc, len(doc["strands"]), subs
            u.problems = [f"page {x.get('page')}: {x.get('reason')}" for x in p.unresolved]
            if not subs:
                u.status = DesignUpload.FAILED
                u.problems = (["No strands or sub-strands could be read from this PDF. If it is a "
                               "scanned copy, upload a typed one from kicd.ac.ke."] + u.problems)
            else:
                parsed_dir = Path(tmp) / "parsed"
                parsed_dir.mkdir()
                (parsed_dir / f"{src.stem}.json").write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
                with transaction.atomic():                  # all of it, or nothing
                    before = design_refresh.snapshot(u.subject, u.grade)
                    sources = {r["pk"]: (r["fields"]["kicd_source"] or "").split("#p")[0] for r in before["substrands"]}
                    loaded = []
                    call_command("load_kicd", dir=str(parsed_dir), only_subject=u.subject.slug,
                                 separate_ambiguous=True, loaded=loaded, stdout=out, stderr=out)
                    u.result = {**design_refresh.settle(u.subject, u.grade, loaded, sources),
                                "loaded": loaded, "sources": {str(k): v for k, v in sources.items()}}
                    u.before = before
                    DesignUpload.objects.filter(subject=u.subject, grade=u.grade).exclude(pk=u.pk).update(before=None)
                u.strands = Topic.objects.filter(substrands__in=loaded).distinct().count()
                u.substrands = len(set(loaded))
                u.status = DesignUpload.DONE
    except Exception as e:
        log.exception("design upload %s failed", upload_id)
        u.status = DesignUpload.FAILED
        u.result, u.before = {}, None
        u.problems = [f"Could not read this PDF, so nothing changed: {type(e).__name__}: {str(e)[:200]}"] + (u.problems or [])
    finally:
        u.log = out.getvalue()[-20000:]
        u.finished_at = timezone.now()
        u.save()


def _uploads():
    return (DesignUpload.objects.select_related("subject").defer("parsed", "log", "before")
            .annotate(has_before=Case(When(before__isnull=True, then=Value(False)), default=Value(True),
                                      output_field=BooleanField())))


@api_view(["GET"])
@permission_classes([IsAdminUser])
def uploads(request):
    _unstick()
    return Response({"results": [_upload_row(u) for u in _uploads()[:40]]})


@api_view(["POST"])
@permission_classes([IsAdminUser])
def decide(request, pk):
    """What to do with what the old design left behind. No question is ever
    deleted: it moves, or it stays where it is."""
    u = DesignUpload.objects.select_related("subject").filter(pk=pk, status=DesignUpload.DONE).first()
    if not u:
        return Response({"error": "That upload can't be changed any more. Refresh the page."}, status=404)
    action, res = request.data.get("action"), u.result or {}
    review = res.get("review", [])
    item = next((x for x in review if x["id"] == request.data.get("id") and x["kind"] == request.data.get("kind")), None)
    with transaction.atomic():
        if action == "undo":
            if not u.before:
                return Response({"error": "Only the latest upload for a grade can be undone."}, status=409)
            design_refresh.undo(u.subject, u.grade, u.before)
            u.status, u.result, u.before = DesignUpload.UNDONE, {}, None
            u.save()
        elif action == "move" and item:
            model, move = ((Substrand, design_refresh.move_substrand) if item["kind"] == "substrand"
                           else (Topic, design_refresh.move_topic))
            allowed = ({"topic__subject": u.subject, "topic__grade": u.grade} if model is Substrand
                       else {"subject": u.subject, "grade": u.grade})
            old = model.objects.filter(pk=item["id"], **allowed).first()
            new = model.objects.filter(pk=request.data.get("to") or 0, **allowed).exclude(pk=item["id"]).first()
            if not old or not new:
                return Response({"error": "Pick where it should go."}, status=400)
            old_topic = old.topic if model is Substrand else None
            move(old, new)
            res["review"] = [x for x in review if x is not item]
            res.setdefault("moved", []).append({"name": item["name"], "to": new.name, "questions": item["questions"]})
            if old_topic and not design_refresh._filed(Topic, old_topic.pk):
                old_topic.delete()
            u.result = res
            u.save(update_fields=["result"])
        elif action == "keep" and item:
            res["review"] = [x for x in review if x is not item]
            u.result = res
            u.save(update_fields=["result"])
        elif action == "remove_empty":
            left = []
            for x in review:
                model = Substrand if x["kind"] == "substrand" else Topic
                if design_refresh._filed(model, x["id"]):
                    left.append(x)
                else:
                    model.objects.filter(pk=x["id"]).delete()
                    res.setdefault("removed", []).append(x["name"])
            res["review"] = left
            u.result = res
            u.save(update_fields=["result"])
        elif action == "replace":
            # "Those were an older edition of this design": settle them too.
            more = design_refresh.settle(u.subject, u.grade, res.get("loaded", []),
                                         {int(k): v for k, v in res.get("sources", {}).items()},
                                         replace=set(res.get("other", {})))
            for k in ("moved", "removed"):
                more[k] = res.get(k, []) + more[k]
            u.result = {**res, **more}
            u.save(update_fields=["result"])
        else:
            return Response({"error": "That is already done. Refresh the page."}, status=400)
    return Response(_upload_row(u))
