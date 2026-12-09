"""MCQ explanations respond to the learner's choice; the teacher's
explanation is the source, never pasted under the result."""
import json
from unittest import mock

from django.test import TestCase

from questions import ai_grading
from questions.models import Question, Subject, Topic

TEACHER = "Barter needs a double coincidence of wants: each trader must want what the other has."


class ChoiceExplanations(TestCase):
    def setUp(self):
        patcher = mock.patch.object(ai_grading, "grade_cache", mock.MagicMock(get=mock.MagicMock(return_value=None)))
        patcher.start()
        self.addCleanup(patcher.stop)
        subj = Subject.objects.create(name="Social Studies", slug="ss")
        topic = Topic.objects.create(subject=subj, grade=7, name="Trade", slug="trade")
        self.q = Question.objects.create(
            topic=topic, question_type="mcq", max_marks=1,
            question_text="Why did traders adopt cowrie shells?",
            option_a="A trader could not always find someone who wanted his goods",
            option_b="Goods were useless elsewhere", option_c="Camels could only carry shells",
            option_d="Different languages", correct_answer="A", explanation=TEACHER)

    def fake(self, prompt, working_image=None, max_tokens=500, kiswahili=False):
        chosen = prompt.split("The learner's answer: ")[1][:1]
        self.prompts.append(prompt)
        return json.dumps({"explanation": f"Written for choice {chosen}."})

    def test_explanation_depends_on_the_choice_and_is_cached_per_option(self):
        self.prompts = []
        with mock.patch.object(ai_grading, "_call_ai", side_effect=self.fake):
            wrong = ai_grading.grade_answer(self.q, "C")
            right = ai_grading.grade_answer(self.q, "A")
            again = ai_grading.grade_answer(Question.objects.get(pk=self.q.pk), "C")
        self.assertIn("Written for choice C.", wrong["feedback"])
        self.assertTrue(wrong["feedback"].startswith("Not quite. The correct answer is Option A"))
        self.assertIn("Written for choice A.", right["feedback"])
        self.assertEqual(again["feedback"], wrong["feedback"])
        self.assertEqual(len(self.prompts), 2)                       # C and A, then C from cache
        self.assertIn(TEACHER, self.prompts[0])                      # the teacher's text is the source...
        self.assertNotIn(TEACHER, wrong["feedback"])                 # ...but is not shown

    def test_changing_the_teacher_explanation_refreshes_the_cache(self):
        self.prompts = []
        with mock.patch.object(ai_grading, "_call_ai", side_effect=self.fake):
            ai_grading.grade_answer(self.q, "B")
            Question.objects.filter(pk=self.q.pk).update(explanation="Money solved barter's problems.")
            ai_grading.grade_answer(Question.objects.get(pk=self.q.pk), "B")
        self.assertEqual(len(self.prompts), 2)

    def test_wrong_typed_answer_is_taught_from_what_the_learner_wrote(self):
        q = Question.objects.create(
            topic=self.q.topic, question_type="fill_blank", max_marks=1,
            question_text="Assigning tasks to others to improve efficiency is called ____.",
            correct_answer="Delegation", explanation="Delegation is giving tasks to others.")
        seen = []

        def ai(prompt, *a, **k):
            seen.append(prompt)
            if "TRUE or FALSE" in prompt:
                return "FALSE"
            return json.dumps({"explanation": "Leadership is guiding a group towards a goal. "
                                              "Here the tasks are handed out, which is delegation."})
        with mock.patch.object(ai_grading, "_call_ai", side_effect=ai):
            r = ai_grading.grade_answer(q, "Leadership")
        self.assertEqual(r["marks_awarded"], 0)
        self.assertIn("Leadership is guiding", r["feedback"])
        self.assertEqual(r["study_tip"], "")                        # no 'Exam tip' repeating it
        teach = next(p for p in seen if "explanation" in p and "TRUE or FALSE" not in p)
        self.assertIn("The learner's answer: Leadership", teach)
        self.assertIn("actually means", teach)

    def test_other_choices_in_point_form_only_when_backed(self):
        def ai(prompt, *a, **k):
            self.assertIn("THE OTHER CHOICES (B, C, D)", prompt)
            return json.dumps({"explanation": "Shells were accepted by everyone.", "others": [
                {"option": "B", "why": "Goods were still useful in other places.", "from": "teacher"},
                {"option": "C", "why": "A guess with no source.", "from": ""},
                {"option": "D", "why": "Languages did not stop trade.", "from": "reference"}]})
        with mock.patch.object(ai_grading, "_call_ai", side_effect=ai):
            r = ai_grading.grade_answer(self.q, "A")
        self.assertIn("The other choices:\n• B) Goods were useless elsewhere: Goods were still useful", r["feedback"])
        self.assertIn("• D) Different languages: Languages did not stop trade.", r["feedback"])
        self.assertNotIn("guess", r["feedback"])

    def test_maths_mcq_shows_working_not_other_choices(self):
        subj = Subject.objects.create(name="Mathematics", slug="maths")
        topic = Topic.objects.create(subject=subj, grade=9, name="Lines", slug="lines")
        q = Question.objects.create(
            topic=topic, question_type="mcq", max_marks=1,
            question_text="Write $5y - 2x = 20$ in the form $y = mx + c$.",
            option_a="$y = 2.5x + 4$", option_b="$y = 0.4x + 4$", option_c="$y = -0.4x + 4$",
            option_d="$y = 0.4x + 20$", correct_answer="B")
        seen = []

        def ai(prompt, *a, **k):
            seen.append(prompt)
            return json.dumps({"explanation": "1. $5y = 2x + 20$\n2. $y = 0.4x + 4$",
                               "others": [{"option": "A", "why": "wrong", "from": "teacher"}]})
        with mock.patch.object(ai_grading, "_call_ai", side_effect=ai):
            r = ai_grading.grade_answer(q, "C")
        self.assertIn("WORKING", seen[0])
        self.assertNotIn("THE OTHER CHOICES", seen[0])
        self.assertNotIn("other choices", r["feedback"].lower())
        self.assertIn("1. $5y = 2x + 20$\n2. $y = 0.4x + 4$", r["feedback"])

    def test_answer_matching_the_key_is_still_taught(self):
        q = Question.objects.create(
            topic=self.q.topic, question_type="structured", max_marks=1,
            question_text="Topsoil is washed away evenly by rainwater. Which type of erosion is this?",
            correct_answer="Sheet erosion", explanation="Sheet erosion removes a thin even layer of topsoil.")
        seen = []

        def ai(prompt, *a, **k):
            seen.append(prompt)
            return json.dumps({"explanation": "An even layer washed off flat land is sheet erosion."})
        with mock.patch.object(ai_grading, "_call_ai", side_effect=ai):
            r = ai_grading.grade_answer(q, "Sheet erosion")
        self.assertEqual(r["marks_awarded"], 1)
        self.assertEqual(r["feedback"], "An even layer washed off flat land is sheet erosion.")
        self.assertIn("the FACT that makes this answer right", seen[0])  # taught as a RIGHT answer

    def test_feedback_is_in_point_form(self):
        f = ai_grading._as_points
        self.assertEqual(f("Partially correct. You named blending. You left the descriptions blank."),
                         "Partially correct.\n• You named blending.\n• You left the descriptions blank.")
        self.assertEqual(f("Not quite. The correct answer is Option C: Cover crops.\nGabions stop gullies. "
                           "Cover crops shield the soil, e.g. beans."),
                         "Not quite. The correct answer is Option C: Cover crops.\n"
                         "• Gabions stop gullies.\n• Cover crops shield the soil, e.g. beans.")
        self.assertEqual(f("Correct! Well done."), "Correct!\nWell done.")      # one idea: no bullet
        self.assertEqual(f("$$x = 2$$ so the answer is 4. Check it."), "$$x = 2$$ so the answer is 4. Check it.")

    def test_spelling_is_corrected_on_every_answer(self):
        key = "Line A: Thick continuous line. Line B: Thin continuous line. Hidden edges, centre lines."
        self.assertEqual(ai_grading._spelling_lines("Thick continous / Thin continous / Dashed / Chain", key),
                         ["Spelling: 'continous' is spelt continuous."])
        self.assertEqual(ai_grading._spelling_lines("Lines show edge and centres", key), [])   # plurals are fine
        fb = ai_grading._add_spelling("Correct!\n• All four lines named.", {"r1": "Thick continous"}, key)
        self.assertTrue(fb.endswith("Spelling: 'continous' is spelt continuous."))
        self.assertEqual(ai_grading._add_spelling("Spelling: 'continous' is spelt continuous.", "continous", key),
                         "Spelling: 'continous' is spelt continuous.")                     # not twice

    def test_marker_gets_the_kicd_design(self):
        from questions.models import Substrand
        Substrand.objects.create(
            topic=self.q.topic, name="Money and trade", kicd_code="2.1",
            learning_outcomes=["explain why traders moved from barter to money"],
            inquiry_questions=["Why do people use money?"])
        self.assertIn("barter to money", ai_grading._reference_block(self.q, False))   # whole strand
        self.q.substrand = Substrand.objects.get(kicd_code="2.1")
        ref = ai_grading._reference_block(self.q, False)
        self.assertIn("KICD DESIGN - Trade, 2.1 Money and trade", ref)
        self.assertIn("barter to money", ref)
        self.assertIn("Why do people use money?", ref)

    def test_kiswahili_without_teacher_explanation_gets_no_ai(self):
        sw = Subject.objects.create(name="Kiswahili", slug="kisw")
        t = Topic.objects.create(subject=sw, grade=7, name="Sarufi", slug="sarufi")
        q = Question.objects.create(topic=t, question_type="mcq", max_marks=1, question_text="Wingi wa mtoto?",
                                    option_a="watoto", option_b="mitoto", correct_answer="A", explanation="")
        with mock.patch.object(ai_grading, "_call_ai") as ai:
            r = ai_grading.grade_answer(q, "B")
        ai.assert_not_called()
        self.assertIn("Jibu sahihi ni A) watoto", r["feedback"])

    def test_ai_failure_still_marks(self):
        with mock.patch.object(ai_grading, "_call_ai", side_effect=RuntimeError("down")):
            r = ai_grading.grade_answer(self.q, "A")
        self.assertEqual((r["marks_awarded"], r["is_correct"]), (1, True))

    def test_teacher_explanation_is_not_appended_to_structured_feedback(self):
        res = ai_grading._augment_feedback(self.q, {"feedback": "You named two materials.", "is_correct": True})
        self.assertNotIn(TEACHER, res["feedback"])
        self.assertNotIn("Explanation:", res["feedback"])
