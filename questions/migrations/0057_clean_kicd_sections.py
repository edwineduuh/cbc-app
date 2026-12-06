"""Re-file KICD core competencies / values / PCIs / links that the PDF parser
glued onto the wrong list (see questions/kicd_sections.py). Data only; safe to
run again."""
from django.db import migrations


def clean(apps, schema_editor):
    from questions.kicd_sections import clean_substrand

    Substrand = apps.get_model("questions", "Substrand")
    fields = ["core_competencies", "values", "pertinent_issues", "links_to_other_areas"]
    batch = []
    for s in Substrand.objects.only("id", *fields).iterator(chunk_size=500):
        if clean_substrand(s):
            batch.append(s)
        if len(batch) >= 200:
            Substrand.objects.bulk_update(batch, fields)
            batch = []
    if batch:
        Substrand.objects.bulk_update(batch, fields)


class Migration(migrations.Migration):
    dependencies = [("questions", "0056_paperexemplar")]
    operations = [migrations.RunPython(clean, migrations.RunPython.noop)]
