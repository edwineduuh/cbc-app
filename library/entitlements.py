"""Who may see and open which resource. The only place these rules live.

Separate checks, never one general "premium" flag (brief §7):
  role                   - student / facilitator (stored "teacher") / admin
  student subscription   - has_student_premium()
  resource access        - Resource.access (free / premium / paid)
  purchase               - a Paid document opens only for someone who bought it;
                           a subscription does not include it
  facilitator scope      - Revision Notes only; Free and Premium ones are open
                           to them, Paid ones must be bought like anyone else
  extraction eligibility - generator only; never a person's permission
"""
from questions.permissions import is_platform_admin

from .models import DocumentPurchase, Resource


def is_student(user):
    return bool(user and user.is_authenticated and getattr(user, "role", "") == "student")


def is_facilitator(user):
    return bool(user and user.is_authenticated and getattr(user, "role", "") == "teacher")


def has_student_premium(user):
    """A current paid student subscription. Facilitators never need one."""
    if not (user and user.is_authenticated):
        return False
    if getattr(user, "in_trial", False):          # 3-day full-access trial after signup
        return True
    try:
        return bool(user.subscription.is_valid)
    except Exception:
        return False


def student_can_browse(user):
    """Teachers may open the student side too ("student view") - they are often
    parents - but on the same terms as a student: free items, then subscribe."""
    return is_student(user) or is_facilitator(user) or is_platform_admin(user)


def facilitator_can_browse_notes(user):
    return is_facilitator(user) or is_platform_admin(user)


def purchased_ids(user):
    """Ids of the documents this person has paid for."""
    if not (user and user.is_authenticated):
        return set()
    return set(DocumentPurchase.objects.filter(user=user, status=DocumentPurchase.PAID)
               .values_list("resource_id", flat=True))


def has_purchased(user, resource: Resource):
    return resource.pk in purchased_ids(user)


def can_buy(user, resource: Resource, portal: str = "student"):
    """May this person buy this document from this portal?"""
    if resource.status != Resource.PUBLISHED or resource.access != Resource.ACCESS_PAID:
        return False
    if not resource.price_kes:
        return False
    if portal == "facilitator":
        return is_facilitator(user) and resource.category == Resource.REVISION_NOTES
    return is_student(user) or is_facilitator(user)


def can_open(user, resource: Resource, portal: str = "student"):
    """(allowed, reason). reason is 'premium_required' or 'purchase_required'
    when paying would help, 'not_available' otherwise - the caller turns it
    into 402 / 404."""
    if is_platform_admin(user):
        return True, ""
    if resource.status != Resource.PUBLISHED:
        return False, "not_available"

    if resource.access == Resource.ACCESS_PAID:
        if not can_buy(user, resource, portal):
            return False, "not_available"
        return (True, "") if has_purchased(user, resource) else (False, "purchase_required")

    if portal == "facilitator":
        # Free and Premium Revision Notes are open to facilitators; nothing else.
        if is_facilitator(user) and resource.category == Resource.REVISION_NOTES:
            return True, ""
        return False, "not_available"

    if not (is_student(user) or is_facilitator(user)):
        return False, "not_available"
    if resource.access == Resource.ACCESS_FREE:
        return True, ""
    if resource.access == Resource.ACCESS_PREMIUM:
        return (True, "") if has_student_premium(user) else (False, "premium_required")
    return False, "not_available"          # unclassified never reaches students
