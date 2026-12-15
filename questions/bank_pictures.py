"""The question bank's own pictures, for the tutor and the assessment generator.

Nothing is drawn by a model. The writer is shown the pictures the bank has for
this grade and learning area - each with the question it came from and that
question's answer, which says what the picture and its letters show - and may
use one by its tag (P956). Only a tag that was on the list is ever accepted.
"""
from __future__ import annotations

import re

from django.utils.html import strip_tags

from questions.models import Question

TAG = re.compile(r"\bP?\s*(\d+)\b", re.I)
LIMIT = 24


def url_for(question_id) -> str:
    """A steady address (questions/diagram_views.py sends it on to the file)."""
    return f"/api/diagrams/bank-{question_id}.png"


def _with_picture():
    return Question.objects.exclude(question_image="").exclude(question_image__isnull=True)


def pictures(topic, substrands=None, limit=LIMIT) -> list[Question]:
    """The sub-strands' own pictures first, then the rest of the strand."""
    ids = {s.pk for s in (substrands or []) if s}
    found = list(_with_picture().filter(topic=topic).prefetch_related("parts").order_by("-pk")[:200])
    found.sort(key=lambda q: q.substrand_id not in ids)
    return found[:limit]


def pictures_in(subject, grade, limit=60) -> list[Question]:
    """Every picture of a learning area at one grade (editing a whole paper)."""
    return list(_with_picture().filter(topic__subject=subject, topic__grade=grade)
                .prefetch_related("parts").order_by("-pk")[:limit])


def _plain(text, n):
    return " ".join(strip_tags(str(text or "")).split())[:n]


def _answer(q) -> str:
    parts = [f"{_plain(p.question_text, 70)} = {_plain(p.correct_answer, 90)}" for p in q.parts.all()]
    if parts:
        return "; ".join(parts)[:360]
    key = _plain(q.correct_answer, 160)
    if re.fullmatch(r"[A-D]", key):
        key = _plain(getattr(q, f"option_{key.lower()}", ""), 120) or key
    more = _plain(q.explanation, 200)
    return " ".join(x for x in (key, more) if x)[:320]


def listing(found) -> str:
    """One line a picture, for a prompt."""
    return "\n".join(f"P{q.pk}: used with \"{_plain(q.question_text, 230)}\" Answer: {_answer(q)}" for q in found)


def pick(tag, found) -> dict | None:
    """{"url"} for a tag the writer gave, if that picture was really offered."""
    m = TAG.search(str(tag or ""))
    if not m or int(m.group(1)) not in {q.pk for q in found}:
        return None
    return {"url": url_for(int(m.group(1)))}


def attach(questions, found) -> None:
    """Turn {"picture": "P956"} on a paper's questions into the picture. A
    question that asks for one the bank does not have keeps its description."""
    for q in questions:
        d = q.get("diagram") if isinstance(q, dict) else None
        if not isinstance(d, dict) or d.get("url"):
            continue
        alt = str(d.get("alt") or d.get("subject") or "").strip()
        got = pick(d.get("picture"), found)
        if got:
            q["diagram"] = {**got, "alt": alt or "Figure for this question"}
        elif alt:
            q["diagram"] = {"url": "", "alt": alt}
        else:
            q.pop("diagram")
