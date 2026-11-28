"""Admin: upload sample papers so the paper generator learns how real Kenyan
papers are SET. Rules only - no AI and no API spend (questions/paper_style.py).

    GET  /api/admin/papers/meta/                       grades, learning areas per grade, OCR status
    GET  /api/admin/papers/                            papers + coverage (grade x learning area)
    POST /api/admin/papers/                            multipart: files, grade, subject, source_kind
    GET  /api/admin/papers/<id>/                       one paper with its full profile
    PATCH /api/admin/papers/<id>/                      {source_kind: knec|own|auto} - re-learns
    POST /api/admin/papers/<id>/retire/                {retired: true|false}
    POST /api/admin/papers/<id>/relearn/               read it again
    GET  /api/admin/papers/candidates/?status=pending  review queue of own-paper questions
    GET  /api/admin/papers/substrands/?grade=&subject= sub-strands to file a candidate under
    POST /api/admin/papers/candidates/<id>/approve/    {substrand_id, question_text?, correct_answer?, marks?}
    POST /api/admin/papers/candidates/<id>/reject/
"""
from __future__ import annotations

from pathlib import Path

from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from questions import paper_style
from questions.models import PaperCandidate, PaperExemplar, Question, Subject, Substrand
from questions.permissions import IsAdminUser

MAX_FILE_MB = 30
MAX_FILES = 40
GRADES = list(range(1, 13))


def _row(e: PaperExemplar) -> dict:
    p = e.profile or {}
    meta = p.get("_meta") or {}
    d = p.get("diagrams") or {}
    return {
        "id": e.id, "title": e.title, "file_name": e.original_name or e.title,
        "grade": e.grade, "subject": {"id": e.subject_id, "name": e.subject.name} if e.subject_id else None,
        "subject_name": e.subject_name, "source_kind": e.source_kind, "kind_override": e.kind_override,
        "status": e.status, "status_label": e.get_status_display(), "error": e.error,
        "retired": e.retired, "origin": e.origin, "has_file": bool(e.file),
        "pages": meta.get("pages"), "publisher": meta.get("publisher", ""),
        "items": p.get("item_count"), "total_marks": p.get("total_marks"), "time": p.get("time_allowed"),
        "sections": [{"name": s.get("name"), "count": s.get("count"), "type": s.get("item_type")}
                     for s in p.get("sections") or []],
        "item_types": {k: v for k, v in (p.get("item_types") or {}).items() if v},
        "diagrams": {"items": d.get("items", 0), "embedded": d.get("embedded", 0)},
        "pending": getattr(e, "n_pending", None),
        "created_at": e.created_at, "updated_at": e.updated_at,
    }


def _subjects_by_grade() -> dict:
    out: dict[int, list] = {}
    rows = (Subject.objects.filter(topics__grade__isnull=False)
            .values("id", "name", "topics__grade").distinct().order_by("name"))
    for r in rows:
        out.setdefault(r["topics__grade"], [])
        if not any(s["id"] == r["id"] for s in out[r["topics__grade"]]):
            out[r["topics__grade"]].append({"id": r["id"], "name": r["name"]})
    return out


@api_view(["GET"])
@permission_classes([IsAdminUser])
def meta(request):
    by_grade = _subjects_by_grade()
    return Response({
        "grades": sorted(by_grade) or GRADES,
        "subjects_by_grade": {str(g): v for g, v in by_grade.items()},
        "ocr_available": paper_style.tesseract_available(),
        "accept": sorted(paper_style.SUFFIXES),
        "max_file_mb": MAX_FILE_MB,
        "statuses": dict(PaperExemplar.STATUS_CHOICES),
    })


def _coverage():
    rows = (PaperExemplar.objects.filter(retired=False)
            .values("grade", "subject_id", "subject__name")
            .annotate(learned=Count("id", filter=Q(status=PaperExemplar.LEARNED)),
                      knec=Count("id", filter=Q(status=PaperExemplar.LEARNED, source_kind="knec")),
                      total=Count("id"))
            .order_by("grade", "subject__name"))
    return [{"grade": r["grade"], "subject_id": r["subject_id"],
             "subject": r["subject__name"] or "Unmapped", "learned": r["learned"],
             "knec": r["knec"], "total": r["total"]} for r in rows]


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
@parser_classes([MultiPartParser, FormParser, JSONParser])
def papers(request):
    if request.method == "POST":
        return _upload(request)
    revived = paper_style.revive_stale()
    qs = (PaperExemplar.objects.select_related("subject")
          .annotate(n_pending=Count("candidates", filter=Q(candidates__status=PaperCandidate.PENDING)))
          .order_by("-updated_at"))
    for k in ("grade", "subject", "status"):
        v = request.query_params.get(k)
        if v:
            qs = qs.filter(**{"subject_id" if k == "subject" else k: v})
    if request.query_params.get("retired") != "1":
        qs = qs.filter(retired=False)
    return Response({"results": [_row(e) for e in qs[:300]], "coverage": _coverage(),
                     "revived": revived, "ocr_available": paper_style.tesseract_available()})


def _upload(request):
    files = request.FILES.getlist("files") or request.FILES.getlist("file")
    if not files:
        return Response({"error": "Choose at least one file."}, status=400)
    if len(files) > MAX_FILES:
        return Response({"error": f"Upload at most {MAX_FILES} files at a time."}, status=400)
    try:
        grade = int(request.data.get("grade"))
    except (TypeError, ValueError):
        return Response({"error": "Choose a grade."}, status=400)
    subject = None
    sid = request.data.get("subject")
    if sid:
        subject = Subject.objects.filter(pk=sid).first()
    elif request.data.get("learning_area"):
        subject = paper_style.match_subject(grade, request.data["learning_area"])
    if subject is None:
        return Response({"error": "Choose a learning area."}, status=400)
    kind = (request.data.get("source_kind") or "auto").lower()
    if kind not in ("auto", "knec", "own"):
        return Response({"error": "source_kind must be auto, knec or own."}, status=400)

    out = []
    for f in files:
        name = Path(f.name).name
        suffix = Path(name).suffix.lower()
        if suffix not in paper_style.SUFFIXES:
            out.append({"file_name": name, "outcome": "rejected",
                        "error": "Only PDF, Word (.docx) or image files."})
            continue
        if f.size > MAX_FILE_MB * 1024 * 1024:
            out.append({"file_name": name, "outcome": "rejected", "error": f"Larger than {MAX_FILE_MB} MB."})
            continue
        data = f.read()
        h = paper_style.hash_bytes(data)
        dup = PaperExemplar.objects.filter(file_hash=h).first()
        if dup:
            out.append({"file_name": name, "outcome": "duplicate", "id": dup.id,
                        "error": f"Already uploaded ({dup.get_status_display()})."})
            continue
        ex = PaperExemplar(file_hash=h, grade=grade, subject=subject, subject_name=subject.name[:120],
                           source_kind=kind if kind != "auto" else PaperExemplar.OWN,
                           kind_override=kind != "auto", title=Path(name).stem[:255],
                           original_name=name[:255], origin="upload", status=PaperExemplar.QUEUED,
                           uploaded_by=request.user)
        ex.file.save(f"{h[:16]}{suffix}", ContentFile(data), save=False)
        ex.save()
        transaction.on_commit(lambda pk=ex.pk: paper_style.start_processing(pk))
        out.append({"file_name": name, "outcome": "queued", "id": ex.id})
    return Response({"results": out}, status=201 if any(r["outcome"] == "queued" for r in out) else 200)


def _get(pk):
    return PaperExemplar.objects.select_related("subject").filter(pk=pk).first()


@api_view(["GET", "PATCH"])
@permission_classes([IsAdminUser])
@parser_classes([JSONParser, FormParser, MultiPartParser])
def paper_detail(request, pk):
    ex = _get(pk)
    if ex is None:
        return Response({"error": "Not found."}, status=404)
    if request.method == "PATCH":
        kind = (request.data.get("source_kind") or "").lower()
        if kind not in ("auto", "knec", "own"):
            return Response({"error": "source_kind must be auto, knec or own."}, status=400)
        ex.kind_override = kind != "auto"
        if kind != "auto":
            ex.source_kind = kind
        if kind == "knec":                   # KNEC papers never feed the review queue
            ex.candidates.filter(status=PaperCandidate.PENDING).delete()
        ex.save()
        if ex.file:
            _requeue(ex)
    row = _row(ex)
    row["profile"] = ex.profile
    row["sample_items"] = ex.sample_items
    return Response(row)


def _requeue(ex):
    ex.status, ex.error = PaperExemplar.QUEUED, ""
    ex.save(update_fields=["status", "error", "updated_at"])
    transaction.on_commit(lambda pk=ex.pk: paper_style.start_processing(pk))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def retire(request, pk):
    ex = _get(pk)
    if ex is None:
        return Response({"error": "Not found."}, status=404)
    ex.retired = bool(request.data.get("retired", True))
    ex.save(update_fields=["retired", "updated_at"])
    return Response(_row(ex))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def relearn(request, pk):
    ex = _get(pk)
    if ex is None:
        return Response({"error": "Not found."}, status=404)
    if not ex.file:
        return Response({"error": "This paper came from the server folder; re-run the ingest command."},
                        status=400)
    if ex.status in (PaperExemplar.QUEUED, PaperExemplar.READING):
        return Response({"error": "It is already being read."}, status=409)
    _requeue(ex)
    return Response(_row(ex))


# ── review queue ────────────────────────────────────────────────────────────

def _sub(s):
    if not s:
        return None
    return {"id": s.id, "name": s.name, "strand": s.topic.name, "grade": s.topic.grade}


def _cand(c: PaperCandidate) -> dict:
    e = c.exemplar
    return {"id": c.id, "number": c.number, "qtype": c.qtype, "question_text": c.question_text,
            "marks": c.marks, "options": c.data.get("options") or {},
            "correct_answer": c.data.get("correct_answer", ""), "scheme": c.data.get("scheme", ""),
            "needs_figure": bool(c.data.get("needs_figure")), "tags": c.data.get("tags") or [],
            "substrand": _sub(c.substrand), "match_score": c.match_score, "status": c.status,
            "question_id": c.question_id,
            "paper": {"id": e.id, "title": e.title, "file_name": e.original_name, "grade": e.grade,
                      "subject_id": e.subject_id, "subject": e.subject.name if e.subject_id else None}}


@api_view(["GET"])
@permission_classes([IsAdminUser])
def candidates(request):
    status = request.query_params.get("status") or PaperCandidate.PENDING
    qs = (PaperCandidate.objects.select_related("exemplar__subject", "substrand__topic")
          .filter(status=status, exemplar__retired=False).order_by("exemplar_id", "number"))
    if request.query_params.get("paper"):
        qs = qs.filter(exemplar_id=request.query_params["paper"])
    total = qs.count()
    return Response({"count": total, "results": [_cand(c) for c in qs[:200]]})


@api_view(["GET"])
@permission_classes([IsAdminUser])
def substrands(request):
    qs = Substrand.objects.select_related("topic").order_by("topic__order", "topic__name", "order", "name")
    g, s = request.query_params.get("grade"), request.query_params.get("subject")
    if not (g and s):
        return Response({"results": []})
    qs = qs.filter(topic__grade=g, topic__subject_id=s)
    return Response({"results": [_sub(x) for x in qs[:500]]})


@api_view(["POST"])
@permission_classes([IsAdminUser])
def candidate_approve(request, pk):
    c = PaperCandidate.objects.select_related("exemplar").filter(pk=pk).first()
    if c is None:
        return Response({"error": "Not found."}, status=404)
    if c.status != PaperCandidate.PENDING:
        return Response({"error": "Already reviewed."}, status=409)
    sid = request.data.get("substrand_id") or c.substrand_id
    sub = Substrand.objects.select_related("topic").filter(pk=sid).first() if sid else None
    if sub is None:
        return Response({"error": "Choose the sub-strand this question assesses."}, status=400)
    text = str(request.data.get("question_text") or c.question_text).strip()
    if not text:
        return Response({"error": "The question text is empty."}, status=400)
    try:
        marks = max(1, int(request.data.get("marks") or c.marks or 1))
    except (TypeError, ValueError):
        marks = c.marks or 1
    answer = str(request.data.get("correct_answer") if request.data.get("correct_answer") is not None
                 else (c.data.get("correct_answer") if c.qtype == "mcq" else c.data.get("scheme")) or "").strip()
    from questions.management.commands.tag_questions_kicd import classify
    verb, bloom = classify(text, c.qtype)
    q = Question(topic=sub.topic, substrand=sub, question_text=text, max_marks=marks,
                 command_verb=verb, bloom_level=bloom, created_by=request.user)
    if c.qtype == "mcq":
        opts = c.data.get("options") or {}
        key = answer.upper()[:1]
        if key not in "ABCD" or not key or not opts.get(key):
            return Response({"error": "Give the correct option letter (A-D) for this MCQ."}, status=400)
        q.question_type, q.correct_answer, q.max_marks = "mcq", key, 1
        q.option_a, q.option_b = opts.get("A", "")[:500], opts.get("B", "")[:500]
        q.option_c, q.option_d = opts.get("C", "")[:500], opts.get("D", "")[:500]
    else:
        q.question_type, q.correct_answer = "structured", answer
    with transaction.atomic():
        q.save()
        c.status, c.question, c.substrand = PaperCandidate.APPROVED, q, sub
        c.reviewed_by, c.reviewed_at = request.user, timezone.now()
        c.save()
    return Response(_cand(c))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def candidate_reject(request, pk):
    c = PaperCandidate.objects.select_related("exemplar__subject", "substrand__topic").filter(pk=pk).first()
    if c is None:
        return Response({"error": "Not found."}, status=404)
    if c.status != PaperCandidate.PENDING:
        return Response({"error": "Already reviewed."}, status=409)
    c.status, c.reviewed_by, c.reviewed_at = PaperCandidate.REJECTED, request.user, timezone.now()
    c.save(update_fields=["status", "reviewed_by", "reviewed_at"])
    return Response(_cand(c))
