"""The free trial: full access for the first 5 quizzes, within 14 days."""
from datetime import timedelta

from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from library.entitlements import has_student_premium
from questions.models import Attempt, Quiz, Subject
from users.models import User
from users.signals import TRIAL_DAYS, TRIAL_QUIZZES, start_trial


class TrialTests(APITestCase):
    def setUp(self):
        self.u = User.objects.create_user(username="kid", email="kid@x.invalid", password="pw-123456",
                                          parent_phone="254700000009")
        start_trial(self.u)
        self.maths = Subject.objects.create(name="Mathematics", slug="maths")
        self.eng = Subject.objects.create(name="English", slug="english")

    def do_quiz(self, subject, score, status="completed"):
        quiz = Quiz.objects.create(title="Quiz", subject=subject, grade=7)
        return Attempt.objects.create(quiz=quiz, student=self.u, status=status, score=score)

    def fresh(self):
        return User.objects.get(pk=self.u.pk)

    def status(self):
        c = APIClient()
        c.force_authenticate(self.fresh())
        return c.get("/api/auth/trial/").json()

    def test_ends_after_the_last_quiz_not_before(self):
        for _ in range(TRIAL_QUIZZES - 1):
            self.do_quiz(self.maths, 80)
        self.do_quiz(self.eng, None, status="in_progress")      # only handed-in quizzes count
        self.assertTrue(has_student_premium(self.fresh()))
        self.assertEqual(self.status()["state"], "active")
        self.do_quiz(self.eng, 40)
        self.assertFalse(has_student_premium(self.fresh()))
        d = self.status()
        self.assertEqual((d["state"], d["quizzes_used"]), ("ended", TRIAL_QUIZZES))
        self.assertEqual(d["summary"]["average"], 72)
        self.assertEqual(d["summary"]["best_subject"], "Mathematics")
        self.assertEqual(d["summary"]["weakest_subject"], "English")
        self.assertEqual(len(d["summary"]["results"]), TRIAL_QUIZZES)

    def test_ends_after_the_days_run_out(self):
        self.assertEqual((self.u.trial_end - self.u.trial_start).days, TRIAL_DAYS)
        User.objects.filter(pk=self.u.pk).update(trial_end=timezone.now() - timedelta(minutes=1))
        self.assertFalse(self.fresh().in_trial)
        self.assertEqual(self.status()["state"], "ended")

    def test_no_trial_no_card(self):
        User.objects.filter(pk=self.u.pk).update(trial_start=None, trial_end=None)
        self.assertEqual(self.status()["state"], "none")
