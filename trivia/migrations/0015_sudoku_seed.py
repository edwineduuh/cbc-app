import json
from pathlib import Path

from django.db import migrations


def seed(apps, schema_editor):
    Sudoku = apps.get_model("trivia", "Sudoku")
    if Sudoku.objects.exists():
        return
    data = json.loads((Path(__file__).resolve().parent.parent / "sudoku_seed.json").read_text())
    Sudoku.objects.bulk_create([
        Sudoku(level=level, number=n, givens=g, solution=sol, grade=gr, source="builtin")
        for level, rows in data.items() for n, (g, sol, gr) in enumerate(rows, start=1)
    ])


class Migration(migrations.Migration):
    dependencies = [("trivia", "0014_sudoku")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
