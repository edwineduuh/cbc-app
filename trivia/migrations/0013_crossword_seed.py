"""Twelve starter crosswords (6 easy, 4 medium, 2 hard). The admin can edit,
unpublish or delete them; their own puzzles sit alongside."""
import json
import pathlib

from django.db import migrations


def seed(apps, schema_editor):
    from trivia.crossword import arrange
    Crossword = apps.get_model("trivia", "Crossword")
    if Crossword.objects.exists():
        return
    rows = json.loads((pathlib.Path(__file__).resolve().parent.parent / "crossword_seed.json").read_text(encoding="utf-8"))
    count = {}
    for i, p in enumerate(rows):
        words = [{"a": a, "c": c} for a, c in p["words"]]
        for k in range(40):                     # a layout where every word fits
            lay = arrange(words, seed=1000 + i * 50 + k)
            if not lay["left"]:
                break
        count[p["pack"]] = count.get(p["pack"], 0) + 1
        Crossword.objects.create(title=p["title"], pack=p["pack"], number=count[p["pack"]], theme=p["theme"],
                                 setter="StadiSpace", words=lay["words"], width=lay["width"], height=lay["height"],
                                 status="live", source="builtin")


class Migration(migrations.Migration):
    dependencies = [("trivia", "0012_crosswords"), ("trivia", "0011_riddles_and_retired_games")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
