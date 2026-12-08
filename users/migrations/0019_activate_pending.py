"""Sign-up no longer waits on an email or an admin: let in everyone still
waiting (students always; facilitators too, as approval is off by default)."""
from django.conf import settings
from django.db import migrations


def activate(apps, schema_editor):
    User = apps.get_model("users", "User")
    qs = User.objects.filter(status="pending")
    if getattr(settings, "FACILITATOR_REQUIRES_APPROVAL", False):
        qs = qs.exclude(role="teacher")
    qs.update(status="active")


class Migration(migrations.Migration):
    dependencies = [("users", "0018_user_status_deleted")]
    operations = [migrations.RunPython(activate, migrations.RunPython.noop)]
