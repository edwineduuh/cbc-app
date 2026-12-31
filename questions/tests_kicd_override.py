import io
from datetime import datetime

from django.core.management import call_command
from django.test import TestCase

from questions.models import DesignUpload, Subject, Substrand, Topic


class RepoFileReplacesOlderUpload(TestCase):
    def load(self, finished_at):
        subject, _ = Subject.objects.get_or_create(slug="business-studies", defaults={"name": "Business Studies"})
        Topic.objects.create(subject=subject, grade=10, name="Government and Business", slug="gov")
        DesignUpload.objects.create(subject=subject, grade=10, status=DesignUpload.DONE,
                                    finished_at=datetime.fromisoformat(finished_at))
        call_command("load_kicd", only_subject="business-studies", no_new_subjects=True, stdout=io.StringIO())
        return Substrand.objects.filter(topic__subject=subject, topic__grade=10).count()

    def test_older_upload_is_replaced(self):
        self.assertEqual(self.load("2026-12-19T12:00:00+03:00"), 15)

    def test_newer_upload_still_wins(self):
        self.assertEqual(self.load("2027-01-05T12:00:00+03:00"), 0)
