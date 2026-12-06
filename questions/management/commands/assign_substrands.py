"""
Give every untagged Question a KICD sub-strand, so it can enter the paper bank.

    python manage.py assign_substrands                       # dry run: proposals only
    python manage.py assign_substrands --report tags.csv     # dry run + CSV to read
    python manage.py assign_substrands --apply               # write high + medium
    python manage.py assign_substrands --apply --min-confidence high
    python manage.py assign_substrands --apply --sync-bank   # and mirror into the bank
    python manage.py assign_substrands --topic 73 --topic 51 --limit 40

WHY AN AI CALL (tag_questions_kicd deliberately has none)
A command verb is a dictionary lookup. A sub-strand is not: "Express 8.75/0.025
in standard form" belongs to Decimals, not Squares, and only a reading of the
question against each sub-strand's learning outcomes says so. One call per
topic (chunked) keeps it to a few dollars for the whole bank.

WHAT IT WILL AND WILL NOT DO
- Only questions with substrand NULL, only sub-strands of the question's OWN
  topic. It never moves a question to another strand and never overwrites a
  sub-strand that is already set (the write itself is guarded by
  substrand IS NULL, so a teacher tagging by hand mid-run wins).
- Only sub-strands that carry KICD learning outcomes are offered: the paper
  tool ignores the rest (facilitator_views._resolve_substrands), so a question
  tagged to a legacy, outcome-less duplicate would still never reach a paper.
  --include-ungrounded offers them too.
- The model answers with labels (S1, S2 ...) from the list it was given; any
  label not on that list is rejected, never guessed at.
- Dry run unless --apply. Low-confidence proposals are not written unless
  --min-confidence low. One transaction per topic.
"""
from __future__ import annotations

import csv
import re
from collections import Counter

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

TASK = "assign_substrands"
DEFAULT_ROUTE = "openai:gpt-6.1-terra"
CONFIDENCE = ("high", "medium", "low")
RANK = {"high": 3, "medium": 2, "low": 1}

SYSTEM = """You are a Kenyan CBC curriculum specialist. You map existing \
assessment items to the KICD sub-strand they assess, using the sub-strand's \
specific learning outcomes from the official curriculum design.

How to decide:
- Judge by the knowledge or skill the item actually tests, not by surface \
words or the story it is set in. A money word problem that tests division \
belongs to the division sub-strand; "a wide base on a population pyramid \
means..." belongs to Population Structure even though it never says the word.
- For language items (English, Kiswahili), the grammar point or text type \
being tested decides it (e.g. tense vs. modal auxiliaries; ufahamu wa \
kifungu cha simulizi vs. ushairi vs. ufupisho).
- If the item tests something none of the listed sub-strands cover (another \
strand, another grade, general knowledge), answer null. A wrong tag is worse \
than none: it puts the item in the wrong part of a teacher's paper.

Confidence:
- high: the item plainly tests a stated learning outcome of exactly one listed sub-strand.
- medium: clearly the best fit, but it touches another listed sub-strand too, \
or matches the sub-strand's content rather than a specific outcome.
- low: a guess between several, or a weak fit.

Answer only with JSON."""


def _clean(text, limit):
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    return t if len(t) <= limit else t[: limit - 1].rstrip() + "…"


def _code_key(code):
    return tuple(int(p) for p in re.findall(r"\d+", code or "")) or (9999,)


def describe_question(q) -> str:
    """The question as the model sees it: stem, options, parts, passage."""
    lines = [f"[{q.question_type}] {_clean(q.question_text, 700)}"]
    if q.passage_id and q.passage:
        lines.append(f"  Passage ({q.passage.passage_type}): {_clean(q.passage.title, 80)} - "
                     f"{_clean(q.passage.content, 220)}")
    opts = [(k, v) for k, v in (("A", q.option_a), ("B", q.option_b),
                                ("C", q.option_c), ("D", q.option_d)) if (v or "").strip()]
    if opts:
        lines.append("  Options: " + " | ".join(f"{k}) {_clean(v, 80)}" for k, v in opts))
    parts = list(q.parts.all())[:8]
    for p in parts:
        lines.append(f"  ({p.part_label}) {_clean(p.question_text, 160)}")
    return "\n".join(lines)


def describe_substrand(label, s) -> str:
    head = f"{label}: {f'{s.kicd_code} ' if s.kicd_code else ''}{s.name}"
    outs = [o for o in (s.learning_outcomes or []) if str(o).strip()]
    if not outs:
        return head + "\n    (no learning outcomes loaded)"
    return head + "\n" + "\n".join(f"    - {_clean(o, 180)}" for o in outs)


def build_prompt(topic, subs_labelled, qs_labelled) -> str:
    cat = "\n".join(describe_substrand(lab, s) for lab, s in subs_labelled)
    items = "\n\n".join(f"{lab}\n{describe_question(q)}" for lab, q in qs_labelled)
    return f"""Learning area: {topic.subject.name}, Grade {topic.grade}
Strand: {topic.kicd_code} {topic.name}

SUB-STRANDS OF THIS STRAND (choose only from these labels):
{cat}

ITEMS TO MAP:
{items}

Return JSON exactly like:
{{"assignments": [{{"q": "Q1", "s": "S2", "confidence": "high", "reason": "tests adding fractions with unlike denominators"}},
                 {{"q": "Q2", "s": null, "confidence": "low", "reason": "tests photosynthesis - not in this strand"}}]}}
One entry for every item ({qs_labelled[0][0]} to {qs_labelled[-1][0]}), each exactly once. \
"s" is one label from the list above or null. "reason" is at most 15 words."""


def parse_assignments(result, q_labels: dict, s_labels: dict) -> dict:
    """Strictly validate the model's answer.

    Returns {question_id: (substrand or None, confidence, reason, status)}.
    status: proposed | no_fit | invalid_substrand | missing.
    """
    rows = result.get("assignments") if isinstance(result, dict) else result
    out = {}
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        q = q_labels.get(str(row.get("q") or "").strip().upper())
        if q is None or q.id in out:            # unknown item or a second answer for it
            continue
        conf = str(row.get("confidence") or "").strip().lower()
        conf = conf if conf in CONFIDENCE else "low"
        reason = _clean(row.get("reason"), 200)
        raw = row.get("s")
        if raw is None or str(raw).strip().lower() in ("", "null", "none"):
            out[q.id] = (None, conf, reason, "no_fit")
            continue
        sub = s_labels.get(str(raw).strip().upper())
        if sub is None:
            out[q.id] = (None, conf, f"model answered {str(raw)[:20]!r}, not on the list; {reason}",
                         "invalid_substrand")
            continue
        out[q.id] = (sub, conf, reason, "proposed")
    for q in q_labels.values():
        out.setdefault(q.id, (None, "", "model gave no answer for this item", "missing"))
    return out


def _bankable(q, sub) -> bool:
    from questions import bank
    if sub is None:
        return False
    old = q.substrand_id
    try:
        q.substrand_id = sub.id                 # in memory only
        return bank.from_question(q) is not None
    except Exception:
        return False
    finally:
        q.substrand_id = old


class Command(BaseCommand):
    help = "Propose (and with --apply, write) a KICD sub-strand for untagged questions."

    def add_arguments(self, parser):
        mode = parser.add_mutually_exclusive_group()
        mode.add_argument("--dry-run", action="store_true",
                          help="Default. Print/CSV the proposals, write nothing.")
        mode.add_argument("--apply", action="store_true",
                          help="Write proposals at or above --min-confidence.")
        parser.add_argument("--min-confidence", choices=CONFIDENCE, default="medium",
                            help="Lowest confidence --apply writes (default: medium).")
        parser.add_argument("--topic", type=int, action="append", default=[],
                            help="Only this topic id (repeatable).")
        parser.add_argument("--limit", type=int, default=0,
                            help="Stop after sending this many questions to the model.")
        parser.add_argument("--chunk", type=int, default=20,
                            help="Questions per AI call (default 20).")
        parser.add_argument("--report", default="", help="Write every proposal to this CSV.")
        parser.add_argument("--sync-bank", action="store_true",
                            help="After --apply, mirror the affected sub-strands into the "
                                 "paper bank (bank.sync_handwritten).")
        parser.add_argument("--include-ungrounded", action="store_true",
                            help="Also offer sub-strands with no KICD learning outcomes.")
        parser.add_argument("--route", default=DEFAULT_ROUTE,
                            help=f"provider:model for the AI call (default {DEFAULT_ROUTE}).")

    # ------------------------------------------------------------------
    def handle(self, *args, **opts):
        from django.db.models import Count, Q
        from django.utils import timezone
        from questions.models import Question, Topic

        apply = opts["apply"]
        if opts["sync_bank"] and not apply:
            raise CommandError("--sync-bank only makes sense with --apply.")
        if opts["chunk"] < 1:
            raise CommandError("--chunk must be at least 1.")
        prov, _, model = opts["route"].partition(":")
        if not prov or not model:
            raise CommandError("--route must look like provider:model")
        min_rank = RANK[opts["min_confidence"]]
        started = timezone.now()

        topics = (Topic.objects.select_related("subject")
                  .annotate(untagged=Count("questions", filter=Q(questions__substrand__isnull=True)))
                  .filter(untagged__gt=0).order_by("subject__name", "grade", "order", "id"))
        if opts["topic"]:
            topics = topics.filter(id__in=opts["topic"])

        stats = Counter()
        conf_counts = Counter()
        rows = []
        touched_subs = set()
        budget = opts["limit"] or None

        for topic in topics:
            if budget is not None and budget <= 0:
                break
            subs = list(topic.substrands.all())
            if not opts["include_ungrounded"]:
                subs = [s for s in subs if s.learning_outcomes]
            if not subs:
                stats["topics_skipped_no_substrands"] += 1
                stats["questions_skipped_no_substrands"] += topic.untagged
                continue
            subs.sort(key=lambda s: (_code_key(s.kicd_code), s.order or 0, s.name))
            s_labels = {f"S{i}": s for i, s in enumerate(subs, 1)}
            subs_labelled = list(s_labels.items())

            qs = list(Question.objects.filter(topic=topic, substrand__isnull=True)
                      .select_related("passage").prefetch_related("parts").order_by("id"))
            if budget is not None:
                qs = qs[:budget]
                budget -= len(qs)
            stats["topics"] += 1

            proposals = {}
            for i in range(0, len(qs), opts["chunk"]):
                chunk = qs[i:i + opts["chunk"]]
                q_labels = {f"Q{j}": q for j, q in enumerate(chunk, 1)}
                prompt = build_prompt(topic, subs_labelled, list(q_labels.items()))
                stats["ai_calls"] += 1
                stats["questions_sent"] += len(chunk)
                try:
                    from questions import generation
                    result = generation.generate_json(
                        prompt, SYSTEM, provider=prov, model=model, task=TASK,
                        max_tokens=150 + 60 * len(chunk))
                    proposals.update(parse_assignments(result, q_labels, s_labels))
                except Exception as e:                  # one bad chunk never stops the run
                    stats["ai_errors"] += 1
                    self.stderr.write(f"  topic {topic.id} chunk {i // opts['chunk'] + 1}: "
                                      f"{type(e).__name__}: {str(e)[:160]}")
                    for q in chunk:
                        proposals[q.id] = (None, "", f"AI error: {type(e).__name__}", "error")

            to_write = []
            for q in qs:
                sub, conf, reason, status = proposals[q.id]
                stats[status] += 1
                if status == "proposed":
                    conf_counts[conf] += 1
                    if RANK[conf] >= min_rank:
                        action = "write" if apply else "would_write"
                        to_write.append((q, sub))
                    else:
                        action = "below_threshold"
                else:
                    action = "skip"
                rows.append({
                    "topic_id": topic.id, "subject": topic.subject.name, "grade": topic.grade,
                    "strand": f"{topic.kicd_code} {topic.name}".strip(),
                    "question_id": q.id, "question_type": q.question_type,
                    "question": _clean(q.question_text, 300),
                    "substrand_id": sub.id if sub else "",
                    "substrand": f"{sub.kicd_code} {sub.name}".strip() if sub else "",
                    "confidence": conf, "status": status, "action": action,
                    "bankable": _bankable(q, sub) if sub else "",
                    "reason": reason,
                })

            if apply and to_write:
                written = 0
                with transaction.atomic():
                    for q, sub in to_write:
                        # Guarded by substrand IS NULL and the topic: never overwrite.
                        n = (Question.objects
                             .filter(id=q.id, substrand__isnull=True, topic_id=sub.topic_id)
                             .update(substrand_id=sub.id))
                        written += n
                        if n:
                            touched_subs.add(sub.id)
                        else:
                            stats["already_tagged_meanwhile"] += 1
                stats["written"] += written
            elif not apply:
                stats["would_write"] += len(to_write)

            self.stdout.write(
                f"  T{topic.id} G{topic.grade} {topic.subject.name[:20]:20} {topic.name[:34]:34} "
                f"{len(qs):>4} sent, {len(to_write):>4} {'written' if apply else 'to write'}")

        if opts["report"]:
            fields = ["topic_id", "subject", "grade", "strand", "question_id", "question_type",
                      "question", "substrand_id", "substrand", "confidence", "status", "action",
                      "bankable", "reason"]
            with open(opts["report"], "w", newline="", encoding="utf-8-sig") as f:
                w = csv.DictWriter(f, fieldnames=fields)
                w.writeheader()
                w.writerows(rows)
            self.stdout.write(f"\nreport: {opts['report']} ({len(rows)} rows)")

        bank_before = bank_after = None
        if opts["sync_bank"] and touched_subs:
            from questions import bank
            from questions.models import BankQuestion, Substrand
            live = BankQuestion.objects.filter(substrand_id__in=touched_subs, source="teacher",
                                               status=BankQuestion.OK)
            bank_before = live.count()
            bank.sync_handwritten(Substrand.objects.filter(id__in=touched_subs))
            bank_after = live.count()

        cost = None
        try:
            from django.db.models import Sum
            from questions.models import ApiCall
            cost = (ApiCall.objects.filter(task=TASK, timestamp__gte=started)
                    .aggregate(c=Sum("cost_usd"))["c"]) or 0.0
        except Exception:
            pass

        w = self.stdout.write
        w("\n" + "=" * 60)
        w(f"route                        {opts['route']}")
        w(f"topics sent to the model     {stats['topics']}")
        w(f"topics skipped (no KICD sub-strands)  {stats['topics_skipped_no_substrands']} "
          f"({stats['questions_skipped_no_substrands']} questions left untagged)")
        w(f"AI calls                     {stats['ai_calls']}  (errors {stats['ai_errors']})")
        w(f"questions sent               {stats['questions_sent']}")
        w(f"  proposed                   {stats['proposed']}  "
          f"(high {conf_counts['high']}, medium {conf_counts['medium']}, low {conf_counts['low']})")
        w(f"  no fitting sub-strand      {stats['no_fit']}")
        w(f"  rejected (label not on list) {stats['invalid_substrand']}")
        w(f"  no answer / AI error       {stats['missing']} / {stats['error']}")
        if apply:
            w(f"written (>= {opts['min_confidence']})          {stats['written']}")
            if stats["already_tagged_meanwhile"]:
                w(f"skipped, tagged meanwhile    {stats['already_tagged_meanwhile']}")
        else:
            w(f"would write (>= {opts['min_confidence']})      {stats['would_write']}")
        if bank_after is not None:
            w(f"bank (teacher, live) for {len(touched_subs)} sub-strands: {bank_before} -> {bank_after}")
        if cost is not None:
            w(f"AI cost this run             ${cost:.4f}")
        if not apply:
            w(self.style.WARNING("DRY RUN - nothing written (use --apply)"))
