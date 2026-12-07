from types import SimpleNamespace

from django.test import SimpleTestCase

from questions.ai_grading import _short_numeric_correct


def q(ans, extra=None):
    return SimpleNamespace(correct_answer=ans, correct_answers=extra or [])


class ShortNumeric(SimpleTestCase):
    def test_digit_inside_a_fraction_is_not_the_answer(self):
        self.assertFalse(_short_numeric_correct(q(r"$x = -\frac{1}{3}$"), "3"))
        self.assertFalse(_short_numeric_correct(q("x = -1/3"), "1"))

    def test_the_fraction_value_itself_is_accepted(self):
        self.assertTrue(_short_numeric_correct(q(r"$x = -\frac{1}{2}$"), "-0.5"))

    def test_digit_from_an_expression_is_not_the_answer(self):
        self.assertFalse(_short_numeric_correct(q("y = 2x + 1"), "1"))
        self.assertFalse(_short_numeric_correct(q("The car went 120 km in 2 hours"), "2"))

    def test_plain_values_and_units_still_pass(self):
        self.assertTrue(_short_numeric_correct(q("60 minutes"), "60"))
        self.assertTrue(_short_numeric_correct(q("x = 7"), "7"))
        self.assertTrue(_short_numeric_correct(q("Ksh 1,200"), "1200"))
        self.assertTrue(_short_numeric_correct(q("18 m"), "18m"))


class NoAddress(SimpleTestCase):
    def test_forms_of_address_are_removed_anywhere(self):
        from questions.ai_grading import _no_address
        self.assertEqual(_no_address("• Mwanafunzi wangu, jibu lako la chaguo A linamaanisha X."),
                         "• Jibu lako la chaguo A linamaanisha X.")
        self.assertEqual(_no_address("Jibu si sahihi. Mpendwa wangu, kumbuka ngeli."),
                         "Jibu si sahihi. Kumbuka ngeli.")
        self.assertEqual(_no_address("Good try, my student. Look again."), "Good try. Look again.")
        self.assertEqual(_no_address("Hello learner! Think about speed."), "Think about speed.")
        self.assertEqual(_no_address("Mwanafunzi alisoma kitabu."), "Mwanafunzi alisoma kitabu.")
        self.assertEqual(_no_address("The learner, a girl, ran."), "The learner, a girl, ran.")
