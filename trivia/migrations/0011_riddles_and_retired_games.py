"""Riddles: the starter set of 125 (English, Kiswahili vitendawili, brain
teasers). And five games are switched off (hidden, not deleted): Emoji Riddle,
Higher or Lower, Bubble Burst, Flip Frenzy and Grid Hunt. The admin can switch
any of them back on in StadiPlay > Games."""
import json
import pathlib

from django.db import migrations

RETIRED = ["emoji-riddle", "higher-lower", "bubble-burst", "flip-frenzy", "grid-hunt"]


def forwards(apps, schema_editor):
    Item = apps.get_model("trivia", "ArcadeItem")
    if not Item.objects.filter(game="riddles").exists():
        path = pathlib.Path(__file__).resolve().parent.parent / "riddles_seed.json"
        rows = json.loads(path.read_text(encoding="utf-8"))["rows"]
        items = []
        for kind, q, a, wrong, hint, why, grade in rows:
            data = {"q": q, "a": a, "w": wrong}
            if hint:
                data["h"] = hint
            if why:
                data["x"] = why
            items.append(Item(game="riddles", kind=kind, data=data, min_grade=grade, source="builtin", status="live"))
        Item.objects.bulk_create(items)
    Settings = apps.get_model("trivia", "TriviaSettings")
    for row in Settings.objects.all():
        arcade = (row.config or {}).get("arcade") or {}
        if "disabled" in arcade:          # saved list overrides the default: add the five to it
            arcade["disabled"] = list(dict.fromkeys(list(arcade["disabled"] or []) + RETIRED))
            row.config["arcade"] = arcade
            row.save(update_fields=["config"])


class Migration(migrations.Migration):
    dependencies = [("trivia", "0010_board_hints_and_winner_xp")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
