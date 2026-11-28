"""
Measure what grading a real quiz actually costs, in tokens and KES.

    python manage.py grading_cost                 # first active quiz
    python manage.py grading_cost --quiz-id 42
    python manage.py grading_cost --quizzes-per-month 20 --kes-per-usd 130

Grades every question in the quiz through the REAL grading path (cache
bypassed so each one hits the API) on whichever provider the marking routes
use (questions/ai_routing.py), then reads back the usage every AI call logs
to ApiCall - tokens and cost at that model's price - and projects a monthly
per-student cost to compare against the subscription price. MCQs cost
nothing (graded deterministically) - that shows up as zero.
"""
from django.core.management.base import BaseCommand


class _NoCache:
    """Force every grade to hit the API so we measure real cost, not a cache hit."""
    def get(self, *a, **k): return None
    def set(self, *a, **k): pass
    def delete(self, *a, **k): pass


class Command(BaseCommand):
    help = "Measure the real token + KES cost of grading a quiz."

    def add_arguments(self, parser):
        parser.add_argument("--quiz-id", type=int, default=None)
        parser.add_argument("--quizzes-per-month", type=int, default=20,
                            help="For the monthly per-student projection.")
        parser.add_argument("--kes-per-usd", type=float, default=130.0)
        parser.add_argument("--sub-price", type=float, default=999.0,
                            help="Monthly subscription price to compare against.")

    def handle(self, *args, **opts):
        from questions.models import ApiCall, Quiz
        from questions import ai_grading as g

        quiz = (Quiz.objects.filter(pk=opts["quiz_id"]).first() if opts["quiz_id"]
                else Quiz.objects.filter(is_active=True).order_by("id").first())
        if not quiz:
            self.stderr.write("No quiz found.")
            return

        questions = list(quiz.questions.all())
        self.stdout.write(f"Quiz {quiz.id}: {quiz.title!r} - {len(questions)} questions")
        self.stdout.write(f"Marking on {g.marking_models()}\n")

        # Every AI call (OpenAI, DeepSeek or Claude) is logged to ApiCall.
        last = ApiCall.objects.order_by("-id").values_list("id", flat=True).first() or 0
        real_cache = g.grade_cache
        g.grade_cache = _NoCache()  # bypass cache -> real cost each time

        def sample_answer(q):
            if q.parts.exists():
                return {str(p.id): (p.correct_answer or "sample answer") for p in q.parts.all()}
            return q.correct_answer or "sample answer"

        graded = 0
        try:
            for q in questions:
                try:
                    g.grade_answer(q, sample_answer(q))
                    graded += 1
                except Exception as e:
                    self.stderr.write(f"  Q{q.id}: grading failed ({type(e).__name__}: {e})")
        finally:
            g.grade_cache = real_cache  # restore

        calls = list(ApiCall.objects.filter(id__gt=last, error=""))
        total_usd = sum(float(c.cost_usd or 0) for c in calls)
        tin = sum(c.tokens_in or 0 for c in calls)
        tout = sum(c.tokens_out or 0 for c in calls)
        by_model = sorted({f"{c.provider}:{c.model}" for c in calls})

        kes = opts["kes_per_usd"]
        quiz_kes = total_usd * kes
        self.stdout.write("\n--- COST OF ONE FULL QUIZ ---")
        self.stdout.write(f"API calls made        : {len(calls)} (MCQs make none - they're free)")
        self.stdout.write(f"Models used           : {', '.join(by_model) or '-'}")
        self.stdout.write(f"Tokens  in={tin}  out={tout}")
        self.stdout.write(f"Cost per quiz         : ${total_usd:.4f}  (~KES {quiz_kes:.2f})")

        per_month = opts["quizzes_per_month"]
        monthly_kes = quiz_kes * per_month
        sub = opts["sub_price"]
        pct = (monthly_kes / sub * 100) if sub else 0
        self.stdout.write("\n--- MONTHLY PER-STUDENT PROJECTION ---")
        self.stdout.write(f"At {per_month} quizzes/month : ~KES {monthly_kes:.0f} in grading")
        self.stdout.write(f"Subscription price    : KES {sub:.0f}")
        self.stdout.write(f"Grading is ~{pct:.0f}% of revenue  -> "
                          f"~KES {sub - monthly_kes:.0f} gross margin per student")
        self.stdout.write(self.style.SUCCESS("\nNote: real cost is LOWER - caching makes repeat "
                                             "answers and warm prompts far cheaper than this."))
