from django.db import migrations


def forwards(apps, schema_editor):
    from coding.content import sync
    sync(apps.get_model("coding", "CodingTrack"), apps.get_model("coding", "CodingLesson"))


class Migration(migrations.Migration):
    dependencies = [("coding", "0003_capstones")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
