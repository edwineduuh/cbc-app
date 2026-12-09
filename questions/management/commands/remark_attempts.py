"""Mark handed-in attempts again with today's marker and feedback.

Newest first. An attempt is only rewritten when every answer in it was
marked; if the marker runs out (daily limit), that attempt keeps its old
result and the run stops, so it can simply be run again later. Answers that
were marked from a photo of working keep their old result: the photo is not
stored. Attempts already re-marked with this grader version are skipped.

    python manage.py remark_attempts [--limit 50] [--attempt 721] [--pause 1]
"""
import time

from django.core.management.base import BaseCommand

from questions.ai_grading import GRADER_VERSION, grade_cache
from questions.models import Attempt


class Command(BaseCommand):
    help = "Mark handed-in attempts again with the current marker (newest first)."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=0, help="stop after this many attempts (0 = all)")
        parser.add_argument("--attempt", type=int, action="append", help="only these attempt ids")
        parser.add_argument("--pause", type=float, default=1.0, help="seconds between attempts")

    def handle(self, *args, limit=0, attempt=None, pause=1.0, **kw):
        from questions.parallel_grading import grade_quiz_fast
        from questions.views import _build_detailed_feedback

        qs = Attempt.objects.filter(status="completed").select_related("quiz").order_by("-id")
        if attempt:
            qs = qs.filter(id__in=attempt)
        done = skipped = 0
        for a in qs.iterator():
            if limit and done >= limit:
                break
            old = a.detailed_feedback or {}
            mark_key = f"remark:{GRADER_VERSION}:{a.id}"
            if not attempt and grade_cache.get(mark_key):
                continue
            answers = {str(k): v for k, v in (a.answers or {}).items()}
            questions = list(a.quiz.questions.all())
            if not questions or not answers:
                continue
            try:
                results = grade_quiz_fast(questions, answers, working_images={})
            except Exception as e:
                self.stdout.write(f"attempt {a.id}: marking failed ({e}); stopping")
                break
            if any(r.get("unmarked") for r in results):
                self.stdout.write(f"attempt {a.id}: the marker did not answer (limit?); stopping")
                break
            fb = _build_detailed_feedback(questions, results, answers, {})
            # A photo of working is not stored: keep what it was marked as.
            for i, q in enumerate(questions):
                prev = old.get(str(q.id))
                if isinstance(prev, dict) and str(prev.get("student_answer", "")).startswith("📸"):
                    fb[str(q.id)] = prev
                    results[i] = {**results[i], "marks_awarded": prev.get("marks_awarded", 0),
                                  "max_marks": prev.get("max_marks", results[i]["max_marks"]),
                                  "is_correct": prev.get("is_correct", False)}
            got = sum(r["marks_awarded"] for r in results)
            mx = sum(r["max_marks"] for r in results)
            before = a.score
            Attempt.objects.filter(pk=a.pk).update(
                score=(got / mx * 100) if mx else 0,
                total_questions=len(questions),
                correct_answers=sum(1 for r in results if r["is_correct"]),
                total_marks_awarded=got,
                total_max_marks=mx,
                detailed_feedback=fb,
            )
            grade_cache.set(mark_key, 1, None)
            done += 1
            self.stdout.write(f"attempt {a.id}: {before or 0:.0f}% -> {(got / mx * 100) if mx else 0:.0f}%")
            time.sleep(pause)
        self.stdout.write(f"re-marked {done} attempt(s)")
