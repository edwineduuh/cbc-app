"""
Fold duplicate learning areas back onto the KICD ones. No AI, no guessing.

    python manage.py merge_learning_areas                 # dry run: exact plan
    python manage.py merge_learning_areas --apply         # do it (one transaction)
    python manage.py merge_learning_areas --assign 355=core --assign 354=core

KICD TRUTH (owner-confirmed)
  * Grades 4-9 have 'Agriculture & Nutrition'; there is no separate
    'Agriculture' there. Every grade 4-9 'Agriculture' topic is merged into the
    same-named A&N topic of that grade (or moved under A&N when there is none),
    and grade 4-9 rows that point at the Agriculture subject directly
    (quizzes, passages, classrooms, ...) are repointed to A&N.
    Senior 'Agriculture' (grades 10-12) is a real subject and is left alone.
  * Senior School (grades 10-12) has 'Core Mathematics' and 'Essential
    Mathematics'; plain 'Mathematics' is wrong there. Each senior topic under
    'Mathematics' is mapped only when the evidence names exactly one of the
    two; everything else is listed as AMBIGUOUS and left untouched until the
    owner decides with --assign TOPIC_ID=core|essential.

EVIDENCE for a senior 'Mathematics' topic
  1. a Core/Essential topic of the same grade with the same normalised name
     or slug (or the same non-blank kicd_code, if only one subject has it);
  2. a Core/Essential KICD design in kicd_parsed/ (gradeN-core-mathematics.json
     / gradeN-essential-mathematics.json) listing the strand;
  3. the topic's own KICD provenance: sub-strands parsed from a design whose
     file name says core/essential.
  One KICD design is one learning area, so topics parsed from the same design
  file must all land in the same subject; if any of them is unclear, the whole
  design group is ambiguous (a name like 'Numbers and Algebra' appears in both
  designs and proves nothing on its own).

WHAT A MERGE DOES
  Every foreign key to the duplicate Topic (found via Django _meta, so new
  models are covered automatically) is repointed to the keeper. Sub-strands
  with the same normalised name are merged the same way (their FKs repointed,
  blank KICD fields filled from the duplicate). Only the emptied duplicate
  topics/sub-strands are deleted. Subjects are never deleted.

The dry run executes the whole plan inside a transaction and rolls it back, so
its counts are exact, not estimates.
"""
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from django.apps import apps
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from questions.models import Attempt, Question, Quiz, Subject, Substrand, Topic

JUNIOR_GRADES = range(4, 10)
SENIOR_GRADES = (10, 11, 12)

AGRI = "Agriculture"
AGRI_NUT = "Agriculture & Nutrition"
PLAIN_MATH = "Mathematics"
CORE = "Core Mathematics"
ESSENTIAL = "Essential Mathematics"
MATH_KEYS = {"core": CORE, "essential": ESSENTIAL}

STOP = {"and", "of", "the", "a", "an", "in", "on", "for", "to"}

# Blank keeper fields that are filled from the duplicate on a merge.
TOPIC_FILL = ("description", "kicd_code", "assessment_rubric",
              "cached_ai_lesson", "cached_flashcards")
SUBSTRAND_FILL = ("kicd_code", "rationale", "general_outcomes",
                  "learning_outcomes", "learning_experiences",
                  "inquiry_questions", "core_competencies", "values",
                  "pertinent_issues", "links_to_other_areas",
                  "suggested_duration", "resources", "kicd_source",
                  "cached_ai_lesson", "cached_flashcards")


def _singular(w):
    if len(w) <= 3:
        return w
    if w.endswith("ies"):
        return w[:-3] + "y"
    if w.endswith(("sses", "ches", "shes", "xes")):
        return w[:-2]
    if w.endswith("s") and not w.endswith(("ss", "us", "is")):
        return w[:-1]
    return w


def norm(name):
    """'Food and Production Processes' == 'Food Production Process';
    'Hygiene Practises' == 'Hygiene Practices'."""
    s = (name or "").lower().replace("&", " and ")
    s = s.replace("practis", "practic")
    words = re.findall(r"[a-z0-9]+", s)
    return " ".join(_singular(w) for w in words if w not in STOP)


def _blank(v):
    return v is None or v == "" or v == [] or v == {}


def _design_stem(kicd_source):
    """'grade10-mathematics.pdf p.12' -> 'grade10-mathematics'."""
    m = re.match(r"\s*(grade\d+-[a-z0-9-]+)", (kicd_source or "").lower())
    return m.group(1) if m else ""


def _relations(target):
    """(model, field) for every concrete FK / one-to-one pointing at target.
    Models whose table is not migrated yet hold no rows and are skipped."""
    tables = set(connection.introspection.table_names())
    out = []
    for model in apps.get_models():
        if model._meta.db_table not in tables:
            continue
        for f in model._meta.get_fields():
            if (getattr(f, "related_model", None) is target and f.concrete
                    and (f.many_to_one or f.one_to_one)):
                out.append((model, f))
    return out


def _refs(target, pk):
    """Rows (in any migrated table) still pointing at target#pk."""
    return sum(model._base_manager.filter(**{f.attname: pk}).count()
               for model, f in _relations(target))


def _raw_delete(model, pk):
    """Delete a row already proven unreferenced (see _refs). Bypasses the
    cascade collector, which would also query models whose tables are not
    migrated yet."""
    qs = model._base_manager.filter(pk=pk)
    qs._raw_delete(qs.db)


def _unique_sets(model, field_name):
    sets = [tuple(u) for u in model._meta.unique_together]
    sets += [tuple(c.fields) for c in model._meta.constraints
             if getattr(c, "fields", None) and getattr(c, "condition", None) is None]
    for f in model._meta.fields:
        if f.unique and not f.primary_key:
            sets.append((f.name,))
    return [s for s in sets if field_name in s]


class Plan:
    def __init__(self):
        self.lines = defaultdict(list)       # section -> lines
        self.counts = Counter()
        self.rows = Counter()                # "app.Model.field" -> rows repointed
        self.quizzes = set()
        self.questions_repointed = set()
        self.ambiguous = []
        self.conflicts = []

    def say(self, section, text):
        self.lines[section].append(text)


class Command(BaseCommand):
    help = "Merge duplicate learning areas onto the KICD ones (dry run by default)."

    def add_arguments(self, parser):
        g = parser.add_mutually_exclusive_group()
        g.add_argument("--dry-run", action="store_true", default=True,
                       help="Print the exact plan and change nothing (default).")
        g.add_argument("--apply", action="store_true",
                       help="Run the plan in one transaction.")
        parser.add_argument("--assign", action="append", default=[],
                            metavar="TOPIC_ID=core|essential",
                            help="Owner decision for an ambiguous senior Mathematics topic.")
        parser.add_argument("--kicd-dir", default=None,
                            help="Folder of parsed KICD designs (default: <BASE_DIR>/kicd_parsed).")

    # ------------------------------------------------------------------ entry
    def handle(self, *args, **opts):
        self.apply = opts["apply"]
        self.assign = self._parse_assign(opts["assign"])
        base = Path(getattr(settings, "BASE_DIR", Path.cwd()))
        self.kicd_dir = Path(opts["kicd_dir"]) if opts["kicd_dir"] else base / "kicd_parsed"
        self.plan = Plan()

        with transaction.atomic():
            self._step_agriculture()
            self._step_senior_maths()
            self._report_subjects()
            report = self._render()
            if not self.apply:
                transaction.set_rollback(True)
        self.stdout.write(report)

    def _parse_assign(self, items):
        out = {}
        for item in items:
            m = re.fullmatch(r"\s*(\d+)\s*=\s*(core|essential)\s*", item.lower())
            if not m:
                raise CommandError(f"--assign expects TOPIC_ID=core|essential, got {item!r}")
            out[int(m.group(1))] = MATH_KEYS[m.group(2)]
        return out

    @staticmethod
    def _subject(name):
        return Subject.objects.filter(name__iexact=name).first()

    # ------------------------------------------------------------ primitives
    def _repoint(self, target_model, old_pk, new_pk, skip=()):
        """Repoint every FK to target_model from old_pk to new_pk."""
        p = self.plan
        for model, f in _relations(target_model):
            if (model, f.name) in skip:
                continue
            qs = model._base_manager.filter(**{f.attname: old_pk})
            uniq = _unique_sets(model, f.name)
            ids = list(qs.values_list("pk", flat=True))
            if not ids:
                continue
            if uniq:
                moved = []
                for obj in qs:
                    if self._unique_clash(model, obj, f, new_pk, uniq):
                        p.conflicts.append(f"{model._meta.label}#{obj.pk}.{f.name}: "
                                           f"would duplicate a unique row on {target_model.__name__}#{new_pk}; left")
                        continue
                    moved.append(obj.pk)
                ids = moved
                model._base_manager.filter(pk__in=ids).update(**{f.attname: new_pk})
            else:
                qs.update(**{f.attname: new_pk})
            self._track(model, f, ids)

    @staticmethod
    def _unique_clash(model, obj, f, new_val, uniq):
        for fields in uniq:
            lookup = {}
            for name in fields:
                fld = model._meta.get_field(name)
                lookup[fld.attname] = new_val if name == f.name else getattr(obj, fld.attname)
            if any(v is None for v in lookup.values()):
                continue  # NULLs never clash
            if model._base_manager.filter(**lookup).exclude(pk=obj.pk).exists():
                return True
        return False

    def _track(self, model, f, ids):
        if not ids:
            return
        self.plan.rows[f"{model._meta.label}.{f.name}"] += len(ids)
        if model is Quiz:
            self.plan.quizzes.update(ids)
        if model is Question:
            self.plan.questions_repointed.update(ids)

    def _merge_topic(self, dup, keeper, section):
        p = self.plan
        keep_subs = {norm(s.name): s for s in keeper.substrands.all()}
        for s in list(dup.substrands.all()):
            k = keep_subs.get(norm(s.name))
            if k is None:
                s.topic = keeper
                s.save(update_fields=["topic"])
                keep_subs[norm(s.name)] = s
                p.counts["substrands moved to keeper topic"] += 1
                continue
            self._repoint(Substrand, s.pk, k.pk)
            filled = [n for n in SUBSTRAND_FILL
                      if _blank(getattr(k, n)) and not _blank(getattr(s, n))]
            for n in filled:
                setattr(k, n, getattr(s, n))
            if filled:
                k.save(update_fields=filled)
            if _refs(Substrand, s.pk):
                p.say(section, f"    ! sub-strand #{s.pk} still referenced; NOT deleted")
                p.counts["substrands merged but kept (still referenced)"] += 1
            else:
                _raw_delete(Substrand, s.pk)
                p.counts["substrands merged (duplicate deleted)"] += 1
        p.counts["questions carried by merged topics"] += dup.questions.count()
        self._repoint(Topic, dup.pk, keeper.pk, skip={(Substrand, "topic")})
        filled = [n for n in TOPIC_FILL
                  if _blank(getattr(keeper, n)) and not _blank(getattr(dup, n))]
        for n in filled:
            setattr(keeper, n, getattr(dup, n))
        if filled:
            keeper.save(update_fields=filled)
        left = _refs(Topic, dup.pk)
        if left:
            p.say(section, f"    ! #{dup.pk} still referenced by {left} row(s); NOT deleted")
            p.counts["topics merged but kept (still referenced)"] += 1
        else:
            _raw_delete(Topic, dup.pk)
            p.counts["topics merged + emptied duplicate deleted"] += 1

    def _move_topic(self, topic, subject):
        p = self.plan
        p.counts["topics moved (subject repointed)"] += 1
        p.counts["substrands carried by moved topics"] += topic.substrands.count()
        p.counts["questions carried by moved topics"] += topic.questions.count()
        quiz_ids = list(Quiz.objects.filter(topic=topic).values_list("pk", flat=True))
        p.counts["quizzes carried by moved topics (topic FK)"] += len(quiz_ids)
        p.quizzes.update(quiz_ids)
        topic.subject = subject
        topic.save(update_fields=["subject"])

    @staticmethod
    def _find_keeper(topic, subject, use_code=True):
        cands = list(Topic.objects.filter(subject=subject, grade=topic.grade))
        key = norm(topic.name)
        hit = [t for t in cands if norm(t.name) == key or t.slug == topic.slug]
        if not hit and use_code and topic.kicd_code:
            hit = [t for t in cands if t.kicd_code == topic.kicd_code]
        if len(hit) == 1:
            return hit[0]
        if len(hit) > 1:
            exact = [t for t in hit if t.name.strip().lower() == topic.name.strip().lower()]
            return (exact or sorted(hit, key=lambda t: t.pk))[0]
        return None

    def _subject_fk_rows(self, subject, grades):
        """(model, field, queryset) for rows with a direct FK to subject in grades."""
        out = []
        for model, f in _relations(Subject):
            if model is Topic:
                continue
            names = {x.name for x in model._meta.fields}
            if "grade" not in names:
                continue
            qs = model._base_manager.filter(**{f.attname: subject.pk, "grade__in": list(grades)})
            out.append((model, f, qs))
        return out

    def _repoint_rows(self, model, f, ids, new_pk):
        uniq = _unique_sets(model, f.name)
        if uniq:
            keep = []
            for obj in model._base_manager.filter(pk__in=ids):
                if self._unique_clash(model, obj, f, new_pk, uniq):
                    self.plan.conflicts.append(
                        f"{model._meta.label}#{obj.pk}.{f.name}: a matching row already exists "
                        f"under Subject#{new_pk}; left")
                else:
                    keep.append(obj.pk)
            ids = keep
        model._base_manager.filter(pk__in=ids).update(**{f.attname: new_pk})
        self._track(model, f, ids)

    # ------------------------------------------------------- step 1: agri
    def _step_agriculture(self):
        sec = f"STEP 1: '{AGRI}' -> '{AGRI_NUT}' (grades 4-9)"
        p = self.plan
        agri, an = self._subject(AGRI), self._subject(AGRI_NUT)
        if not agri or not an:
            p.say(sec, f"  skipped: subject {AGRI!r} or {AGRI_NUT!r} not found")
            return
        topics = Topic.objects.filter(subject=agri, grade__in=list(JUNIOR_GRADES)).order_by("grade", "pk")
        if not topics:
            p.say(sec, "  no grade 4-9 Agriculture topics")
        for t in topics:
            keeper = self._find_keeper(t, an)
            info = f"G{t.grade} #{t.pk} {t.name!r} (q={t.questions.count()}, ss={t.substrands.count()})"
            if keeper:
                p.say(sec, f"  MERGE {info} -> #{keeper.pk} {keeper.name!r}")
                self._merge_topic(t, keeper, sec)
            else:
                p.say(sec, f"  MOVE  {info} -> subject {AGRI_NUT!r}")
                self._move_topic(t, an)
        for model, f, qs in self._subject_fk_rows(agri, JUNIOR_GRADES):
            ids = list(qs.values_list("pk", flat=True))
            if ids:
                p.say(sec, f"  REPOINT {len(ids)} {model._meta.label}.{f.name} row(s) -> {AGRI_NUT!r}")
                self._repoint_rows(model, f, ids, an.pk)
        senior = Topic.objects.filter(subject=agri, grade__in=list(SENIOR_GRADES)).count()
        p.say(sec, f"  keep  {senior} senior (G10-12) Agriculture topic(s): valid KICD subject")

    # ---------------------------------------------- step 2: senior maths
    def _design_strands(self, grade, key):
        path = self.kicd_dir / f"grade{grade}-{key}-mathematics.json"
        if not path.exists():
            return None
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        names = set()
        for s in data.get("strands", []):
            names.add(norm(s.get("strand", "")))
            for sub in s.get("substrands", []) or s.get("sub_strands", []) or []:
                if isinstance(sub, dict):
                    names.add(norm(sub.get("name", "")))
        return names

    def _evidence(self, t, targets):
        ev = defaultdict(list)                 # subject name -> reasons
        key = norm(t.name)
        for name, subj in targets.items():
            same = [x for x in Topic.objects.filter(subject=subj, grade=t.grade)
                    if norm(x.name) == key or x.slug == t.slug]
            if same:
                ev[name].append(f"same-name topic #{same[0].pk}")
        if t.kicd_code:
            code_hits = [n for n, subj in targets.items()
                         if Topic.objects.filter(subject=subj, grade=t.grade, kicd_code=t.kicd_code).exists()]
            if len(code_hits) == 1:
                ev[code_hits[0]].append(f"kicd_code {t.kicd_code}")
        sub_names = {norm(s.name) for s in t.substrands.all()}
        for k, name in MATH_KEYS.items():
            strands = self._design_strands(t.grade, k)
            if strands and (key in strands or sub_names & strands):
                ev[name].append(f"KICD design grade{t.grade}-{k}-mathematics")
        for stem in self._stems(t):
            for k, name in MATH_KEYS.items():
                if f"-{k}-" in stem + "-":
                    ev[name].append(f"parsed from {stem}")
        return ev

    @staticmethod
    def _stems(t):
        stems = {_design_stem(src) for src in t.substrands.values_list("kicd_source", flat=True)}
        return sorted(s for s in stems if s)

    def _step_senior_maths(self):
        sec = f"STEP 2: senior (G10-12) '{PLAIN_MATH}' -> '{CORE}' / '{ESSENTIAL}'"
        p = self.plan
        plain = self._subject(PLAIN_MATH)
        targets = {n: self._subject(n) for n in (CORE, ESSENTIAL)}
        if not plain or not all(targets.values()):
            p.say(sec, "  skipped: Mathematics / Core / Essential subject missing")
            return
        topics = list(Topic.objects.filter(subject=plain, grade__in=list(SENIOR_GRADES)).order_by("grade", "pk"))
        if not topics:
            p.say(sec, "  no senior topics under plain Mathematics")

        decision, why = {}, {}
        for t in topics:
            if t.pk in self.assign:
                decision[t.pk] = self.assign[t.pk]
                why[t.pk] = "owner --assign"
                continue
            ev = self._evidence(t, targets)
            why[t.pk] = "; ".join(f"{n}: {', '.join(r)}" for n, r in ev.items()) or "no match in Core/Essential"
            decision[t.pk] = next(iter(ev)) if len(ev) == 1 else None
            if len(ev) > 1:
                why[t.pk] = "matches BOTH - " + why[t.pk]

        # One KICD design = one learning area: a design group resolves together.
        groups = defaultdict(list)
        for t in topics:
            for stem in self._stems(t):
                groups[stem].append(t)
        for stem, members in groups.items():
            owner_set = {self.assign[m.pk] for m in members if m.pk in self.assign}
            if len(owner_set) == 1:            # owner decided this design
                choice = owner_set.pop()
                src = ", ".join("#%d" % m.pk for m in members if m.pk in self.assign)
                for m in members:
                    if m.pk not in self.assign:
                        decision[m.pk] = choice
                        why[m.pk] = f"design {stem} assigned by owner via {src}"
                continue
            auto = {decision[m.pk] for m in members}
            if len(auto) == 1 and None not in auto and not owner_set:
                continue
            for m in members:
                if decision[m.pk] is not None:
                    why[m.pk] = (f"design {stem} also feeds unclear/conflicting topics "
                                 f"({', '.join('#%d' % x.pk for x in members)}); own evidence: {why[m.pk]}")
                decision[m.pk] = None

        n_amb = sum(1 for t in topics if decision[t.pk] is None)
        if topics:
            p.say(sec, f"  {len(topics)} senior topic(s) under plain Mathematics: "
                       f"{len(topics) - n_amb} mapped, {n_amb} ambiguous (see AMBIGUOUS)")
        mapped_ids = set()
        for t in topics:
            info = f"G{t.grade} #{t.pk} {t.name!r} (kicd {t.kicd_code or '-'}, q={t.questions.count()}, ss={t.substrands.count()})"
            target_name = decision[t.pk]
            if target_name is None:
                subs = [s.name for s in t.substrands.all()[:12]]
                p.ambiguous.append(f"{info}\n      why: {why[t.pk]}"
                                   + (f"\n      design sub-strands: {', '.join(subs)}" if subs else ""))
                continue
            subj = targets[target_name]
            keeper = self._find_keeper(t, subj)
            if keeper:
                p.say(sec, f"  MERGE {info} -> {target_name} #{keeper.pk} {keeper.name!r}  [{why[t.pk]}]")
                self._merge_topic(t, keeper, sec)
                mapped_ids.add((keeper.pk, subj.pk))
            else:
                p.say(sec, f"  MOVE  {info} -> subject {target_name!r}  [{why[t.pk]}]")
                self._move_topic(t, subj)
                mapped_ids.add((t.pk, subj.pk))

        mapped = dict(mapped_ids)              # topic pk -> target subject pk
        left = Counter()
        for model, f, qs in self._subject_fk_rows(plain, SENIOR_GRADES):
            per_target = defaultdict(list)
            for obj in qs:
                linked = self._linked_topics(model, obj)
                tgt = {mapped.get(x) for x in linked}
                if linked and len(tgt) == 1 and None not in tgt:
                    per_target[tgt.pop()].append(obj.pk)
                else:
                    left[model._meta.label] += 1
            for subj_pk, ids in per_target.items():
                name = Subject.objects.get(pk=subj_pk).name
                p.say(sec, f"  REPOINT {len(ids)} {model._meta.label}.{f.name} row(s) -> {name!r}")
                self._repoint_rows(model, f, ids, subj_pk)
        for label, n in sorted(left.items()):
            p.say(sec, f"  leave {n} {label} row(s) on plain Mathematics (not tied only to mapped topics)")

    @staticmethod
    def _linked_topics(model, obj):
        ids = set()
        for f in model._meta.concrete_fields:
            rel = getattr(f, "related_model", None)
            if not (f.many_to_one or f.one_to_one):
                continue
            val = getattr(obj, f.attname)
            if val is None:
                continue
            if rel is Topic:
                ids.add(val)
            elif rel is Substrand:
                tid = Substrand.objects.filter(pk=val).values_list("topic_id", flat=True).first()
                if tid:
                    ids.add(tid)
        for m2m in model._meta.many_to_many:
            if m2m.related_model is Question:
                ids.update(getattr(obj, m2m.name).values_list("topic_id", flat=True))
        return ids

    # --------------------------------------------------------------- report
    def _report_subjects(self):
        sec = "SUBJECTS (never deleted)"
        for name in (AGRI, PLAIN_MATH):
            s = self._subject(name)
            if not s:
                continue
            refs = sum(model._base_manager.filter(**{f.attname: s.pk}).count()
                       for model, f in _relations(Subject))
            self.plan.say(sec, f"  keep {name!r}: still referenced by {refs} row(s) after the merge")

    def _render(self):
        p = self.plan
        attempt_quizzes = (Attempt.objects.filter(quiz_id__in=p.quizzes)
                           .values("quiz_id").distinct().count())
        out = [f"merge_learning_areas: {'APPLIED' if self.apply else 'DRY RUN - nothing saved'}", ""]
        for sec, lines in p.lines.items():
            out.append(f"== {sec} ==")
            out.extend(lines)
            out.append("")
        out.append("== TOTALS ==")
        for k in ("topics merged + emptied duplicate deleted", "topics merged but kept (still referenced)",
                  "topics moved (subject repointed)", "substrands moved to keeper topic",
                  "substrands merged (duplicate deleted)",
                  "substrands merged but kept (still referenced)", "substrands carried by moved topics",
                  "questions carried by merged topics", "questions carried by moved topics",
                  "quizzes carried by moved topics (topic FK)"):
            out.append(f"  {k}: {p.counts[k]}")
        out.append(f"  questions with an FK repointed: {len(p.questions_repointed)}")
        out.append(f"  quizzes touched (topic or subject FK): {len(p.quizzes)}")
        out.append(f"  attempt-linked quizzes touched: {attempt_quizzes}")
        out.append("  rows repointed per FK:")
        for k, n in sorted(p.rows.items()):
            out.append(f"    {k}: {n}")
        if not p.rows:
            out.append("    (none)")
        out.append("")
        out.append(f"== AMBIGUOUS - left untouched ({len(p.ambiguous)}) ==")
        out.extend(f"  {a}" for a in p.ambiguous) if p.ambiguous else out.append("  (none)")
        if p.ambiguous:
            out.append("  resolve with: --assign TOPIC_ID=core|essential (repeatable)")
        if p.conflicts:
            out.append("")
            out.append(f"== UNIQUE CONFLICTS - left in place ({len(p.conflicts)}) ==")
            out.extend(f"  {c}" for c in p.conflicts)
        return "\n".join(out) + "\n"
