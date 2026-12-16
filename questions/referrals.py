"""Refer a friend: the friend gets a discount on their FIRST payment, and once
that payment is confirmed the person who invited them gets the same discount on
their NEXT one.

The price is always worked out here, never taken from the browser. One discount
per payment. Rewards exist only after real money has arrived, and everything
that happens after a payment is best effort: it can never stop a subscription.
"""
import logging
import secrets
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import PaymentRequest, Referral, ReferralCode, ReferralConfig, SubscriptionPlan
from .permissions import IsAdminUser

logger = logging.getLogger("mpesa")

LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"      # no 0/O, 1/I/L
NEW_ACCOUNT_DAYS = 14
MAX_PERCENT = 50


def config():
    return ReferralConfig.objects.get_or_create(pk=1)[0]


def code_for(user):
    have = ReferralCode.objects.filter(user=user).first()
    for _ in range(8):
        if have:
            return have.code
        try:
            with transaction.atomic():
                have = ReferralCode.objects.create(user=user, code="".join(secrets.choice(LETTERS) for _ in range(6)))
        except IntegrityError:
            have = ReferralCode.objects.filter(user=user).first()
    return have.code


def _tail(phone):
    digits = "".join(c for c in str(phone or "") if c.isdigit())
    return digits[-9:] if len(digits) >= 9 else ""


def _paid_before(user, skip=None):
    return PaymentRequest.objects.filter(user=user, status="verified").exclude(pk=skip).exists()


def phone_problem(ref, phone):
    """Why this M-Pesa number can't earn a discount: it is not a new customer's."""
    tail = _tail(phone)
    if not tail:
        return ""
    if tail == _tail(getattr(ref.referrer, "parent_phone", "")):
        return "same number as the person who invited"
    if PaymentRequest.objects.filter(status="verified", phone_number__endswith=tail).exclude(user=ref.friend).exists():
        return "number already used by another account"
    return ""


def claim(user, code):
    """(ok, message). One code per new account, before its first payment."""
    if not config().enabled:
        return False, "Invites are closed for now."
    owner = ReferralCode.objects.select_related("user").filter(code=str(code or "").strip().upper()[:12]).first()
    if owner is None or not owner.user.is_active:
        return False, "That code doesn't exist. Check it and try again."
    if owner.user_id == user.pk:
        return False, "You can't use your own code."
    if Referral.objects.filter(friend=user).exists():
        return False, "You've already used a friend's code."
    if _paid_before(user) or user.date_joined < timezone.now() - timedelta(days=NEW_ACCOUNT_DAYS):
        return False, "Codes are only for new accounts."
    if owner.user.date_joined > user.date_joined:
        return False, "That account is newer than yours, so the code can't be used."
    try:
        with transaction.atomic():
            Referral.objects.create(referrer=owner.user, friend=user)
    except IntegrityError:
        return False, "You've already used a friend's code."
    return True, f"Code added. You get {config().percent}% off your first payment."


def discount_for(user, phone=None):
    """(kind, referral, reason it was refused). kind: friend | reward | ''."""
    cfg = config()
    why = ""
    if cfg.enabled:
        ref = Referral.objects.select_related("referrer", "friend").filter(friend=user, status=Referral.JOINED).first()
        if ref and not _paid_before(user):
            why = phone_problem(ref, phone)
            if not why:
                return "friend", ref, ""
    # Earned rewards stay good even when new invites are switched off.
    ref = Referral.objects.filter(referrer=user, status=Referral.PAID, rewarded=True,
                                  reward_payment=None).order_by("paid_at", "pk").first()
    return ("reward", ref, "") if ref else ("", None, why)


def price(plan, kind):
    if not kind:
        return plan.price_kes
    pct = max(0, min(MAX_PERCENT, config().percent))
    return max(1, plan.price_kes - round(plan.price_kes * pct / 100))


def expected(payment):
    """What this payment had to be: fixed when the M-Pesa prompt was sent."""
    return payment.amount_due or payment.plan.price_kes


def on_paid(payment):
    """After a subscription payment is confirmed, whichever way it was."""
    try:
        with transaction.atomic():
            _on_paid(payment)
    except Exception:
        logger.exception("referral step failed for payment %s", payment.pk)


def _on_paid(payment):
    if payment.discount_kind == "reward" and payment.referral_id:
        Referral.objects.filter(pk=payment.referral_id, reward_payment=None).update(reward_payment=payment)
    ref = (Referral.objects.select_for_update().filter(friend_id=payment.user_id, status=Referral.JOINED).first())
    if ref is None or _paid_before(payment.user, skip=payment.pk):
        return
    cfg = config()
    now = timezone.now()
    month = timezone.localtime(now).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    why = "" if cfg.enabled else "invites were switched off"
    why = why or phone_problem(ref, payment.phone_number)
    if not why and Referral.objects.filter(referrer_id=ref.referrer_id, rewarded=True,
                                           paid_at__gte=month).count() >= cfg.monthly_limit:
        why = "monthly limit reached"
    ref.status, ref.paid_at, ref.friend_payment = Referral.PAID, now, payment
    ref.rewarded, ref.note = not why, why
    ref.save()


# ── the pages ─────────────────────────────────────────────────────────────
def _mine(user):
    cfg = config()
    kind, _, _ = discount_for(user)
    rows = Referral.objects.filter(referrer=user).exclude(status=Referral.CANCELLED)
    code = code_for(user)
    return {
        "enabled": cfg.enabled, "percent": cfg.percent, "monthly_limit": cfg.monthly_limit,
        "code": code, "link": f"https://stadispace.co.ke/register?ref={code}",
        "joined": rows.count(), "paid": rows.filter(status=Referral.PAID).count(),
        "rewards_ready": rows.filter(rewarded=True, reward_payment=None, status=Referral.PAID).count(),
        "discount": kind,
        "prices": {str(p.pk): price(p, kind) for p in SubscriptionPlan.objects.filter(is_active=True)},
        "can_enter_code": (cfg.enabled and not Referral.objects.filter(friend=user).exists() and not _paid_before(user)
                           and user.date_joined >= timezone.now() - timedelta(days=NEW_ACCOUNT_DAYS)),
    }


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_referrals(request):
    return Response(_mine(request.user))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def claim_code(request):
    from django.core.cache import cache
    key = f"ref-tries:{request.user.pk}"
    tries = cache.get(key) or 0
    if tries >= 10:
        return Response({"error": "Too many tries. Wait an hour."}, status=429)
    cache.set(key, tries + 1, 3600)
    ok, message = claim(request.user, request.data.get("code"))
    if not ok:
        return Response({"error": message}, status=400)
    return Response({"message": message, **_mine(request.user)})


def _whole(value, low, high):
    try:
        return max(low, min(high, int(value)))
    except (TypeError, ValueError):
        return None


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def admin_referrals(request):
    cfg = config()
    if request.method == "POST":
        d = request.data
        if d.get("cancel"):
            # Takes back whatever has not been used yet.
            Referral.objects.filter(pk=_whole(d["cancel"], 0, 10**9), reward_payment=None).update(
                status=Referral.CANCELLED, rewarded=False, note="cancelled by admin")
        if "enabled" in d:
            cfg.enabled = d["enabled"] in (True, "true", 1, "1")
        for field, low, high in (("percent", 1, MAX_PERCENT), ("monthly_limit", 0, 100)):
            if field in d and _whole(d[field], low, high) is not None:
                setattr(cfg, field, _whole(d[field], low, high))
        cfg.save()
    name = lambda u: u.get_full_name() or u.username
    rows = Referral.objects.select_related("referrer", "friend", "friend_payment", "reward_payment")
    given = sum(PaymentRequest.objects.filter(status="verified", discount_kes__gt=0).values_list("discount_kes", flat=True))
    return Response({
        "enabled": cfg.enabled, "percent": cfg.percent, "monthly_limit": cfg.monthly_limit, "max_percent": MAX_PERCENT,
        "joined": rows.count(), "paid": rows.filter(status=Referral.PAID).count(),
        "earned_kes": sum(r.friend_payment.amount_paid for r in rows if r.friend_payment), "discount_kes": given,
        "rows": [{"id": r.pk, "referrer": name(r.referrer), "friend": name(r.friend), "status": r.status,
                  "rewarded": r.rewarded, "used": bool(r.reward_payment_id), "note": r.note,
                  "amount": r.friend_payment.amount_paid if r.friend_payment else None,
                  "date": r.created_at} for r in rows[:200]],
    })
