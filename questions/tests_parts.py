"""A question with parts keeps its per-part results, whatever its type."""
from types import SimpleNamespace

from django.test import SimpleTestCase

from questions.views import _build_detailed_feedback


class PartResultsKept(SimpleTestCase):
    def test_math_question_with_parts_keeps_part_results(self):
        q = SimpleNamespace(id=8, question_type="math", question_text="Evaluate 540396 - 726450 / 3",
                            correct_answer="", explanation="")
        parts = [{"part_id": 1, "part_label": "a", "marks_awarded": 1, "max_marks": 1, "is_correct": True,
                  "feedback": "Good.", "study_tip": "Step 1: Divide first."},
                 {"part_id": 2, "part_label": "b", "marks_awarded": 0, "max_marks": 1, "is_correct": False,
                  "feedback": "Not quite.", "study_tip": "", "correct_answer": "8000"}]
        result = {"marks_awarded": 1, "max_marks": 2, "is_correct": False, "feedback": "(a) Good.\n\n(b) Not quite.",
                  "part_results": parts}
        fb = _build_detailed_feedback([q], [result], {"8": {"1": "298246", "2": "800"}}, {})["8"]
        self.assertEqual(fb["question_type"], "multipart")
        self.assertEqual([p["part_label"] for p in fb["part_results"]], ["a", "b"])


class TableHeaderLabels(SimpleTestCase):
    """Header cells saved as fill-ins by mistake stay visible labels."""

    def test_header_with_text_is_kept_for_learners(self):
        from questions.serializers import redact_table
        td = {"rows": [[{"v": "Indicator", "e": False}, {"v": "Acidic Solution", "e": True, "a": ""}],
                       [{"v": "Methyl orange", "e": False}, {"v": "Red", "e": True, "a": "Red"}]]}
        out = redact_table(td)
        self.assertEqual(out["rows"][0][1]["v"], "Acidic Solution")
        self.assertFalse(out["rows"][0][1]["e"])
        self.assertEqual(out["rows"][1][1]["v"], "")            # real answers still hidden
        self.assertNotIn("a", out["rows"][1][1])

    def test_empty_header_blank_stays_a_blank(self):
        from questions.serializers import redact_table
        td = {"rows": [[{"v": "", "e": True, "a": "Name"}, {"v": "Age", "e": False}],
                       [{"v": "Ann", "e": False}, {"v": "", "e": True, "a": "9"}]]}
        out = redact_table(td)
        self.assertTrue(out["rows"][0][0]["e"])


class SavedParts(SimpleTestCase):
    """Saving a question with parts keeps everything typed into each part."""

    def test_mcq_options_are_saved_and_blank_marks_count_as_one(self):
        from unittest import mock
        from questions import authoring_views as views
        q = mock.Mock()
        with mock.patch.object(views, "QuestionPart") as part, mock.patch.object(views.transaction, "atomic"):
            views._save_parts(q, '[{"part_label": "a", "question_type": "mcq", "option_a": "GPS", "option_b": "Map",'
                                 ' "correct_answer": "A", "max_marks": "", "order": 5, "table_data": {"rows": []},'
                                 ' "statement_subtype": "balance_sheet", "marking_scheme": {"x": 1}}]')
        saved = part.objects.create.call_args.kwargs
        self.assertEqual((saved["option_a"], saved["option_b"], saved["option_c"]), ("GPS", "Map", ""))
        self.assertEqual((saved["max_marks"], saved["order"]), (1, 0))
        self.assertEqual((saved["table_data"], saved["statement_subtype"], saved["marking_scheme"]),
                         ({"rows": []}, "balance_sheet", {"x": 1}))
