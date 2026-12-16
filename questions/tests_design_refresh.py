"""A new KICD design replaces the old one; no question is ever lost."""
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from questions import design_refresh as dr
from questions.models import DesignUpload, Question, Quiz, Subject, Substrand, Topic

URL = "/api/admin/learning-areas/"
PARSE = "questions.management.commands.ingest_kicd.parse_file"


def design(strands, grade=10):
    subs = []
    for i, (strand, names) in enumerate(strands.items(), 1):
        for k, n in enumerate(names, 1):
            subs.append({"strand": strand, "strand_code": f"{i}.0", "kicd_code": f"{i}.{k}", "name": n,
                         "learning_outcomes": [f"explain {n}", f"apply {n}"], "assessment_rubric": [],
                         "kicd_source": f"x.pdf#p{k}"})
    return SimpleNamespace(grade=grade, subject="x", general_outcomes=[], substrands=subs, unresolved=[], ai_pages=[])


@override_settings(LEARNING_AREAS_SYNC=True)
class NewDesign(TestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_user("adm", "adm@x.invalid", "pw-123456", role="admin", is_staff=True)
        self.c = APIClient()
        self.c.force_authenticate(self.admin)
        self.s = Subject.objects.create(name="Agri", slug="agri")

    def upload(self, strands, name="design.pdf"):
        pdf = SimpleUploadedFile(name, b"%PDF-1.4 fake", content_type="application/pdf")
        with mock.patch(PARSE, side_effect=lambda *a: design(strands)):
            res = self.c.post(f"{URL}{self.s.id}/design/", {"file": pdf, "grade": 10}, format="multipart")
        self.assertEqual(res.status_code, 201, res.content)
        return next(x for x in self.c.get(f"{URL}uploads/").json()["results"] if x["id"] == res.json()["id"])

    def names(self):
        return sorted(Substrand.objects.filter(topic__subject=self.s).values_list("name", flat=True))

    def ask(self, name, text="Q?"):
        sub = Substrand.objects.get(topic__subject=self.s, name=name)
        return Question.objects.create(topic=sub.topic, substrand=sub, question_text=text, question_type="mcq", correct_answer="A")

    def act(self, u, **body):
        return self.c.post(f"{URL}uploads/{u['id']}/", body, format="json")

    OLD = {"Crops": ["Soil", "Pests", "Weeds", "Harvesting"], "Animals": ["Feeding", "Housing"]}

    def test_lesson_counts_are_not_part_of_the_name(self):
        self.upload({"Crops": ["Soil 12 lessons", "Pests (3 lessons)"]})
        self.assertEqual(self.names(), ["Pests", "Soil"])
        self.assertEqual(Substrand.objects.get(name="Soil").suggested_duration, "12 lessons")
        self.assertEqual(dr.clean_name("Kusikiliza (vipindi 2)"), ("Kusikiliza", "vipindi 2"))
        self.assertEqual(dr.clean_name("Period 4 elements")[0], "Period 4 elements")

    def test_the_new_design_replaces_the_old_one(self):
        self.upload(self.OLD)
        q_same, q_gone = self.ask("Soil"), self.ask("Weeds")
        keep_id = q_same.substrand_id
        u = self.upload({"Crops": ["Soil 4 lessons", "Pests", "Harvesting", "Irrigation"], "Animals": ["Feeding"]}, "new.pdf")
        self.assertEqual(self.names(), ["Feeding", "Harvesting", "Irrigation", "Pests", "Soil", "Weeds"])
        q_same.refresh_from_db()
        self.assertEqual(q_same.substrand_id, keep_id)
        self.assertEqual(u["removed"], ["Housing"])
        self.assertEqual([x["name"] for x in u["review"]], ["Weeds"])        # it has a question: the admin decides
        to = Substrand.objects.get(name="Irrigation")
        self.assertEqual(self.act(u, action="move", kind="substrand", id=u["review"][0]["id"], to=to.pk).status_code, 200)
        q_gone.refresh_from_db()
        self.assertEqual((q_gone.substrand, q_gone.topic), (to, to.topic))
        self.assertNotIn("Weeds", self.names())

    def test_a_renamed_or_moved_sub_strand_takes_its_questions(self):
        self.upload(self.OLD)
        q, q2 = self.ask("Harvesting"), self.ask("Feeding")
        u = self.upload({"Crops": ["Soil", "Pests", "Weeds"], "Processing": ["Harvesting"], "Animals": ["Feedings", "Housing"]})
        q.refresh_from_db(); q2.refresh_from_db()
        self.assertEqual((q.substrand.topic.name, q.topic.name), ("Processing", "Processing"))
        self.assertEqual(q2.substrand.name, "Feedings")
        self.assertEqual(u["review"], [])
        self.assertEqual(Question.objects.count(), 2)

    def test_another_design_of_the_same_subject_is_left_alone(self):
        self.upload({"Lugha": ["Nomino", "Vitenzi", "Viambishi", "Insha"]}, "lugha.pdf")
        u = self.upload({"Fasihi": ["Methali", "Nyimbo", "Riwaya", "Ushairi"]}, "fasihi.pdf")
        self.assertEqual(len(self.names()), 8)
        self.assertEqual(sum(u["other"].values()), 4)
        self.upload({"Lugha": ["Nomino", "Vitenzi", "Viambishi", "Barua"]}, "lugha2.pdf")
        self.assertEqual(len(self.names()), 8)
        self.assertIn("Methali", self.names())
        self.assertNotIn("Insha", self.names())

    def test_the_admin_can_say_it_was_the_old_edition(self):
        self.upload(self.OLD)
        self.ask("Soil")
        u = self.upload({"Crop Science": ["Tissue culture", "Grafting", "Hydroponics", "Seed banks", "Markets"]})
        self.assertEqual(len(self.names()), 11)
        self.assertEqual(self.act(u, action="replace").status_code, 200)
        self.assertEqual(len(self.names()), 6)                               # Soil stays: it has a question
        self.assertEqual(Question.objects.count(), 1)

    def test_a_design_partly_read_removes_nothing(self):
        self.upload(self.OLD)
        u = self.upload({"Crops": ["Soil", "Pests"]})
        self.assertTrue(u["partly"])
        self.assertEqual(len(self.names()), 6)
        self.assertEqual(self.act(u, action="remove_empty").status_code, 200)
        self.assertEqual(self.names(), ["Pests", "Soil"])

    def test_undo_puts_everything_back(self):
        self.upload(self.OLD)
        q, q2 = self.ask("Harvesting"), self.ask("Weeds")
        t = q.topic
        quiz = Quiz.objects.create(title="Z", subject=self.s, topic=t, grade=10, created_by=self.admin)
        before = sorted(Substrand.objects.values_list("id", "name", "topic_id", "kicd_source"))
        u = self.upload({"Crops": ["Soil", "Pests", "Wild plants"], "Processing": ["Harvesting", "Storage"]})
        later = self.ask("Storage", "written after")
        self.assertEqual(self.act(u, action="undo").status_code, 200)
        after = sorted(Substrand.objects.exclude(name="Storage").values_list("id", "name", "topic_id", "kicd_source"))
        self.assertEqual(after, before)
        for x in (q, q2, quiz, later):
            x.refresh_from_db()
        self.assertEqual((q.substrand.name, q.topic_id, q2.substrand.name, quiz.topic_id), ("Harvesting", t.id, "Weeds", t.id))
        self.assertEqual(later.substrand.name, "Storage")                    # work done since is not lost
        self.assertEqual(self.act(u, action="undo").status_code, 404)

    def test_only_the_latest_upload_can_be_undone(self):
        first = self.upload(self.OLD)
        self.upload(self.OLD)
        self.assertEqual(self.act(first, action="undo").status_code, 409)

    def test_a_failure_changes_nothing(self):
        self.upload(self.OLD)
        with mock.patch("questions.design_refresh.settle", side_effect=RuntimeError("x")):
            u = self.upload({"Crops": ["Brand new"]})
        self.assertEqual(u["status"], "failed")
        self.assertNotIn("Brand new", self.names())

    def test_the_wrong_grade_is_caught(self):
        with mock.patch("questions.learning_areas._wrong_grade", return_value=12):
            u = self.upload(self.OLD)
        self.assertEqual((u["status"], self.names()), ("failed", []))
        self.assertIn("Grade 12", u["problems"][0])

    def test_a_reading_cut_short_does_not_block_the_next(self):
        from datetime import timedelta
        from django.utils import timezone
        x = DesignUpload.objects.create(subject=self.s, grade=10)
        DesignUpload.objects.filter(pk=x.pk).update(created_at=timezone.now() - timedelta(hours=2))
        self.assertEqual(self.upload(self.OLD)["status"], "done")

    def test_tidy_merges_doubles(self):
        t = Topic.objects.create(subject=self.s, grade=5, name="Creation", slug="creation")
        a = Substrand.objects.create(topic=t, name="Work")
        Substrand.objects.create(topic=t, name="Work 3 lessons", learning_outcomes=["x"])
        Substrand.objects.create(topic=t, name="Family Unity 3 lessons", learning_outcomes=["x"])
        q = Question.objects.create(topic=t, substrand=a, question_text="Q", question_type="mcq", correct_answer="A")
        dr.tidy(self.s, 5)
        self.assertEqual(self.names(), ["Family Unity", "Work"])
        q.refresh_from_db()
        self.assertEqual((q.substrand.name, q.substrand.learning_outcomes), ("Work", ["x"]))
        self.assertEqual(dr.tidy(self.s, 5), [])
