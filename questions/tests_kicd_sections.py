"""KICD end-of-sub-strand sections are re-filed under their real headings."""
from django.test import SimpleTestCase

from .kicd_sections import split_sections


class SplitSections(SimpleTestCase):
    def test_pcis_and_links_glued_onto_a_value_are_split_out(self):
        out = split_sections(
            ["Communication and Collaboration: learner develops writing skills."],
            ["Values:",
             "Unity: learner displays team spirit.",
             "Respect: learner displays tolerance. Pertinent and Contemporary Issues (PCIs): "
             "Social Cohesion is enhanced when debating. Link to Other Subjects: "
             "The learner relates career to trade in Social Studies."],
        )
        self.assertEqual(out["core_competencies"],
                         ["Communication and Collaboration: learner develops writing skills."])
        self.assertEqual(out["values"], ["Unity: learner displays team spirit.",
                                         "Respect: learner displays tolerance."])
        self.assertEqual(out["pertinent_issues"], ["Social Cohesion is enhanced when debating."])
        self.assertEqual(out["links_to_other_areas"],
                         ["The learner relates career to trade in Social Studies."])

    def test_everything_inside_the_competencies_list(self):
        out = split_sections([
            "Core Competencies to be developed:",
            "Collaboration: promoted in peer review. Values: Unity is enhanced in groups. "
            "Pertinent and Contemporary Issues (PCIs) Creative thinking is enhanced. "
            "Link to other learning areas: Relates to writing in Kiswahili.",
        ])
        self.assertEqual(out["core_competencies"], ["Collaboration: promoted in peer review."])
        self.assertEqual(out["values"], ["Unity is enhanced in groups."])
        self.assertEqual(out["pertinent_issues"], ["Creative thinking is enhanced."])
        self.assertEqual(out["links_to_other_areas"], ["Relates to writing in Kiswahili."])

    def test_items_after_a_links_heading_stay_links(self):
        out = split_sections([], [
            "Values: Unity: learners take turns to read. Links to other subject areas:",
            "Social Studies: learners defend what is right.",
            "English: learners compose a poem.",
        ])
        self.assertEqual(out["values"], ["Unity: learners take turns to read."])
        self.assertEqual(out["links_to_other_areas"], ["Social Studies: learners defend what is right.",
                                                       "English: learners compose a poem."])

    def test_several_values_in_one_item_become_separate_entries(self):
        out = split_sections([], ["Unity: learners plan together. Respect: learners value opinions."])
        self.assertEqual(out["values"], ["Unity: learners plan together.",
                                         "Respect: learners value opinions."])

    def test_misfiled_values_block_moves_only_when_values_is_empty(self):
        out = split_sections([], [], ["Umoja: mwanafunzi anashirikiana na wenzake.",
                                      "Elimu ya mazingira: mwanafunzi anasoma matini."])
        self.assertEqual(out["values"], ["Umoja: mwanafunzi anashirikiana na wenzake."])
        self.assertEqual(out["pertinent_issues"], ["Elimu ya mazingira: mwanafunzi anasoma matini."])
        # A sub-strand that already has values keeps 'Patriotism' as a PCI.
        out = split_sections([], ["Respect: learners listen."], ["Patriotism: learners conserve vegetation."])
        self.assertEqual(out["pertinent_issues"], ["Patriotism: learners conserve vegetation."])

    def test_ordinary_words_are_not_headings_and_kiswahili_is_untouched(self):
        core = ["Communication and collaboration: enhanced as learners discuss school values"]
        sw = ["Mawasiliano na ushirikiano: mwanafunzi anapoeleza maana ya uzungumzaji."]
        self.assertEqual(split_sections(core)["core_competencies"], core)
        self.assertEqual(split_sections(sw)["core_competencies"], sw)

    def test_running_twice_changes_nothing(self):
        once = split_sections(["Core Competencies:", "Citizenship: x. Values: Love: y. PCIs"],
                              ["Respect: z. Link to other subjects: Maths."])
        again = split_sections(*once.values())
        self.assertEqual(once, again)
