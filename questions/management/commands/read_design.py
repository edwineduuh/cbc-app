"""Read one uploaded KICD design. Started by the Learning areas page, in its own
process: python manage.py read_design <upload id> <pdf path>"""
from pathlib import Path

from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Read an uploaded KICD design and load it."

    def add_arguments(self, parser):
        parser.add_argument("upload_id", type=int)
        parser.add_argument("path")

    def handle(self, *args, **opts):
        from questions.learning_areas import _parse_and_load
        path = Path(opts["path"])
        try:
            _parse_and_load(opts["upload_id"], path.read_bytes())
        finally:
            path.unlink(missing_ok=True)
