from django.db import migrations


def hide(apps, schema_editor):
    """The starter crosswords were placeholders: keep them as drafts so only
    puzzles the admin publishes are shown to players."""
    apps.get_model("trivia", "Crossword").objects.filter(source="builtin").update(status="draft")


class Migration(migrations.Migration):
    dependencies = [("trivia", "0015_sudoku_seed")]
    operations = [migrations.RunPython(hide, migrations.RunPython.noop)]
