from django.test import TestCase
from rest_framework.test import APIClient

from questions.models import Question, Quiz, Subject, Topic


class QuizStrandMapping(TestCase):
    def setUp(self):
        self.subj = Subject.objects.create(name="Mathematics", slug="maths")
        self.alg = Topic.objects.create(subject=self.subj, grade=7, name="Algebra", slug="alg")
        self.mea = Topic.objects.create(subject=self.subj, grade=7, name="Measurements", slug="mea")

    def quiz(self, title, topics, quiz_type="topical"):
        z = Quiz.objects.create(title=title, grade=7, subject=self.subj, quiz_type=quiz_type)
        for i, t in enumerate(topics):
            z.questions.add(Question.objects.create(topic=t, question_type="mcq", question_text=f"{title} {i}",
                                                    correct_answer="A", max_marks=1))
        return z

    def test_kind_and_strands_come_from_the_questions(self):
        self.quiz("Algebra - 1", [self.alg, self.alg])
        self.quiz("Revision mix", [self.alg, self.mea, self.mea])
        self.quiz("CAT 1", [self.alg])
        self.quiz("End Term 2 Exam", [self.mea, self.alg])
        data = {d["title"]: d for d in APIClient().get(f"/api/quizzes/?grade=7&subject={self.subj.pk}").json()}
        self.assertEqual(data["Algebra - 1"]["kind"], "strand")
        self.assertEqual([s["name"] for s in data["Algebra - 1"]["strands"]], ["Algebra"])
        self.assertEqual(data["Revision mix"]["kind"], "mixed")
        self.assertEqual([s["name"] for s in data["Revision mix"]["strands"]], ["Measurements", "Algebra"])
        self.assertEqual(data["CAT 1"]["kind"], "exam")
        self.assertEqual(data["End Term 2 Exam"]["kind"], "exam")
