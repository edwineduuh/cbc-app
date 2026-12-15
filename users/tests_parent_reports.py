"""Automatic parent messages: off by default, only with the parent's yes,
once each, quiet when ignored."""
from datetime import datetime, timedelta
from unittest.mock import patch

from django.core import mail
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from questions.models import Attempt, Quiz, Subject
from users.models import ParentReport, ParentReportSettings, User
from users.parent_reports import NAIROBI, _code, run_permission, run_trial_sms, run_weekly
from users.signals import TRIAL_QUIZZES, start_trial

SUNDAY = datetime(2026, 12, 20, 18, 30, tzinfo=NAIROBI)
ANSWER = "/api/auth/parent-reports/answer/"


class ParentReportTests(APITestCase):
    def setUp(self):
        self.u = User.objects.create_user(username="brian", first_name="Brian", email="kid@x.invalid",
                                          password="pw-123456", parent_email="mum@x.invalid",
                                          parent_phone="254700000009", parent_email_confirmed=True)
        self.maths = Subject.objects.create(name="Mathematics", slug="maths")
        self.sci = Subject.objects.create(name="Science", slug="science")

    def quiz(self, subject, score, when):
        q = Quiz.objects.create(title="Quiz", subject=subject, grade=7)
        a = Attempt.objects.create(quiz=q, student=self.u, status="completed", score=score)
        Attempt.objects.filter(pk=a.pk).update(completed_at=when)

    def on(self, **k):
        ParentReportSettings.load()
        ParentReportSettings.objects.update(**k)

    def weekly(self, now=SUNDAY):
        return run_weekly(now, gap=0)

    def test_off_until_switched_on(self):
        self.quiz(self.maths, 50, SUNDAY - timedelta(days=1))
        self.assertEqual(self.weekly(), 0)
        self.assertEqual(len(mail.outbox), 0)

    def test_report_goes_once_on_sunday_evening(self):
        self.on(weekly_email=True)
        self.quiz(self.maths, 40, SUNDAY - timedelta(days=1))
        self.quiz(self.sci, 80, SUNDAY - timedelta(days=2))
        self.quiz(self.sci, 50, SUNDAY - timedelta(days=9))
        self.assertEqual(self.weekly(SUNDAY - timedelta(days=1)), 0)
        self.assertEqual(self.weekly(SUNDAY.replace(hour=9)), 0)
        self.assertEqual((self.weekly(), self.weekly()), (1, 0))
        m = mail.outbox[0]
        self.assertEqual(m.to, ["mum@x.invalid"])
        for part in ("Average score: 60% (up from 50% last week)", "Strongest: Science",
                     "Needs practice: Mathematics", "one quiz a day", _code(self.u, "stop")):
            self.assertIn(part, m.body)

    def test_subscribers_are_not_asked_to_pay(self):
        self.on(weekly_email=True)
        self.quiz(self.maths, 40, SUNDAY - timedelta(days=1))
        with patch("users.parent_reports.is_subscribed", return_value=True):
            self.weekly()
        self.assertNotIn("ubscribe", mail.outbox[0].body)

    def test_two_quiet_weeks_then_silence(self):
        self.on(weekly_email=True)
        self.quiz(self.maths, 40, SUNDAY - timedelta(days=1))
        went = [self.weekly(SUNDAY + timedelta(weeks=w)) for w in range(5)]
        self.assertEqual(went, [1, 1, 1, 0, 0])
        self.assertIn("hasn't practised", mail.outbox[1].subject)

    def test_no_results_until_the_parent_says_yes(self):
        User.objects.update(parent_email_confirmed=False)
        self.u.refresh_from_db()
        self.on(weekly_email=True)
        self.quiz(self.maths, 43, SUNDAY - timedelta(days=1))
        self.assertEqual(self.weekly(), 0)
        self.assertEqual((run_permission(SUNDAY, gap=0), run_permission(SUNDAY + timedelta(days=3), gap=0)), (1, 0))
        self.assertNotIn("43", mail.outbox[0].body.replace(_code(self.u, "yes"), ""))
        c = APIClient()
        self.assertEqual(c.post(ANSWER, {"yes": f"{self.u.pk}-bad"}).status_code, 400)
        self.assertEqual(c.post(ANSWER, {"yes": _code(self.u, "stop")}).status_code, 400)
        self.assertEqual(c.post(ANSWER, {"yes": _code(self.u, "yes")}).status_code, 200)
        self.assertEqual(self.weekly(), 1)

    def test_changing_the_email_needs_a_new_yes(self):
        old = _code(self.u, "yes")
        c = APIClient()
        c.force_authenticate(self.u)
        url = "/api/auth/parent-email/"
        self.assertEqual(c.post(url, {"parent_email": "nope"}).status_code, 400)
        self.assertEqual(c.post(url, {"parent_email": "KID@x.invalid"}).status_code, 400)
        self.assertEqual(c.post(url, {"parent_email": "Dad@x.co"}).json(),
                         {"show": True, "parent_email": "dad@x.co", "confirmed": False})
        self.assertEqual(APIClient().post(ANSWER, {"yes": old}).status_code, 400)

    def test_stop_link(self):
        self.assertEqual(APIClient().post(ANSWER, {"stop": _code(self.u, "stop")}).status_code, 200)
        self.on(weekly_email=True)
        self.quiz(self.maths, 40, SUNDAY - timedelta(days=1))
        self.assertEqual(self.weekly(), 0)

    def test_trial_sms_once_and_only_after_switch_on(self):
        start_trial(self.u)
        now = timezone.now()
        noon = now.astimezone(NAIROBI).replace(hour=12) + timedelta(days=1)
        for _ in range(TRIAL_QUIZZES):
            self.quiz(self.maths, 67, now)
        with patch("questions.sms.send_sms", return_value=True) as sms:
            self.assertEqual(run_trial_sms(noon, gap=0), 0)
            self.on(trial_sms=True, trial_sms_since=now + timedelta(hours=1))
            self.assertEqual(run_trial_sms(noon, gap=0), 0)            # ended before it was on
            self.on(trial_sms_since=now - timedelta(hours=1))
            self.assertEqual(run_trial_sms(noon.replace(hour=23), gap=0), 0)
            self.assertEqual((run_trial_sms(noon, gap=0), run_trial_sms(noon, gap=0)), (1, 0))
        self.assertNotIn("%", sms.call_args[0][1])                     # the number is not confirmed: no scores

    def test_admin_page_and_sample(self):
        c = APIClient()
        c.force_authenticate(self.u)
        self.assertEqual(c.get("/api/auth/admin/parent-reports/").status_code, 403)
        boss = User.objects.create_user(username="boss", email="boss@x.invalid", password="pw-123456",
                                        role="superadmin", is_staff=True, is_superuser=True)
        c.force_authenticate(boss)
        self.quiz(self.maths, 40, timezone.now())
        d = c.post("/api/auth/admin/parent-reports/", {"weekly_email": True}, format="json").json()
        self.assertEqual((d["weekly_email"], d["trial_sms"], d["confirmed"]), (True, False, 1))
        self.assertEqual(c.post("/api/auth/admin/parent-reports/sample/").json()["sent_to"], "boss@x.invalid")
        self.assertEqual([m.to for m in mail.outbox], [["boss@x.invalid"]])
        self.assertNotIn(_code(self.u, "stop"), mail.outbox[0].body)
        self.assertEqual(ParentReport.objects.count(), 0)
