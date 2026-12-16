"""Merge sub-strands listed twice in a strand ("Work" / "Work 3 lessons").

    python manage.py tidy_substrands            # show the plan, change nothing
    python manage.py tidy_substrands --apply
"""
from django.core.management.base import BaseCommand
from django.db import transaction


class Command(BaseCommand):
    help = "Merge doubled sub-strands; nothing filed under them is lost."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **opts):
        from questions.design_refresh import tidy
        from questions.models import Subject, Topic
        with transaction.atomic():
            pairs = Topic.objects.order_by("grade", "subject").values_list("subject", "grade").distinct()
            for subject_id, grade in sorted(set(pairs), key=lambda p: (p[1], p[0])):
                subject = Subject.objects.get(pk=subject_id)
                done = tidy(subject, grade)
                if done:
                    self.stdout.write(f"G{grade} {subject.name}: {len(done)}")
                    for line in done:
                        self.stdout.write(f"    {line}")
            if not opts["apply"]:
                transaction.set_rollback(True)
                self.stdout.write("DRY RUN - nothing changed")
