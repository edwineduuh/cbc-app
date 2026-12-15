from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import DesignUpload, Question, Subject, Substrand, Topic

User = get_user_model()
URL = "/api/admin/learning-areas/"


def client_for(u):
    c = APIClient()
    c.force_authenticate(u)
    return c


def fake_parsed(grade, subject):
    sub = {"strand": "Creating", "strand_code": "1.0", "code": "1.1", "name": "Playwriting",
           "specific_learning_outcomes": ["a) describe the elements of playwriting"],
           "learning_outcomes": ["describe the elements of playwriting"], "assessment_rubric": []}
    return SimpleNamespace(grade=grade, subject=subject, general_outcomes=["Create theatre"],
                           substrands=[sub], unresolved=[], ai_pages=[])


@override_settings(LEARNING_AREAS_SYNC=True)
class LearningAreas(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user("adm", "adm@x.invalid", "pw-123456", role="admin", is_staff=True)
        self.c = client_for(self.admin)

    def test_only_admins(self):
        t = User.objects.create_user("t", "t@x.invalid", "pw-123456", role="teacher")
        self.assertEqual(client_for(t).get(URL).status_code, 403)

    def test_add_learning_area_with_grades_shows_in_that_grade(self):
        res = self.c.post(URL, {"name": "Theatre and Film", "grades": [11]}, format="json")
        self.assertEqual(res.status_code, 200)
        s = Subject.objects.get(name="Theatre and Film")
        self.assertEqual(s.grades, [11])
        names = [x["name"] for x in APIClient().get("/api/subjects/?grade=11").json()]
        self.assertIn("Theatre and Film", names)
        self.assertNotIn("Theatre and Film", [x["name"] for x in APIClient().get("/api/subjects/?grade=9").json()])
        self.assertEqual(self.c.post(URL, {"name": "theatre and film"}, format="json").status_code, 400)

    def test_waiting_design_loads_when_its_area_is_added(self):
        waiting = {w["slug"]: w for w in self.c.get(URL).json()["waiting"]}
        self.assertIn("theatre-film", waiting)
        self.assertIn(10, waiting["theatre-film"]["grades"])
        res = self.c.post(URL, {"name": "Theatre & Film", "slug": "theatre-film", "grades": [10]}, format="json")
        self.assertEqual(res.status_code, 200)
        s = Subject.objects.get(slug="theatre-film")
        self.assertTrue(Topic.objects.filter(subject=s, grade=10).exists())
        self.assertTrue(Substrand.objects.filter(topic__subject=s).exclude(learning_outcomes=[]).exists())
        self.assertNotIn("theatre-film", {w["slug"] for w in res.json()["waiting"]})

    def test_upload_design_builds_strands(self):
        s = Subject.objects.create(name="Theatre and Film", slug="theatre-and-film")
        pdf = SimpleUploadedFile("design.pdf", b"%PDF-1.4 fake", content_type="application/pdf")
        with mock.patch("questions.management.commands.ingest_kicd.parse_file",
                        side_effect=lambda path, ai, log: fake_parsed(11, "x")):
            res = self.c.post(f"{URL}{s.id}/design/", {"file": pdf, "grade": 11}, format="multipart")
        self.assertEqual(res.status_code, 201)
        u = DesignUpload.objects.get()
        self.assertEqual((u.status, u.strands, u.substrands), ("done", 1, 1), u.problems or u.log[-500:])
        t = Topic.objects.get(subject=s, grade=11)
        self.assertEqual(t.name, "Creating")
        self.assertTrue(t.substrands.filter(name__icontains="Playwriting").exists())
        s.refresh_from_db()
        self.assertEqual(s.grades, [11])

    def test_unreadable_design_fails_clearly(self):
        s = Subject.objects.create(name="Music", slug="music")
        pdf = SimpleUploadedFile("design.pdf", b"%PDF-1.4 fake", content_type="application/pdf")
        empty = fake_parsed(11, "music")
        empty.substrands = []
        with mock.patch("questions.management.commands.ingest_kicd.parse_file", return_value=empty):
            self.c.post(f"{URL}{s.id}/design/", {"file": pdf, "grade": 11}, format="multipart")
        u = DesignUpload.objects.get()
        self.assertEqual(u.status, "failed")
        self.assertIn("No strands", u.problems[0])
        self.assertEqual(self.c.post(f"{URL}{s.id}/design/", {"grade": 11}, format="multipart").status_code, 400)

    def test_delete_only_when_empty(self):
        s = Subject.objects.create(name="Empty", slug="empty")
        Topic.objects.create(subject=s, grade=11, name="A strand")
        full = Subject.objects.create(name="Full", slug="full")
        t = Topic.objects.create(subject=full, grade=11, name="B strand")
        Question.objects.create(topic=t, question_text="Q?", question_type="mcq", correct_answer="A")
        self.assertEqual(self.c.delete(f"{URL}{full.id}/").status_code, 409)
        self.assertEqual(self.c.delete(f"{URL}{s.id}/").status_code, 204)

    def test_rename_and_grades(self):
        s = Subject.objects.create(name="Musc", slug="musc")
        res = self.c.patch(f"{URL}{s.id}/", {"name": "Music and Dance", "grades": [10, 11, 99]}, format="json")
        self.assertEqual(res.status_code, 200)
        s.refresh_from_db()
        self.assertEqual((s.name, s.grades), ("Music and Dance", [10, 11]))


class SecondLookAtZero(TestCase):
    def setUp(self):
        s = Subject.objects.create(name="ICT", slug="ict-x")
        t = Topic.objects.create(subject=s, grade=9, name="Visual programming")
        self.q = Question.objects.create(topic=t, question_text="State three roles.", question_type="structured",
                                         max_marks=3, explanation="roles")

    def run_with(self, results, answer="Animation and storytelling, robotics"):
        from questions import ai_grading
        with mock.patch.object(ai_grading, "_grade_with_ai", side_effect=results) as g:
            out = ai_grading._grade_ai_checked(self.q, answer)
        return out, g.call_count

    def test_zero_gets_a_second_look_and_higher_stands(self):
        out, calls = self.run_with([{"marks_awarded": 0, "max_marks": 3}, {"marks_awarded": 2, "max_marks": 3}])
        self.assertEqual((out["marks_awarded"], calls), (2, 2))

    def test_zero_confirmed_stays_zero(self):
        out, calls = self.run_with([{"marks_awarded": 0, "max_marks": 3}, {"marks_awarded": 0, "max_marks": 3}])
        self.assertEqual((out["marks_awarded"], calls), (0, 2))

    def test_no_second_look_for_marks_or_tiny_answers(self):
        self.assertEqual(self.run_with([{"marks_awarded": 1, "max_marks": 3}])[1], 1)
        self.assertEqual(self.run_with([{"marks_awarded": 0, "max_marks": 3}], answer="no")[1], 1)


class CorrectSaysWhy(TestCase):
    def setUp(self):
        s = Subject.objects.create(name="ICT", slug="ict-y")
        t = Topic.objects.create(subject=s, grade=9, name="Visual programming")
        self.q = Question.objects.create(topic=t, question_text="What is a sprite?", question_type="structured",
                                         max_marks=1, explanation="An object or character that can be controlled by code.")

    def test_bare_correct_gets_the_reason(self):
        from questions.ai_grading import _explain_full_marks
        r = _explain_full_marks(self.q, {"marks_awarded": 1, "max_marks": 1, "feedback": "Correct!"})
        self.assertIn("controlled by code", r["feedback"])
        r = _explain_full_marks(self.q, {"marks_awarded": 1, "max_marks": 1, "feedback": "Correct!",
                                         "points_earned": ["A character controlled by code"]})
        self.assertIn("You got: A character controlled by code", r["feedback"])

    def test_scheme_machinery_never_shown(self):
        from questions.ai_grading import _explain_full_marks
        self.q.explanation = "To award 1 mark, the API should validate any entry from this database: Category 1"
        r = _explain_full_marks(self.q, {"marks_awarded": 1, "max_marks": 1, "feedback": "Correct!"})
        self.assertEqual(r["feedback"], "Correct!")


class PartMarksSayWhat(TestCase):
    def test_what_earned_the_mark_goes_above_what_was_missed(self):
        from questions.ai_grading import _explain_partial
        s = Subject.objects.create(name="Integrated Science", slug="isc-p")
        t = Topic.objects.create(subject=s, grade=10, name="Science in daily life")
        q = Question.objects.create(topic=t, question_text="State THREE ways science is useful in industry and transport.",
                                    question_type="structured", max_marks=3)
        r = _explain_partial(q, {"marks_awarded": 1, "max_marks": 3,
                                 "feedback": "Partially correct.\nWhat you missed:\n• Engines for transport",
                                 "points_earned": ["Fuel refinement for transport"]})
        self.assertEqual(r["feedback"].split("\n")[:3],
                         ["Partially correct.", "You got:", "• Fuel refinement for transport"])
        self.assertIn("What you missed:", r["feedback"])
        again = _explain_partial(q, dict(r))
        self.assertEqual(again["feedback"].count("You got:"), 1)


class TeachingIsKept(TestCase):
    def test_scrubber_keeps_the_markers_teaching(self):
        from questions.ai_grading import _scrub_machinery
        fb = ("Petroleum is found underground and refined, not made.\\nScience developed engines for cars."
              "\\nOther correct answers:\\nMachines for mass production.\\nAccept any other relevant point.")
        out = _scrub_machinery(fb)
        self.assertIn("refined, not made", out)
        self.assertIn("Other correct answers:", out)
        self.assertNotIn("Accept any", out)

    def test_filler_dropped_teaching_kept(self):
        from questions.ai_grading import _drop_filler
        fb = ("• Naming the lungs and kidneys shows you know the main excretory organs.\n"
              "• The kidneys filter urea out of the blood to make urine.\n"
              "• Maintaining a healthy lifestyle helps keep your kidneys working.\n"
              "Marking scheme:\n• Kidneys")
        self.assertEqual(_drop_filler(fb),
                         "• The kidneys filter urea out of the blood to make urine.\nMarking scheme:\n• Kidneys")

    def test_marking_runs_at_temperature_zero(self):
        from questions import generation
        seen = {}

        def fake(system, prompt, model, max_tokens, want_json, **kw):
            seen.update(kw)
            return "{}", 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"gemini": fake}), \
                mock.patch.object(generation, "_log_call"):
            generation._attempt("gemini", "gemini-2.5-flash", True, "", "p", 10, True, None, "marking", None)
            self.assertEqual(seen.get("temperature"), 0)
            seen.clear()
            generation._attempt("gemini", "gemini-2.5-flash", True, "", "p", 10, True, None, "studio", None)
            self.assertNotIn("temperature", seen)

    def test_json_scheme_becomes_points(self):
        from questions.ai_grading import scheme_for_learner
        js = '{\r\n "accepted_concepts": [\r\n "Bathing regularly with soap",\r\n "Drinking plenty of water"\r\n ]\r\n}'
        self.assertEqual(scheme_for_learner(js), ["Bathing regularly with soap", "Drinking plenty of water"])
        parts = ('{"part_a": {"marks": 2, "accepted_organs": ["Kidneys", "Skin"]}, "part_b": {"marks": 3, '
                 '"valid_pairs": [{"part": "Ureter", "keywords": ["transports urine"]}, '
                 '{"part": "Urethra", "keywords": ["releases urine", "passes urine out"]}]}}')
        self.assertEqual(scheme_for_learner(parts, "b"),
                         ["Ureter: transports urine", "Urethra: releases urine, passes urine out"])
        self.assertEqual(scheme_for_learner(parts, "a"), ["Kidneys", "Skin"])

    def test_scheme_replaces_other_correct_answers(self):
        from questions.ai_grading import _with_scheme
        s = Subject.objects.create(name="Integrated Science", slug="isc-t")
        t = Topic.objects.create(subject=s, grade=7, name="Excretion")
        q = Question.objects.create(topic=t, question_text="Mention 2 ways of keeping the skin healthy.",
                                    question_type="structured", max_marks=2,
                                    explanation='{"accepted_concepts": ["Bathing with soap", "Drinking water"]}')
        r = _with_scheme(q, {"marks_awarded": 2, "max_marks": 2,
                             "feedback": "Correct!\nSoap removes sweat and dirt.\nOther correct answers:\nEat well"})
        self.assertNotIn("Other correct answers", r["feedback"])
        self.assertIn("Marking scheme:\n• Bathing with soap\n• Drinking water", r["feedback"])
        self.assertNotIn('"', r["feedback"])


class RemarkAttempts(TestCase):
    def setUp(self):
        from questions.models import Attempt, Quiz
        s = Subject.objects.create(name="Science", slug="sci-r")
        t = Topic.objects.create(subject=s, grade=7, name="Excretion")
        self.q1 = Question.objects.create(topic=t, question_text="Name an excretory organ.", question_type="structured",
                                          max_marks=1)
        self.q2 = Question.objects.create(topic=t, question_text="Show the working.", question_type="structured",
                                          max_marks=2)
        quiz = Quiz.objects.create(title="Excretion", subject=s, grade=7)
        quiz.questions.add(self.q1, self.q2)
        u = User.objects.create_user("kid", "kid@x.invalid", "pw-123456")
        self.a = Attempt.objects.create(quiz=quiz, student=u, status="completed", score=0,
                                        answers={str(self.q1.id): "Kidney", str(self.q2.id): ""},
                                        detailed_feedback={str(self.q2.id): {"student_answer": "📸 Working image provided",
                                                                             "marks_awarded": 2, "max_marks": 2,
                                                                             "is_correct": True, "feedback": "old"}})

    def _result(self, marks, mx, unmarked=False):
        return {"marks_awarded": marks, "max_marks": mx, "is_correct": marks == mx, "feedback": "new",
                "unmarked": unmarked}

    def test_remarks_and_keeps_photo_answers(self):
        from django.core.management import call_command
        with mock.patch("questions.parallel_grading.grade_quiz_fast",
                        return_value=[self._result(1, 1), self._result(0, 2)]):
            call_command("remark_attempts", pause=0, stdout=mock.MagicMock())
        self.a.refresh_from_db()
        self.assertEqual(self.a.total_marks_awarded, 3)
        self.assertEqual(self.a.score, 100)
        self.assertEqual(self.a.detailed_feedback[str(self.q1.id)]["feedback"], "new")
        self.assertEqual(self.a.detailed_feedback[str(self.q2.id)]["feedback"], "old")

    def test_unmarked_leaves_the_attempt_alone(self):
        from django.core.management import call_command
        with mock.patch("questions.parallel_grading.grade_quiz_fast",
                        return_value=[self._result(1, 1), self._result(0, 2, unmarked=True)]):
            call_command("remark_attempts", pause=0, stdout=mock.MagicMock())
        self.a.refresh_from_db()
        self.assertEqual(self.a.score, 0)


class SchemeServedClean(TestCase):
    CAT = ("To award 1 mark per correct role (max 3 marks), the API should accept entries from this database:"
           "Category 1: Simplifies Code LearningAcceptable Concepts: Makes coding easier for beginners."
           "Category 2: Minimizes Syntax ErrorsAcceptable Concepts: Blocks stop typing mistakes.")
    MK = ("To award 1 mark, the API should validate any entry from this database:An Event / Event-driven action. (1 mk)"
          "A user trigger such as a mouse click. (1 mk)")

    def setUp(self):
        s = Subject.objects.create(name="ICT", slug="ict-z")
        self.t = Topic.objects.create(subject=s, grade=9, name="Visual programming")

    def q(self, expl, mx=3):
        return Question.objects.create(topic=self.t, question_text="Q", question_type="structured",
                                       max_marks=mx, explanation=expl)

    def test_categories_become_points(self):
        from questions.ai_grading import scheme_for_learner
        self.assertEqual(scheme_for_learner(self.CAT), ["Simplifies Code Learning: Makes coding easier for beginners",
                                                        "Minimizes Syntax Errors: Blocks stop typing mistakes"])
        self.assertEqual(scheme_for_learner(self.MK), ["An Event / Event-driven action", "A user trigger such as a mouse click"])
        self.assertEqual(scheme_for_learner("A sprite is a character controlled by code."), [])

    def test_full_marks_shows_the_scheme_not_just_correct(self):
        from questions.ai_grading import _with_scheme
        r = _with_scheme(self.q(self.CAT), {"marks_awarded": 3, "max_marks": 3, "feedback": "Correct!"})
        self.assertIn("Marking scheme:", r["feedback"])
        self.assertIn("• Minimizes Syntax Errors: Blocks stop typing mistakes", r["feedback"])
        self.assertNotIn("API", r["feedback"])
        again = _with_scheme(self.q(self.CAT), dict(r))
        self.assertEqual(again["feedback"].count("Marking scheme:"), 1)


def notes(points, **kw):
    import json
    return json.dumps({"points": points, "trick": "", "keys": [], "picture": "", **kw})


class ShortSchemeAndVideos(TestCase):
    SILAGE = ("Silage making is a brilliant application of biology that helps farmers feed livestock in dry seasons. "
              "Here is how the process works:\r\n\r\nHarvesting and Compaction\r\nThe green forage (such as maize, sorghum, "
              "or napier grass) is harvested while still succulent and chopped into small pieces. It is then packed very "
              "tightly into a silo or a silage pit.\r\n\r\nLowering of pH\r\nAs lactic acid accumulates, the acidity of the "
              "forage increases, causing the \r\np\r\nH\r\npH to drop (usually to around \r\n4.0\r\n4.0 or lower).\r\n\r\n"
              "Preservation\r\nThe highly acidic environment acts as a preservative. It inhibits the growth of "
              "spoilage-causing microorganisms, such as putrefactive bacteria and fungi, which cannot survive.")
    VIDEO = "Draw the box first.\r\nCheck out this video \r\nhttps://www.youtube.com/watch?v=-Xsi-vK6vYk"

    def setUp(self):
        from questions.ai_grading import grade_cache
        grade_cache.clear()
        s = Subject.objects.create(name="Biology", slug="bio-s")
        self.t = Topic.objects.create(subject=s, grade=10, name="Respiration")

    def q(self, expl):
        return Question.objects.create(topic=self.t, question_text="Explain silage.", question_type="structured",
                                       max_marks=3, explanation=expl)

    def test_points_are_whole(self):
        from questions.ai_grading import scheme_for_learner
        pts = scheme_for_learner(self.SILAGE)
        self.assertEqual(len(pts), 3)
        self.assertTrue(pts[0].startswith("Harvesting and Compaction: "))
        self.assertIn("causing the pH to drop (usually to around 4.0 or lower)", pts[1])

    def test_short_version_is_written_once(self):
        from questions.ai_grading import _with_scheme
        base = {"marks_awarded": 0, "max_marks": 3, "feedback": "A grenade is a weapon."}
        with mock.patch("questions.ai_grading._call_ai",
                        return_value=notes(["Forage is chopped and packed tightly.", "Acid lowers the pH to about 4.0."])) as ai:
            r = _with_scheme(self.q(self.SILAGE), dict(base))
            _with_scheme(self.q(self.SILAGE), dict(base))
        self.assertEqual(ai.call_count, 1)
        self.assertTrue(r["feedback"].endswith("Marking scheme:\n• Forage is chopped and packed tightly.\n"
                                               "• Acid lowers the pH to about 4.0."))

    def test_no_marker_still_short_and_old_results_rewritten(self):
        from questions.ai_grading import _with_scheme
        old = {"marks_awarded": 0, "max_marks": 3,
               "feedback": "No.\nMarking scheme:\n• " + "x" * 240 + "\n• 0 or lower)\nSpelling: 'a' is 'b'."}
        with mock.patch("questions.ai_grading._call_ai", side_effect=RuntimeError("down")):
            fb = _with_scheme(self.q(self.SILAGE), old)["feedback"]
        self.assertNotIn("xxx", fb)
        self.assertNotIn("brilliant", fb)
        self.assertTrue(fb.endswith("Spelling: 'a' is 'b'."))
        self.assertTrue(all(len(l) <= 160 for l in fb.splitlines()), fb)

    def test_video_links(self):
        from questions.ai_grading import grade_answer, video_ids, without_videos
        self.assertEqual(without_videos(self.VIDEO), "Draw the box first.")
        self.assertEqual(without_videos("Use YouTube to advertise."), "Use YouTube to advertise.")
        self.assertEqual(video_ids("https://youtu.be/abcdefghijk?si=1 https://m.youtube.com/shorts/ABCDEFGHIJK"),
                         ["abcdefghijk", "ABCDEFGHIJK"])
        q = self.q(self.VIDEO)
        seen = []
        with mock.patch("questions.ai_grading._grade_answer",
                        side_effect=lambda x, *a: seen.append(x.explanation) or {"feedback": "ok"}):
            r = grade_answer(q, "x")
        self.assertEqual(r["videos"], ["-Xsi-vK6vYk"])
        self.assertEqual(seen, ["Draw the box first."])
        self.assertEqual(q.explanation, self.VIDEO)

    def test_scheme_hidden_when_the_feedback_teaches_it(self):
        from questions.ai_grading import _with_scheme
        fb = ("• 'No' does not explain how silage is preserved.\n• Green forage is chopped and packed tightly, then covered "
              "to keep out air.\n• Without oxygen, bacteria ferment sugars in the forage and produce lactic acid.\n"
              "• The acid stops spoilage microorganisms from growing, preserving the forage.")
        with mock.patch("questions.ai_grading._call_ai",
                        return_value=notes(["Forage is chopped and packed tightly.", "Bacteria ferment sugars into lactic acid.",
                                            "The acid lowers the pH to about 4.0.", "Low pH stops spoilage microorganisms."])):
            r = _with_scheme(self.q(self.SILAGE), {"marks_awarded": 0, "max_marks": 3,
                                                   "feedback": fb + "\nMarking scheme:\n• " + "x" * 240})
        self.assertEqual(r["feedback"], fb + "\nMore points that earn marks:\n• The acid lowers the pH to about 4.0.")

    def test_every_scheme_point_reaches_the_learner_once(self):
        from questions.ai_grading import _with_scheme, scheme_for_learner
        fb = ("• X does not give a structural adaptation of guard cells.\n• Guard cells have thick inner walls and thin outer "
              "walls, so they curve and open the pore when water enters.\n• Their kidney shape helps them bow outward when "
              "they become turgid, opening the pore.")
        scheme = ["Thick inner walls and thin outer walls cause cells to curve, opening stomata.",
                  "Kidney-shaped guard cells bow outward when turgid, opening the stoma.",
                  "Chloroplasts produce glucose for regulating osmotic pressure needed for movement.",
                  "Large vacuoles store water and solutes, allowing rapid turgidity changes through osmosis."]
        with mock.patch("questions.ai_grading._call_ai", return_value=notes(scheme)):
            r = _with_scheme(self.q(self.SILAGE), {"marks_awarded": 0, "max_marks": 2, "feedback": fb})
            want = fb + "\nMore points that earn marks:\n• " + scheme[2] + "\n• " + scheme[3]
            self.assertEqual(r["feedback"], want)
            self.assertEqual(_with_scheme(self.q(self.SILAGE), dict(r))["feedback"], want)
        pts = scheme_for_learner("Closure happens through the following steps:\n1.\nAccumulation of gas: This leads to an "
                                 "increase in the concentration of\nC\nO\n2\nCO\n2\n\u200b\nwithin the leaf.\n2.\nDecrease in pH: "
                                 "The gas reacts with water.")
        self.assertEqual(pts, ["Accumulation of gas: This leads to an increase in the concentration of CO2 within the leaf",
                               "Decrease in pH: The gas reacts with water"])

    def test_memory_trick_is_real_and_howto_advice_is_dropped(self):
        from questions.ai_grading import _drop_howto, _memory_trick, _with_scheme
        keys = ["Pack", "Air out", "Lactic acid", "Spoilage stops"]
        self.assertEqual(_memory_trick({"trick": "pals", "keys": keys}), "PALS: Pack, Air out, Lactic acid, Spoilage stops.")
        self.assertEqual(_memory_trick({"trick": "Pink Ants Love Sugar", "keys": keys}),
                         '"Pink Ants Love Sugar": Pack, Air out, Lactic acid, Spoilage stops.')
        pic = "Guard cells are two bean-shaped balloons: fill them and they bend apart."
        self.assertEqual(_memory_trick({"trick": "PEAR", "keys": keys, "picture": pic}), pic)
        self.assertEqual(_drop_howto("• Acid stops rot.\n• For an explain question, link each step.\n• Tip: For an explanation, "
                                     "link each change.\n• For a describe question, give each feature.\n• In the steps above air is out."),
                         "• Acid stops rot.\n• In the steps above air is out.")
        with mock.patch("questions.ai_grading._call_ai", return_value=notes(["Pack it tightly."], trick="PALS", keys=keys)):
            r = _with_scheme(self.q(self.SILAGE), {"marks_awarded": 0, "max_marks": 3, "feedback": "No.",
                                                   "study_tip": "For an explain question, link each stage."})
        self.assertTrue(r["study_tip"].startswith("PALS: "))

    def test_one_question_keeps_one_trick(self):
        from questions.ai_grading import _with_scheme
        base = {"marks_awarded": 0, "max_marks": 3, "feedback": "No."}
        got = []
        for expl, pic in ((self.SILAGE, "A silo is a tin of pickles for cows, sealed tight."),
                          (self.SILAGE + " More notes.", "Silage is a lunch box that never goes bad.")):
            with mock.patch("questions.ai_grading._call_ai", return_value=notes(["Pack it tightly."], picture=pic)):
                got.append(_with_scheme(self.q(expl), {**base, "study_tip": "Something else."})["study_tip"])
        self.assertEqual(got, ["A silo is a tin of pickles for cows, sealed tight."] * 2)
        with mock.patch("questions.ai_grading._call_ai", side_effect=RuntimeError("down")):
            r = _with_scheme(self.q(self.SILAGE + " Again."), {**base, "study_tip": "Something else."})
        self.assertEqual(r["study_tip"], got[0])
