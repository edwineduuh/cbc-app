from django.db import migrations


def prices(apps, schema_editor):
    """New prices: Monthly KES 750, Termly KES 1,850, Weekly switched off
    (current weekly subscribers keep theirs until it runs out)."""
    Plan = apps.get_model("questions", "SubscriptionPlan")
    Plan.objects.filter(slug="monthly").update(price_kes=750)
    Plan.objects.filter(slug="termly").update(price_kes=1850)
    Plan.objects.filter(slug="weekly").update(is_active=False)


class Migration(migrations.Migration):
    dependencies = [("questions", "0058_knowledge_bank")]
    operations = [migrations.RunPython(prices, migrations.RunPython.noop)]
