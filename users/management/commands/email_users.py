"""Send one plain message to chosen accounts, e.g. a note to people whose
sign-up got stuck.

    python manage.py email_users --ids 183,185 --subject "..." --body-file msg.txt --dry-run
    python manage.py email_users --ids 183,185 --subject "..." --body-file msg.txt

{name} in the body becomes the person's first name (or "there").
Without --dry-run it really sends, one email per person, and prints who got it.
"""
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Email chosen accounts one plain message."

    def add_arguments(self, parser):
        parser.add_argument("--ids", required=True, help="Comma-separated user ids")
        parser.add_argument("--subject", required=True)
        parser.add_argument("--body-file", required=True)
        parser.add_argument("--dry-run", action="store_true")

    def handle(self, *args, **o):
        body = Path(o["body_file"]).read_text(encoding="utf-8").strip()
        if not body:
            raise CommandError("The message is empty.")
        ids = [int(x) for x in o["ids"].split(",") if x.strip().isdigit()]
        users = list(get_user_model().objects.filter(pk__in=ids).exclude(email=""))
        if not users:
            raise CommandError("No accounts with an email for those ids.")
        sent = 0
        for u in users:
            text = body.replace("{name}", (u.first_name or "").strip() or "there")
            if o["dry_run"]:
                self.stdout.write(f"--- would send to user {u.pk} ---\n{o['subject']}\n\n{text}\n")
                continue
            try:
                send_mail(o["subject"], text, settings.DEFAULT_FROM_EMAIL, [u.email], fail_silently=False)
                sent += 1
                self.stdout.write(f"sent to user {u.pk}")
            except Exception as e:
                self.stdout.write(self.style.ERROR(f"user {u.pk}: {type(e).__name__}: {e}"))
        if not o["dry_run"]:
            self.stdout.write(self.style.SUCCESS(f"{sent} of {len(users)} sent"))
