from collections import Counter

from django.test import SimpleTestCase

from questions import item_quality as iq


def mcq(opts, key="A", text="Which value?"):
    return {"type": "mcq", "number": 1, "marks": 1, "question_text": text,
            "options": dict(zip("ABCD", opts)), "correct_answer": key}


def structured(parts, scheme, marks=None, text="A farmer in Nakuru sells 40 crates at Ksh 250."):
    return {"type": "structured", "number": 2, "question_text": text, "parts": parts,
            "marking_scheme": scheme,
            "marks": marks if marks is not None else sum(e["marks"] for e in scheme)}


GOOD_SCHEME = [
    {"part": "a", "award": "1 mark", "marks": 1, "points": ["40 crates"]},
    {"part": "b", "award": "M1 A1", "marks": 2, "points": ["M1: 40 x 250", "A1: Ksh 10,000"]},
    {"part": "c", "award": "1 mark", "marks": 1, "points": ["Yes, 10,000 > 8,000"]},
]
GOOD_PARTS = [{"label": "a", "question_text": "State the number of crates.", "marks": 1},
              {"label": "b", "question_text": "Calculate the total income.", "marks": 2},
              {"label": "c", "question_text": "Decide whether it covers a Ksh 8,000 loan.",
               "marks": 1}]


class McqValidatorTests(SimpleTestCase):
    def test_clean_mcq(self):
        self.assertEqual(iq.mcq_issues(mcq(["Ksh 900", "Ksh 1,000", "Ksh 1,100", "Ksh 1,200"])), [])

    def test_longest_correct_flagged(self):
        q = mcq(["It reduces soil erosion by holding the soil with roots on steep slopes",
                 "It is cheap", "It looks nice", "It is fast"])
        self.assertTrue(any("longest" in i for i in iq.mcq_issues(q)))

    def test_numeric_sets_exempt_from_length(self):
        self.assertEqual(iq.mcq_issues(mcq(["1250", "12", "125", "25"])), [])

    def test_all_of_the_above(self):
        q = mcq(["Rain", "Wind", "Sun", "All of the above"], key="B")
        self.assertTrue(any("above" in i for i in iq.mcq_issues(q)))

    def test_duplicates(self):
        q = mcq(["Rain", "rain.", "Sun", "Wind"], key="C")
        self.assertTrue(any("same thing" in i for i in iq.mcq_issues(q)))

    def test_non_homogeneous(self):
        q = mcq(["12 cm", "It cannot be found from the figure", "15 cm", "20 cm"])
        self.assertTrue(any("homogeneous" in i for i in iq.mcq_issues(q)))


class StructuredValidatorTests(SimpleTestCase):
    def test_good_item(self):
        self.assertEqual(iq.structured_issues(structured(GOOD_PARTS, GOOD_SCHEME)), [])

    def test_single_part(self):
        q = structured([], [{"part": "", "award": "", "marks": 1, "points": ["photosynthesis"]}],
                       text="Name the process.")
        self.assertTrue(any("single part" in i for i in iq.structured_issues(q)))

    def test_missing_scheme(self):
        self.assertEqual(iq.structured_issues(structured(GOOD_PARTS, [], marks=3)),
                         ["it has no marking scheme"])

    def test_too_few_points(self):
        scheme = [GOOD_SCHEME[0], {"part": "b", "award": "Explain", "marks": 3,
                                   "points": ["it rains"]}]
        parts = [GOOD_PARTS[0], {"label": "b", "question_text": "Explain why.", "marks": 3}]
        self.assertTrue(any("creditable" in i for i in iq.structured_issues(structured(parts, scheme))))

    def test_calc_without_method_marks(self):
        scheme = [GOOD_SCHEME[0], {"part": "b", "award": "2 marks", "marks": 2,
                                   "points": ["Ksh 10,000", "accept 10000"]}]
        self.assertTrue(any("method marks" in i for i in iq.structured_issues(structured(GOOD_PARTS, scheme))))

    def test_two_shallow_parts_flagged(self):
        q = structured(GOOD_PARTS[:2], GOOD_SCHEME[:2])
        self.assertTrue(any("escalate" in i for i in iq.structured_issues(q)))

    def test_part_marks_mismatch(self):
        parts = [GOOD_PARTS[0], dict(GOOD_PARTS[1], marks=4), GOOD_PARTS[2]]
        self.assertTrue(any("worth 4" in i for i in iq.structured_issues(structured(parts, GOOD_SCHEME))))


class ShuffleTests(SimpleTestCase):
    def paper(self, n=8):
        return [mcq([f"opt{i}a", f"opt{i}b", f"opt{i}c", f"opt{i}d"], key="A", text=f"Q{i}")
                for i in range(n)]

    def test_balanced_and_answer_follows(self):
        qs = self.paper(8)
        right = [q["options"]["A"] for q in qs]
        iq.balance_keys(qs)
        self.assertEqual(set(Counter(q["correct_answer"] for q in qs).values()), {2})
        for q, r in zip(qs, right):
            self.assertEqual(q["options"][q["correct_answer"]], r)

    def test_deterministic_and_idempotent(self):
        a, b = self.paper(6), self.paper(6)
        iq.balance_keys(a)
        iq.balance_keys(b)
        self.assertEqual(a, b)
        snapshot = [dict(q, options=dict(q["options"])) for q in a]
        iq.balance_keys(a)
        self.assertEqual(a, snapshot)

    def test_explanation_letter_remapped(self):
        q = mcq(["x", "y", "z", "w"], key="A")
        q["explanation"] = "Option A is correct."
        iq.place_answer(q, "C")
        self.assertEqual(q["correct_answer"], "C")
        self.assertEqual(q["options"]["C"], "x")
        self.assertEqual(q["explanation"], "Option C is correct.")


class RepairLoopTests(SimpleTestCase):
    def test_repair_fixes_item(self):
        bad = mcq(["It reduces soil erosion by holding the soil with roots on steep slopes",
                   "It is cheap", "It looks nice", "It is fast"])
        fixed = {"number": 1, "options": {"A": "It holds soil", "B": "It is cheap",
                                          "C": "It looks nice", "D": "It grows fast"}}
        calls = []

        def repair(flawed, subs, user):
            calls.append(len(flawed))
            return {1: fixed}

        data = iq.enforce_quality({"questions": [bad]}, [], repair_fn=repair,
                                  regen_fn=lambda *a: self.fail("should not regenerate"))
        self.assertEqual(calls, [1])
        self.assertEqual(iq.mcq_issues(data["questions"][0]), [])

    def test_two_rounds_then_regenerate(self):
        bad = structured([], [{"part": "", "award": "", "marks": 1, "points": ["x"]}],
                         text="Name it.")
        rounds = []
        good = structured(GOOD_PARTS, GOOD_SCHEME)

        def regen(q, issues, subs, user, desc, keeping):
            return dict(good)

        data = iq.enforce_quality({"questions": [bad]}, [],
                                  repair_fn=lambda f, s, u: rounds.append(1) or {},
                                  regen_fn=regen)
        self.assertEqual(len(rounds), iq.MAX_REPAIR_ROUNDS)
        self.assertEqual(iq.structured_issues(data["questions"][0]), [])
        self.assertEqual(data["questions"][0]["number"], 2)
        self.assertEqual(data["total_marks"], 4)
