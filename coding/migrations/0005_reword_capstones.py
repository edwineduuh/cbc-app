from django.db import migrations


def forwards(apps, schema_editor):
    # Brings lesson text up to date (the two "fix the code" capstones were
    # renamed and reworded). Lessons are matched by title, so progress stays.
    from coding.content import sync
    sync(apps.get_model("coding", "CodingTrack"), apps.get_model("coding", "CodingLesson"))


class Migration(migrations.Migration):
    dependencies = [("coding", "0004_curriculum_v2")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
