"""
Self-service account deletion (Data Protection Act, 2019 - right to erasure).

The account row is kept but emptied of everything personal, instead of being
deleted outright, because payment records hang off it and Kenyan tax law
requires keeping them. What happens:

* Every row that belongs only to this person (quiz attempts, trivia, teacher
  documents, drafts, classrooms, Google/Microsoft links, activity...) is
  deleted. This walks every relation to the user, so a table added later is
  covered without remembering to list it here.
* Money records (KEEP below) stay, with phone numbers and notes blanked.
* The user row loses name, email, parent details and password, is renamed
  "deleted-<id>", and can never sign in again.
"""
import logging

from django.db import models, transaction

logger = logging.getLogger(__name__)

# model label -> fields to blank. These rows survive the deletion: they are
# payment records (or an audit trail / a live class other learners are in).
KEEP = {
    "questions.paymentrequest": {"phone_number": "", "admin_notes": ""},
    "library.documentpurchase": {"phone": ""},
    "questions.livebooking": {"phone": "", "note": "", "zoom_link": "", "admin_notes": ""},
    "questions.livesession": {},
    "users.rolechange": {"reason": ""},
}


class CannotDelete(Exception):
    """Raised for accounts that must not delete themselves (staff)."""


def can_self_delete(user):
    from questions.permissions import is_platform_admin
    return not (user.is_staff or user.is_superuser or is_platform_admin(user))


@transaction.atomic
def delete_account(user):
    """Erase a user's personal data. Returns a dict of what was removed."""
    if not can_self_delete(user):
        raise CannotDelete("Staff accounts are removed by another administrator.")

    removed = {}
    for rel in user._meta.related_objects:
        model = rel.related_model
        label = model._meta.label_lower
        if rel.many_to_many:
            accessor = rel.get_accessor_name()
            getattr(user, accessor).clear()
            continue
        qs = model._default_manager.filter(**{rel.field.name: user})
        if label in KEEP:
            if KEEP[label]:
                qs.update(**KEEP[label])
        elif rel.on_delete is models.CASCADE:
            n, _ = qs.delete()
            if n:
                removed[label] = n
        # SET_NULL / PROTECT relations (questions a teacher wrote for the
        # shared bank, AI cost rows...) carry nothing personal: left as they are.

    # Subscriptions point at a PaymentRequest; the subscription itself went
    # with the CASCADE above. Now empty the account row.
    user.username = f"deleted-{user.pk}"
    user.email = None
    user.first_name = ""
    user.last_name = ""
    user.parent_name = ""
    user.parent_phone = ""
    user.parent_email = ""
    user.parent_email_confirmed = False
    user.school_name = ""
    user.grade = None
    user.ai_previews_used = []
    user.email_verified = False
    user.is_active = False
    user.status = user.STATUS_DELETED
    user.set_unusable_password()
    user.save()
    logger.info("Account %s deleted by its owner (%s rows removed)", user.pk, sum(removed.values()))
    return removed
