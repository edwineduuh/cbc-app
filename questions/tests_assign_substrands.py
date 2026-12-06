"""assign_substrands: tag untagged questions with a sub-strand of their own topic.

The AI is mocked: a fake model reads the prompt, finds the item and sub-strand
labels it was given, and answers from a script keyed on the question text.
"""
import csv
import os
import re
import tempfile
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from questions import generation
from questions.management.commands import assign_substrands as cmd
from questions.models import BankQuestion, Question, Subject, Substrand, Topic

User = get_user_model()


def fake_model(script, calls=None):
    """script: {text fragment: (substrand name | None | raw label, confidence)}."""
    def answer(prompt, system="", **kw):
        if calls is not None:
            calls.append({"prompt": prompt, **kw})
        subs = dict((name.strip(), lab) for lab, name in
                    re.findall(r"^(S\d+): (?:[\d.]+ )?(.+)$", prompt, re.M))
        out = []
        for lab, text in re.findall(r"^(Q\d+)\n\[\w+\] (.+)$", prompt, re.M):
            for frag, (target, conf) in script.items():
                if frag in text:
                    if target is None:
                        s = None
                    elif target.startswith("RAW:"):
                        s = target[4:]
                    else:
                        s = subs[target]
                    out.append({"q": lab, "s": s, "confidence": conf, "reason": "test"})
                    break
        return {"assignments": out}
    return answer


class AssignSubstrands(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = User.objects.create_user("as1", "as1@example.invalid", "pw-12345!", role="teacher")
        maths = Subject.objects.create(name="Mathematics", slug="maths")
        cls.topic = Topic.objects.create(subject=maths, grade=8, name="Numbers", slug="numbers",
                                         kicd_code="1.0")
        cls.fractions = Substrand.objects.create(topic=cls.topic, name="Fractions", kicd_code="1.2",
                                                 learning_outcomes=["work out reciprocals"])
        cls.decimals = Substrand.objects.create(topic=cls.topic, name="Decimals", kicd_code="1.3",
                                                learning_outcomes=["convert recurring decimals"])
        # A legacy duplicate with no outcomes: never offered by default.
        cls.legacy = Substrand.objects.create(topic=cls.topic, name="Old Fractions")
        other_topic = Topic.objects.create(subject=maths, grade=8, name="Algebra", slug="algebra")
        cls.foreign = Substrand.objects.create(topic=other_topic, name="Equations",
                                               learning_outcomes=["solve equations"])
        cls.bare_topic = Topic.objects.create(subject=maths, grade=8, name="Imported", slug="imported")

    def q(self, text, topic=None, **kw):
        fields = dict(topic=topic or self.topic, question_type="mcq", question_text=text,
                      option_a="1", option_b="2", option_c="3", option_d="4", correct_answer="B",
                      created_by=self.teacher)
        fields.update(kw)
        return Question.objects.create(**fields)

    def run_cmd(self, *args, script=None, calls=None, side_effect=None):
        out, err = StringIO(), StringIO()
        fn = side_effect or fake_model(script or {}, calls)
        with mock.patch.object(generation, "generate_json", side_effect=fn) as m:
            call_command("assign_substrands", *args, stdout=out, stderr=err)
        return out.getvalue(), m

    def report(self, *args, **kw):
        fd, path = tempfile.mkstemp(suffix=".csv")
        os.close(fd)
        self.addCleanup(os.remove, path)
        out, m = self.run_cmd("--report", path, *args, **kw)
        with open(path, encoding="utf-8-sig") as f:
            return out, m, {int(r["question_id"]): r for r in csv.DictReader(f)}

    SCRIPT = {
        "reciprocal": ("Fractions", "high"),
        "recurring": ("Decimals", "medium"),
        "vague": ("Decimals", "low"),
        "photosynthesis": (None, "high"),
    }

    def make_four(self):
        return (self.q("Find the reciprocal of 3/4"), self.q("Write 0.333... recurring as a fraction"),
                self.q("A vague number question"), self.q("What is photosynthesis?"))

    # ------------------------------------------------------------------
    def test_dry_run_is_default_and_writes_nothing(self):
        a, b, c, d = self.make_four()
        out, m, rows = self.report(script=self.SCRIPT)
        self.assertEqual(m.call_count, 1)
        self.assertFalse(Question.objects.filter(substrand__isnull=False).exists())
        self.assertIn("DRY RUN", out)
        self.assertEqual(rows[a.id]["substrand_id"], str(self.fractions.id))
        self.assertEqual(rows[a.id]["action"], "would_write")
        self.assertEqual(rows[b.id]["action"], "would_write")
        self.assertEqual(rows[c.id]["action"], "below_threshold")
        self.assertEqual(rows[d.id]["status"], "no_fit")
        self.assertEqual(rows[a.id]["bankable"], "True")

    def test_uses_terra_route_and_strict_json(self):
        self.q("Find the reciprocal of 3/4")
        calls = []
        self.run_cmd(script=self.SCRIPT, calls=calls)
        self.assertEqual(calls[0]["provider"], "openai")
        self.assertEqual(calls[0]["model"], "gpt-6.1-terra")
        self.assertEqual(calls[0]["task"], "assign_substrands")
        # Outcomes are in the prompt; the outcome-less legacy duplicate and
        # other topics' sub-strands are not.
        p = calls[0]["prompt"]
        self.assertIn("work out reciprocals", p)
        self.assertNotIn("Old Fractions", p)
        self.assertNotIn("Equations", p)

    def test_apply_writes_high_and_medium_only(self):
        a, b, c, d = self.make_four()
        out, _ = self.run_cmd("--apply", script=self.SCRIPT)
        for x in (a, b, c, d):
            x.refresh_from_db()
        self.assertEqual(a.substrand_id, self.fractions.id)
        self.assertEqual(b.substrand_id, self.decimals.id)
        self.assertIsNone(c.substrand_id)          # low
        self.assertIsNone(d.substrand_id)          # no fit
        self.assertNotIn("DRY RUN", out)

    def test_min_confidence(self):
        a, b, c, _ = self.make_four()
        self.run_cmd("--apply", "--min-confidence", "high", script=self.SCRIPT)
        self.assertEqual(Question.objects.filter(substrand__isnull=False).count(), 1)
        self.run_cmd("--apply", "--min-confidence", "low", script=self.SCRIPT)
        c.refresh_from_db()
        self.assertEqual(c.substrand_id, self.decimals.id)

    def test_rejects_labels_and_ids_not_on_the_list(self):
        a = self.q("Find the reciprocal of 3/4")
        b = self.q("Write 0.333... recurring as a fraction")
        script = {"reciprocal": (f"RAW:{self.foreign.id}", "high"),   # a real id, wrong topic
                  "recurring": ("RAW:S99", "high")}
        _, _, rows = self.report("--apply", script=script)
        self.assertFalse(Question.objects.filter(substrand__isnull=False).exists())
        self.assertEqual(rows[a.id]["status"], "invalid_substrand")
        self.assertEqual(rows[b.id]["status"], "invalid_substrand")

    def test_never_overwrites_and_is_idempotent(self):
        tagged = self.q("Find the reciprocal of 5/6", substrand=self.decimals)
        a = self.q("Find the reciprocal of 3/4")
        calls = []
        self.run_cmd("--apply", script=self.SCRIPT, calls=calls)
        tagged.refresh_from_db()
        a.refresh_from_db()
        self.assertEqual(tagged.substrand_id, self.decimals.id)        # untouched
        self.assertEqual(a.substrand_id, self.fractions.id)
        self.assertNotIn("5/6", calls[0]["prompt"])                    # never even sent
        _, m = self.run_cmd("--apply", script=self.SCRIPT)
        self.assertEqual(m.call_count, 0)                              # nothing left to do

    def test_question_tagged_by_hand_mid_run_is_not_overwritten(self):
        a = self.q("Find the reciprocal of 3/4")
        inner = fake_model(self.SCRIPT)

        def teacher_tags_it_meanwhile(prompt, system="", **kw):
            Question.objects.filter(id=a.id).update(substrand=self.decimals)
            return inner(prompt, system, **kw)

        out, _ = self.run_cmd("--apply", side_effect=teacher_tags_it_meanwhile)
        a.refresh_from_db()
        self.assertEqual(a.substrand_id, self.decimals.id)
        self.assertIn("tagged meanwhile", out)

    def test_topic_without_grounded_substrands_is_skipped_without_a_call(self):
        self.q("Find the reciprocal of 3/4", topic=self.bare_topic)
        out, m = self.run_cmd("--apply", script=self.SCRIPT)
        self.assertEqual(m.call_count, 0)
        self.assertIn("1 questions left untagged", out)

    def test_include_ungrounded_offers_legacy_substrands(self):
        self.q("Find the reciprocal of 3/4")
        calls = []
        self.run_cmd("--include-ungrounded", script=self.SCRIPT, calls=calls)
        self.assertIn("Old Fractions", calls[0]["prompt"])

    def test_chunks_large_topics_and_limit_and_topic_filter(self):
        qs = [self.q(f"Find the reciprocal of {n}/7") for n in range(1, 6)]
        calls = []
        self.run_cmd("--apply", "--chunk", "2", script=self.SCRIPT, calls=calls)
        self.assertEqual(len(calls), 3)
        self.assertEqual(Question.objects.filter(substrand=self.fractions).count(), 5)
        # Each chunk only carries its own items, labelled from Q1.
        self.assertIn("Q1\n", calls[1]["prompt"])
        self.assertNotIn("Q3\n", calls[1]["prompt"])

        Question.objects.update(substrand=None)
        calls.clear()
        self.run_cmd("--apply", "--limit", "3", script=self.SCRIPT, calls=calls)
        self.assertEqual(Question.objects.filter(substrand__isnull=False).count(), 3)

        Question.objects.update(substrand=None)
        _, m = self.run_cmd("--topic", str(self.bare_topic.id), script=self.SCRIPT)
        self.assertEqual(m.call_count, 0)
        self.assertEqual(len(qs), 5)

    def test_an_ai_error_in_one_chunk_does_not_stop_the_rest(self):
        self.q("Find the reciprocal of 1/7")
        self.q("Find the reciprocal of 2/7")
        good = fake_model(self.SCRIPT)
        state = {"n": 0}

        def flaky(prompt, system="", **kw):
            state["n"] += 1
            if state["n"] == 1:
                raise generation.GenerationError("provider down")
            return good(prompt, system, **kw)

        out, _ = self.run_cmd("--apply", "--chunk", "1", side_effect=flaky)
        self.assertEqual(Question.objects.filter(substrand__isnull=False).count(), 1)
        self.assertIn("errors 1", out)

    def test_garbage_answer_tags_nothing(self):
        self.q("Find the reciprocal of 3/4")
        self.run_cmd("--apply", side_effect=lambda *a, **k: {"something": "else"})
        self.assertFalse(Question.objects.filter(substrand__isnull=False).exists())

    def test_sync_bank_mirrors_newly_tagged_questions(self):
        a = self.q("Find the reciprocal of 3/4")
        self.q("Write 0.333... recurring as a fraction")
        out, _ = self.run_cmd("--apply", "--sync-bank", script=self.SCRIPT)
        mirror = BankQuestion.objects.get(source_question=a)
        self.assertEqual(mirror.substrand_id, self.fractions.id)
        self.assertEqual(mirror.status, BankQuestion.OK)
        self.assertEqual(BankQuestion.objects.filter(source="teacher").count(), 2)
        self.assertIn("0 -> 2", out)

    def test_sync_bank_needs_apply(self):
        with self.assertRaises(CommandError):
            call_command("assign_substrands", "--sync-bank", stdout=StringIO())

    def test_parse_assignments_takes_first_answer_and_flags_missing(self):
        a, b = self.q("one"), self.q("two")
        res = cmd.parse_assignments(
            {"assignments": [{"q": "Q1", "s": "S1", "confidence": "HIGH"},
                             {"q": "Q1", "s": "S2", "confidence": "high"},
                             {"q": "Q7", "s": "S1", "confidence": "high"}]},
            {"Q1": a, "Q2": b}, {"S1": self.fractions, "S2": self.decimals})
        self.assertEqual(res[a.id][0], self.fractions)
        self.assertEqual(res[a.id][1], "high")
        self.assertEqual(res[b.id][3], "missing")
