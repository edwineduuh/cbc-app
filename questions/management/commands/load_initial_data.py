import os
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.core.management import call_command
from library.models import ExtractedQuestion, Resource
from questions.models import Attempt, PaymentRequest, Question, Quiz, Subject, Subscription, Topic


def live_data_reasons():
    """What makes this database more than a fresh install, if anything.

    The seed step runs `flush` (wipes every table), so it may only ever run
    on a database that holds no real users, payments or work - curriculum
    (subjects, topics and their cached tutor lessons) and the teachers'
    library included. A lone superadmin is allowed: ensure_superadmin may
    already have created one.
    """
    User = get_user_model()
    reasons = []
    users = User.objects.exclude(is_superuser=True).count()
    supers = User.objects.filter(is_superuser=True).count()
    if users or supers > 1:
        reasons.append(f"{users + supers} user(s)")
    for model, label in ((PaymentRequest, "payment(s)"), (Subscription, "subscription(s)"),
                         (Attempt, "attempt(s)"), (Quiz, "quiz(zes)"),
                         (Subject, "subject(s)"), (Topic, "topic(s)"),
                         (Resource, "library resource(s)"),
                         (ExtractedQuestion, "extracted question(s)")):
        n = model.objects.count()
        if n:
            reasons.append(f"{n} {label}")
    return reasons


class Command(BaseCommand):
    help = "Load initial data only into a genuinely fresh database"

    def handle(self, *args, **options):
        if Question.objects.exists():
            self.stdout.write("Data already loaded - skipping.")
            return

        reasons = live_data_reasons()
        if reasons:
            self.stdout.write(self.style.WARNING(
                "Question table is empty but the database holds live data ("
                + ", ".join(reasons) + ") - refusing to flush/load the fixture. Skipping."))
            return

        fixture = os.path.join(os.path.dirname(__file__), '..', '..', '..', 'data_clean.json')
        fixture = os.path.abspath(fixture)

        if not os.path.exists(fixture):
            self.stdout.write(self.style.WARNING("Fixture not found - skipping."))
            return

        self.stdout.write("Clearing partial data...")
        call_command('flush', '--no-input', verbosity=0)

        self.stdout.write("Loading fixture...")
        call_command('loaddata', fixture, verbosity=1)
        self.stdout.write(self.style.SUCCESS("All data loaded."))
