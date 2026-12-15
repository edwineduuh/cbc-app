"""Alerts to the owner, saved explanations when no marker answers, typed maths."""
from unittest import mock

from django.core import mail
from django.core.cache import caches
from django.test import TestCase, override_settings

from questions import ai_grading as G, generation, marker_alerts as M
from questions.models import Question, Subject, Topic

DAILY = "429 RESOURCE_EXHAUSTED quotaId GenerateRequestsPerDayPerProjectPerModel-FreeTier"


@override_settings(MARKER_ALERT_EMAIL="owner@test.com", MARKER_ALERT_SYNC=True, OPENROUTER_API_KEY="k",
                   CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"},
                           "grades": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "ma"}})
class Alerts(TestCase):
    def setUp(self):
        caches["grades"].clear()
        self.left = 4.32
        p = mock.patch("requests.get", side_effect=lambda *a, **k: mock.Mock(
            json=lambda: {"data": {"total_credits": 10, "total_usage": 10 - self.left}}))
        p.start()
        self.addCleanup(p.stop)

    def subjects(self):
        return [m.subject for m in mail.outbox]

    def test_gemini_finishing_is_told_once(self):
        for _ in range(5):
            M.note("gemini", DAILY)
        self.assertEqual(self.subjects(), ["StadiSpace: Free Gemini is finished for today"])
        self.assertIn("$4.32", mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].to, ["owner@test.com"])

    def test_low_then_empty_then_topped_up(self):
        self.left = 1.5
        M.note("openrouter", "")
        M.note("openrouter", "")
        self.left = 0
        M.note("openrouter", "OpenRouter HTTP 402: Insufficient credits")
        M.note("openrouter", "OpenRouter HTTP 402: Insufficient credits")
        self.assertEqual(self.subjects(), ["StadiSpace: OpenRouter is low: $1.50 left",
                                           "StadiSpace: OpenRouter money is finished"])
        self.left = 5
        M.check_balance(fresh=True)
        self.assertEqual(self.subjects()[-1], "StadiSpace: OpenRouter is working again")
        self.assertEqual(M.status()["alerts"], [])

    def test_refusals_give_the_reason_and_recovery_is_told(self):
        err = 'OpenRouter HTTP 502: {"error":{"message":"Provider returned error","metadata":{"raw":"{\\"message\\": \\"Your account has been flagged\\"}"}}}'
        M.note("openrouter", err)
        M.note("openrouter", err)
        self.assertEqual(mail.outbox, [])
        M.note("openrouter", err)
        M.note("openrouter", err)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("flagged", mail.outbox[0].body)
        M.note("openrouter", "")
        self.assertIn("working again", self.subjects()[-1])

    def test_an_alert_that_breaks_never_breaks_marking(self):
        with mock.patch.object(M, "_note", side_effect=RuntimeError("x")):
            M.note("gemini", DAILY)


class BackupAvoidsGoogle(TestCase):
    @override_settings(OPENROUTER_API_KEY="k")
    def test_terra_is_never_sent_through_google(self):
        ok = mock.Mock(status_code=200, json=lambda: {"choices": [{}]})
        with mock.patch("requests.post", return_value=ok) as post:
            generation.openrouter_chat({"model": "openai/gpt-6.1-terra"})
        self.assertIn("google-vertex", post.call_args.kwargs["json"]["provider"]["ignore"])


class NoMarker(TestCase):
    """Every marker is down: the mark still comes, with the saved explanation."""

    def setUp(self):
        s = Subject.objects.create(name="Mathematics", slug="maths")
        e = Subject.objects.create(name="English", slug="english")
        self.maths = Topic.objects.create(subject=s, grade=6, name="Numbers", slug="numbers")
        self.eng = Topic.objects.create(subject=e, grade=6, name="Spelling", slug="spelling")
        p = mock.patch.object(G, "_call_ai", side_effect=G.MarkingTimeout("down"))
        self.ai = p.start()
        self.addCleanup(p.stop)

    def q(self, **k):
        return Question.objects.create(**{"topic": self.maths, "max_marks": 1, "correct_answer": "x", **k})

    def test_right_and_wrong_numbers_show_the_saved_working(self):
        q = self.q(question_type="math", question_text="7540 - 2465", correct_answer="5075", max_marks=2,
                   explanation="7540 - 2465 = 5075 chicken remained")
        good, bad = G.grade_answer(q, "5075"), G.grade_answer(q, "4075")
        self.assertEqual((good["marks_awarded"], bad["marks_awarded"]), (2, 0))
        self.assertIn("5075 chicken remained", good["feedback"])
        self.assertIn("5075 chicken remained", bad["study_tip"])
        for r in (good, bad):
            self.assertNotRegex(str(r), "Check your steps|Keep practising")
            self.assertTrue(G._is_soft(q, r))          # not kept: the next learner gets the full one

    def test_spelling_choices_show_the_saved_spellings(self):
        q = self.q(topic=self.eng, question_type="mcq", question_text="Which word is spelled correctly?",
                   option_a="Abreviation", option_b="Beginning", option_c="Botique", option_d="Couragious",
                   correct_answer="B", explanation="A. Abreviation (Correct: Abbreviation)\n\nC. Botique (Correct: Boutique)")
        r = G.grade_answer(q, "B")
        self.assertTrue(r["is_correct"])
        self.assertIn("Boutique", r["feedback"])

    def test_a_spelling_prompt_asks_for_the_right_spellings_and_no_hack(self):
        q = self.q(topic=self.eng, question_type="mcq", question_text="Which word is spelled correctly?",
                   option_a="Abreviation", option_b="Beginning", correct_answer="B")
        G.grade_answer(q, "B")
        self.assertIn("THIS IS A SPELLING QUESTION", self.ai.call_args.args[0])
        m = self.q(question_type="mcq", question_text="2 + 2", option_a="4", option_b="5", correct_answer="A")
        G.grade_answer(m, "A")
        self.assertNotIn("Hack", self.ai.call_args.args[0])

    def test_working_is_never_invented_for_an_unseen_picture(self):
        q = self.q(question_type="fill_blank", question_text="What is the missing number", correct_answer="9",
                   question_image="question_images/tree")
        with mock.patch.object(G, "_question_picture", return_value=None):
            r = G.grade_answer(q, "9")
        self.assertTrue(r["is_correct"])
        self.ai.assert_not_called()

    def test_json_schemes_never_reach_learners(self):
        raw = '{\n "accepted_concepts": ["Vertical garden", "Sack garden"]\n}\n\nACCEPT_ANY_VALID_ALTERNATIVE: True - the parsing engine'
        self.assertEqual(G.scheme_for_learner(raw), ["Vertical garden", "Sack garden"])
        self.assertEqual(G.scheme_for_learner('{"accepted_concepts": ["Vertical'), [])


class TypedMaths(TestCase):
    def test_phone_keyboard_maths_is_understood(self):
        s = Subject.objects.create(name="Mathematics", slug="maths")
        t = Topic.objects.create(subject=s, grade=9, name="Numbers", slug="numbers")
        for key, typed in ((r"2\sqrt{3}", "2√3"), (r"x^{2}", "x²"), (r"\frac{3}{4}", "3/4"), (r"5\frac{1}{3}", "5 1/3"),
                           (r"5\pi", "5π"), ("240,077", "240077"), ("12", "3 × 4"), (r"\sqrt{144}", "√(144)")):
            q = Question.objects.create(topic=t, question_type="math", question_text="Work out", correct_answer=key)
            with mock.patch.object(G, "_call_ai", side_effect=G.MarkingTimeout("down")):
                r = G.grade_answer(q, typed)
            self.assertTrue(r["is_correct"], (key, typed, r))
        self.assertEqual(G._typed_maths("thousands"), "thousands")
