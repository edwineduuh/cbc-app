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
