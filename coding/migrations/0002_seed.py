from django.db import migrations


def seed(apps, schema_editor):
    from coding.content import seed as do_seed
    do_seed(apps.get_model("coding", "CodingTrack"), apps.get_model("coding", "CodingLesson"))


class Migration(migrations.Migration):
    dependencies = [("coding", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
