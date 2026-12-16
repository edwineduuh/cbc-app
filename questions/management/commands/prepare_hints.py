"""Write (and check) hints ahead of time, so every hint is instant.

Questions in quizzes first, most-taken quizzes first. A question whose stored
hint is current is skipped. Slow on purpose (--pause) so it stays inside the
free daily limits and leaves room for live marking and the tutor.

    python manage.py prepare_hints [--limit 200] [--pause 20]
"""
import time

from django.core.management.base import BaseCommand
from django.db.models import Count


class Command(BaseCommand):
    help = "Prepare hints in the background (instant for learners)."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=0, help="stop after this many new hints (0 = all)")
        parser.add_argument("--pause", type=float, default=20.0, help="seconds between hints")

    def handle(self, *args, limit=0, pause=20.0, **kw):
        from questions import hints
        from questions.models import Question, QuestionHint, Quiz

        stored = dict(QuestionHint.objects.values_list("question_id", "content_version"))
        done = seen = 0
        looked = set()
        for quiz in Quiz.objects.annotate(n=Count("attempts")).order_by("-n", "-id"):
            for q in quiz.questions.filter(hint_on=True).select_related("topic__subject", "substrand").prefetch_related("parts"):
                if q.pk in looked:
                    continue
                looked.add(q.pk)
                seen += 1
                if stored.get(q.pk) == hints.content_version(q):
                    continue
                try:
                    hints.hint_for(q)
                except Exception as e:
                    self.stdout.write(f"Q{q.pk}: {e}")
                    continue
                done += 1
                if done % 10 == 0:
                    self.stdout.write(f"{done} hints prepared ({seen} questions looked at)")
                if limit and done >= limit:
                    self.stdout.write(f"prepared {done} hint(s)")
                    return
                time.sleep(pause)
        self.stdout.write(f"prepared {done} hint(s)")

