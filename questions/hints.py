"""The hint button: ONE hint per question, never the answer.

Written once per question by the cheap tutor route, grounded in the KICD
design, the knowledge bank (notes, past papers, question bank) and how
students actually go wrong on it - then stored and served to every student
for free. Editing the question rewrites it.

Every hint is checked before it is stored: if it contains the answer (the
right option's text or letter, an accepted answer, a run of the model
answer), it is rewritten once, and if it still leaks a safe general hint is
shown instead and nothing is stored.

Using a hint never changes marks. It halves the XP for that question.
"""
from __future__ import annotations

import hashlib
import logging
import re

logger = logging.getLogger("generation")

HINT_VERSION = "2"   # v2: nudges, never describes the answer; a second check rejects "telling" hints
MAX_HINTS_PER_HOUR = 80          # per student - generous, stops scripted abuse

SYSTEM = ("You are a Kenyan CBC teacher. You write ONE hint for a quiz question that "
          "nudges the learner toward the idea without ever giving the answer. "
          "Respond with VALID JSON ONLY.")

# Openers like "Mpendwa wangu," / "My dear student," - the hint is just the hint.
_GREETING = re.compile(r"^\s*(?:hey|hi|hello|habari|jambo|sasa)\b[^,.!:]{0,25}[,.!:]\s*", re.I)
_ADDRESS = re.compile(
    r"^\s*(?:(?:my\s+)?(?:dear\s+)?(?:student|learner|friend|pupil|champ)s?|"
    r"(?:mpendwa|mwanafunzi|rafiki|mwanangu)(?:\s+(?:wangu|mpendwa|mzuri|hodari))*)\s*[,.!:-]\s*",
    re.I)


def _clean(hint: str) -> str:
    from questions.ai_grading import _no_address
    hint = _no_address(_ADDRESS.sub("", _GREETING.sub("", hint))).strip()
    hint = hint[:1].upper() + hint[1:]
    return re.sub(r"!+$", ".", hint)


def content_version(q) -> str:
    parts = [HINT_VERSION, q.question_text or "", q.option_a or "", q.option_b or "", q.option_c or "",
             q.option_d or "", str(q.correct_answer or ""), str(q.correct_answers or ""),
             str(q.marking_scheme or ""), str(q.explanation or "")]
    for p in q.parts.all():
        parts += [p.question_text or "", str(p.correct_answer or ""), str(p.marking_scheme or "")]
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:16]


# ── what counts as giving the answer away ───────────────────────────────────

def _norm(t) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9.\- ]+", " ", re.sub(r"<[^>]+>", " ", str(t or "")).lower())).strip()


def _words(t) -> list:
    return re.findall(r"[a-z0-9]+", _norm(t))


def _answers(q) -> tuple[list, list]:
    """(short answers that must not appear, long model answers not to echo)."""
    from questions.ai_grading import _model_answer_from_scheme
    short, long_ = [], []

    def add(text):
        t = _norm(text)
        if not t:
            return
        (short if len(t.split()) <= 4 else long_).append(t)

    items = [q] + list(q.parts.all())
    for it in items:
        ca = str(getattr(it, "correct_answer", "") or "").strip()
        if getattr(it, "question_type", "") == "mcq" and ca[:1].upper() in "ABCD" and ca:
            add(getattr(it, f"option_{ca[:1].lower()}", ""))
        elif ca:
            add(ca)
        for a in (getattr(it, "correct_answers", None) or []):
            add(a)
        try:
            add(_model_answer_from_scheme(getattr(it, "marking_scheme", None)))
        except Exception:
            pass
    return short, long_


_GIVEAWAY = re.compile(
    r"\b(?:the\s+)?(?:correct\s+|right\s+)?(?:answer|option|choice)\s+(?:is|=|:)|"
    r"\b(?:option|choice|answer)\s*\(?(?-i:[A-D])\)?(?=[\s.,;:!?)]|$)|"
    r"\b(?:choose|pick|select)\s+\(?(?-i:[A-D])\)?(?=[\s.,;:!?)]|$)|"
    r"marking\s+scheme|\bknec\b|past\s+paper", re.I)


def leaks(hint: str, q) -> str:
    """Why this hint gives the answer away, or "" when it is safe."""
    h = _norm(hint)
    if not h:
        return "empty"
    if _GIVEAWAY.search(hint):
        return "it names or points at an option, or says what the answer is"
    short, long_ = _answers(q)
    for a in short:
        a = a.strip(" .")
        if re.fullmatch(r"-?\d+(?:\.\d+)?", a):
            if re.search(rf"(?<![\d.]){re.escape(a)}(?!\.?\d)", h):
                return f"it contains the answer {a}"
        elif len(a) >= 3 and re.search(rf"(?<![a-z0-9]){re.escape(a)}(?![a-z0-9])", h):
            return f"it contains the answer \"{a}\""
    words = _words(hint)
    grams = {" ".join(words[i:i + 6]) for i in range(len(words) - 5)}
    for a in long_:
        aw = a.split()
        if grams & {" ".join(aw[i:i + 6]) for i in range(len(aw) - 5)}:
            return "it repeats the model answer"
    return ""


JUDGE_SYSTEM = ("You check quiz hints for a Kenyan CBC teacher. A hint must nudge the learner's "
                "thinking, never hand them the answer. Respond with VALID JSON ONLY.")


def tells(hint: str, q) -> str:
    """The second check: does the hint state, describe or define the answer
    (so the learner no longer has to recall it)? Why, or "" when it only
    nudges. A check that fails to run lets the hint through."""
    from questions import tutor
    short, long_ = _answers(q)
    answer = "; ".join(short + long_)[:600]
    if not answer:
        return ""
    opts = ""
    if q.question_type == "mcq":
        opts = "\nOPTIONS:\n" + "\n".join(f"{k}: {getattr(q, 'option_' + k.lower())}" for k in "ABCD"
                                          if getattr(q, "option_" + k.lower()))
    prompt = f"""QUESTION:
{re.sub(r'<[^>]+>', ' ', q.question_text)}{opts}

THE ANSWER: {answer}

HINT SHOWN TO THE LEARNER: {hint}

Does this hint GIVE THE ANSWER AWAY - name it, describe its job or defining feature, give a
synonym, definition, first letter or other clue that makes the answer obvious - so the learner no
longer has to recall or work it out? A hint that only points to the topic, the key word in the
question, or the first step of the method does NOT give it away.

Return JSON: {{"gives_away": true or false, "why": "<short reason>"}}"""
    try:
        d = tutor._parse_json(tutor._write_content(JUDGE_SYSTEM, prompt, 200, task="hint"))
    except Exception as e:
        logger.warning("hint check for Q%s failed: %s", q.pk, e)
        return ""
    if d.get("gives_away") is True or str(d.get("gives_away")).lower() == "true":
        return "it describes the answer (" + str(d.get("why") or "")[:120] + ")"
    return ""


# ── writing a hint ──────────────────────────────────────────────────────────

def _fallback(q) -> str:
    from questions.ai_grading import _is_kiswahili
    area = q.substrand.name if q.substrand_id else q.topic.name
    verb = (q.command_verb or "").lower()
    if _is_kiswahili(q):
        return f"Soma swali tena polepole na upigie mstari neno kuu. Kumbuka ulichojifunza kuhusu {area}."
    if q.question_type in ("math",) or verb in ("calculate", "work out", "find", "evaluate", "solve"):
        return (f"Write down what the question gives you and what it asks for, then think about which "
                f"method from {area} links them. Work one step at a time.")
    if q.question_type == "mcq":
        return (f"Read every option carefully. Think about what you learnt in {area} and rule out "
                f"the options that do not fit what the question describes.")
    if verb in ("explain", "give reasons", "account for", "describe"):
        return f"Do not just name the idea - say why or how. Think about what you learnt in {area}."
    return f"Find the key word in the question, then recall what you learnt about it in {area}."


def _prompt(q, ref, kicd, mistakes, reject_reason="") -> str:
    from questions.ai_grading import _is_kiswahili
    opts = ""
    if q.question_type == "mcq":
        opts = "\nOPTIONS:\n" + "\n".join(f"{k}: {getattr(q, 'option_' + k.lower())}" for k in "ABCD"
                                          if getattr(q, "option_" + k.lower()))
    short, long_ = _answers(q)
    answer = "; ".join(short + long_)[:800] or "(see the reference material)"
    lang = ("Write the hint in clear, simple Kiswahili Sanifu." if _is_kiswahili(q)
            else "Write the hint in simple English.")
    parts_txt = ""
    if q.parts.exists():
        parts_txt = "\nPARTS:\n" + "\n".join(f"({p.part_label}) {p.question_text}" for p in q.parts.all())
    again = (f"\nYOUR LAST HINT WAS REJECTED because {reject_reason}. Write a different one that "
             f"does not do that.\n" if reject_reason else "")
    return f"""Grade {q.topic.grade} {q.topic.subject.name} - {q.topic.name}{(' / ' + q.substrand.name) if q.substrand_id else ''}

QUESTION:
{re.sub(r'<[^>]+>', ' ', q.question_text)}{opts}{parts_txt}

THE ANSWER (for you only - NEVER reveal it, not even part of it): {answer}

{kicd}

{ref}

{('HOW STUDENTS GO WRONG HERE: ' + mistakes) if mistakes else ''}
{again}
Write ONE hint. Rules:
- 1 or 2 short sentences, at most 30 words, pitched at Grade {q.topic.grade}.
- A hint is a NUDGE, not a clue to the answer: point to WHERE to look or HOW to think - the key
  word in the question, the topic or process to recall, the first step of the method. Asking the
  learner a guiding question is best (e.g. "Trace the path urine takes after it leaves the
  kidneys - where does it go next?").
- NEVER give the answer or any part of it: no correct word, number, option text or letter, and
  do not rule options in or out by letter.
- NEVER DESCRIBE the answer either: do not state its job, its defining feature, a synonym or a
  definition. BAD: "Think of the organ that stores urine until you go to the toilet." (that IS
  the answer in other words). BAD: "It starts with B." BAD: "It is the largest one."
- After reading the hint the learner must still have to RECALL or WORK OUT the answer themselves.
- If students commonly go wrong here, aim the hint at that misunderstanding.
- Never mention marks, marking schemes, KNEC or past papers.
- Start straight with the hint: no greeting, no "my student", "dear learner", "Mpendwa wangu",
  "Mwanafunzi" or any other way of addressing the learner, no cheering, no exclamation marks.
- {lang}

Return JSON: {{"hint": "..."}}"""


def _write(q) -> tuple[str, list, str]:
    """(hint, chunk ids, model) - a fallback hint has model "fallback"."""
    from questions import knowledge, tutor
    from questions.ai_routing import CURRENT, route_for, usable

    sub = q.substrand if q.substrand_id else None
    ref, used = knowledge.context_for(subject=q.topic.subject, grade=q.topic.grade, substrand=sub,
                                      topic=q.topic, query=q.question_text, notes=3, questions=2,
                                      bank=1, exclude_question=q, max_chars=2200)
    try:
        kicd = tutor._kicd_block(q.topic, sub)
    except Exception:
        kicd = ""
    mistakes = knowledge.common_mistakes(q)
    route = usable(route_for("tutor_lessons") or CURRENT["tutor_lessons"])
    reason = ""
    for _ in range(2):
        try:
            raw = tutor._write_content(SYSTEM, _prompt(q, ref, kicd[:1800], mistakes, reason), 400, task="hint")
            hint = _clean(re.sub(r"\s+", " ", str(tutor._parse_json(raw).get("hint") or "")).strip())
        except Exception as e:
            logger.warning("hint for Q%s failed: %s", q.pk, e)
            break
        reason = leaks(hint, q) or (tells(hint, q) if 8 <= len(hint) <= 400 else "")
        if not reason and 8 <= len(hint) <= 400:
            return hint, used, str(route)
        reason = reason or "it was empty or too long"
    return _fallback(q), [], "fallback"


def hint_for(q) -> str:
    """The stored hint, writing it the first time. Always returns a safe hint."""
    from django.db import IntegrityError
    from questions.models import QuestionHint

    ver = content_version(q)
    stored = QuestionHint.objects.filter(question=q).first()
    if stored and stored.content_version == ver and not leaks(stored.text, q):
        return _clean(stored.text)
    text, used, model = _write(q)
    if model == "fallback":
        return text                         # not stored: a real hint is tried next time
    try:
        QuestionHint.objects.update_or_create(
            question=q, defaults={"text": text, "content_version": ver, "sources": used, "model_used": model})
    except IntegrityError:
        pass
    return text
