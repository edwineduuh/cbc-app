import json
import pathlib

from django.db import migrations


def seed(apps, schema_editor):
    Item = apps.get_model("trivia", "ArcadeItem")
    if Item.objects.exists():
        return
    rows = json.loads((pathlib.Path(__file__).resolve().parent.parent / "arcade_seed.json").read_text(encoding="utf-8"))
    Item.objects.bulk_create([Item(game=r["game"], kind=r["kind"], data=r["data"], source="builtin", status="live")
                              for r in rows])


class Migration(migrations.Migration):
    dependencies = [("trivia", "0006_arcade_levels_content")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
