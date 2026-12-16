"""Every AI marking call is time-limited, and an AI failure is never a wrong mark."""
import time
from types import SimpleNamespace
from unittest import mock

from django.test import SimpleTestCase

from questions import ai_grading as ag


def _q(qt, key, marks=1, text="What is it?"):
    return SimpleNamespace(id=7, question_type=qt, question_text=text, correct_answer=key,
                           correct_answers=None, max_marks=marks, explanation="",
                           topic=SimpleNamespace(grade=6, subject=SimpleNamespace(name="Science")))


class Counter:
    def __init__(self, reply="FALSE", delay=0):
        self.calls, self.reply, self.delay = [], reply, delay

    def __call__(self, prompt, *a, **k):
        self.calls.append(prompt)
        time.sleep(self.delay)
        return self.reply


class NeverBusy(SimpleTestCase):
    """A slow marker is raced, not given up on: the learner always gets a mark."""

    def test_slow_main_marker_is_raced_by_the_backup(self):
        with mock.patch.object(ag, "_call_ai_now", Counter(reply="MAIN", delay=3)), \
             mock.patch.object(ag, "_call_marker", Counter(reply="BACKUP", delay=0)):
            t = time.time()
            self.assertEqual(ag._call_ai("hi", deadline=0.3), "BACKUP")
            self.assertLess(time.time() - t, 1.5)

    def test_main_marker_still_wins_if_it_answers_first(self):
        with mock.patch.object(ag, "_call_ai_now", Counter(reply="MAIN", delay=0.5)), \
             mock.patch.object(ag, "_call_marker", Counter(reply="BACKUP", delay=3)):
            self.assertEqual(ag._call_ai("hi", deadline=0.2), "MAIN")

    def test_a_failed_backup_does_not_lose_a_slow_main_answer(self):
        def boom(*a, **k):
            raise RuntimeError("backup down")
        with mock.patch.object(ag, "_call_ai_now", Counter(reply="MAIN", delay=1)), \
             mock.patch.object(ag, "_call_marker", boom):
            self.assertEqual(ag._call_ai("hi", deadline=0.2), "MAIN")

    def test_gives_up_only_when_every_marker_failed(self):
        def boom(*a, **k):
            raise RuntimeError("down")
        with mock.patch.object(ag, "_call_ai_now", boom), mock.patch.object(ag, "_call_marker", boom):
            t = time.time()
            with self.assertRaises(ag.MarkingTimeout):
                ag._call_ai("hi", deadline=0.2)
            self.assertLess(time.time() - t, 2)     # no waiting out the full limit

    def test_hard_limit(self):
        with mock.patch.object(ag, "AI_HARD_LIMIT", 1), \
             mock.patch.object(ag, "_call_ai_now", Counter(delay=4)), \
             mock.patch.object(ag, "_call_marker", Counter(delay=4)):
            with self.assertRaises(ag.MarkingTimeout):
                ag._call_ai("hi", deadline=0.2)

    def test_claude_client_has_no_hidden_retries(self):
        with mock.patch.object(ag.anthropic, "Anthropic") as A:
            ag._get_claude()
        self.assertEqual(A.call_args.kwargs["max_retries"], 0)
        self.assertLessEqual(A.call_args.kwargs["timeout"], ag.AI_HARD_LIMIT)


class FailureIsNotWrong(SimpleTestCase):
    def test_structured_ai_failure_is_unmarked(self):
        def boom(*a, **k):
            raise ag.MarkingTimeout("slow")
        with mock.patch.object(ag, "_call_ai_now", boom), mock.patch.object(ag, "_call_marker", boom):
            r = ag._grade_with_ai(_q("structured", "The heart pumps blood round the body", 2),
                                  "it moves blood")
        self.assertTrue(r["unmarked"])
        self.assertNotIn("Not quite", r["feedback"])

    def test_unmarked_result_is_not_cached(self):
        q = _q("structured", "x", 2)
        q.parts = SimpleNamespace(all=lambda: [])
        unmarked = ag._unmarked_result(2)
        with mock.patch.object(ag, "_route", return_value=unmarked), \
             mock.patch.object(ag, "_augment_feedback", lambda q, r: r), \
             mock.patch.object(ag.grade_cache, "get", return_value=None), \
             mock.patch.object(ag.grade_cache, "set") as cache_set:
            ag.grade_answer(q, "anything")
        cache_set.assert_not_called()


class KeyFirst(SimpleTestCase):
    def test_short_structured_key_needs_no_ai(self):
        def no_ai(*a, **k):
            raise AssertionError("AI called")
        with mock.patch.object(ag, "_call_ai_now", no_ai):
            r = ag._grade_with_ai(_q("structured", "Photosynthesis", 2), "photosynthesis.")
        self.assertEqual(r["marks_awarded"], 2)


class MathSpeed(SimpleTestCase):
    def setUp(self):
        self.store = {}
        self.p1 = mock.patch.object(ag.grade_cache, "get", side_effect=lambda k: self.store.get(k))
        self.p2 = mock.patch.object(ag.grade_cache, "set", side_effect=lambda k, v, t=None: self.store.__setitem__(k, v))
        self.p1.start(); self.p2.start()

    def tearDown(self):
        self.p1.stop(); self.p2.stop()

    def test_working_is_written_once_per_question(self):
        ai = Counter(reply="Step 1: 3 + 4 = 7")
        with mock.patch.object(ag, "_call_ai_now", ai):
            a = ag._grade_math(_q("math", "7", text="3 + 4"), "7")
            b = ag._grade_math(_q("math", "7", text="3 + 4"), "7")
        self.assertTrue(a["is_correct"] and b["is_correct"])
        self.assertEqual(len(ai.calls), 1)

    def test_plainly_wrong_number_skips_the_verdict(self):
        ai = Counter(reply="Step 1: ...")
        with mock.patch.object(ag, "_call_ai_now", ai):
            r = ag._grade_math(_q("math", "28", text="next in 99, 80, 63, 50, 39"), "32")
        self.assertEqual(r["marks_awarded"], 0)
        self.assertEqual(len(ai.calls), 1, [c[:80] for c in ai.calls])  # the solution only

    def test_verdict_and_solution_run_together(self):
        ai = Counter(reply="FALSE", delay=0.6)
        with mock.patch.object(ag, "_call_ai_now", ai):
            t = time.time()
            ag._grade_math(_q("math", "2x + 3", text="Simplify x + x + 3"), "x squared")
            self.assertLess(time.time() - t, 1.1)        # 2 calls of 0.6s, in parallel
        self.assertEqual(len(ai.calls), 2)

    def test_no_verdict_is_unmarked(self):
        def boom(prompt, *a, **k):
            raise ag.MarkingTimeout("slow")
        with mock.patch.object(ag, "_call_ai_now", boom), mock.patch.object(ag, "_call_marker", boom):
            r = ag._grade_math(_q("math", "2x + 3", text="Simplify x + x + 3"), "x squared")
            time.sleep(0.2)                                # let the abandoned call settle
        self.assertTrue(r["unmarked"])


class QuickVerdict(SimpleTestCase):
    """Right or wrong at once from the key alone, and never a call to a marker."""

    def v(self, qt, key, answer, **k):
        q = _q(qt, key, **k)
        q.parts = SimpleNamespace(exists=lambda: False)
        q.option_a, q.option_b, q.option_c, q.option_d = "Ruler", "GPS", "Clock", "Map"
        boom = mock.Mock(side_effect=AssertionError("marker called"))
        with mock.patch.object(ag, "_call_marker", boom), mock.patch.object(ag.grade_cache, "get", return_value=None):
            out = ag.quick_verdict(q, answer)
        boom.assert_not_called()
        return out and (out["marks_awarded"], out["is_correct"])

    def test_numbers(self):
        self.assertEqual(self.v("math", "28", "28", marks=2), (2, True))
        self.assertEqual(self.v("math", "28", "32", marks=2), (0, False))

    def test_unsure_says_nothing(self):
        self.assertIsNone(self.v("math", "2x + 3", "x squared"))
        self.assertIsNone(self.v("fill_blank", "evaporation", "when water dries up"))
        self.assertIsNone(self.v("structured", "Photosynthesis", "photosynthesis"))

    def test_letters_and_words(self):
        self.assertEqual(self.v("mcq", "B", "B"), (1, True))
        self.assertEqual(self.v("mcq", "B", "A"), (0, False))
        self.assertEqual(self.v("fill_blank", "evaporation", "Evaporation"), (1, True))

    def test_the_marker_works_again_afterwards(self):
        self.v("math", "28", "32")
        with mock.patch.object(ag, "_call_ai_now", Counter(reply="MAIN")):
            self.assertEqual(ag._call_ai("hi"), "MAIN")

    def test_a_failed_main_marker_brings_the_backup_in_at_once_and_once(self):
        def boom(*a, **k):
            raise RuntimeError("503")
        backup = Counter(reply="BACKUP")
        with mock.patch.object(ag, "_call_ai_now", boom), mock.patch.object(ag, "_call_marker", backup):
            t = time.time()
            self.assertEqual(ag._call_ai("hi"), "BACKUP")
        self.assertLess(time.time() - t, 1.5)
        self.assertEqual(len(backup.calls), 1)


class NotesWhileMarking(SimpleTestCase):
    def test_notes_are_written_while_the_answer_is_marked(self):
        q = _q("structured", "Roots hold the soil. Leaves shade the soil. Stems slow the wind.", marks=3)
        q.parts = SimpleNamespace(all=lambda: [])
        q.explanation = "Roots hold the soil\nLeaves shade the soil\nStems slow the wind"

        def ai(prompt, *a, **k):
            time.sleep(0.8)
            if "school learner copies" in prompt:
                return '{"points": ["Roots hold the soil.", "Leaves shade the soil.", "Stems slow the wind."], "kind": "story", "picture": "Roots are fingers gripping the ground tightly."}'
            return '{"marks_awarded": 1, "is_correct": false, "feedback": "You named the roots, which grip the soil.", "points_earned": ["roots"], "points_missed": ["leaves", "stems"]}'
        with mock.patch.object(ag, "_call_ai", side_effect=ai) as m, \
             mock.patch.object(ag.grade_cache, "get", return_value=None), \
             mock.patch.object(ag.grade_cache, "set"), mock.patch.object(ag.grade_cache, "add"):
            t = time.time()
            r = ag.grade_answer(q, "the roots of plants hold the soil together")
            took = time.time() - t
        self.assertEqual(m.call_count, 2)
        self.assertLess(took, 1.4)                      # side by side, not 1.6 s
        self.assertIn("Stems slow the wind", r["feedback"])
        self.assertIn("gripping the ground", r["study_tip"])


class PaidBackupWaits(SimpleTestCase):
    """The paid backup joins after 10 s for a mark, and 25 s for notes and Kiswahili."""

    def test_head_start(self):
        from questions.ai_routing import Route
        paid = (Route("openrouter", "openai/gpt-6.1-terra"), "marking")
        for kw, wait in (({}, 10), ({"max_tokens": 1200}, 10), ({"patient": True}, 25), ({"kiswahili": True}, 25)):
            waits = []
            real = __import__("threading").Event

            class Spy:
                def __init__(self):
                    self.e = real()

                def wait(self, s):
                    waits.append(s)
                    return self.e.wait(s)

                def set(self):
                    self.e.set()
            with mock.patch.object(ag, "_backup_marker", return_value=paid), mock.patch("threading.Event", Spy), \
                 mock.patch.object(ag, "_call_ai_now", return_value="MAIN"), \
                 mock.patch("threading.Thread") as T:
                T.side_effect = lambda target, args, **k: SimpleNamespace(start=lambda: target(*args))
                self.assertEqual(ag._call_ai("hi", **kw), "MAIN")
            self.assertEqual(waits[0], wait, kw)
