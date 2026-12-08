"""Buying a single Paid document with M-Pesa.

    POST /api/library/<id>/buy/                       {"phone": "07..."}   students
    POST /api/facilitator/revision-notes/<id>/buy/    {"phone": "07..."}   facilitators
    GET  /api/library/purchases/<purchase_id>/                             either

The buy call sends an IntaSend STK push and records a pending purchase. It
is settled by whichever comes first: IntaSend's webhook (routed here from
questions.views.mpesa_callback) or the buyer's status poll. Both ask IntaSend
for the invoice's real state; neither trusts a request body.
"""
import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from questions.intasend_api import (FAILED_STATES, PAID_STATES, IntaSendAPI,
                                    lookup_invoice)

from . import entitlements as ent
from .models import DocumentPurchase, Resource

logger = logging.getLogger("mpesa")

# A second tap within this window reuses the prompt already sent.
REPEAT_WINDOW = timedelta(minutes=3)


def _json(p: DocumentPurchase):
    return {"id": p.id, "resource": p.resource_id, "status": p.status,
            "amount_kes": p.amount_kes, "failure_reason": p.failure_reason}


def _settle(purchase, state, amount, reference):
    """Apply IntaSend's final answer to a locked pending purchase."""
    if purchase.status != DocumentPurchase.PENDING:
        return
    if state in PAID_STATES:
        try:
            paid = int(float(amount)) if amount is not None else None
        except (TypeError, ValueError):
            paid = None
        if paid is not None and paid < purchase.amount_kes:
            purchase.status = DocumentPurchase.FAILED
            purchase.failure_reason = f"Paid KES {paid}, price is KES {purchase.amount_kes}"
            logger.error("Document purchase %s underpaid: %s", purchase.id, purchase.failure_reason)
        else:
            purchase.status = DocumentPurchase.PAID
            purchase.paid_at = timezone.now()
            purchase.mpesa_code = (reference or "INTASEND_CONFIRMED")[:40]
            logger.info("Document purchase %s paid: user=%s resource=%s",
                        purchase.id, purchase.user_id, getattr(purchase, "resource_id", None) or getattr(purchase, "output_id", None))
    elif state in FAILED_STATES:
        purchase.status = DocumentPurchase.FAILED
        purchase.failure_reason = f"M-Pesa: {state.lower()}"
    else:
        return
    purchase.save(update_fields=["status", "paid_at", "mpesa_code", "failure_reason"])


def settle_from_callback(invoice_id, state, amount, reference):
    """Called by the shared IntaSend webhook once the state is verified.
    Returns True if the invoice belonged to a document purchase."""
    purchase = (DocumentPurchase.objects.select_for_update()
                .filter(invoice_id=invoice_id).first())
    if not purchase:
        return False
    _settle(purchase, state, amount, reference)
    return True


def _start(request, pk, portal):
    r = Resource.objects.filter(pk=pk).first()
    if not r or not ent.can_buy(request.user, r, portal):
        return Response({"error": "This document isn't for sale here."}, status=404)
    if ent.has_purchased(request.user, r):
        return Response({"error": "You already own this document.", "code": "already_owned"}, status=409)

    phone, err = IntaSendAPI.normalize_phone((request.data.get("phone") or "").strip())
    if err:
        return Response({"error": err}, status=400)

    recent = (DocumentPurchase.objects
              .filter(user=request.user, resource=r, status=DocumentPurchase.PENDING,
                      created_at__gte=timezone.now() - REPEAT_WINDOW)
              .first())
    if recent:
        return Response({**_json(recent), "message": "Check your phone for the M-Pesa prompt."})

    result = IntaSendAPI().stk_push(
        phone_number=phone, amount=r.price_kes,
        api_ref=f"StadiSpace-doc-{r.id}-{request.user.id}-{int(timezone.now().timestamp())}",
        name=request.user.get_full_name() or request.user.username,
        email=request.user.email or "",
    )
    if not result.get("success"):
        return Response({"error": result.get("error") or "M-Pesa couldn't be reached. Try again."},
                        status=400)
    p = DocumentPurchase.objects.create(user=request.user, resource=r, amount_kes=r.price_kes,
                                        phone=phone, invoice_id=result["invoice_id"])
    logger.info("Document purchase %s started: resource=%s amount=%s invoice=%s",
                p.id, r.id, r.price_kes, p.invoice_id)
    return Response({**_json(p), "message": "Enter your M-Pesa PIN on your phone."}, status=201)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def student_buy(request, pk):
    return _start(request, pk, "student")


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def facilitator_buy(request, pk):
    return _start(request, pk, "facilitator")


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def purchase_status(request, purchase_id):
    p = DocumentPurchase.objects.filter(pk=purchase_id, user=request.user).first()
    if not p:
        return Response({"error": "Not found."}, status=404)
    if p.status == DocumentPurchase.PENDING and p.invoice_id:
        found = lookup_invoice(p.invoice_id)
        if found:
            state, amount, reference = found
            with transaction.atomic():
                p = DocumentPurchase.objects.select_for_update().get(pk=p.pk)
                _settle(p, state, amount, reference)
    return Response(_json(p))
