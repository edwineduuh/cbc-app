"""load_initial_data runs on every boot. It flushes the whole database
before loading the fixture, so it must only ever do that on a fresh install.

Run:  python manage.py test questions.tests_load_initial_data
"""
from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.test import TestCase

from questions.models import Quiz, Subject, Topic
from users.models import User

CMD = "questions.management.commands.load_initial_data"


class LoadInitialDataNeverWipesLiveData(TestCase):
    def run_cmd(self):
        out = StringIO()
        with mock.patch(f"{CMD}.call_command") as inner, \
                mock.patch(f"{CMD}.os.path.exists", return_value=True):
            call_command("load_initial_data", stdout=out)
        return inner, out.getvalue()

    def assert_skipped(self):
        inner, out = self.run_cmd()
        inner.assert_not_called()          # no flush, no loaddata
        self.assertIn("refusing to flush", out)
        return out

    def test_fresh_database_is_seeded(self):
        inner, _ = self.run_cmd()
        self.assertEqual([c.args[0] for c in inner.call_args_list], ["flush", "loaddata"])

    def test_lone_superadmin_still_counts_as_fresh(self):
        User.objects.create_superuser("root", "root@example.invalid", "x")
        inner, _ = self.run_cmd()
        self.assertEqual([c.args[0] for c in inner.call_args_list], ["flush", "loaddata"])

    def test_real_users_block_the_flush(self):
        User.objects.create_user("s", "s@example.invalid", "x", role="student")
        self.assertIn("1 user(s)", self.assert_skipped())
        self.assertTrue(User.objects.filter(username="s").exists())

    def test_two_superusers_block_the_flush(self):
        User.objects.create_superuser("root", "root@example.invalid", "x")
        User.objects.create_superuser("root2", "root2@example.invalid", "x")
        self.assert_skipped()

    def test_quizzes_block_the_flush(self):
        subject = Subject.objects.create(name="Maths", slug="maths")
        Quiz.objects.create(title="Q", grade=7, subject=subject)
        self.assertIn("1 quiz(zes)", self.assert_skipped())

    def test_curriculum_blocks_the_flush_even_with_a_lone_superadmin(self):
        # Subjects and topics (with cached tutor lessons) are real work too.
        User.objects.create_superuser("root", "root@example.invalid", "x")
        subject = Subject.objects.create(name="Maths", slug="maths")
        Topic.objects.create(subject=subject, grade=7, name="Fractions", slug="fractions")
        out = self.assert_skipped()
        self.assertIn("1 subject(s)", out)
        self.assertIn("1 topic(s)", out)
        self.assertTrue(Topic.objects.filter(slug="fractions").exists())
