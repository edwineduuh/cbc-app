"""Deterministic quality checks for generated items, and the repair loop.

The model writes MCQs whose correct option is the longest (a learner who
knows nothing picks it), "all of the above" options, duplicated distractors,
and structured "questions" that are one trivial line with a two-word scheme.
None of that needs a second model to spot, so it is caught here by code,
sent back for repair at most MAX_REPAIR_ROUNDS times, and the item is written
afresh if it still fails. MCQ keys are then balanced across A-D by a
deterministic shuffle, so the same paper always prints the same way.
"""
from __future__ import annotations

import copy
import hashlib
import json
import logging
import random
import re

logger = logging.getLogger("generation")

LETTERS = ["A", "B", "C", "D"]
MAX_REPAIR_ROUNDS = 2
LONGEST_RATIO = 1.2

_ALL_NONE = re.compile(r"\b(all|none|both|neither)\s+of\s+(the\s+)?(above|these|them)\b|"
                       r"\b[A-D]\s+and\s+[A-D]\b", re.I)
_CALC = re.compile(r"\b(calculate|work out|determine|find|compute|how (much|many|long|far)|"
                   r"what is the (total|cost|area|volume|value|mass|speed))\b", re.I)
_METHOD = re.compile(r"\bM\d\b|\bmethod\b|\bworking\b|\bsubstitut|\bB1\b", re.I)
_LEVELS = re.compile(r"\blevel\b|\bband\b|\bdescriptor|\bexceeds\b|\bmeets\b|\brubric\b", re.I)
_DIGIT = re.compile(r"\d")
_HIGHER = re.compile(r"\b(explain|interpret|justify|decide|advise|compare|analy[sz]e|"
                     r"evaluate|comment|suggest|predict|recommend|which .{0,40}(better|best|"
                     r"cheaper|more)|is it (enough|possible|reasonable)|would|should|"
                     r"give a reason|why)\b", re.I)


def _norm(text) -> str:
    return re.sub(r"[\s$.,;:]+", " ", str(text or "")).strip().lower()


def _is_numeric(text) -> bool:
    """A number, quantity or expression rather than a phrase in words:
    "Ksh 1,250", "12 cm", "$\\frac{3}{4}$", "$2x + 3$"."""
    t = re.sub(r"\$[^$]*\$", " 0 ", str(text or ""))
    words = re.findall(r"[A-Za-z]{3,}", t)
    return len(words) <= 2 and bool(re.search(r"\d", t))


def mcq_issues(q: dict) -> list[str]:
    opts = q.get("options") or {}
    if not isinstance(opts, dict) or sorted(opts) != LETTERS:
        return ["it must have exactly four options A, B, C and D"]
    if q.get("correct_answer") not in opts:
        return ["the correct_answer is not one of A-D"]
    values = [str(opts[k] or "").strip() for k in LETTERS]
    issues = []
    if any(not v for v in values):
        issues.append("an option is empty")
    if len({_norm(v) for v in values}) < 4:
        issues.append("two options say the same thing")
    if any(_ALL_NONE.search(v) for v in values):
        issues.append('an option is "all/none of the above" or combines other options')
    numeric = [_is_numeric(v) for v in values]
    if 0 < sum(numeric) < 4:
        issues.append("the options are not homogeneous: some are numbers and some are "
                      "words - all four must be the same kind of answer")
    if not all(numeric):
        correct = str(opts[q["correct_answer"]]).strip()
        others = [len(str(opts[k]).strip()) for k in LETTERS if k != q["correct_answer"]]
        mean = sum(others) / max(1, len(others))
        if len(correct) > max(others) and len(correct) > LONGEST_RATIO * mean:
            issues.append("the correct option is clearly the longest, which gives the "
                          "answer away - make the distractors as long and as specific")
    return issues


def _part_labels(q):
    return [str(p.get("label") or "").strip().lower()
            for p in (q.get("parts") or []) if isinstance(p, dict)]


def structured_issues(q: dict) -> list[str]:
    issues = []
    scheme = q.get("marking_scheme") or []
    parts = [p for p in (q.get("parts") or []) if isinstance(p, dict)]
    marks = int(q.get("marks") or 0)
    if not scheme:
        return ["it has no marking scheme"]
    scheme_text = json.dumps(scheme, ensure_ascii=False)
    extended = marks >= 8 and _LEVELS.search(scheme_text)
    if len(parts) < 2 and not extended:
        issues.append("it is a single part - a structured item needs escalating parts "
                      "(a), (b), (c) built on one stimulus (identify, then explain, then "
                      "apply or calculate, then analyse)")
    elif not extended and (len(parts) < 3 or not any(
            _HIGHER.search(str(p.get("question_text") or "")) for p in parts)):
        issues.append("its parts do not escalate far enough - give at least three parts "
                      "on the one stimulus, the last asking the learner to interpret, "
                      "decide, justify or analyse using their earlier answers")
    by_part = {}
    for entry in scheme:
        by_part.setdefault(str(entry.get("part") or "").strip().lower(), []).append(entry)
    for entry in scheme:
        n_points = len(entry.get("points") or [])
        em = int(entry.get("marks") or 0)
        text = (entry.get("award") or "") + " " + " ".join(entry.get("points") or [])
        if em and n_points < em and not _LEVELS.search(text) and not _METHOD.search(text):
            issues.append(f"part ({entry.get('part') or '?'}) is worth {em} marks but its "
                          f"scheme lists only {n_points} creditable point(s)")
    stem = str(q.get("question_text") or "")
    for p in parts:
        label = str(p.get("label") or "").strip().lower()
        entries = by_part.get(label)
        if entries is None and len(parts) > 1:
            issues.append(f"part ({label}) has no marking scheme")
            continue
        entries = entries or scheme
        pm = int(p.get("marks") or 0)
        sm = sum(int(e.get("marks") or 0) for e in entries)
        if pm and sm and pm != sm:
            issues.append(f"part ({label}) is worth {pm} marks but its scheme awards {sm}")
        ptext = str(p.get("question_text") or "")
        if (_CALC.search(ptext) and (_DIGIT.search(ptext) or _DIGIT.search(stem))
                and max(pm, sm) >= 2):
            etext = json.dumps(entries, ensure_ascii=False)
            if not _METHOD.search(etext):
                issues.append(f"part ({label}) is a calculation but its scheme has no "
                              "method marks (M1 for the method with the working shown, "
                              "A1 for the accurate answer)")
    if not parts and _CALC.search(stem) and _DIGIT.search(stem) and marks >= 2 \
            and not _METHOD.search(scheme_text):
        issues.append("it is a calculation but its scheme has no method marks (M1/A1)")
    return issues


def item_issues(q: dict) -> list[str]:
    if (q.get("type") or "") == "mcq":
        return mcq_issues(q)
    return structured_issues(q)


# --- answer-key balancing ---------------------------------------------------

def _remap_letters(text, mapping):
    if not isinstance(text, str):
        return text
    return re.sub(r"(?<![A-Za-z])(option\s+|answer\s*:?\s*|\()([A-D])(?![A-Za-z])",
                  lambda m: m.group(1) + mapping.get(m.group(2), m.group(2)), text,
                  flags=re.I)


def place_answer(q: dict, target: str) -> None:
    """Put the correct option at `target`; distractors in a canonical order so
    the result depends only on the options, never on where they started."""
    opts = q.get("options") or {}
    if sorted(opts) != LETTERS or q.get("correct_answer") not in opts:
        return
    correct = q["correct_answer"]
    others = sorted((k for k in LETTERS if k != correct), key=lambda k: _norm(opts[k]))
    order = iter(others)
    new_from_old = {}
    rebuilt = {}
    for letter in LETTERS:
        old = correct if letter == target else next(order)
        rebuilt[letter] = opts[old]
        new_from_old[old] = letter
    q["options"] = rebuilt
    q["correct_answer"] = target
    for key in ("explanation", "answer_explanation", "rationale"):
        if key in q:
            q[key] = _remap_letters(q[key], new_from_old)
    if q.get("marking_scheme"):
        for entry in q["marking_scheme"]:
            if isinstance(entry, dict):
                entry["points"] = [_remap_letters(p, new_from_old) for p in entry.get("points") or []]
                entry["award"] = _remap_letters(entry.get("award"), new_from_old)


def balance_keys(questions: list) -> list:
    """Spread MCQ keys evenly over A-D, deterministically, without runs of 3."""
    mcqs = [q for q in questions if (q.get("type") or "") == "mcq"
            and sorted(q.get("options") or {}) == LETTERS
            and q.get("correct_answer") in LETTERS]
    if not mcqs:
        return questions
    seed_src = "|".join(_norm(q.get("question_text")) for q in mcqs)
    seed = int(hashlib.sha256(seed_src.encode("utf-8")).hexdigest()[:12], 16)
    n = len(mcqs)
    base = (LETTERS * (n // 4 + 1))[:n]
    targets = base
    for attempt in range(50):
        cand = list(base)
        random.Random(seed + attempt).shuffle(cand)
        targets = cand
        if not any(cand[i] == cand[i + 1] == cand[i + 2] for i in range(n - 2)):
            break
    for q, t in zip(mcqs, targets):
        place_answer(q, t)
    return questions


# --- repair loop ------------------------------------------------------------

REPAIR_PROMPT = """These items from a Grade {grade} {subject} paper failed \
quality checks. Rewrite EACH one so every listed fault is fixed, keeping its \
"number", its type, its learning outcome and its Kenyan setting. Rules:
- MCQ: four options of the same kind and similar length and specificity; the \
correct option must NOT be the longest; no "all/none of the above"; no \
duplicates; every distractor the result of one nameable misconception.
- Structured: ONE stimulus (scenario, data, table, text or source) in the stem, \
then escalating parts (a), (b), (c) - identify, explain, apply/calculate, \
analyse. Each part's marks equal the number of creditable points in its \
scheme entry; list alternatives and say "any N". Calculations: "M1" for the \
method with the working written out, "A1" for the correct answer with units.
Return ONLY JSON: {{"questions": [ ...the rewritten items, same JSON shape... ]}}

ITEMS AND THEIR FAULTS:
{items}"""

_KEEP = ("question_text", "options", "correct_answer", "parts", "marking_scheme",
         "marks", "table", "bloom_level", "command_verb")


def _public(q):
    keep = ("number", "type", "marks", "question_text", "options", "correct_answer",
            "parts", "marking_scheme", "outcome", "table")
    return {k: q[k] for k in keep if k in q}


def _apply_fix(orig, fixed):
    from questions.assessments import _normalise_scheme
    out = copy.deepcopy(orig)
    for k in _KEEP:
        if k in fixed and fixed[k] not in (None, "", [], {}):
            out[k] = fixed[k]
    if out.get("type") == "mcq":
        out["marks"] = 1
        out.pop("marking_scheme", None)
    else:
        out["marking_scheme"] = _normalise_scheme(out.get("marking_scheme"))
        total = sum(int(e.get("marks") or 0) for e in out["marking_scheme"])
        if total:
            out["marks"] = total
        out.pop("options", None)
        out.pop("correct_answer", None)
    return out


def _repair_round(flawed, subs, user):
    from questions.generation import generate_json
    from questions.assessments import SYSTEM
    topic = subs[0].topic
    items = "\n\n".join(json.dumps(_public(q), ensure_ascii=False)
                        + "\nFAULTS: " + "; ".join(iss) for q, iss in flawed)
    prompt = REPAIR_PROMPT.format(grade=topic.grade, subject=topic.subject.name, items=items)
    try:
        data = generate_json(prompt, SYSTEM, max_tokens=min(24000, 3000 + 1500 * len(flawed)),
                             task="assessment-repair", user=user)
    except Exception as e:
        logger.warning("item repair failed: %s", e)
        return {}
    got = {}
    for f in (data or {}).get("questions") or []:
        if isinstance(f, dict):
            try:
                got[int(f.get("number"))] = f
            except (TypeError, ValueError):
                continue
    return got


def _regenerate(q, issues, subs, user, description, keeping):
    from questions.review import _repair_one
    from questions.assessments import _validate
    t = q.get("type") or "structured"
    raw = _repair_one([(t, q.get("substrand") or "", "; ".join(issues))], subs,
                      count_by_type={t: 1}, description=description, user=user,
                      keeping=keeping)
    if not raw:
        return None
    new = _validate({"questions": raw[:1]}, subs).get("questions") or []
    return new[0] if new else None


def enforce_quality(data: dict, subs, *, user=None, description="",
                    repair_fn=None, regen_fn=None) -> dict:
    """Validate every item; repair up to MAX_REPAIR_ROUNDS, then regenerate."""
    repair_fn = repair_fn or _repair_round
    regen_fn = regen_fn or _regenerate
    qs = data.get("questions") or []
    for _round in range(MAX_REPAIR_ROUNDS):
        flawed = [(q, item_issues(q)) for q in qs]
        flawed = [(q, iss) for q, iss in flawed if iss]
        if not flawed:
            break
        fixes = repair_fn(flawed, subs, user) or {}
        for i, q in enumerate(qs):
            f = fixes.get(q.get("number"))
            if f:
                cand = _apply_fix(q, f)
                if len(item_issues(cand)) <= len(item_issues(q)):
                    qs[i] = cand
    still = [(i, q, item_issues(q)) for i, q in enumerate(qs)]
    for i, q, iss in still:
        if not iss:
            continue
        keeping = [o for o in qs if o is not q]
        try:
            new = regen_fn(q, iss, subs, user, description, keeping)
        except Exception as e:
            logger.warning("item regeneration failed: %s", e)
            new = None
        if new and len(item_issues(new)) < len(iss):
            new["number"] = q.get("number")
            qs[i] = new
        else:
            logger.info("Q%s kept with issues: %s", q.get("number"), "; ".join(iss))
    data["questions"] = qs
    data["total_marks"] = sum(int(q.get("marks") or 0) for q in qs)
    return data
