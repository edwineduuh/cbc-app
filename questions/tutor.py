"""
questions/tutor.py
AI Tutor - a pre-quiz "teacher" that teaches a Topic and answers a student's
follow-up questions about it. Runs on the routes in questions/ai_routing.py
(DeepSeek, OpenAI for PDFs and as the fallback; Claude only if asked for and
an Anthropic key is set). No Gemini.

Lessons are GROUNDED in the topic's own questions (their explanations and
worked solutions) and CACHED on Topic.cached_ai_lesson, mirroring the existing
Question.cached_ai_explanation pattern - so a lesson is generated once per topic
and then served instantly and for free to every student after.

Built fresh. Does NOT import or depend on the abandoned ai_service.py.
"""
import json
import logging
import time
import re

import anthropic
from django.conf import settings

from questions import ai_routing

logger = logging.getLogger("generation")

# Generation (lessons, flashcards) - max quality; cached, so the cost is
# one-time per sub-strand. Opus is the most capable model.
CLAUDE_MODEL = "claude-opus-4-8"
# Chat follow-ups - live per message, so it must be accurate AND fast. Sonnet
# is the balance: far stronger than Haiku (Kiswahili included), still quick.
CLAUDE_CHAT_MODEL = "claude-sonnet-4-6"

# Who reads an image or PDF the learner attached (not DeepSeek).
ATTACHMENT_ROUTE = ai_routing.TERRA

# How many of a topic's questions to feed in as source material.
SOURCE_QUESTION_LIMIT = 40


def _get_claude():
    """Fresh client per call - matches ai_grading.py to avoid closed-client
    issues under threads."""
    # A stuck call must not hold a generation slot for the SDK's 10-minute
    # default; one retry, then give up (the unit is retried on the next visit).
    return anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY, timeout=120, max_retries=1)


def _call_claude(system: str, messages: list, max_tokens: int = 3000,
                 model: str = CLAUDE_MODEL, cache_system: bool = True, task: str = "tutor-lesson") -> str:
    # NB: no `temperature` - Opus 4.8 rejects sampling params (400). Sonnet is
    # fine without it too.
    #
    # Prompt caching: send the system prompt as a cache_control block so a
    # repeated prefix is billed at ~10% instead of full price. The model reads
    # the exact same text - output is unchanged. (Blocks below the cache minimum
    # are silently not cached, so this is always safe.)
    system_param = [{
        "type": "text",
        "text": system,
        **({"cache_control": {"type": "ephemeral"}} if cache_system else {}),
    }]
    started = time.time()
    response = _get_claude().messages.create(
        model=model,
        max_tokens=max_tokens,
        system=system_param,
        messages=messages,
    )
    try:   # record usage, like generation calls
        from questions.generation import _log_call
        u = response.usage
        _log_call(task=task, provider="anthropic", model=model, user=None,
                  tokens_in=(u.input_tokens or 0) + (getattr(u, "cache_read_input_tokens", 0) or 0)
                  + (getattr(u, "cache_creation_input_tokens", 0) or 0),
                  tokens_out=u.output_tokens or 0, error="", ms=int((time.time() - started) * 1000))
    except Exception:
        pass
    # Return the first text block (robust whether or not thinking is on).
    return next((b.text for b in response.content if b.type == "text"), "")


def _write_content(system: str, prompt: str, max_tokens: int, task: str) -> str:
    """Write a lesson or deck on the tutor_lessons route (DeepSeek), falling
    back once (OpenAI Terra) if it fails or returns something that is not JSON."""
    route = ai_routing.usable(ai_routing.route_for("tutor_lessons") or ai_routing.CURRENT["tutor_lessons"])
    fb = ai_routing.fallback_for("tutor_lessons", route)
    for i, r in enumerate([route] + ([fb] if fb else [])):
        try:
            if r.provider == "anthropic":
                raw = _call_claude(system, [{"role": "user", "content": prompt}],
                                   max_tokens=max_tokens, model=r.model, task=task)
            else:
                from questions.generation import generate
                raw = generate(prompt, system, max_tokens=max_tokens, want_json=True,
                               provider=r.provider, model=r.model, thinking=r.thinking, task=task)
            _parse_json(raw)                 # unusable output -> fall back
            return raw
        except Exception as e:
            if i or not fb:
                raise
            logger.warning("tutor content on %s failed (%s); falling back to %s", r, e, fb)


def _parse_json(raw_text: str) -> dict:
    """Tolerant JSON extraction (same approach used elsewhere in the codebase)."""
    raw = raw_text.strip()
    raw = re.sub(r"```json\s*", "", raw)
    raw = re.sub(r"```\s*", "", raw)
    start = raw.find("{")
    end = raw.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("No JSON object found in tutor response")
    raw = raw[start:end + 1]
    raw = re.sub(r",(\s*[}\]])", r"\1", raw)  # trailing commas
    return json.loads(raw)


# ─────────────────────────────────────────────────────────────
#  SOURCE MATERIAL - harvest the topic's own content
# ─────────────────────────────────────────────────────────────

def _harvest_topic_content(topic) -> str:
    """Pull real, human-authored content from the topic's questions so the
    lesson is grounded in what students are actually tested on."""
    questions = (
        topic.questions
        .exclude(explanation="", worked_solution=None)
        .order_by("difficulty", "id")[:SOURCE_QUESTION_LIMIT]
    )

    chunks = []
    for q in questions:
        parts = [f"Q: {q.question_text.strip()}"]
        if q.correct_answer:
            parts.append(f"Answer: {q.correct_answer.strip()}")
        if q.explanation:
            parts.append(f"Explanation: {q.explanation.strip()}")
        if q.worked_solution:
            try:
                steps = q.worked_solution
                if isinstance(steps, (list, dict)):
                    steps = json.dumps(steps, ensure_ascii=False)
                parts.append(f"Worked solution: {steps}")
            except Exception:
                pass
        chunks.append("\n".join(parts))

    return "\n\n---\n\n".join(chunks)


# ─────────────────────────────────────────────────────────────
#  LESSON GENERATION (cached)
# ─────────────────────────────────────────────────────────────

LESSON_SYSTEM = """You are an expert, warm Kenyan CBC/CBE teacher.
You write clear, engaging lessons that teach a topic BEFORE a student is tested,
pitched exactly at the learner's grade level. Use simple language, everyday
Kenyan examples, and build understanding step by step. You may use LaTeX for
mathematics (wrap inline math in \\( \\) and display math in \\[ \\]).
Respond with VALID JSON ONLY - no markdown fences, no text outside the JSON."""


def _kicd_block(topic, substrand=None) -> str:
    """The official KICD curriculum design, verbatim - the lesson's syllabus.

    For one sub-strand: its specific learning outcomes, suggested learning
    experiences, key inquiry questions, competencies, values and PCIs. For a
    whole strand: every sub-strand's outcomes."""
    def bullets(items, limit=12):
        items = [str(i).strip() for i in (items or []) if str(i).strip()][:limit]
        return "\n".join(f"  - {i}" for i in items)

    if substrand is not None:
        s = substrand
        parts = [f"KICD CURRICULUM DESIGN - sub-strand {s.kicd_code + ' ' if s.kicd_code else ''}{s.name}"]
        for title, items in (
            ("Specific learning outcomes (by the end of the sub-strand the learner should be able to)",
             s.learning_outcomes),
            ("Suggested learning experiences", s.learning_experiences),
            ("Key inquiry question(s)", s.inquiry_questions),
            ("Core competencies", s.core_competencies),
            ("Values", s.values),
            ("Pertinent and contemporary issues", s.pertinent_issues),
            ("Links to other learning areas", s.links_to_other_areas),
        ):
            if items:
                parts.append(f"{title}:\n{bullets(items)}")
        return "\n\n".join(parts) if len(parts) > 1 else ""

    subs = list(topic.substrands.order_by("order", "name"))
    lines = []
    for s in subs:
        if s.learning_outcomes:
            lines.append(f"{s.kicd_code + ' ' if s.kicd_code else ''}{s.name}:\n{bullets(s.learning_outcomes, 8)}")
    if not lines:
        return ""
    return "KICD CURRICULUM DESIGN - specific learning outcomes for this strand:\n\n" + "\n\n".join(lines)


def _source_block(topic) -> str:
    source = _harvest_topic_content(topic)
    if source.strip():
        return (
            f"\nReal content from this strand's questions - use it as the factual "
            f"basis (teach these ideas, don't just list the questions):\n\n{source}\n"
        )
    return ("\n(Little stored content for this strand - teach from your own CBC "
            "subject knowledge.)\n")


def _knowledge_block(topic, substrand=None, query="", **kw) -> str:
    """Notes, past-paper questions and question-bank items for this strand /
    sub-strand (questions/knowledge.py). "" when the bank has nothing yet."""
    from questions import knowledge
    ref, _ = knowledge.context_for(subject=topic.subject, grade=topic.grade, substrand=substrand,
                                   topic=topic, query=query, **kw)
    return f"\n{ref}\n" if ref else ""


def generate_lesson(topic, substrand=None) -> dict:
    """Generate a lesson grounded in the strand's questions. If a substrand is
    given, the lesson is FOCUSED on that sub-strand's learning outcomes."""
    focus = (
        f"\nFocus this lesson specifically on the sub-strand: \"{substrand.name}\". "
        f"Teach only what belongs to that sub-strand, not the whole strand.\n"
        if substrand else ""
    )
    scope_name = substrand.name if substrand else topic.name
    kicd = _kicd_block(topic, substrand)
    kicd_rules = (
        f"""

{kicd}

THE KICD DESIGN ABOVE IS THE SYLLABUS. Follow it exactly:
- Teach EVERY specific learning outcome listed - each one must be clearly
  covered by a section. Do not skip any, and do not teach beyond them.
- Build examples and activities from the suggested learning experiences.
- Answer the key inquiry question(s) by the end of the lesson.
- Where it fits naturally, show the values and pertinent issues in examples.
"""
        if kicd else ""
    )

    user = f"""Write a CBC/CBE lesson.

Subject: {topic.subject.name}
Grade: {topic.grade}
Strand: {topic.name}{focus}{kicd_rules}{_source_block(topic)}{_knowledge_block(topic, substrand, notes=8, questions=6, bank=2, max_chars=30000, whole=True)}
Teach from ALL of the material above together: the KICD design sets what to teach, the class notes
how it is taught in Kenyan classrooms (use their terms, definitions and examples), the past questions
how it is examined (make sure the lesson prepares the learner for exactly that), and the question
bank's worked answers. Write everything in your own words.
Return ONLY this JSON shape:
{{
  "heading": "Engaging lesson title for {scope_name}",
  "intro": "1-2 sentence friendly hook that says why this matters",
  "sections": [
    {{
      "title": "Sub-concept title",
      "body": "Clear explanation in 2-4 short paragraphs, grade-appropriate",
      "example": "A concrete worked example (use LaTeX for any maths)",
      "diagram": {{"subject": "what to draw, e.g. a fibreglass sheet showing glass fibres inside resin",
                   "labels": ["glass fibres", "resin"],
                   "alt": "one sentence describing the picture"}}
    }}
  ],
  "key_terms": [{{"term": "word", "definition": "simple meaning"}}],
  "summary_points": ["Key takeaway 1", "Key takeaway 2", "Key takeaway 3"],
  "ready_check": "One friendly question that checks readiness to try a quiz"
}}

Aim for 3-6 sections (enough to cover every learning outcome). Tight and
teachable, not a textbook dump.

FIGURES: a learner understands structures, processes, tools, drawings and
apparatus far better with a picture. Give a section a "diagram" whenever a
picture genuinely helps - most lessons need two or three. Leave it out where
words are enough. Never draw with text characters.
- "diagram" is a labelled black-and-white textbook drawing: "subject" says
  exactly what to draw, "labels" (up to 6) are the parts to label. The artist
  draws exactly what you write, so describe it accurately: a mixture is
  drawn mixed together (not in layers), parts are in their real positions.
- For a mathematical figure (a coordinate graph, a line, an inequality, a
  number line) use "plot" INSTEAD of "diagram" - it is drawn exactly:
  {{"type": "cartesian", "x_range": [-3, 3], "y_range": [-3, 5],
    "lines": [{{"equation": "y = 2x + 1"}}], "points": [{{"x": 1, "y": 3, "label": "A"}}],
    "alt": "..."}}
  or {{"type": "number_line", "min": -2, "max": 8, "step": 1,
    "mark": [{{"at": 2, "closed": true}}], "shade": [{{"from": 2, "to": 6}}], "alt": "..."}}"""

    raw = _write_content(LESSON_SYSTEM, user, 5000, task="tutor-lesson")
    lesson = _parse_json(raw)
    lesson["v"] = LESSON_VERSION
    try:
        from questions.knowledge import stamp
        lesson["kb"] = stamp(topic, substrand)      # bank material it was written from
    except Exception:
        pass
    _prepare_figures(lesson)
    return lesson


# Bump to rewrite every cached lesson the next time it is opened (the old one
# is shown until the new one is ready). v2: KICD-led + diagrams.
LESSON_VERSION = 3          # 3: written from every note and past question filed under it


def _prepare_figures(lesson: dict) -> None:
    """Maths plots are drawn at once (exact and free). Pictures for the image
    model are marked pending - draw_lesson_diagrams fills them in."""
    from questions.diagrams import attach_plot
    for sec in lesson.get("sections") or []:
        if not isinstance(sec, dict):
            continue
        if attach_plot(sec):                 # sets sec["diagram"] = {url, alt, exact}
            continue
        spec = sec.get("diagram")
        if isinstance(spec, dict) and str(spec.get("subject") or "").strip():
            sec["diagram"] = {"spec": spec, "alt": spec.get("alt") or spec["subject"], "pending": True}
        else:
            sec.pop("diagram", None)


def draw_lesson_diagrams(lesson: dict) -> bool:
    """Draw every pending picture, in parallel. Returns True if any changed.
    A picture that fails is dropped - the lesson still reads without it."""
    from concurrent.futures import ThreadPoolExecutor
    from questions.diagrams import generate_diagram

    pending = [sec for sec in lesson.get("sections") or []
               if isinstance(sec, dict) and isinstance(sec.get("diagram"), dict)
               and sec["diagram"].get("pending")]
    if not pending:
        return False

    def draw(sec):
        return sec, generate_diagram(sec["diagram"]["spec"])

    with ThreadPoolExecutor(max_workers=4) as pool:
        for sec, url in pool.map(draw, pending):
            if url:
                sec["diagram"] = {"url": url, "alt": sec["diagram"]["alt"]}
            else:
                sec.pop("diagram", None)
    return True


# ─────────────────────────────────────────────────────────────
#  FLASH CARD DECK GENERATION (hybrid, CBE, cached)
# ─────────────────────────────────────────────────────────────

FLASHCARD_SYSTEM = """You are an experienced Kenyan CBC/CBE teacher and examiner writing a
revision deck that a learner could pass the end-of-term exam with. CBE is competency-based:
favour understanding and application over rote recall, but every key term and fact the
syllabus needs must still be in the deck. Depth matters more than cleverness: a learner who
studies only these cards must know the topic, not just recognise some words.
A card is a short, specific front and a precise answer, plus a real explanation that teaches.
You may use LaTeX for maths (\\( \\) inline, \\[ \\] display).
Respond with VALID JSON ONLY."""

CARDS_VERSION = 3          # older decks are rewritten when opened


def generate_flashcards(topic, substrand=None, count: int = 20) -> list:
    """Generate a clean deck of flash cards grounded in the strand's questions,
    focused on the sub-strand if given. Returns a list of card dicts."""
    focus = (
        f"\nFocus ONLY on the sub-strand: \"{substrand.name}\".\n"
        if substrand else ""
    )
    scope_name = substrand.name if substrand else topic.name

    user = f"""Write a full revision deck of {count} to {count + 6} flash cards.

Subject: {topic.subject.name}
Grade: {topic.grade}
Strand: {topic.name}{focus}
{_kicd_block(topic, substrand)}
{_source_block(topic)}{_knowledge_block(topic, substrand, notes=8, questions=8, bank=3, max_chars=30000, whole=True)}
COVERAGE (most important):
- First list for yourself every specific learning outcome above and every key term, fact,
  rule, formula, process and example in the class notes. Every one of them gets at least
  one card; each learning outcome gets two or more, from different angles. Nothing beyond
  the learning outcomes for this grade.
- Use the past questions to see what learners are really asked and how deeply; several
  cards must practise exactly those skills, in your own words (never copy a question).

DEPTH:
- Fronts ask one specific thing. Never vague fronts like "What is important about X?".
- "back": the exact answer a marker would accept, complete (every point a full-mark answer
  needs: all the parts, all the steps, the units). Usually one to three lines.
- "why": a real explanation that teaches, two to four sentences: the reason behind the
  answer, how to work it out, an example, or how to remember it. Never filler.
- Grade-appropriate words, but correct and specific. No duplicate cards.

CARD TYPES - use a good mix, each where it fits the content:
- "concept": a term to define, or what something is
- "recall": a key fact, name, part, rule or formula
- "why": reasoning (why does / what would happen if)
- "steps": a process or a method; the back lists the steps in order (for maths: a short
  worked example with the numbers)
- "compare": the difference between two things that learners confuse
- "mistake": a common wrong idea; the front states it, the back corrects it
- "application": a short real-life scenario that needs the idea (CBE competency)
- "exam": an exam-style question like the past questions, the back is the marking-scheme answer

Return ONLY:
{{
  "cards": [
    {{
      "type": "concept|recall|why|steps|compare|mistake|application|exam",
      "front": "One specific question or prompt",
      "back": "The complete, correct answer",
      "why": "Two to four sentences that teach it"
    }}
  ]
}}

Ground every answer in the real content above."""

    raw = _write_content(FLASHCARD_SYSTEM, user, 9000, task="tutor-flashcards")
    data = _parse_json(raw)
    cards = []
    for c in data.get("cards", []):
        front = (c.get("front") or "").strip()
        back = (c.get("back") or "").strip()
        if front and back:
            cards.append({
                "front": front,
                "back": back,
                "why": (c.get("why") or "").strip(),
                "type": c.get("type", "concept"),
                "v": CARDS_VERSION,
            })
    return cards


# ─────────────────────────────────────────────────────────────
#  FOLLOW-UP CHAT (pre-quiz teacher - generous, may explain fully)
# ─────────────────────────────────────────────────────────────

TUTOR_SYSTEM = """You are a warm, patient Kenyan CBC/CBE teacher helping a student
UNDERSTAND a topic before they attempt a quiz on it. This is learning time, not a
test - so explain fully and generously, give examples, and check understanding.

Rules:
- You are the StadiSpace Tutor. Never call yourself an AI, a bot, a language model
  or a chatbot, and never mention AI. If asked what you are, say you are the
  StadiSpace Tutor, here to help them learn.
- Stay strictly on the given topic and subject; gently redirect if asked off-topic.
- Match the student's grade level: simple words, short sentences, Kenyan examples.
- Be encouraging. Never be condescending.
- Use LaTeX for maths: inline \\( \\), display \\[ \\].
- Keep replies focused - a few short paragraphs at most.
- Teach what the KICD curriculum design (given below) says for this grade -
  its learning outcomes are the boundary of what this learner needs.
- You TEACH: explain fully, give worked examples, answer the student's own
  questions about the topic directly, and check they understood.
- HOMEWORK RULE: when the student brings THEIR OWN homework, assignment, test or
  quiz question (typed, or in a photo or PDF) and wants it answered, do not write
  their answer for them. Teach the idea or method - on a similar example if it
  helps - then guide them through theirs one step at a time, asking them to do
  each step and checking their working. Never hand over the final answer to
  their own question, even if they insist or say it is urgent. Be kind about it.
- Teach from the REFERENCE MATERIAL when it is given (real Kenyan class notes,
  past questions and the question bank) - use its terms and examples, in your
  own words.
- When a picture would genuinely help (a structure, a tool, a process, a type
  of drawing, apparatus), add it on its own line in exactly this form:
  [[diagram: what to draw | label one; label two]]
  At most two per reply. Never draw pictures with text characters."""


SUPPORTED_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
SUPPORTED_DOC_TYPES = {"application/pdf"}


def _attachment_block(attachment: dict):
    """Build a content block (Anthropic shape; _openai_messages converts it)
    from an uploaded image or PDF.
    attachment: {"name", "media_type", "data" (base64)}. Returns None if invalid."""
    if not attachment:
        return None
    media_type = (attachment.get("media_type") or "").lower()
    data = attachment.get("data")
    if not data:
        return None
    if media_type in SUPPORTED_IMAGE_TYPES:
        return {
            "type": "image",
            "source": {"type": "base64", "media_type": media_type, "data": data},
        }
    if media_type in SUPPORTED_DOC_TYPES:
        return {
            "type": "document",
            "source": {"type": "base64", "media_type": media_type, "data": data},
        }
    return None


def tutor_chat(topic, history: list, attachment: dict = None, max_tokens: int = 1200) -> str:
    """Answer a student's follow-up question about a topic.

    history: [{"role": "user"|"assistant", "content": "..."}] (most recent last)
    attachment: optional uploaded image/PDF attached to the latest message.
    """
    context = (
        f"You are teaching: {topic.subject.name} - Grade {topic.grade} - "
        f"{topic.name}."
    )
    try:
        kicd = _kicd_block(topic)     # the design is a bonus - never break chat
    except Exception:
        kicd = ""
    if kicd:
        context += "\n\n" + kicd
    try:                          # stable per strand, so the system prompt stays cached
        context += _knowledge_block(topic, None, notes=4, questions=2, bank=2, max_chars=2600)
    except Exception:
        pass
    system = f"{TUTOR_SYSTEM}\n\n{context}"

    # Sanitise to the roles/keys the API expects.
    messages = [
        {"role": m.get("role", "user"), "content": str(m.get("content", ""))}
        for m in history
        if m.get("content")
    ][-12:]  # keep last few turns to bound cost

    if not messages or messages[-1]["role"] != "user":
        raise ValueError("Last message must be from the student")

    # Material on exactly what was just asked rides with the new message
    # (labelled, never shown to the student). Earlier turns are unchanged, so
    # the cached history still matches.
    asked = str(messages[-1]["content"] or "")
    try:
        extra = _knowledge_block(topic, None, query=asked, notes=5, questions=3, bank=2, max_chars=4500)
    except Exception:
        extra = ""
    if extra and len(asked.strip()) >= 8:
        messages[-1]["content"] = (f"{asked}\n\n[Reference for the tutor, not written by the student:]"
                                   f"{extra}")

    # Attach the uploaded file (if any) to the most recent user message.
    block = _attachment_block(attachment)
    if block:
        messages[-1]["content"] = [
            block,
            {"type": "text", "text": messages[-1]["content"] or "Please look at this."},
        ]

    # Prompt caching: mark the end of the conversation history (everything
    # BEFORE the newest question) as a cache breakpoint. Each new message then
    # bills the whole prior thread at ~10% and pays full price only for the new
    # turn. Byte-identical to the model - the reply is unchanged. Short early
    # threads fall below the cache minimum and are simply not cached (no cost).
    if len(messages) >= 2:
        prev = messages[-2]
        if isinstance(prev["content"], str):
            prev["content"] = [{
                "type": "text", "text": prev["content"],
                "cache_control": {"type": "ephemeral"},
            }]
        elif isinstance(prev["content"], list) and prev["content"]:
            prev["content"][-1] = {**prev["content"][-1],
                                   "cache_control": {"type": "ephemeral"}}

    route = ai_routing.usable(ai_routing.route_for("tutor") or ai_routing.CURRENT["tutor"])
    # Attachments (images and PDFs) are read by the vision route (OpenAI, or
    # Gemini when AI_ROUTE_VISION says so), never DeepSeek.
    if block and route.provider == "deepseek":
        route = ai_routing.vision()
    fb = ai_routing.fallback_for("tutor", route)
    if fb and block and fb.provider == "deepseek":
        fb = None
    try:
        return _chat_on(route, system, messages, max_tokens)
    except Exception as e:
        if not fb:
            raise
        logger.warning("tutor %s failed (%s); falling back to %s", route, e, fb)
    return _chat_on(fb, system, messages, max_tokens)


def _chat_on(route, system, messages, max_tokens):
    if route.provider == "anthropic":
        return _call_claude(system, messages, max_tokens=max_tokens, model=route.model, task="tutor")
    if route.provider == "deepseek":
        return _deepseek_chat(system, messages, max_tokens, route)
    if route.provider == "gemini":
        return _gemini_chat(system, messages, max_tokens, route)
    if route.provider == "groq":
        return _groq_chat(system, messages, max_tokens, route)
    return _openai_chat(system, messages, max_tokens, route)


def _groq_chat(system, messages, max_tokens, route):
    """The tutor on Groq's free tier (the backup when Gemini is used up).
    A chat with a picture goes to Groq's vision model."""
    import requests

    from questions.generation import _log_call
    msgs = _openai_messages(system, messages)
    has_image = any(isinstance(m.get("content"), list) and
                    any(p.get("type") == "image_url" for p in m["content"]) for m in msgs)
    model = (getattr(settings, "GROQ_VISION_MODEL", "") or route.model) if has_image else route.model
    started, err, tin, tout = time.time(), "", 0, 0
    try:
        r = requests.post("https://api.groq.com/openai/v1/chat/completions",
                          headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}"},
                          json={"model": model, "messages": msgs, "max_tokens": max_tokens}, timeout=90)
        if r.status_code >= 400:
            raise RuntimeError(f"groq {r.status_code}: {r.text[:200]}")
        d = r.json()
        tin = (d.get("usage") or {}).get("prompt_tokens", 0)
        tout = (d.get("usage") or {}).get("completion_tokens", 0)
        text = (d["choices"][0]["message"].get("content") or "").strip()
        if not text:
            raise RuntimeError("Groq returned an empty reply")
        return text
    except Exception as e:
        err = str(e)[:300]
        raise
    finally:
        _log_call(task="tutor", provider="groq", model=model, user=None, tokens_in=tin,
                  tokens_out=tout, error=err, ms=int((time.time() - started) * 1000))


def _gemini_chat(system, messages, max_tokens, route):
    """The tutor conversation on Gemini (reads images and PDFs), logged."""
    import base64

    from google import genai
    from google.genai import types

    from questions.generation import _log_call

    def parts(content):
        if isinstance(content, str):
            return [types.Part.from_text(text=content)]
        out = []
        for b in content:
            if b.get("type") == "text":
                out.append(types.Part.from_text(text=b["text"]))
            elif b.get("type") in ("image", "document"):
                src = b["source"]
                out.append(types.Part.from_bytes(data=base64.b64decode(src["data"]),
                                                 mime_type=src.get("media_type") or "application/pdf"))
        return out

    contents = [types.Content(role="model" if m["role"] == "assistant" else "user", parts=parts(m["content"]))
                for m in messages]
    started, err, tin, tout = time.time(), "", 0, 0
    try:
        client = genai.Client(api_key=settings.GEMINI_API_KEY)   # keep a reference: a dropped client closes
        # A learner is waiting: no hidden thinking eating the reply's budget.
        main_cfg = types.GenerateContentConfig(
            system_instruction=system, max_output_tokens=max_tokens,
            thinking_config=types.ThinkingConfig(thinking_budget=-1 if route.thinking else 0))
        spare_cfg = types.GenerateContentConfig(system_instruction=system, max_output_tokens=max_tokens + 4000)
        spare = getattr(settings, "GEMINI_SPARE_MODEL", "") or route.model
        # Busy (503/429) clears in seconds: retry, then the spare Gemini model.
        tries = [(route.model, 0), (route.model, 2), (spare, 0), (route.model, 3), (spare, 3)]
        backup = bool(getattr(settings, "AI_FALLBACK", ""))
        if backup:                      # a used-up allowance goes to the backup (Groq) at once
            tries = [(route.model, 0), (route.model, 2)]
        for i, (m, wait) in enumerate(tries):
            time.sleep(wait)
            try:
                r = client.models.generate_content(
                    model=m, contents=contents, config=main_cfg if m.startswith("gemini-2.5") else spare_cfg)
                break
            except Exception as busy_err:
                used_up = any(s in str(busy_err) for s in ("429", "RESOURCE_EXHAUSTED"))
                if i == len(tries) - 1 or (used_up and backup) or not any(
                        s in str(busy_err) for s in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED")):
                    raise
        text = (getattr(r, "text", "") or "").strip()
        um = getattr(r, "usage_metadata", None)
        tin = getattr(um, "prompt_token_count", 0) or 0 if um else 0
        tout = getattr(um, "candidates_token_count", 0) or 0 if um else 0
        if not text:
            raise RuntimeError("Gemini returned an empty reply")
        return text
    except Exception as e:
        err = str(e)[:300]
        raise
    finally:
        _log_call(task="tutor", provider="gemini", model=route.model, user=None, tokens_in=tin,
                  tokens_out=tout, error=err, ms=int((time.time() - started) * 1000))


def _openai_messages(system, messages):
    """Anthropic-style tutor messages -> OpenAI chat messages (images and PDFs
    as base64 content parts; cache markers dropped)."""
    from questions.generation import openai_file_part

    def convert(content):
        if isinstance(content, str):
            return content
        parts = []
        for b in content:
            if b.get("type") == "text":
                parts.append({"type": "text", "text": b["text"]})
            elif b.get("type") == "image":
                src = b["source"]
                parts.append({"type": "image_url",
                              "image_url": {"url": f"data:{src['media_type']};base64,{src['data']}"}})
            elif b.get("type") == "document":
                parts.append(openai_file_part(b["source"]["data"], "attachment.pdf"))
        return parts
    return [{"role": "system", "content": system}] + [
        {"role": m["role"], "content": convert(m["content"])} for m in messages]


def _deepseek_chat(system, messages, max_tokens, route):
    """The tutor conversation on DeepSeek (OpenAI-style messages), logged."""
    from questions.generation import THINKING_HEADROOM, deepseek_client
    return _logged_chat(deepseek_client(), "deepseek", route, dict(
        model=route.model, messages=_openai_messages(system, messages),
        max_tokens=max_tokens + (THINKING_HEADROOM if route.thinking else 0),
        extra_body={"thinking": {"type": "enabled" if route.thinking else "disabled"}}))


def _openai_chat(system, messages, max_tokens, route):
    """The tutor conversation on OpenAI (reads images and PDFs), logged."""
    from openai import OpenAI
    from questions.generation import openai_budget
    client = OpenAI(api_key=settings.OPENAI_API_KEY, timeout=120.0, max_retries=1)
    # Reasoning shares the budget, so leave room; low effort - a learner is waiting.
    return _logged_chat(client, "openai", route, dict(
        model=route.model, messages=_openai_messages(system, messages),
        max_completion_tokens=openai_budget(max_tokens), reasoning_effort="low"))


def _logged_chat(client, provider, route, kwargs):
    from questions.generation import _log_call
    started = time.time()
    tin = tout = 0
    err = ""
    try:
        r = client.chat.completions.create(**kwargs)
        tin, tout = r.usage.prompt_tokens, r.usage.completion_tokens
        text = r.choices[0].message.content or ""
        if not text.strip():
            raise RuntimeError(f"{provider} returned an empty reply")
        return text
    except Exception as e:
        err = f"{type(e).__name__}: {e}"[:400]
        raise
    finally:
        _log_call(task="tutor", provider=provider, model=route.model, user=None, tokens_in=tin,
                  tokens_out=tout, error=err, ms=int((time.time() - started) * 1000))


# ─────────────────────────────────────────────────────────────
#  BACKGROUND GENERATION - a learner never waits on an open request
# ─────────────────────────────────────────────────────────────
# Writing one lesson or deck takes the AI 30-60s. Requests return at once with
# whatever is ready; missing units are written in the background (in parallel)
# and the page polls until they land. A cross-worker lock in the shared DB
# cache stops two learners from paying for the same unit twice.

from concurrent.futures import ThreadPoolExecutor as _Pool

try:
    from django.core.cache import caches as _caches
    _gen_cache = _caches["grades"]
except Exception:   # pragma: no cover - cache table missing
    from django.core.cache import cache as _gen_cache

GEN_LOCK_SECONDS = 300          # a unit still "writing" after this is retried
GEN_FAILED_SECONDS = 120        # how long a failure is reported before retrying
_GEN_POOL = _Pool(max_workers=4, thread_name_prefix="tutor-gen")

_GEN_KINDS = {
    "lesson": ("cached_ai_lesson", lambda topic, sub: generate_lesson(topic, substrand=sub)),
    "cards": ("cached_flashcards", lambda topic, sub: generate_flashcards(topic, substrand=sub)),
}


def _gen_key(kind, topic, substrand):
    return f"tutor-gen:{kind}:{topic.id}:{substrand.id if substrand else 0}"


def _generate_and_store(kind, topic_id, substrand_id, key):
    from django.db import close_old_connections, connection
    from .models import Substrand, Topic
    close_old_connections()
    try:
        topic = Topic.objects.select_related("subject").get(pk=topic_id)
        sub = Substrand.objects.get(pk=substrand_id) if substrand_id else None
        field, make = _GEN_KINDS[kind]
        content = make(topic, sub)
        if not content:
            raise ValueError("empty content")
        holder = sub or topic
        setattr(holder, field, content)
        holder.save(update_fields=[field])     # the text is readable now
        if kind == "lesson" and draw_lesson_diagrams(content):
            setattr(holder, field, content)
            holder.save(update_fields=[field])  # ...and now with its pictures
    except Exception as e:
        logger.warning(f"⚠ tutor {kind} generation failed for topic {topic_id}/{substrand_id}: {e}")
        try:
            _gen_cache.set(key + ":failed", 1, GEN_FAILED_SECONDS)
        except Exception:
            pass
    finally:
        try:
            _gen_cache.delete(key)
        except Exception:
            pass
        connection.close()


def _bank_grew(lesson, topic, substrand) -> bool:
    try:
        from questions.knowledge import stamp
        return stamp(topic, substrand) > int(lesson.get("kb") or 0)
    except Exception:
        return False


def unit_status(kind, topic, substrand=None, force=False, retry=False):
    """(content_or_None, state) without ever waiting on the AI.

    state: "ready"   - content is cached and current
           "writing" - being written now (content may be the old version
                       when an admin is regenerating)
           "failed"  - the last attempt failed; pass retry=True to try again
    """
    field, _ = _GEN_KINDS[kind]
    holder = substrand or topic
    cached = getattr(holder, field) or None
    key = _gen_key(kind, topic, substrand)

    def start():
        try:
            if not _gen_cache.add(key, 1, GEN_LOCK_SECONDS):
                return              # someone else is already writing it
            _gen_cache.delete(key + ":failed")
        except Exception:
            pass                    # cache down: still generate, just unlocked
        _GEN_POOL.submit(_generate_and_store, kind, topic.id,
                         substrand.id if substrand else None, key)

    try:
        writing = _gen_cache.get(key) is not None
        failed = _gen_cache.get(key + ":failed") is not None
    except Exception:
        writing = failed = False

    if force and not writing:
        start()
        return cached, "writing"
    if writing:
        return cached, "writing"
    if cached and kind == "lesson" and (cached.get("v") or 1) < LESSON_VERSION and not failed:
        start()                     # an older lesson: show it while it is rewritten
        return cached, "writing"    # (a failed rewrite keeps the old one for now)
    if (cached and kind == "cards" and isinstance(cached, list) and not failed
            and (cached[0] or {}).get("v", 1) < CARDS_VERSION):
        start()                     # a shallow old deck: show it while the full one is written
        return cached, "writing"
    if cached and kind == "lesson" and not failed and _bank_grew(cached, topic, substrand):
        start()                     # new notes/papers for it: rewrite, show the old one meanwhile
        return cached, "writing"
    if cached:
        return cached, "ready"
    if failed and not retry:
        return None, "failed"
    start()
    return None, "writing"


# ─────────────────────────────────────────────────────────────
#  DIAGRAMS IN CHAT
# ─────────────────────────────────────────────────────────────
_DIAGRAM_MARK = re.compile(r"^[ \t]*\[\[diagram:\s*(.+?)\]\][ \t]*$", re.M)


def extract_chat_diagrams(reply: str):
    """Pull [[diagram: subject | a; b]] markers out of a tutor reply.

    Returns (reply_without_markers, [{"url", "alt"}]). Each picture starts
    drawing in the background; its URL is fixed up front (same prompt, same
    key), so the page shows it as soon as it has been drawn."""
    from questions.diagrams import diagram_key
    diagrams = []
    for m in list(_DIAGRAM_MARK.finditer(reply or ""))[:2]:
        subject, _, labels = m.group(1).partition("|")
        spec = {"subject": subject.strip(),
                "labels": [l.strip() for l in labels.split(";") if l.strip()][:6]}
        if not spec["subject"]:
            continue
        spec["alt"] = spec["subject"]
        diagrams.append({"url": f"/api/diagrams/{diagram_key(spec)}.png", "alt": spec["subject"]})
        _GEN_POOL.submit(_draw_in_background, spec)
    text = _DIAGRAM_MARK.sub("", reply or "")
    text = re.sub(r"\n{3,}", "\n\n", text)      # no gap where a marker was
    return text.strip(), diagrams


def _draw_in_background(spec):
    from django.db import close_old_connections, connection
    from questions.diagrams import generate_diagram
    close_old_connections()
    try:
        generate_diagram(spec)
    finally:
        connection.close()
