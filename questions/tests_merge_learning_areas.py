"""merge_learning_areas: fold Agriculture (G4-9) into A&N and senior plain
Mathematics into Core/Essential. Synthetic data only; no AI involved."""
import json
import tempfile
from io import StringIO
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from questions.management.commands.merge_learning_areas import norm
from questions.models import Attempt, Passage, Question, Quiz, Subject, Substrand, Topic

User = get_user_model()


def run(*args):
    out = StringIO()
    call_command("merge_learning_areas", *args, stdout=out)
    return out.getvalue()


def subj(name, slug):
    return Subject.objects.create(name=name, slug=slug)


def topic(s, grade, name, **kw):
    from django.utils.text import slugify
    return Topic.objects.create(subject=s, grade=grade, name=name, slug=slugify(name), **kw)


def question(t, text="Q?", substrand=None):
    return Question.objects.create(topic=t, substrand=substrand, question_text=text,
                                   question_type="mcq", correct_answer="A")


class Normalise(TestCase):
    def test_equivalent_names(self):
        self.assertEqual(norm("Hygiene Practises"), norm("Hygiene Practices"))
        self.assertEqual(norm("Food and Production Processes"), norm("Food Production Process"))
        self.assertEqual(norm("Measurements & Geometry"), norm("Measurement and Geometry"))
        self.assertNotEqual(norm("Numbers"), norm("Algebra"))


class Agriculture(TestCase):
    def setUp(self):
        self.agri = subj("Agriculture", "agriculture")
        self.an = subj("Agriculture & Nutrition", "agriculture-nutrition")
        self.student = User.objects.create_user(username="s1", password="x")
        # G7 duplicate with a same-named A&N keeper
        self.keeper = topic(self.an, 7, "Hygiene Practices")
        self.keep_ss = Substrand.objects.create(topic=self.keeper, name="Personal Hygiene")
        self.dup = topic(self.agri, 7, "Hygiene Practises", kicd_code="3.0")
        self.dup_ss = Substrand.objects.create(topic=self.dup, name="Personal hygiene",
                                               rationale="from KICD")
        self.dup_only_ss = Substrand.objects.create(topic=self.dup, name="Clean Water")
        self.q = question(self.dup, substrand=self.dup_ss)
        self.quiz = Quiz.objects.create(title="Agri quiz", grade=7, subject=self.agri, topic=self.dup)
        self.quiz.questions.add(self.q)
        Attempt.objects.create(quiz=self.quiz, student=self.student)
        self.passage = Passage.objects.create(title="P", content="x", subject=self.agri, grade=7)
        # G8 topic with no A&N counterpart: moved, not merged
        self.lonely = topic(self.agri, 8, "Soil Management")
        self.lonely_q = question(self.lonely)
        # Senior Agriculture is a real subject: untouched
        self.senior = topic(self.agri, 10, "Crop Production")
        self.senior_quiz = Quiz.objects.create(title="G10", grade=10, subject=self.agri, topic=self.senior)

    def test_dry_run_changes_nothing_and_prints_exact_plan(self):
        out = run()
        self.assertIn("DRY RUN", out)
        self.assertIn("MERGE G7 #%d 'Hygiene Practises'" % self.dup.pk, out)
        self.assertIn("MOVE  G8 #%d 'Soil Management'" % self.lonely.pk, out)
        self.assertIn("topics merged + emptied duplicate deleted: 1", out)
        self.assertIn("topics moved (subject repointed): 1", out)
        self.assertIn("substrands merged (duplicate deleted): 1", out)
        self.assertIn("substrands moved to keeper topic: 1", out)
        self.assertIn("questions with an FK repointed: 1", out)
        self.assertIn("quizzes touched (topic or subject FK): 1", out)
        self.assertIn("attempt-linked quizzes touched: 1", out)
        self.assertIn("questions.Passage.subject: 1", out)
        # nothing saved
        self.assertTrue(Topic.objects.filter(pk=self.dup.pk).exists())
        self.q.refresh_from_db(); self.quiz.refresh_from_db(); self.lonely.refresh_from_db()
        self.assertEqual(self.q.topic_id, self.dup.pk)
        self.assertEqual(self.quiz.subject_id, self.agri.pk)
        self.assertEqual(self.lonely.subject_id, self.agri.pk)

    def test_apply_merges_moves_and_repoints(self):
        out = run("--apply")
        self.assertIn("APPLIED", out)
        self.assertFalse(Topic.objects.filter(pk=self.dup.pk).exists())
        self.assertFalse(Substrand.objects.filter(pk=self.dup_ss.pk).exists())
        self.q.refresh_from_db()
        self.assertEqual((self.q.topic_id, self.q.substrand_id), (self.keeper.pk, self.keep_ss.pk))
        self.keep_ss.refresh_from_db(); self.keeper.refresh_from_db()
        self.assertEqual(self.keep_ss.rationale, "from KICD")       # blank field filled
        self.assertEqual(self.keeper.kicd_code, "3.0")
        self.dup_only_ss.refresh_from_db()
        self.assertEqual(self.dup_only_ss.topic_id, self.keeper.pk)
        self.quiz.refresh_from_db()
        self.assertEqual((self.quiz.subject_id, self.quiz.topic_id), (self.an.pk, self.keeper.pk))
        self.assertEqual(self.quiz.attempts.count(), 1)
        self.assertEqual(list(self.quiz.questions.all()), [self.q])
        self.passage.refresh_from_db()
        self.assertEqual(self.passage.subject_id, self.an.pk)
        self.lonely.refresh_from_db()
        self.assertEqual(self.lonely.subject_id, self.an.pk)
        self.assertEqual(self.lonely.questions.get(), self.lonely_q)
        # senior Agriculture and the subject itself survive
        self.senior.refresh_from_db(); self.senior_quiz.refresh_from_db()
        self.assertEqual(self.senior.subject_id, self.agri.pk)
        self.assertEqual(self.senior_quiz.subject_id, self.agri.pk)
        self.assertTrue(Subject.objects.filter(pk=self.agri.pk).exists())
        # idempotent: a second run has nothing left to do
        again = run("--apply")
        self.assertIn("topics merged + emptied duplicate deleted: 0", again)
        self.assertIn("topics moved (subject repointed): 0", again)


class SeniorMaths(TestCase):
    def setUp(self):
        self.math = subj("Mathematics", "mathematics")
        self.core = subj("Core Mathematics", "core-mathematics")
        self.ess = subj("Essential Mathematics", "essential-mathematics")
        self.core_stats = topic(self.core, 10, "Statistics & Probability")
        topic(self.core, 10, "Numbers and Algebra")
        topic(self.ess, 10, "Numbers and Algebra")
        self.stats = topic(self.math, 10, "Statistics and Probability")
        self.stats_q = question(self.stats)
        self.numbers = topic(self.math, 10, "Numbers and Algebra")   # in both -> ambiguous
        self.geo = topic(self.math, 10, "Geometry")                  # in neither -> ambiguous
        self.junior = topic(self.math, 7, "Statistics and Probability")
        self.stats_quiz = Quiz.objects.create(title="s", grade=10, subject=self.math, topic=self.stats)
        self.num_quiz = Quiz.objects.create(title="n", grade=10, subject=self.math, topic=self.numbers)
        self.junior_quiz = Quiz.objects.create(title="j", grade=7, subject=self.math, topic=self.junior)

    def test_unique_match_merges_and_ambiguous_left_alone(self):
        out = run("--apply")
        self.assertIn("AMBIGUOUS - left untouched (2)", out)
        self.assertIn("matches BOTH", out)
        self.assertIn("no match in Core/Essential", out)
        self.assertFalse(Topic.objects.filter(pk=self.stats.pk).exists())
        self.stats_q.refresh_from_db()
        self.assertEqual(self.stats_q.topic_id, self.core_stats.pk)
        self.stats_quiz.refresh_from_db()
        self.assertEqual((self.stats_quiz.subject_id, self.stats_quiz.topic_id),
                         (self.core.pk, self.core_stats.pk))
        for t in (self.numbers, self.geo, self.junior):
            t.refresh_from_db()
            self.assertEqual(t.subject_id, self.math.pk)
        for q in (self.num_quiz, self.junior_quiz):
            q.refresh_from_db()
            self.assertEqual(q.subject_id, self.math.pk)
        self.assertIn("leave 1 questions.Quiz row(s) on plain Mathematics", out)
        self.assertTrue(Subject.objects.filter(pk=self.math.pk).exists())

    def test_owner_assign_resolves(self):
        run("--apply", "--assign", f"{self.geo.pk}=essential")
        self.geo.refresh_from_db()
        self.assertEqual(self.geo.subject_id, self.ess.pk)

    def test_bad_assign_rejected(self):
        with self.assertRaises(CommandError):
            run("--assign", "12=maybe")


class DesignGroups(TestCase):
    """Topics parsed from one KICD design must land in one learning area."""

    def setUp(self):
        self.math = subj("Mathematics", "mathematics")
        self.core = subj("Core Mathematics", "core-mathematics")
        self.ess = subj("Essential Mathematics", "essential-mathematics")
        self.ess_geo = topic(self.ess, 10, "Measurement and Geometry")
        self.geo = topic(self.math, 10, "Measurements and Geometry", kicd_code="2.0")
        self.stats = topic(self.math, 10, "Statistics and Probability", kicd_code="3.0")
        for t, n in ((self.geo, "Vectors I"), (self.stats, "Statistics I")):
            Substrand.objects.create(topic=t, name=n, kicd_source="grade10-mathematics.pdf p.9")

    def test_partial_evidence_makes_whole_design_ambiguous(self):
        out = run("--apply")
        self.assertIn("AMBIGUOUS - left untouched (2)", out)
        self.assertIn("design grade10-mathematics also feeds", out)
        self.geo.refresh_from_db()
        self.assertEqual(self.geo.subject_id, self.math.pk)

    def test_one_owner_assign_decides_the_design(self):
        run("--apply", "--assign", f"{self.stats.pk}=core")
        self.geo.refresh_from_db(); self.stats.refresh_from_db()
        self.assertEqual(self.geo.subject_id, self.core.pk)     # moved, not merged into Essential
        self.assertEqual(self.stats.subject_id, self.core.pk)
        self.assertEqual(self.geo.substrands.count(), 1)
        self.assertTrue(Topic.objects.filter(pk=self.ess_geo.pk, subject=self.ess).exists())

    def test_named_core_design_file_is_evidence(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, "grade11-core-mathematics.json").write_text(json.dumps(
                {"strands": [{"strand": "Vectors", "substrands": [{"name": "Vectors II"}]}]}),
                encoding="utf-8")
            vec = topic(self.math, 11, "Vectors")
            out = run("--apply", "--kicd-dir", d)
        vec.refresh_from_db()
        self.assertEqual(vec.subject_id, self.core.pk)
        self.assertIn("KICD design grade11-core-mathematics", out)
