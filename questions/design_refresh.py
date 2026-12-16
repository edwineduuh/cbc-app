"""A new KICD design replaces the old one for its learning area and grade.

load_kicd writes the new strands and sub-strands. This module then deals with
what the old design left behind, without ever deleting a question:

  - an old sub-strand that clearly is a new one under another spelling
    ("Work 3 lessons" / "Work"): everything filed under it moves to the new one
  - one that is not in the new design and has nothing filed under it: removed
  - one that is not in the new design but has questions: listed for the admin
  - sub-strands from a DIFFERENT design of the same learning area (Lugha and
    Fasihi are both Kiswahili): left alone
  - a design that was only partly read removes nothing

A snapshot taken before the load makes every upload undoable.
"""
import json
import re
from collections import defaultdict
from difflib import SequenceMatcher

from django.apps import apps
from django.core import serializers
from django.db import transaction
from django.utils.text import slugify

from .models import Question, Substrand, Topic

CLEAR = 0.90          # names at least this alike are the same sub-strand
SAME_DESIGN = 0.30    # an old design sharing fewer names than this is another design
ENOUGH = 0.60         # reading fewer sub-strands than this share of the old ones: something went wrong

_LESSONS = re.compile(r"\s*[\(\[-]?\s*(?:\b\d+\s*(?:lessons?|periods?|vipindi|masomo)\b(?:\s*lessons?\b)*"
                      r"|\b(?:vipindi|masomo)\s*\d+\b)\s*[\)\]]?", re.I)


def clean_name(name):
    """(heading, lessons): "Work 3 lessons" -> ("Work", "3 lessons")."""
    name = re.sub(r"\s+", " ", str(name or "")).strip()
    m = _LESSONS.search(name)
    if not m:
        return name, ""
    rest = re.sub(r"\s+", " ", _LESSONS.sub(" ", name)).strip(" -:,.")
    return (rest, re.sub(r"[()\[\]]", "", m.group(0)).strip(" -")) if len(rest) > 2 else (name, "")


def key(name):
    """Same key, same sub-strand: case, punctuation and lesson counts don't matter."""
    text = clean_name(name)[0].lower().replace("&", " and ").replace("’", "'")
    return " ".join(re.sub(r"[\W_]+", " ", text).split())


def _alike(a, b):
    ka, kb = key(a), key(b)
    if ka == kb:
        return 1.0
    if re.findall(r"\d+", ka) != re.findall(r"\d+", kb):
        return 0.0                         # "Fractions 1" is not "Fractions 2"
    return SequenceMatcher(None, ka, kb).ratio()


# ── everything that points at a strand or sub-strand ──────────────────────
def _links(target):
    return [(m, f) for m in apps.get_models() for f in m._meta.concrete_fields
            if f.related_model is target and (f.many_to_one or f.one_to_one)]


def _filed(target, pk, skip=()):
    """{model name: how many rows} filed under this strand / sub-strand."""
    out = {}
    for m, f in _links(target):
        if m in skip:
            continue
        n = m._base_manager.filter(**{f.attname: pk}).count()
        if n:
            out[m.__name__] = out.get(m.__name__, 0) + n
    return out


def move_substrand(old, new):
    """Everything filed under `old` goes under `new`, strand included."""
    for m, f in _links(Substrand):
        rows = m._base_manager.filter(**{f.attname: old.pk})
        change = {f.attname: new.pk}
        for g in m._meta.concrete_fields:
            if g.related_model is Topic:
                change[g.attname] = new.topic_id
        rows.update(**change)
    old.delete()


def move_topic(old, new):
    for m, f in _links(Topic):
        if m is not Substrand:
            m._base_manager.filter(**{f.attname: old.pk}).update(**{f.attname: new.pk})
    if not _filed(Topic, old.pk):
        old.delete()


# ── snapshot and undo ─────────────────────────────────────────────────────
def snapshot(subject, grade):
    topics = Topic.objects.filter(subject=subject, grade=grade)
    subs = Substrand.objects.filter(topic__in=topics)
    links = []
    for target, ids in ((Topic, list(topics.values_list("pk", flat=True))),
                        (Substrand, list(subs.values_list("pk", flat=True)))):
        for m, f in _links(target):
            if m is Substrand:
                continue
            for pk, to in m._base_manager.filter(**{f"{f.attname}__in": ids}).values_list("pk", f.attname):
                links.append([m._meta.label, f.name, pk, to])
    return {"topics": json.loads(serializers.serialize("json", topics)),
            "substrands": json.loads(serializers.serialize("json", subs)), "links": links}


@transaction.atomic
def undo(subject, grade, before):
    """Put the strands, sub-strands and what was filed under them back.
    Anything added since stays: a new strand with work under it is kept."""
    old_t = {r["pk"] for r in before["topics"]}
    old_s = {r["pk"] for r in before["substrands"]}
    # Out of the way first: names and slugs are unique.
    for t in Topic.objects.filter(subject=subject, grade=grade):
        Topic.objects.filter(pk=t.pk).update(slug=f"{t.slug[:100]}-u{t.pk}")
    for s in Substrand.objects.filter(topic__subject=subject, topic__grade=grade):
        Substrand.objects.filter(pk=s.pk).update(name=f"{s.name[:135]} (u{s.pk})")
    for rows in (before["topics"], before["substrands"]):
        for obj in serializers.deserialize("json", json.dumps(rows)):
            obj.save()
    for label, field, pk, to in before["links"]:
        apps.get_model(label)._base_manager.filter(pk=pk).update(**{f"{field}_id": to})
    for s in Substrand.objects.filter(topic__subject=subject, topic__grade=grade).exclude(pk__in=old_s):
        if _filed(Substrand, s.pk):
            Substrand.objects.filter(pk=s.pk).update(name=_free_name(s, re.sub(r" \(u\d+\)$", "", s.name)))
        else:
            s.delete()
    for t in Topic.objects.filter(subject=subject, grade=grade).exclude(pk__in=old_t):
        if not _filed(Topic, t.pk):
            t.delete()


def _free_name(s, name):
    n, out = 2, name[:150]
    while Substrand.objects.filter(topic_id=s.topic_id, name=out).exclude(pk=s.pk).exists():
        out, n = f"{name[:140]} ({n})", n + 1
    return out


# ── after a design is loaded ──────────────────────────────────────────────
def _source(s):
    return (s.kicd_source or "").split("#p")[0]


def _match(old, new_subs):
    """The one new sub-strand this old one clearly is, else None."""
    scored = sorted(((_alike(old.name, n.name), n.topic_id == old.topic_id, n.pk, n) for n in new_subs), reverse=True)
    good = [x for x in scored if x[0] >= CLEAR]
    if not good:
        return None
    top = [x for x in good if x[0] == good[0][0] and x[1] == good[0][1]]
    return top[0][3] if len(top) == 1 else None


def _guess(old, new_subs):
    best = max(((_alike(old.name, n.name) + (0.1 if n.topic_id == old.topic_id else 0), -n.pk) for n in new_subs),
               default=None)
    return -best[1] if best and best[0] >= 0.5 else None


@transaction.atomic
def settle(subject, grade, loaded, old_sources, partly_read=False, replace=()):
    """Deal with what the old design left. `loaded`: ids of the sub-strands the
    new design has; `old_sources`: {id: design it came from} before the load."""
    loaded = set(loaded)
    subs = list(Substrand.objects.filter(topic__subject=subject, topic__grade=grade).select_related("topic"))
    new = [s for s in subs if s.pk in loaded]
    old = [s for s in subs if s.pk not in loaded]
    out = {"moved": [], "removed": [], "review": [], "other": {}, "partly": False}

    # Which old designs is this one a new edition of?
    groups = defaultdict(lambda: [0, 0])                  # design -> [sub-strands, found in the new one]
    matches = {s.pk: _match(s, new) for s in old}
    for s in old:
        groups[_source(s)][0] += 1
        groups[_source(s)][1] += bool(matches[s.pk])
    for pk, src in old_sources.items():
        if pk in loaded:
            groups[src][0] += 1
            groups[src][1] += 1
    others = {g for g, (n, hit) in groups.items() if g and g not in replace and n >= 3 and hit < SAME_DESIGN * n}
    biggest = max((n for g, (n, _) in groups.items() if g and g not in others), default=0)
    partly = partly_read or len(new) < ENOUGH * biggest
    out["partly"] = partly

    for s in old:
        src, to = _source(s), matches[s.pk]
        if src in others:
            out["other"][src] = out["other"].get(src, 0) + 1
            continue
        if to:
            n = Question.objects.filter(substrand=s).count()
            out["moved"].append({"name": s.name, "to": to.name, "questions": n})
            move_substrand(s, to)
            continue
        filed = _filed(Substrand, s.pk)
        if not filed and not partly and not (others and not src):
            out["removed"].append(s.name)
            s.delete()
        else:
            out["review"].append({"kind": "substrand", "id": s.pk, "name": s.name, "strand": s.topic.name,
                                  "questions": filed.get("Question", 0), "filed": sum(filed.values()),
                                  "guess": _guess(s, new)})
    _empty_strands(subject, grade, {s.topic_id for s in new}, out, keep=bool(others))
    return out


def _empty_strands(subject, grade, new_topics, out, keep=False):
    """Old strands with nothing left in them go; ones holding quizzes or
    questions are listed."""
    targets = list(Topic.objects.filter(pk__in=new_topics))
    for t in Topic.objects.filter(subject=subject, grade=grade).exclude(pk__in=new_topics):
        if t.substrands.exists():
            continue
        filed = _filed(Topic, t.pk)
        if not filed:
            if not out["partly"] and not keep:
                out["removed"].append(t.name)
                t.delete()
            continue
        same = [n for n in targets if _alike(t.name, n.name) >= CLEAR]
        if len(same) == 1:
            out["moved"].append({"name": t.name, "to": same[0].name, "questions": filed.get("Question", 0)})
            move_topic(t, same[0])
        else:
            best = max(targets, key=lambda n: _alike(t.name, n.name), default=None)
            out["review"].append({"kind": "strand", "id": t.pk, "name": t.name, "strand": "",
                                  "questions": filed.get("Question", 0), "filed": sum(filed.values()),
                                  "guess": best.pk if best and _alike(t.name, best.name) >= 0.5 else None})


# ── doubles already there ─────────────────────────────────────────────────
@transaction.atomic
def tidy(subject, grade):
    """One row per sub-strand inside each strand, with its plain name."""
    done = []
    for t in Topic.objects.filter(subject=subject, grade=grade):
        same = defaultdict(list)
        for s in t.substrands.all():
            same[key(s.name)].append(s)
        for rows in same.values():
            rows.sort(key=lambda s: (-len(s.learning_outcomes or []), s.pk))
            keep = rows[0]
            for s in rows[1:]:
                done.append(f"{s.name} -> {keep.name}")
                move_substrand(s, keep)
            name, lessons = clean_name(keep.name)
            if name != keep.name:
                done.append(f"{keep.name} = {name}")
                keep.name, keep.slug = name[:150], slugify(name)[:150]
                keep.suggested_duration = keep.suggested_duration or lessons
                keep.save(update_fields=["name", "slug", "suggested_duration"])
    return done
