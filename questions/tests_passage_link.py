"""A question created in the editor with a passage keeps that passage."""
import json

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from questions.models import Passage, Question, Subject, Topic


class PassageLink(TestCase):
    def test_new_multipart_question_keeps_its_passage(self):
        u = get_user_model().objects.create_superuser("boss", "b@x.co", "pw")
        s = Subject.objects.create(name="English", slug="eng")
        t = Topic.objects.create(subject=s, grade=9, name="Cloze", slug="cloze")
        p = Passage.objects.create(title="Road Accidents", content="Cars __1__ fast.", passage_type="cloze", subject=s, grade=9)
        c = APIClient()
        c.force_authenticate(u)
        r = c.post("/api/admin/questions/create/", {
            "topic": t.pk, "question_type": "multipart", "question_text": "Fill the blanks.", "max_marks": 1,
            "passage_id": str(p.pk),
            "parts": json.dumps([{"part_label": "a", "question_type": "mcq", "question_text": "1",
                                  "option_a": "move", "option_b": "moves", "correct_answer": "A", "max_marks": 1}])})
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(Question.objects.get().passage_id, p.pk)
