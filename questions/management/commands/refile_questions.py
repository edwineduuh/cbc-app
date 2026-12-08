"""Move questions out of strands that are not in the KICD design (old import
names like "Performing Arts", and the "Imported Questions - Grade N" bins)
into the KICD sub-strand each one is about, then remove the emptied strands.

    python manage.py refile_questions --dry-run     # report only
    python manage.py refile_questions               # apply

A question moves only when its words clearly match one KICD sub-strand of
the same learning area and grade; the rest stay where they are and are
listed. Quizzes follow their questions. Nothing is deleted except a strand
left with no questions, no quizzes and no KICD outcomes.
"""
from collections import Counter

from django.core.management.base import BaseCommand
from django.db import transaction

MIN_SCORE = 5          # 2 per word shared with the sub-strand/strand name, 1 per outcome word
SUB_SCORE = 7          # below this the strand is right but the exact sub-strand is not certain


def _plain(html):
    import re
    return re.sub(r"<[^>]+>", " ", str(html or ""))


def _only_itself(topic) -> bool:
    """True when deleting the strand would take nothing with it but its own
    (empty) sub-strands - no questions, quizzes, notes or anything else."""
    from django.db import router
    from django.db.models.deletion import Collector
    c = Collector(using=router.db_for_write(type(topic)))
    c.collect([topic])
    labels = {m._meta.label for m, objs in c.data.items() if objs}
    fast = [q for q in c.fast_deletes if q.exists()]
    return labels <= {"questions.Topic", "questions.Substrand"} and not fast


class Command(BaseCommand):
    help = "Refile questions from non-KICD strands into KICD sub-strands."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--min-score", type=int, default=MIN_SCORE)

    def handle(self, *args, **o):
        from questions.models import Question, Quiz, Topic
        from questions.paper_style import _tokens

        dry, need = o["dry_run"], o["min_score"]
        moved_total = left_total = removed = 0
        no_design = Counter()

        def kicd(t):
            return any(s.learning_outcomes for s in t.substrands.all())

        topics = list(Topic.objects.select_related("subject").prefetch_related("substrands"))
        by_area = {}
        for t in topics:
            by_area.setdefault((t.subject_id, t.grade), []).append(t)

        for (subject_id, grade), group in sorted(by_area.items(), key=lambda kv: (str(kv[0][1]), kv[0][0])):
            real = [t for t in group if kicd(t)]
            stray = [t for t in group if not kicd(t)]
            if not stray:
                continue
            if not real:
                for t in stray:
                    no_design[f"{t.subject.name} Grade {grade}"] += Question.objects.filter(topic=t).count()
                continue
            index = []
            for t in real:
                for s in t.substrands.all():
                    if s.learning_outcomes:
                        index.append((s, _tokens(s.name) | _tokens(t.name),
                                      _tokens(" ".join(str(x) for x in s.learning_outcomes))))
            for t in stray:
                qs = list(Question.objects.filter(topic=t))
                moves, stay = [], []
                hint = "" if t.name.lower().startswith(("imported questions", "assorted")) else t.name
                for q in qs:
                    toks = _tokens(f"{hint} {_plain(q.question_text)} {_plain(q.explanation)}")
                    best, score = None, 0
                    for s, name, outs in index:
                        sc = 2 * len(toks & name) + len(toks & outs)
                        if sc > score:
                            best, score = s, sc
                    (moves if best is not None and score >= need else stay).append((q, best, score))
                moved_total += len(moves)
                left_total += len(stay)
                self.stdout.write(f"G{grade} {t.subject.name} | {t.name!r}: {len(moves)} of {len(qs)} move"
                                  + (f", {len(stay)} stay" if stay else ""))
                for q, s, sc in moves[:2]:
                    self.stdout.write(f"    e.g. {_plain(q.question_text)[:70]!r} -> {s.topic.name} / {s.name} ({sc})")
                if dry:
                    continue
                with transaction.atomic():
                    for q, s, sc in moves:
                        Question.objects.filter(pk=q.pk).update(topic=s.topic, substrand=s if sc >= SUB_SCORE else None)
                    for quiz in Quiz.objects.filter(topic=t):
                        where = Counter(quiz.questions.values_list("topic_id", flat=True))
                        if where:
                            quiz.topic_id = where.most_common(1)[0][0]
                            quiz.save(update_fields=["topic"])
                    if _only_itself(t):
                        t.delete()
                        removed += 1
        self.stdout.write(self.style.SUCCESS(
            f"\n{'Would move' if dry else 'Moved'} {moved_total} questions; {left_total} unclear, left in place; "
            f"{'' if dry else f'{removed} empty strands removed.'}"))
        if no_design:
            self.stdout.write("No KICD design loaded for: " + "; ".join(f"{k} ({n} questions)" for k, n in no_design.items()))
