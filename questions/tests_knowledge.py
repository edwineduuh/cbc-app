"""Knowledge bank: uploads -> chunks -> the reference block every feature
uses; the one hint per question (never the answer); XP for quizzes and
flash cards; question stats; the personal mistakes deck. No network: any
AI call is mocked."""
import json
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from questions import hints, knowledge, xp
from questions.models import (Attempt, HintUse, KnowledgeChunk, PaperCandidate, PaperExemplar, Question,
                              QuestionHint, QuestionStats, Quiz, Subject, Substrand, Topic)
from questions.tests_paper_style import MEDIA, OWN_TEXT, Fixture
from trivia.models import TriviaProfile, TriviaXP

NOTES_TEXT = """FARM TOOLS AND EQUIPMENT
Farm tools are simple implements a farmer uses by hand to carry out work on the farm.
A jembe is used for digging, breaking hard soil and weeding. A mattock is used for digging
hard soil that is full of roots and stones. A rake is used for levelling seedbeds and
collecting rubbish, but it cannot break hard soil.

Maintenance of Farm Tools
Clean tools after use to remove soil, because wet soil makes the metal rust.
Oil or grease the metal parts before storing them so that air and moisture cannot reach the metal.
Store tools in a dry place and sharpen cutting edges so that they cut well and need less effort.
Replace broken handles at once, because a loose handle can injure the user.
"""


def _mk_docx(fixture, text):
    return SimpleUploadedFile("f.docx", fixture._make_docx(text),
                              content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")


@override_settings(MEDIA_ROOT=MEDIA, DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
                   PAPER_STYLE_SYNC=True)
class BankFromUploads(Fixture):
    def setUp(self):
        super().setUp()
        User = get_user_model()
        self.admin = User.objects.create_user("kadm", "kadm@x.invalid", "pw-123456", role="admin", is_staff=True)
        self.api = APIClient()
        self.api.force_authenticate(self.admin)

    def upload(self, text, **data):
        with self.captureOnCommitCallbacks(execute=True):
            return self.api.post("/api/admin/papers/", {"files": [_mk_docx(self, text)], "grade": 9,
                                                       "subject": self.agri.id, **data}, format="multipart")

    def test_notes_upload_becomes_passages_filed_under_their_substrand(self):
        r = self.upload(NOTES_TEXT, doc_kind="auto")
        self.assertEqual(r.status_code, 201, r.content)
        ex = PaperExemplar.objects.get()
        self.assertEqual(ex.status, PaperExemplar.LEARNED, ex.error)
        self.assertEqual(ex.doc_kind, PaperExemplar.NOTES)          # detected, no questions in it
        self.assertFalse(ex.candidates.exists())                    # notes never feed the review queue
        chunks = list(KnowledgeChunk.objects.filter(exemplar=ex))
        self.assertTrue(chunks)
        self.assertTrue(all(c.kind == KnowledgeChunk.NOTE for c in chunks))
        self.assertTrue(any(c.substrand_id == self.sub.id for c in chunks))
        # Notes never teach the paper-layout guidance.
        from questions.paper_style import exemplars_for
        self.assertEqual(exemplars_for(9, self.agri), [])
        row = self.api.get("/api/admin/papers/").json()
        self.assertEqual(row["results"][0]["doc_kind"], "notes")
        cov = row["coverage"][0]
        self.assertEqual((cov["notes"], cov["learned"]), (1, 0))
        self.assertGreater(cov["passages"], 0)

    def test_paper_upload_pairs_questions_with_their_marking_points(self):
        self.upload(OWN_TEXT, doc_kind="paper")
        ex = PaperExemplar.objects.get()
        self.assertEqual(ex.doc_kind, PaperExemplar.PAPER)
        q2 = KnowledgeChunk.objects.get(exemplar=ex, number=2)
        self.assertEqual(q2.kind, KnowledgeChunk.QUESTION)
        self.assertIn("jembe", q2.answer.lower())
        self.assertEqual(q2.scheme_status, KnowledgeChunk.OFFICIAL)
        q5 = KnowledgeChunk.objects.get(exemplar=ex, number=5)
        self.assertIn("table", q5.text.lower())
        self.assertTrue(ex.candidates.exists())                     # papers still feed the review queue

    def test_reupload_of_the_same_text_does_not_duplicate(self):
        self.upload(NOTES_TEXT, doc_kind="notes")
        n = KnowledgeChunk.objects.count()
        ex = PaperExemplar.objects.get()
        with self.captureOnCommitCallbacks(execute=True):
            self.api.post(f"/api/admin/papers/{ex.id}/relearn/")
        self.assertEqual(KnowledgeChunk.objects.count(), n)

    def test_context_for_mixes_notes_and_past_questions_and_skips_retired(self):
        self.upload(NOTES_TEXT, doc_kind="notes")
        self.upload(OWN_TEXT, doc_kind="paper")
        block, used = knowledge.context_for(subject=self.agri, grade=9, substrand=self.sub,
                                            topic=self.sub.topic, query="maintain a jembe")
        self.assertIn("REFERENCE MATERIAL", block)
        self.assertIn("CLASS NOTES", block)
        self.assertIn("HOW IT IS EXAMINED", block)
        self.assertIn("never mention past papers", block)
        self.assertTrue(used)
        PaperExemplar.objects.update(retired=True)
        block, used = knowledge.context_for(subject=self.agri, grade=9, substrand=self.sub,
                                            topic=self.sub.topic, query="maintain a jembe")
        self.assertEqual((block, used), ("", []))

    def test_lessons_and_cards_read_every_note_filed_under_the_substrand(self):
        from questions import tutor
        self.upload(NOTES_TEXT, doc_kind="notes")
        ex = PaperExemplar.objects.get()
        for k in range(15):                     # far more passages than a search would pick
            KnowledgeChunk.objects.create(exemplar=ex, kind="note", grade=9, subject=self.agri, substrand=self.sub,
                                          text=f"Passage {k}: oil the moving parts of tool number {k}.",
                                          tokens="oil", fingerprint=f"fp{k}")
        whole, _ = knowledge.context_for(subject=self.agri, grade=9, substrand=self.sub, topic=self.sub.topic,
                                         notes=6, questions=0, bank=0, max_chars=30000, whole=True)
        for k in range(15):
            self.assertIn(f"Passage {k}:", whole)
        some, _ = knowledge.context_for(subject=self.agri, grade=9, substrand=self.sub, topic=self.sub.topic,
                                        notes=6, questions=0, bank=0)
        self.assertLess(some.count("Passage "), 15)
        # the deck prompt is built from all of them
        seen = {}
        with mock.patch.object(tutor, "_write_content", side_effect=lambda s, u, *a, **k: seen.setdefault("u", u) and '{"cards": []}'):
            tutor.generate_flashcards(self.sub.topic, self.sub)
        self.assertIn("Passage 14:", seen["u"])

    def test_assessment_prompt_carries_the_bank(self):
        from questions import assessments
        self.upload(NOTES_TEXT, doc_kind="notes")
        prompt = assessments.build_prompt([self.sub], count=5)
        self.assertIn("CLASS NOTES", prompt)
        self.assertIn("never reuse or lightly reword a past question", prompt)

    def test_draft_scheme_for_a_question_without_one(self):
        text = OWN_TEXT.split("MARKING SCHEME")[0]
        self.upload(text, doc_kind="paper")
        c = PaperCandidate.objects.filter(qtype="structured").first()
        self.assertEqual(self.api.get("/api/admin/papers/candidates/").json()["results"][1]["scheme_status"], "none")
        with mock.patch("questions.tutor._write_content",
                        return_value=json.dumps({"scheme": "Jembe (1)\nMattock (1)"})):
            r = self.api.post(f"/api/admin/papers/candidates/{c.id}/draft-scheme/")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["scheme_status"], "draft")
        chunk = KnowledgeChunk.objects.get(exemplar=c.exemplar, number=c.number)
        self.assertEqual(chunk.scheme_status, KnowledgeChunk.DRAFT)
        # Approving after reading it makes it teacher-checked.
        r = self.api.post(f"/api/admin/papers/candidates/{c.id}/approve/",
                          {"substrand_id": self.sub.id, "correct_answer": "Jembe (1)\nMattock (1)\nPanga (1)"},
                          format="json")
        self.assertEqual(r.status_code, 200, r.content)
        chunk.refresh_from_db()
        self.assertEqual(chunk.scheme_status, KnowledgeChunk.CHECKED)
        self.assertIn("Panga", chunk.answer)
        # Reading the file again keeps the checked scheme in the bank.
        with self.captureOnCommitCallbacks(execute=True):
            self.api.post(f"/api/admin/papers/{c.exemplar_id}/relearn/")
        chunk = KnowledgeChunk.objects.get(exemplar=c.exemplar, number=c.number)
        self.assertEqual(chunk.scheme_status, KnowledgeChunk.CHECKED)
        self.assertIn("Panga", chunk.answer)

    def test_files_learned_before_the_bank_are_added_without_touching_them(self):
        self.upload(OWN_TEXT, doc_kind="paper")
        ex = PaperExemplar.objects.get()
        # Pretend it was learned before the knowledge bank existed.
        KnowledgeChunk.objects.all().delete()
        profile = ex.profile
        profile["_meta"].pop("knowledge")
        PaperExemplar.objects.filter(pk=ex.pk).update(profile=profile)
        pending = set(ex.candidates.values_list("id", flat=True))
        self.api.get("/api/admin/papers/")                        # the admin list load does the backfill
        ex.refresh_from_db()
        self.assertEqual(ex.status, PaperExemplar.LEARNED)
        self.assertGreater(ex.profile["_meta"]["knowledge"]["questions"], 0)
        self.assertTrue(KnowledgeChunk.objects.filter(exemplar=ex, number=2).exists())
        self.assertEqual(set(ex.candidates.values_list("id", flat=True)), pending)   # review queue untouched
        # Done once: the next load doesn't read it again.
        with mock.patch("questions.paper_style.index_only") as again:
            self.api.get("/api/admin/papers/")
        again.assert_not_called()

    def test_backfill_reads_one_file_at_a_time_and_only_once(self):
        from questions import paper_style
        self.upload(OWN_TEXT, doc_kind="paper")
        self.upload(NOTES_TEXT, doc_kind="notes")
        for ex in PaperExemplar.objects.all():
            p = ex.profile
            p["_meta"].pop("knowledge")
            PaperExemplar.objects.filter(pk=ex.pk).update(profile=p)
        with mock.patch("questions.paper_style.index_only") as run:   # a slow read, still going
            self.assertEqual(paper_style.backfill_knowledge(), 1)
            self.assertEqual(paper_style.backfill_knowledge(), 0)    # waits: one is being read
            self.assertEqual(run.call_count, 1)
        claimed = [e for e in PaperExemplar.objects.all() if "adding_since" in (e.profile["_meta"].get("knowledge") or {})]
        self.assertEqual(len(claimed), 1)
        # Cut off by a restart: tried once more after 30 minutes, then left alone.
        old = (timezone.now() - timedelta(hours=1)).isoformat()
        for tries, expected in ((1, 1), (2, 0)):
            ex = claimed[0]
            ex.refresh_from_db()
            ex.profile["_meta"]["knowledge"] = {"adding_since": old, "tries": tries}
            PaperExemplar.objects.filter(pk=ex.pk).update(profile=ex.profile)
            other = PaperExemplar.objects.exclude(pk=ex.pk).get()
            op = other.profile
            op["_meta"]["knowledge"] = {"notes": 1}                     # the other one is done
            PaperExemplar.objects.filter(pk=other.pk).update(profile=op)
            with mock.patch("questions.paper_style.index_only") as run:
                self.assertEqual(paper_style.backfill_knowledge(), expected)


class ScanReading(TestCase):
    """What OCR does to a two-column CamScanner paper, and how it is repaired."""

    def test_options_two_per_line_and_scan_punctuation(self):
        from questions.paper_style import _options, _stem
        block = ("7. An adult male cattle is called?\nA.Cow B. Ram ~\nC. Nanny D. Bull\n"
                 "3 0f4 AGRICULTURE 6")
        self.assertEqual(_options(block), {"A": "Cow", "B": "Ram", "C": "Nanny", "D": "Bull"})
        self.assertEqual(_stem(block), "An adult male cattle is called?")
        self.assertEqual(_options("2. Which method?\nA, Steaming\nB. Roasting\nC. Baking\nD. Boiling"),
                         {"A": "Steaming", "B": "Roasting", "C": "Baking", "D": "Boiling"})
        self.assertEqual(_options("19. Called:\nA. Shading B. Mulching\n_ C. Intercropping D. Cover cropping")["C"],
                         "Intercropping")
        self.assertEqual(_options("Name a place. Accra is in Ghana."), {})
    OCR = ("1. Which food can be preserved by salting?\nA. Millet\nB. Oranges\nC. Wheat\nD. Meat\n"
           "_2. Jane prepared the food below.\nA. Steaming\nB. Roasting\nC. Baking\nD. Boiling\n"
           ". Joshua wants to build strong bones and teeth.\nA. Honey\nB. Yoghurt\nC. Milk\nD. Omena\n"
           "4, Which tool is not needed during weaving?\nA. Frame\nB. Nail cutter\nC. Hook\nD. Threads\n"
           "5\nWhich soil is used for modelling?\nA. Clay\nB. Sand\nC. Loam\nD. Gravel\n"
           "7. An adult male cattle is called?\nA. Cow\nB. Ram\nC. Nanny\nD. Bull\n")

    def test_lost_and_damaged_numbers_still_give_every_question(self):
        from questions import paper_style as ps
        items, _ = ps.find_items(ps.fix_ocr_text(self.OCR))
        self.assertEqual([i["number"] for i in items], [1, 2, 3, 4, 5, 7])
        self.assertIn("Joshua", items[2]["text"])
        self.assertIn("modelling", items[4]["text"])

    def test_a_wrong_guess_gives_way_to_the_real_number(self):
        from questions import paper_style as ps
        text = ("1. First question here?\nA. a\nB. b\nC. c\nD. d\n2. Second question?\nA. a\nB. b\nC. c\nD. d\n"
                "- Note: read carefully.\n3. Third question?\nA. a\nB. b\nC. c\nD. d\n")
        items, _ = ps.find_items(text)
        self.assertEqual([i["number"] for i in items], [1, 2, 3])
        self.assertIn("Third", items[2]["text"])

    def test_two_columns_are_found_even_with_grain_and_a_printed_rule(self):
        import random

        from PIL import Image, ImageDraw

        from questions import paper_style as ps
        random.seed(1)
        img = Image.new("L", (1000, 1400), 255)
        d = ImageDraw.Draw(img)
        for y in range(260, 1330, 18):                 # text lines in two columns
            d.rectangle((60, y, 470, y + 9), fill=0)
            d.rectangle((540, y, 950, y + 9), fill=0)
        d.line((503, 250, 509, 1330), fill=0, width=3)  # a slightly tilted printed rule
        for _ in range(4000):                          # scan grain
            img.putpixel((random.randrange(1000), random.randrange(1400)), 60)
        x = ps._gutter(img)
        self.assertIsNotNone(x)
        self.assertTrue(470 < x < 540, x)
        one = Image.new("L", (1000, 1400), 255)
        d = ImageDraw.Draw(one)
        for y in range(260, 1330, 18):
            d.rectangle((60, y, 950, y + 9), fill=0)
        self.assertIsNone(ps._gutter(one))


class Splitting(TestCase):
    def test_garbled_text_is_flagged(self):
        self.assertTrue(knowledge.looks_garbled("x ∫ ¶ § ∂ ≈ ∑ q w e r t y u ∆ ∏ ¤ ‡ † µ ∫ ¶ § ∂ ≈ ∑ ∆"))
        self.assertFalse(knowledge.looks_garbled(NOTES_TEXT))

    def test_notes_split_under_headings(self):
        parts = knowledge.split_notes(NOTES_TEXT)
        self.assertTrue(parts)
        self.assertTrue(any("Maintenance" in h for h, _ in parts))


class QuestionBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.subj = Subject.objects.create(name="Integrated Science", slug="isci")
        cls.topic = Topic.objects.create(subject=cls.subj, grade=7, name="Mixtures", slug="mix")
        cls.sub = Substrand.objects.create(topic=cls.topic, name="Separating mixtures",
                                           learning_outcomes=["separate mixtures by filtration"])
        cls.mcq = Question.objects.create(
            topic=cls.topic, substrand=cls.sub, question_type="mcq",
            question_text="Which method separates sand from water?",
            option_a="Evaporation", option_b="Filtration", option_c="Magnetism", option_d="Sieving",
            correct_answer="B", explanation="Filter paper holds back the sand.")
        cls.num = Question.objects.create(
            topic=cls.topic, substrand=cls.sub, question_type="fill_blank",
            question_text="A beaker holds 250 ml. Half is poured out. How many ml are left?",
            correct_answers=["125"], correct_answer="125")
        cls.long = Question.objects.create(
            topic=cls.topic, substrand=cls.sub, question_type="structured", max_marks=2,
            question_text="Explain why filtration works.",
            correct_answer="The filter paper has tiny holes that let water through but hold back the sand particles")
        User = get_user_model()
        cls.student = User.objects.create_user("kstu", "kstu@x.invalid", "pw-123456", role="student")


class HintLeaks(QuestionBase):
    def test_answers_are_caught(self):
        self.assertTrue(hints.leaks("Think about filtration.", self.mcq))
        self.assertTrue(hints.leaks("The answer is B.", self.mcq))
        self.assertTrue(hints.leaks("Choose B because of the filter.", self.mcq))
        self.assertTrue(hints.leaks("You should get 125.", self.num))
        self.assertTrue(hints.leaks("Because the filter paper has tiny holes that let water through.", self.long))
        self.assertTrue(hints.leaks("Look at the marking scheme.", self.long))

    def test_good_hints_pass(self):
        self.assertEqual(hints.leaks("Think about what a filter paper lets through and what it holds back.",
                                     self.mcq), "")
        self.assertEqual(hints.leaks("Half of a number means dividing it by 2.", self.num), "")
        self.assertEqual(hints.leaks("Think about the size of the sand grains compared with the holes.",
                                     self.long), "")
        # "answer a question" is ordinary English, not a pointer to option A.
        self.assertEqual(hints.leaks("Read it again, then answer a simpler question first: what passes through?",
                                     self.mcq), "")


class HintWriting(QuestionBase):
    def test_written_once_then_served_from_storage(self):
        good = json.dumps({"hint": "Think about what a filter paper lets through and what it holds back."})
        with mock.patch("questions.tutor._write_content", return_value=good) as w:
            self.assertIn("filter paper", hints.hint_for(self.mcq))
            self.assertIn("filter paper", hints.hint_for(self.mcq))
        self.assertEqual(w.call_count, 2)                  # written and checked once, then stored
        self.assertEqual(QuestionHint.objects.get(question=self.mcq).text,
                         "Think about what a filter paper lets through and what it holds back.")

    def test_a_typed_hint_is_served_as_it_is_without_writing_one(self):
        with mock.patch("questions.tutor._write_content") as w:
            hints.save_typed(self.mcq, {"hint": " Look at the filter paper. "})
            self.mcq.question_text += " Explain."
            self.mcq.save()
            self.assertEqual(hints.hint_for(self.mcq), "Look at the filter paper.")
            hints.save_typed(self.mcq, {})                  # a form without the box changes nothing
            self.assertTrue(QuestionHint.objects.exists())
        w.assert_not_called()
        from questions.serializers import QuestionDetailSerializer
        from questions.models import Question
        self.assertEqual(QuestionDetailSerializer(Question.objects.get(pk=self.mcq.pk)).data["hint"], "Look at the filter paper.")
        hints.save_typed(self.mcq, {"hint": ""})
        self.assertFalse(QuestionHint.objects.exists())
        self.assertEqual(QuestionDetailSerializer(Question.objects.get(pk=self.mcq.pk)).data["hint"], "")

    def test_the_hint_switch(self):
        from django.contrib.auth import get_user_model
        from questions.models import Question
        from questions.serializers import QuestionSerializer
        User = get_user_model()
        boss = User.objects.create_superuser(username="hintboss", email="hintboss@test.com", password="x")
        admin, learner = APIClient(), APIClient()
        admin.force_authenticate(boss)
        learner.force_authenticate(self.student)
        hints.save_typed(self.mcq, {"hint": "Look at the filter paper."})
        url, hint_url = f"/api/admin/questions/{self.mcq.id}/", f"/api/quizzes/questions/{self.mcq.id}/hint/"
        form = {"topic": self.mcq.topic_id, "question_text": self.mcq.question_text, "question_type": "mcq",
                "option_a": "Filtration", "option_b": "Decanting", "correct_answer": "A"}

        def saved(**more):
            r = admin.put(url, {**form, **more}, format="multipart")
            self.assertEqual(r.status_code, 200, r.content)
            return Question.objects.get(pk=self.mcq.pk)

        self.assertTrue(saved().hint_on)                                    # a form without the switch
        q = saved(hint_on="false")
        self.assertFalse(q.hint_on)
        self.assertFalse(QuestionSerializer(q).data["hint_on"])
        with mock.patch("questions.tutor._write_content") as w:
            self.assertEqual(learner.post(hint_url).json()["hint"], "")
        w.assert_not_called()
        self.assertFalse(HintUse.objects.exists())                          # no XP lost
        self.assertFalse(saved().hint_on)
        self.assertTrue(saved(hint_on="true").hint_on)
        self.assertEqual(learner.post(hint_url).json()["hint"], "Look at the filter paper.")   # typed hint kept
        for value, want in ((None, True), ("false", False)):
            r = admin.post("/api/admin/questions/create/", {**form, **({"hint_on": value} if value else {})}, format="multipart")
            self.assertEqual(r.status_code, 201, r.content)
            self.assertEqual(Question.objects.get(pk=r.json()["id"]).hint_on, want)

    def test_a_hint_that_describes_the_answer_is_rewritten(self):
        telling = json.dumps({"hint": "Think of the process that uses a paper to hold back solids."})
        nudge = json.dumps({"hint": "Look at what happens to the solid and the liquid in the diagram."})
        replies = iter([telling, json.dumps({"gives_away": True, "why": "describes filtration"}),
                        nudge, json.dumps({"gives_away": False, "why": "points to the diagram"})])
        with mock.patch("questions.tutor._write_content", side_effect=lambda *a, **k: next(replies)):
            self.assertIn("diagram", hints.hint_for(self.mcq))

    def test_leaking_hint_is_rewritten_then_falls_back_unstored(self):
        bad = json.dumps({"hint": "It is filtration."})
        with mock.patch("questions.tutor._write_content", return_value=bad) as w:
            text = hints.hint_for(self.mcq)
        self.assertEqual(w.call_count, 2)                  # one rewrite
        self.assertEqual(text, "")                    # no filler line: no hint at all
        self.assertFalse(QuestionHint.objects.exists())    # and not stored

    def test_editing_the_question_rewrites_the_hint(self):
        first = json.dumps({"hint": "Think about what a filter paper lets through and what it holds back."})
        second = json.dumps({"hint": "Which method uses paper with tiny holes in it?"})
        with mock.patch("questions.tutor._write_content", return_value=first):
            hints.hint_for(self.mcq)
        self.mcq.explanation = "Sand grains are too big for the holes."
        self.mcq.save()
        with mock.patch("questions.tutor._write_content", return_value=second):
            self.assertEqual(hints.hint_for(self.mcq), "Which method uses paper with tiny holes in it?")

    def test_endpoint_records_use(self):
        api = APIClient()
        api.force_authenticate(self.student)
        good = json.dumps({"hint": "Think about what a filter paper lets through and what it holds back."})
        with mock.patch("questions.tutor._write_content", return_value=good):
            r = api.post(f"/api/quizzes/questions/{self.mcq.id}/hint/")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIn("never changes your marks", r.json()["note"])
        self.assertEqual(HintUse.objects.filter(user=self.student, question=self.mcq).count(), 1)
        self.assertEqual(APIClient().post(f"/api/quizzes/questions/{self.mcq.id}/hint/").status_code, 401)


class QuizXP(QuestionBase):
    def setUp(self):
        self.quiz = Quiz.objects.create(title="Mixtures", grade=7, subject=self.subj)
        self.attempt = Attempt.objects.create(quiz=self.quiz, student=self.student, status="completed")

    def test_ten_five_one_zero(self):
        HintUse.objects.create(user=self.student, question=self.num)
        qs = [self.mcq, self.num, self.long, Question.objects.create(
            topic=self.topic, question_type="mcq", question_text="Blank?", option_a="x", option_b="y",
            correct_answer="A")]
        results = [{"is_correct": True}, {"is_correct": True}, {"is_correct": False}, {"is_correct": False}]
        answers = {str(self.mcq.id): "B", str(self.num.id): "125", str(self.long.id): "it is magic",
                   str(qs[3].id): ""}
        paid = xp.award_quiz(self.student.id, self.attempt.id, qs, results, answers,
                             started_at=timezone.now() - timedelta(minutes=5))
        self.assertEqual(paid, 10 + 5 + 1 + 0)
        self.assertEqual(TriviaProfile.objects.get(user=self.student).xp, 16)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.xp_earned, 16)
        # The same questions pay once per day - a re-sit cannot farm XP.
        again = Attempt.objects.create(quiz=self.quiz, student=self.student, status="completed")
        self.assertEqual(xp.award_quiz(self.student.id, again.id, qs, results, answers), 0)
        self.assertEqual(TriviaXP.objects.filter(user=self.student, reason="quiz").count(), 3)

    def test_old_hint_does_not_count_against_a_new_attempt(self):
        h = HintUse.objects.create(user=self.student, question=self.mcq)
        HintUse.objects.filter(pk=h.pk).update(created_at=timezone.now() - timedelta(days=3))
        paid = xp.award_quiz(self.student.id, self.attempt.id, [self.mcq], [{"is_correct": True}],
                             {str(self.mcq.id): "B"}, started_at=timezone.now() - timedelta(minutes=2))
        self.assertEqual(paid, 10)


class FlashcardXP(QuestionBase):
    def test_got_it_pays_once_per_card_per_day_with_a_cap(self):
        api = APIClient()
        api.force_authenticate(self.student)
        r = api.post("/api/flashcards/got-it/", {"front": "What is filtration?"}, format="json").json()
        self.assertEqual((r["paid"], r["xp"]), (1, 1))
        r = api.post("/api/flashcards/got-it/", {"front": "What is filtration?"}, format="json").json()
        self.assertEqual(r["paid"], 0)
        for i in range(xp.FLASHCARD_DAILY_CAP + 5):
            api.post("/api/flashcards/got-it/", {"front": f"card {i}"}, format="json")
        self.assertEqual(TriviaProfile.objects.get(user=self.student).xp, xp.FLASHCARD_DAILY_CAP)


class StatsAndDeck(QuestionBase):
    def test_wrong_answers_are_counted_without_names(self):
        for ans, ok in [("A", False)] * 4 + [("B", True), ("C", False)]:
            knowledge.record_results([self.mcq], [{"is_correct": ok}], {str(self.mcq.id): ans})
        st = QuestionStats.objects.get(question=self.mcq)
        self.assertEqual((st.attempts, st.correct), (6, 1))
        self.assertEqual(st.wrong_answers, {"A": 4, "C": 1})
        line = knowledge.common_mistakes(Question.objects.get(pk=self.mcq.pk))
        self.assertIn("option A", line)

    def test_personal_deck_from_wrong_answers(self):
        quiz = Quiz.objects.create(title="Mixtures", grade=7, subject=self.subj)
        Attempt.objects.create(quiz=quiz, student=self.student, status="completed",
                               completed_at=timezone.now(),
                               detailed_feedback={str(self.mcq.id): {"is_correct": False},
                                                  str(self.num.id): {"is_correct": True},
                                                  str(self.long.id): {"is_correct": False}})
        cards = knowledge.personal_deck(self.student)
        fronts = {c["question_id"]: c for c in cards}
        self.assertEqual(set(fronts), {self.mcq.id, self.long.id})
        self.assertEqual(fronts[self.mcq.id]["back"], "Filtration")
        api = APIClient()
        api.force_authenticate(self.student)
        self.assertEqual(api.get("/api/flashcards/mine/").status_code, 402)   # subscribers only


class FeaturesReadTheBank(QuestionBase):
    def setUp(self):
        ex = PaperExemplar.objects.create(file_hash="kb1", grade=7, subject=self.subj, doc_kind="notes",
                                          status=PaperExemplar.LEARNED)
        body = "Filtration separates an insoluble solid such as sand from a liquid using filter paper."
        KnowledgeChunk.objects.create(exemplar=ex, kind="note", grade=7, subject=self.subj, substrand=self.sub,
                                      text=body, tokens=" ".join(sorted(knowledge.tokens(body))),
                                      fingerprint=knowledge.fingerprint(body))

    def test_marking_prompt_teaches_from_the_bank_but_mcq_feedback_stays_shared(self):
        from questions.ai_grading import _build_marking_prompt
        p = _build_marking_prompt(self.long, "because of holes", sw=False)
        self.assertIn("REFERENCE MATERIAL - use it only to TEACH", p)
        self.assertIn("insoluble solid", p)
        self.assertIn("never by this", p)
        self.assertNotIn("REFERENCE MATERIAL - use it only", _build_marking_prompt(self.mcq, "A", sw=False))

    def test_tutor_chat_has_the_homework_rule_and_the_bank(self):
        from questions import tutor
        seen = {}

        def fake_chat(route, system, messages, max_tokens):
            seen["system"], seen["last"] = system, messages[-1]["content"]
            return "ok"
        with mock.patch.object(tutor, "_chat_on", side_effect=fake_chat):
            tutor.tutor_chat(self.topic, [{"role": "user", "content": "How does filtration separate sand?"}])
        self.assertIn("HOMEWORK RULE", seen["system"])
        self.assertIn("insoluble solid", seen["system"])
        self.assertIn("Reference for the tutor, not written by the student", seen["last"])


class HintHasNoGreeting(SimpleTestCase):
    def test_openers_are_removed(self):
        from questions.hints import _clean
        self.assertEqual(_clean("Mpendwa wangu, kumbuka kubadilisha viambishi vyote!"),
                         "Kumbuka kubadilisha viambishi vyote.")
        self.assertEqual(_clean("My dear student, look at the units."), "Look at the units.")
        self.assertEqual(_clean("Hello learner! Think about speed."), "Think about speed.")
        self.assertEqual(_clean("Mwanafunzi, soma swali tena."), "Soma swali tena.")
        self.assertEqual(_clean("Think about what a student needs."), "Think about what a student needs.")


class LessonPlanUploads(TestCase):
    def test_lesson_plans_are_detected_and_reach_the_teacher_tools_only(self):
        from questions import paper_style
        plan = ("LESSON PLAN\nSchool: X  Grade 7  Learning area: Agriculture\nStrand: Conserving our environment\n"
                "Specific learning outcomes: By the end of the lesson the learner should be able to identify soil erosion.\n"
                "Key inquiry question: How can we stop soil erosion?\nLearning resources: charts, jembe\n"
                "Introduction (5 min): learners recall\nLesson development: step 1 group work\n"
                "Reflection on the lesson: most learners managed.\n")
        self.assertTrue(paper_style.looks_like_plans(plan * 2))
        self.assertFalse(paper_style.looks_like_plans("Soil erosion is the removal of top soil by water and wind. " * 20))
        subj = Subject.objects.create(name="PlanSubj", slug="plansubj")
        topic = Topic.objects.create(subject=subj, grade=7, name="Conserving our environment", slug="coe")
        sub = Substrand.objects.create(topic=topic, name="Soil erosion", learning_outcomes=["identify soil erosion"])
        ex = PaperExemplar.objects.create(file_hash="lp1", grade=7, subject=subj, doc_kind="plans", status="learned",
                                          file=SimpleUploadedFile("p.txt", b"x"))
        counts = knowledge.index_exemplar(ex, plan * 3)
        self.assertGreater(counts["plans"], 0)
        KnowledgeChunk.objects.update(substrand=sub)
        teacher, _ = knowledge.context_for(subject=subj, grade=7, substrand=sub, topic=topic, plans=4, notes=0,
                                           questions=0, bank=0, whole=True)
        self.assertIn("HOW KENYAN TEACHERS PLAN IT", teacher)
        learner, _ = knowledge.context_for(subject=subj, grade=7, substrand=sub, topic=topic, whole=True)
        self.assertNotIn("TEACHERS PLAN", learner)          # lesson plans never feed learner features
        from questions import studio
        self.assertIn("HOW KENYAN TEACHERS PLAN IT", studio._knowledge(sub))
