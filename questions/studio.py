"""Schemes of work, lesson plans and records of work, built on the KICD designs.

What is decided by code, from the curriculum tables, and never by the model:
  - which sub-strands a term covers, in what order, in which week and lesson
    (from each sub-strand's KICD "suggested duration");
  - the quick-check questions (from the vetted StadiSpace question bank);
  - that a lesson plan's timings add up to the lesson length.

What the model writes, from that sub-strand's KICD outcomes and experiences:
  - how a sub-strand's outcomes and experiences split across its lessons;
  - the steps of a lesson.

If the model is unavailable, a scheme is still produced: the KICD outcomes
and experiences are shared out across the lessons by code.
"""
from __future__ import annotations

import logging
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

from django.core.cache import caches
from django.db.models import Count

from .generation import generate_json
from .models import Question, Substrand

logger = logging.getLogger("generation")

DEFAULT_LESSONS = 2          # a sub-strand with no suggested duration
BREAKDOWN_VERSION = 3        # bump to invalidate cached lesson breakdowns
ASSESSMENT_DEFAULT = ["Oral questions", "Observation", "Written exercise"]
ASSESSMENT_DEFAULT_SW = ["Maswali ya mdomo", "Uchunguzi", "Zoezi la kuandika"]


# ── language ────────────────────────────────────────────────────────────────
# Kiswahili documents are written wholly in Kiswahili; every other learning
# area wholly in English. Never both.

def lang_of(subject) -> str:
    name = getattr(subject, "name", subject) or ""
    return "sw" if "kiswahili" in str(name).lower() else "en"


TEXT = {
    "en": {
        "base_resources": ["Learner's course book", "Teacher's guide"],
        "revision": "Revision", "exam": "End-of-term assessment",
        "revise": "revise the work covered this term", "show": "demonstrate what they have learnt this term",
        "written_test": "Written test", "oral": "Oral questions",
        "organisation": "In the classroom; learners work individually, in pairs and in small groups.",
        "competency": "Core competency", "value": "Value", "pci": "PCI",
        "developed": "developed as learners work through this step.",
        "language": "LANGUAGE: write every field in clear English only - no Kiswahili headings or phrases.",
    },
    "sw": {
        "base_resources": ["Kitabu cha mwanafunzi", "Mwongozo wa mwalimu"],
        "revision": "Marudio", "exam": "Tathmini ya mwisho wa muhula",
        "revise": "kurudia kazi iliyofundishwa muhula huu", "show": "kuonyesha waliyojifunza muhula huu",
        "written_test": "Jaribio la kuandika", "oral": "Maswali ya mdomo",
        "organisation": "Darasani; wanafunzi wanafanya kazi kibinafsi, wawili wawili na katika vikundi vidogo.",
        "competency": "Umilisi wa kimsingi", "value": "Maadili", "pci": "Suala mtambuko",
        "developed": "hukuzwa wanafunzi wanaposhiriki katika hatua hii.",
        "language": ("LANGUAGE: this is a Kiswahili lesson. Write EVERY field (outcomes, experiences, step "
                     "titles such as 'Hatua ya 1: ...', teacher's and learners' activities, organisation, "
                     "competencies, values, issues, quick-check items) in standard Kiswahili using KICD "
                     "Kiswahili terms (resources: 'Kitabu cha mwanafunzi', 'Mwongozo wa mwalimu', ...). "
                     "No English words or headings."),
    },
}


# ── curriculum order ────────────────────────────────────────────────────────

def _code_key(code):
    """'2.10' sorts after '2.9'."""
    return tuple(int(x) for x in re.findall(r"\d+", code or "")) or (999,)


def ordered_substrands(grade, subject_id, strand_ids=None):
    qs = (Substrand.objects.select_related("topic", "topic__subject")
          .filter(topic__grade=grade, topic__subject_id=subject_id)
          .exclude(learning_outcomes=[]))
    if strand_ids:
        qs = qs.filter(topic_id__in=strand_ids)
    return sorted(qs, key=lambda s: (_code_key(s.topic.kicd_code), s.topic.order or 0, s.topic.name,
                                     _code_key(s.kicd_code), s.order or 0, s.name))


def lessons_for(s, default=DEFAULT_LESSONS) -> int:
    m = re.search(r"\d+", s.suggested_duration or "")
    return max(1, int(m.group())) if m else default


def clean_name(name: str) -> str:
    """A few KICD imports glued the sub-strand's description onto its name
    ('Integers Simple and combined operations on Integers'). Show the name."""
    words = (name or "").split()
    if len(words) > 4 and words[-1].lower() == words[0].lower():
        return words[0]
    return name or ""


def _clean_list(items):
    """KICD lists sometimes open with a heading line ('Core Competencies to be
    developed:'). Drop those."""
    out = []
    for x in items or []:
        t = x if isinstance(x, str) else (x.get("text") or x.get("outcome") or "") if isinstance(x, dict) else str(x)
        t = t.strip()
        if t and not t.endswith(":"):
            out.append(t)
    return out


# ── the term plan (pure code) ───────────────────────────────────────────────

def _fit(stream, target):
    """Give each sub-strand a share of `target` lessons in proportion to what
    KICD suggests for it - stretching when the term has room, squeezing when it
    has not - with every sub-strand keeping at least one lesson."""
    groups = []
    for s, k, n in stream:
        if not groups or groups[-1][0].id != s.id:
            groups.append([s, 0])
        groups[-1][1] += 1
    if not groups or target <= 0:
        return []
    total = sum(g[1] for g in groups)
    exact = [g[1] * target / total for g in groups]
    alloc = [max(1, int(x)) for x in exact]
    # Hand out what rounding down left over, largest remainders first.
    order = sorted(range(len(groups)), key=lambda i: exact[i] - int(exact[i]), reverse=True)
    i = 0
    while sum(alloc) < target and order:
        alloc[order[i % len(order)]] += 1
        i += 1
    while sum(alloc) > target:
        j = max(range(len(alloc)), key=lambda x: alloc[x])
        if alloc[j] == 1:
            break
        alloc[j] -= 1
    out = []
    for (s, _), a in zip(groups, alloc):
        out += [(s, k, a) for k in range(1, a + 1)]
    return out[:target]


def plan_term(subs, *, weeks, lessons_per_week, term=1, break_weeks=None, whole_subject=False,
              first_week=1, reserve=0):
    """Lay the sub-strands out over the term's lesson slots.

    whole_subject: the design is a year's work, so term N takes the Nth third
    of it - term 2 starts where term 1 ended.
    Returns (rows, warnings). A row is a lesson slot, or a break week.
    """
    break_weeks = {int(k): v for k, v in (break_weeks or {}).items()}
    week_numbers = list(range(first_week, first_week + weeks))   # as the school numbers them
    teaching = [w for w in week_numbers if w not in break_weeks]
    capacity = len(teaching) * lessons_per_week
    warnings = []

    # A sub-strand missing its suggested duration gets its siblings' average,
    # not a token two lessons.
    known = [lessons_for(s, 0) for s in subs if lessons_for(s, 0)]
    default = round(sum(known) / len(known)) if known else DEFAULT_LESSONS
    stream = []                                  # (substrand, lesson k of n)
    for s in subs:
        n = lessons_for(s, default)
        stream += [(s, k, n) for k in range(1, n + 1)]
    if whole_subject and stream:
        t = min(max(int(term or 1), 1), 3)
        a, b = round(len(stream) * (t - 1) / 3), round(len(stream) * t / 3)
        stream = stream[a:b]

    # Revision / exam lessons only when the teacher asked for them.
    reserve = max(0, min(int(reserve or 0), capacity))
    target = capacity - reserve
    if len(stream) > target:
        warnings.append(f"The curriculum suggests {len(stream)} lessons for this but the term has "
                        f"{target}. Each sub-strand was given fewer lessons to fit - "
                        f"consider ticking fewer strands.")
    stream = _fit(stream, target) if stream else []
    rows, i = [], 0
    for w in week_numbers:
        if w in break_weeks:
            rows.append({"week": w, "break": break_weeks[w] or "No lessons"})
            continue
        for lesson in range(1, lessons_per_week + 1):
            if i < len(stream):
                s, k, n = stream[i]
                rows.append({"week": w, "lesson": lesson, "substrand_id": s.id,
                             "strand": s.topic.name, "substrand": clean_name(s.name),
                             "strand_code": s.topic.kicd_code or "",
                             "kicd_code": s.kicd_code or "", "part": k, "of": n})
            else:
                # Reserved slots at the end: revision, then an end-of-term assessment.
                last = (i == capacity - 1)
                rows.append({"week": w, "lesson": lesson, "substrand_id": None,
                             "strand": "", "substrand": "End-of-term assessment" if last else "Revision",
                             "kicd_code": "", "part": 0, "of": 0})
            i += 1
    return rows, warnings


# ── per-lesson detail for a sub-strand ──────────────────────────────────────

BREAKDOWN_SYSTEM = (
    "You are a Kenyan CBE curriculum specialist. You split one sub-strand of the "
    "official KICD curriculum design into lessons for a scheme of work. Every outcome "
    "and experience you write must come from the design you are given - you do not add "
    "content that is not in it. Reply with JSON only."
)


def _knowledge(s, query="") -> str:
    """Class notes and past questions for this sub-strand (knowledge.py), so
    plans teach what Kenyan classrooms teach and prepare for how it is examined."""
    from questions.knowledge import context_for
    ref, _ = context_for(subject=s.topic.subject, grade=s.topic.grade, substrand=s, topic=s.topic,
                         query=query, notes=6, questions=3, bank=0, plans=4, whole=True, max_chars=14000)
    if not ref:
        return ""
    return (f"\n{ref}\nPlan from this material together with the KICD design: use the notes' content "
            "and terms, plan the way the example lesson plans do, and make sure learners are ready for how the past questions examine it.\n")


def _breakdown_prompt(s, n, notes=""):
    def lines(xs):
        return "\n".join(f"- {x}" for x in xs) or "- (none listed)"
    return f"""Grade {s.topic.grade} {s.topic.subject.name}
Strand: {s.topic.kicd_code or ''} {s.topic.name}
Sub-strand: {s.kicd_code or ''} {clean_name(s.name)} ({n} lessons)

KICD specific learning outcomes:
{lines(_clean_list(s.learning_outcomes))}

KICD suggested learning experiences:
{lines(_clean_list(s.learning_experiences))}

KICD key inquiry questions:
{lines(_clean_list(s.inquiry_questions))}

KICD suggested resources:
{lines(_clean_list(s.resources))}

{("About this class (adapt the activities and resources to it, never the outcomes): " + notes) if notes else ""}
{_knowledge(s, notes)}
{TEXT[lang_of(s.topic.subject)]["language"]}
Split this sub-strand into exactly {n} lessons, in teaching order, the way an
experienced Kenyan teacher writes a scheme of work:
- Every KICD outcome and experience is covered, and the lessons build from simple
  to applied. With more lessons than outcomes, break each outcome into smaller
  steps (e.g. addition and subtraction first, then multiplication, then division,
  then order of operations, then real-life use).
- If there are 3 or more lessons, the LAST lesson consolidates the sub-strand:
  learners review it and do an assessment task (quiz, self-assessment).
For each lesson give:
  outcomes     - 1 to 3 outcomes completing "By the end of the lesson, the learner
                 should be able to:", lower-case verb first (e.g. "perform division of
                 integers accurately"). Never repeat that lead-in.
  experiences  - 2 to 3 activities completing "The learner is guided to:", lower-case
                 verb first (e.g. "discuss with peers ...", "play games involving ...").
                 Never repeat that lead-in.
  inquiry_question - one of the KICD key inquiry questions above, word for word
  resources    - start with "Learner's course book" and "Teacher's guide", then 1 or 2
                 that fit the lesson (Charts, Number cards, Realia, Pictures,
                 Digital devices, ...)
  assessment   - exactly 2 methods, varied across lessons, from: Written exercise,
                 Oral questions, Observation, Peer assessment, Self-assessment, Quiz,
                 Practical task, Checklist

Return JSON: {{"lessons": [{{"outcomes": [...], "experiences": [...], "inquiry_question": "...",
  "resources": [...], "assessment": [...]}}]}}"""


def _fallback_breakdown(s, n):
    """No model: share the KICD lists out across the lessons by code."""
    outs = _clean_list(s.learning_outcomes) or [f"learn about {s.name.lower()}"]
    exps = _clean_list(s.learning_experiences) or ["discuss in groups", "do a class activity"]
    kiq = _clean_list(s.inquiry_questions)
    res = _clean_list(s.resources)
    lang = lang_of(s.topic.subject)
    methods = ASSESSMENT_DEFAULT_SW if lang == "sw" else ASSESSMENT_DEFAULT
    lessons = []
    for k in range(n):
        lessons.append({
            "outcomes": [outs[j] for j in range(len(outs)) if j % n == k] or [outs[k % len(outs)]],
        # (fallback resources/assessment below follow the usual scheme format)
            "experiences": [exps[j] for j in range(len(exps)) if j % n == k] or [exps[k % len(exps)]],
            "inquiry_question": kiq[k % len(kiq)] if kiq else "",
            "resources": TEXT[lang]["base_resources"] + res[:2],
            "assessment": [methods[k % 3], methods[(k + 1) % 3]],
        })
    return lessons


def _valid_lessons(data, n):
    rows = (data or {}).get("lessons") if isinstance(data, dict) else None
    if not isinstance(rows, list) or len(rows) != n:
        return None
    out = []
    for r in rows:
        if not isinstance(r, dict):
            return None
        out.append({
            "outcomes": [str(x).strip() for x in (r.get("outcomes") or []) if str(x).strip()][:4],
            "experiences": [str(x).strip() for x in (r.get("experiences") or []) if str(x).strip()][:5],
            "inquiry_question": str(r.get("inquiry_question") or "").strip(),
            "resources": [str(x).strip() for x in (r.get("resources") or []) if str(x).strip()][:5],
            "assessment": [str(x).strip() for x in (r.get("assessment") or []) if str(x).strip()][:4],
        })
        if not out[-1]["outcomes"]:
            return None
    return out


def _cache_key(s, n):
    return f"studio:breakdown:v{BREAKDOWN_VERSION}:{s.id}:{n}"


def cached_breakdown(s, n):
    try:
        return caches["grades"].get(_cache_key(s, n))
    except Exception:
        return None


def ai_breakdown(s, n, *, user=None, notes=""):
    """Model-written lessons, or None. Safe to run in a worker thread."""
    try:
        data = generate_json(_breakdown_prompt(s, n, notes), BREAKDOWN_SYSTEM, max_tokens=900 + 450 * n,
                             task="studio-scheme", user=user)
        return _valid_lessons(data, n)
    except Exception as e:
        logger.warning("scheme breakdown failed for substrand %s: %s", s.id, e)
        return None


def lesson_breakdown(s, n, *, user=None, lessons=None, notes=""):
    """The n lessons of sub-strand s. Cached and shared: once any teacher has
    planned this sub-strand in n lessons, the next one gets it instantly.
    A teacher's own notes make it personal, so it neither reads nor writes
    the shared cache."""
    hit = None if notes else cached_breakdown(s, n)
    if hit:
        return hit, "cache"
    if lessons is None:
        lessons = ai_breakdown(s, n, user=user, notes=notes)
    if not lessons:
        return _fallback_breakdown(s, n), "kicd"
    if notes:
        return lessons, "ai"
    try:
        caches["grades"].set(_cache_key(s, n), lessons, None)
    except Exception:
        pass
    return lessons, "ai"


def kicd_inquiry_question(written: str, s, lesson_index: int) -> str:
    """The key inquiry question exactly as KICD prints it. Models reword it
    (every model in the 19 Nov benchmark did), so code picks: the KICD
    question the model's version is closest to, else one in turn."""
    # Some KICD imports keep the design's numbering ("1. How do we ...").
    kiqs = [re.sub(r"^\s*\d+[.)]\s*", "", k) for k in _clean_list(s.inquiry_questions)]
    if not kiqs:
        return written
    words = lambda x: set(re.sub(r"[^a-z0-9 ]+", " ", (x or "").lower()).split())
    w = words(written)
    best = max(kiqs, key=lambda k: len(words(k) & w))
    return best if w and len(words(best) & w) >= 2 else kiqs[lesson_index % len(kiqs)]


def practice_counts(sub_ids):
    return dict(Question.objects.filter(substrand_id__in=sub_ids)
                .values("substrand_id").annotate(n=Count("id")).values_list("substrand_id", "n"))


def build_scheme(inputs, *, user=None):
    subs = ordered_substrands(inputs["grade"], inputs["subject"], inputs.get("strands"))
    if not subs:
        raise ValueError("No sub-strands with KICD outcomes for this selection.")
    rows, warnings = plan_term(
        subs, weeks=inputs["weeks"], lessons_per_week=inputs["lessons_per_week"],
        term=inputs.get("term", 1), break_weeks=inputs.get("break_weeks"),
        whole_subject=not inputs.get("strands"), first_week=inputs.get("first_week") or 1,
        reserve=inputs.get("reserve") or 0)
    notes = (inputs.get("notes") or "").strip()

    needed = {}                                  # substrand id -> n lessons used
    for r in rows:
        if r.get("substrand_id"):
            needed[r["substrand_id"]] = r["of"]
    by_id = {s.id: s for s in subs}
    # Cache lookups here; only the model calls run in parallel workers.
    misses = [sid for sid in needed if notes or not cached_breakdown(by_id[sid], needed[sid])]
    written = {}
    if misses:
        def one(sid):
            from django.db import connection
            try:
                return sid, ai_breakdown(by_id[sid], needed[sid], user=user, notes=notes)
            finally:
                connection.close()
        with ThreadPoolExecutor(max_workers=min(8, len(misses))) as pool:
            written = dict(pool.map(one, misses))
    details = {sid: lesson_breakdown(by_id[sid], needed[sid], user=user, notes=notes,
                                     lessons=(written.get(sid) or []) if sid in misses else None)
               for sid in needed}

    used_fallback = any(src == "kicd" for _, src in details.values())
    practice = practice_counts(list(needed))
    monday = _parse_date(inputs.get("start_date"))
    lang = lang_of(subs[0].topic.subject)
    T = TEXT[lang]
    for r in rows:
        if monday:
            ws = monday + timedelta(weeks=r["week"] - (inputs.get("first_week") or 1))
            r["dates"] = week_dates(ws)
        sid = r.get("substrand_id")
        if not sid:
            if "break" not in r:
                revision = r["substrand"] == "Revision"
                r.update({"substrand": T["revision"] if revision else T["exam"],
                          "outcomes": [T["revise"]] if revision else [T["show"]],
                          "experiences": [], "inquiry_question": "", "resources": [],
                          "assessment": [T["oral"]] if revision else [T["written_test"]],
                          "remarks": ""})
            continue
        lessons, _ = details[sid]
        L = dict(lessons[r["part"] - 1])
        L["inquiry_question"] = kicd_inquiry_question(L.get("inquiry_question", ""), by_id[sid], r["part"] - 1)
        r.update({**L, "remarks": "", "practice_questions": practice.get(sid, 0)})
    if used_fallback:
        warnings.append("Some lessons were laid out straight from the KICD design because the "
                        "writing assistant was unavailable - edit them as you like.")

    s0 = subs[0]
    return {
        "kind": "scheme_of_work",
        "title": doc_title("scheme", s0.topic.grade, s0.topic.subject.name, inputs.get("term", 1), lang),
        "meta": {k: inputs.get(k) for k in ("school", "teacher", "class_name", "term", "year",
                                            "weeks", "lessons_per_week", "start_date", "first_week")}
                | {"grade": s0.topic.grade, "subject": s0.topic.subject.name, "lang": lang},
        "rows": rows,
        "warnings": warnings,
        "covers": ", ".join(dict.fromkeys(r["strand"] for r in rows if r.get("strand"))),
    }


def _parse_date(v):
    try:
        return date.fromisoformat(str(v)) if v else None
    except ValueError:
        return None


def kenyan_date(d) -> str:
    """Dates as Kenyan schools write them: 28/11/2026."""
    return f"{d:%d/%m/%Y}"


def week_dates(monday) -> str:
    return f"{kenyan_date(monday)} - {kenyan_date(monday + timedelta(days=4))}"


def doc_title(kind, grade, subject, term, lang):
    if lang == "sw":
        name = {"scheme": "Azimio la Kazi", "record": "Rekodi ya Kazi"}[kind]
        return f"Gredi {grade} {subject} - Muhula {term or 1} {name}"
    name = {"scheme": "Scheme of Work", "record": "Record of Work"}[kind]
    return f"Grade {grade} {subject} - Term {term or 1} {name}"


# ── lesson plan ─────────────────────────────────────────────────────────────

PLAN_SYSTEM = (
    "You are an experienced Kenyan CBE teacher writing a lesson plan in the KICD "
    "format. You ground every outcome in the curriculum design you are given and "
    "write practical, learner-centred steps for a real Kenyan classroom. Reply with JSON only."
)


def _plan_prompt(s, inputs, scheme_row, candidates=()):
    focus = (inputs.get("focus") or "").strip()
    lang = lang_of(s.topic.subject)
    bank = "\n".join("[%s] %s" % (q.id, " ".join((q.question_text or "").split())[:220])
                     for q in candidates) or "(none)"
    row = ""
    if scheme_row:
        row = ("\nThis lesson comes from the teacher's scheme of work, which planned:\n"
               f"- outcomes: {'; '.join(scheme_row.get('outcomes') or [])}\n"
               f"- experiences: {'; '.join(scheme_row.get('experiences') or [])}\n"
               f"- inquiry question: {scheme_row.get('inquiry_question') or ''}\n")
    def lines(xs):
        return "\n".join(f"- {x}" for x in xs) or "- (none listed)"
    return f"""Grade {s.topic.grade} {s.topic.subject.name} - a {inputs['minutes']}-minute lesson.
Strand: {s.topic.name}
Sub-strand: {s.name}
{row}
KICD specific learning outcomes for the sub-strand:
{lines(_clean_list(s.learning_outcomes))}

KICD suggested learning experiences:
{lines(_clean_list(s.learning_experiences))}

KICD key inquiry questions:
{lines(_clean_list(s.inquiry_questions))}

KICD core competencies: {'; '.join(_clean_list(s.core_competencies)[:4]) or '(not listed)'}
KICD values: {'; '.join(_clean_list(s.values)[:4]) or '(not listed)'}
KICD pertinent and contemporary issues: {'; '.join(_clean_list(s.pertinent_issues)[:4]) or '(not listed)'}
KICD links to other learning areas: {'; '.join(_clean_list(s.links_to_other_areas)[:3]) or '(not listed)'}
KICD suggested resources: {'; '.join(_clean_list(s.resources)[:6]) or '(not listed)'}
{f'The teacher says: {focus}' if focus else ''}

Question-bank items filed under this sub-strand (id in brackets):
{bank}
{_knowledge(s, focus)}
{TEXT[lang]["language"]}
Write ONE lesson. Its outcomes must be a lesson-sized part of the KICD outcomes above
(knowledge, skill and attitude where they fit). Steps must be things learners DO.
Give minutes for every part.
- organisation: ONE line saying where and how learners are organised
  (e.g. "In the classroom; learners work in pairs and small groups").
- Every development step has "mainstreaming": one short sentence naming the core
  competency, value or pertinent and contemporary issue (from the KICD lists above)
  that the step develops, and how (e.g. "Communication and collaboration: learners
  discuss their answers in groups").
- quick_check_ids: up to 3 ids from the question-bank items above that test EXACTLY
  what THIS lesson teaches (its outcomes), not another part of the sub-strand. If an
  item needs a method this lesson does not teach, leave it out. [] if none fit.
- quick_check_new: only when fewer than 2 ids fit, 2 short questions with answers that
  test this lesson's outcomes. Write maths in LaTeX inside $...$.

Return JSON:
{{"outcomes": ["..."], "inquiry_questions": ["..."], "resources": ["..."],
  "competencies": ["<competency>: <how this lesson develops it>"], "values": ["..."],
  "pcis": ["..."], "links": ["<other learning area>"],
  "organisation": "...",
  "introduction": {{"minutes": n, "teacher": "...", "learners": "..."}},
  "development": [{{"title": "Step 1: ...", "minutes": n, "teacher": "...", "learners": "...",
                    "mainstreaming": "..."}}],
  "conclusion": {{"minutes": n, "teacher": "...", "learners": "..."}},
  "differentiation": {{"support": "...", "extension": "..."}},
  "extended_activity": "...", "assessment": ["..."],
  "quick_check_ids": [id, ...], "quick_check_new": [{{"question": "...", "answer": "..."}}]}}"""


def fix_timings(plan, minutes):
    """Make the parts add up to the lesson length exactly - by code, not trust."""
    parts = [plan.get("introduction") or {}] + list(plan.get("development") or []) + [plan.get("conclusion") or {}]
    raw = []
    for p in parts:
        try:
            raw.append(max(1, int(float(p.get("minutes") or 0))))
        except (TypeError, ValueError):
            raw.append(1)
    total = sum(raw) or 1
    scaled = [max(1, round(m * minutes / total)) for m in raw]
    diff = minutes - sum(scaled)
    # Put any rounding difference into the longest development step.
    dev_idx = list(range(1, len(parts) - 1)) or [0]
    j = max(dev_idx, key=lambda i: scaled[i])
    scaled[j] = max(1, scaled[j] + diff)
    for p, m in zip(parts, scaled):
        p["minutes"] = m
    plan["introduction"], plan["development"], plan["conclusion"] = parts[0], parts[1:-1], parts[-1]
    return plan


QC_CANDIDATES = 15
_STOP = set("""the and for with that this from into their them they what when where which while
using use learner learners lesson should able will about each other given more than make find
work real life situations different various correctly appropriately""".split())


def _stems(text):
    words = re.findall(r"[a-z]{4,}", (text or "").lower())
    return {w[:6] for w in words if w not in _STOP}


def bank_candidates(s, n=QC_CANDIDATES):
    """Bank items filed under THIS sub-strand only. Items filed under the strand
    alone (or a sibling sub-strand) teach something else and are never used."""
    return list(Question.objects.filter(substrand=s).order_by("?")[:n])


def _bank_item(q):
    ans = q.correct_answer or ""
    if q.question_type == "mcq":
        opts = {k: getattr(q, f"option_{k.lower()}") for k in "ABCD"}
        ans = f"{ans}. {opts.get(str(ans).strip().upper()[:1], '')}".strip(". ")
    return {"id": q.id, "question": q.question_text, "answer": ans, "source": "bank",
            "options": [getattr(q, f"option_{k}") for k in "abcd" if getattr(q, f"option_{k}")]}


def _on_outcome(q, outcomes):
    """Code's own check, used when the model gave no judgement: the item must
    share real content words with what this lesson teaches."""
    want = _stems(" ".join(outcomes or []))
    need = 2 if len(want) >= 3 else 1          # one shared verb ("factorise") is not enough
    return bool(want) and len(_stems(q.question_text) & want) >= need


def _written_items(items, n=2):
    out = []
    for x in items or []:
        if isinstance(x, dict) and str(x.get("question") or "").strip():
            out.append({"id": None, "question": str(x["question"]).strip()[:400],
                        "answer": str(x.get("answer") or "").strip()[:300], "options": [],
                        "source": "written"})
    return out[:n]


def quick_check(s, *, outcomes=None, chosen_ids=None, written=None, candidates=None, n=3):
    """End-of-lesson questions on exactly what the lesson teaches.

    Only items from this sub-strand are ever considered. Of those, only the
    ones the lesson's outcomes cover are kept: the model's pick (validated
    against the candidates it was shown) or, without one, a content-word
    match. If none fit, 2 short on-outcome items the model wrote are used."""
    pool = bank_candidates(s) if candidates is None else list(candidates)
    by_id = {q.id: q for q in pool}
    if chosen_ids is not None:
        ids = []
        for x in chosen_ids if isinstance(chosen_ids, list) else []:
            try:
                ids.append(int(x))
            except (TypeError, ValueError):
                pass
        picked = [by_id[i] for i in dict.fromkeys(ids) if i in by_id]
    else:
        picked = [q for q in pool if _on_outcome(q, outcomes)]
    out = [_bank_item(q) for q in picked[:n]]
    if len(out) < 2:
        out += _written_items(written, n=2 if not out else 1)
    return out


def _short_name(x):
    return re.split(r"\s+[-–]\s+|[:(]", str(x or ""), maxsplit=1)[0].strip()[:60]


def mainstream_steps(plan, s, lang):
    """Every development step names the competency, value or PCI it develops."""
    T = TEXT[lang]
    pools = [(T["competency"], [_short_name(x) for x in (plan.get("competencies") or _clean_list(s.core_competencies))]),
             (T["value"], [_short_name(x) for x in (plan.get("values") or _clean_list(s.values))]),
             (T["pci"], [_short_name(x) for x in (plan.get("pcis") or _clean_list(s.pertinent_issues))])]
    pools = [(label, [x for x in xs if x]) for label, xs in pools]
    pools = [p for p in pools if p[1]]
    for i, step in enumerate(plan.get("development") or []):
        line = str(step.get("mainstreaming") or "").strip()
        if not line and pools:
            label, names = pools[i % len(pools)]
            line = f"{label}: {names[(i // len(pools)) % len(names)]} - {T['developed']}"
        step["mainstreaming"] = line[:240]
    return plan


def build_lesson_plan(inputs, *, user=None):
    s = Substrand.objects.select_related("topic", "topic__subject").get(pk=inputs["substrand"])
    minutes = int(inputs.get("minutes") or 40)
    lang = lang_of(s.topic.subject)
    candidates = bank_candidates(s)
    data = generate_json(_plan_prompt(s, inputs, inputs.get("scheme_row"), candidates), PLAN_SYSTEM,
                         max_tokens=4000, task="studio-lesson-plan", user=user)
    if not isinstance(data, dict) or not data.get("development"):
        raise ValueError("The lesson could not be written. Try again.")
    plan = {k: data.get(k) for k in ("outcomes", "inquiry_questions", "resources", "competencies",
                                     "values", "pcis", "links", "introduction", "development",
                                     "conclusion", "differentiation", "extended_activity", "assessment")}
    plan["development"] = [d for d in plan["development"] if isinstance(d, dict)]
    plan["organisation"] = str(data.get("organisation") or "").strip()[:240] or TEXT[lang]["organisation"]
    fix_timings(plan, minutes)
    mainstream_steps(plan, s, lang)
    plan["quick_check"] = quick_check(s, outcomes=plan.get("outcomes"), candidates=candidates,
                                      chosen_ids=data.get("quick_check_ids") if "quick_check_ids" in data else None,
                                      written=data.get("quick_check_new"))
    year = str(inputs.get("year") or "").strip() or str(date.today().year)
    title = (f"{clean_name(s.name)} - Andalio la Somo, Gredi {s.topic.grade} {s.topic.subject.name}"
             if lang == "sw" else
             f"{clean_name(s.name)} - Grade {s.topic.grade} {s.topic.subject.name} lesson plan")
    return {
        "kind": "lesson_plan",
        "title": title,
        "meta": {k: inputs.get(k) for k in ("school", "teacher", "class_name", "roll", "date",
                                            "term", "week", "lesson")}
                | {"grade": s.topic.grade, "subject": s.topic.subject.name, "minutes": minutes,
                   "strand": s.topic.name, "substrand": clean_name(s.name), "kicd_code": s.kicd_code or "",
                   "strand_code": s.topic.kicd_code or "", "year": year, "lang": lang},
        "plan": plan,
        "covers": f"{s.topic.name} › {s.name}",
    }


# ── record of work (no AI: instant) ─────────────────────────────────────────

def record_from_rows(rows):
    weeks = {}
    for r in rows:
        w = weeks.setdefault(r["week"], {"week": r["week"], "dates": r.get("dates", ""),
                                         "break": r.get("break"), "rows": []})
        if r.get("break"):
            continue
        weeks[w["week"]]["rows"].append({
            "lesson": r.get("lesson"), "strand": r.get("strand", ""), "substrand": r.get("substrand", ""),
            "work": "; ".join(r.get("outcomes") or []) or r.get("substrand", ""),
            "status": "", "date": "", "remarks": "", "carried_from": None,
        })
    return [weeks[k] for k in sorted(weeks)]


def build_record(inputs, scheme=None):
    meta = {k: inputs.get(k) for k in ("school", "teacher", "tsc_number", "class_name", "start_date")}
    first_week = inputs.get("first_week") or 1
    if scheme is not None:
        first_week = ((scheme.payload or {}).get("meta") or {}).get("first_week") or 1
        p = scheme.payload or {}
        rows = p.get("rows") or []
        pm = p.get("meta") or {}
        lang = pm.get("lang") or lang_of(pm.get("subject"))
        meta.update({"grade": pm.get("grade"), "subject": pm.get("subject"),
                     "term": pm.get("term"), "year": pm.get("year"), "lang": lang})
        title = doc_title("record", pm.get("grade"), pm.get("subject"), pm.get("term"), lang)
    else:
        subs = ordered_substrands(inputs["grade"], inputs["subject"], inputs.get("strands"))
        if not subs:
            raise ValueError("No sub-strands with KICD outcomes for this selection.")
        rows, _ = plan_term(subs, weeks=inputs["weeks"], lessons_per_week=inputs["lessons_per_week"],
                            term=inputs.get("term", 1), break_weeks=inputs.get("break_weeks"),
                            whole_subject=not inputs.get("strands"), first_week=first_week)
        s0 = subs[0]
        lang = lang_of(s0.topic.subject)
        for r in rows:
            r["outcomes"] = []
            if not r.get("substrand_id") and "break" not in r:
                r["substrand"] = TEXT[lang]["revision" if r["substrand"] == "Revision" else "exam"]
        meta.update({"grade": s0.topic.grade, "subject": s0.topic.subject.name,
                     "term": inputs.get("term"), "year": inputs.get("year"), "lang": lang})
        title = doc_title("record", s0.topic.grade, s0.topic.subject.name, inputs.get("term", 1), lang)
    monday = _parse_date(inputs.get("start_date"))
    weeks = record_from_rows(rows)
    if monday:
        for w in weeks:
            ws = monday + timedelta(weeks=w["week"] - first_week)
            w["dates"] = week_dates(ws)
            w["monday"] = ws.isoformat()
    return {"kind": "record_of_work", "title": title, "meta": meta, "weeks": weeks,
            "covers": ", ".join(dict.fromkeys(r["strand"] for w in weeks for r in w["rows"] if r["strand"]))}
