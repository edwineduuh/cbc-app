"""Teachers pay per document to take a generated paper, scheme, plan or record
away as PDF / Word. Looking at it on screen stays free.

    GET  /api/admin/prices/                        tool prices + priced uploaded documents
    POST /api/admin/prices/        {tool, price_kes}   set or clear (null) one tool's price
    POST /api/facilitator/library/<id>/buy/        {"phone": "07..."}
    GET  /api/facilitator/output-purchases/<id>/   poll a purchase

Prices are only ever set by the admin. A tool with no price is not for sale
and prints as it always did. M-Pesa runs through IntaSend exactly like
library.purchases (same settle rules: the invoice's real state, never a body).
"""
import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from library.purchases import _settle
from .intasend_api import IntaSendAPI, lookup_invoice
from .models import GeneratedOutput, OutputPurchase, ToolPrice
from .permissions import IsAdminUser, IsFacilitator, is_platform_admin

logger = logging.getLogger("mpesa")
REPEAT_WINDOW = timedelta(minutes=3)


def price_for(tool):
    row = ToolPrice.objects.filter(tool=tool).first()
    return row.price_kes if row and row.price_kes else None


def pdf_state(user, out: GeneratedOutput) -> dict:
    """{"price_kes", "paid", "locked"} for the download/print buttons."""
    price = price_for(out.tool)
    if not price or is_platform_admin(user):
        return {"price_kes": price, "paid": False, "locked": False}
    paid = OutputPurchase.objects.filter(user=user, output=out, status=OutputPurchase.PAID).exists()
    return {"price_kes": price, "paid": paid, "locked": not paid}


def _json(p):
    return {"id": p.id, "output": p.output_id, "status": p.status,
            "amount_kes": p.amount_kes, "failure_reason": p.failure_reason}


@api_view(["POST"])
@permission_classes([IsFacilitator])
def buy(request, pk):
    out = GeneratedOutput.objects.filter(pk=pk, teacher=request.user).first()
    if not out or out.status != GeneratedOutput.STATUS_READY:
        return Response({"error": "Not found."}, status=404)
    state = pdf_state(request.user, out)
    if not state["price_kes"]:
        return Response({"error": "This document isn't for sale."}, status=404)
    if not state["locked"]:
        return Response({"error": "You already have this document.", "code": "already_owned"}, status=409)

    phone, err = IntaSendAPI.normalize_phone((request.data.get("phone") or "").strip())
    if err:
        return Response({"error": err}, status=400)

    recent = (OutputPurchase.objects
              .filter(user=request.user, output=out, status=OutputPurchase.PENDING,
                      created_at__gte=timezone.now() - REPEAT_WINDOW).first())
    if recent:
        return Response({**_json(recent), "message": "Check your phone for the M-Pesa prompt."})

    price = state["price_kes"]
    result = IntaSendAPI().stk_push(
        phone_number=phone, amount=price,
        api_ref=f"StadiSpace-out-{out.id}-{request.user.id}-{int(timezone.now().timestamp())}",
        name=request.user.get_full_name() or request.user.username,
        email=request.user.email or "",
    )
    if not result.get("success"):
        return Response({"error": result.get("error") or "M-Pesa couldn't be reached. Try again."},
                        status=400)
    p = OutputPurchase.objects.create(user=request.user, output=out, tool=out.tool, title=out.title[:200],
                                      amount_kes=price, phone=phone, invoice_id=result["invoice_id"])
    logger.info("Output purchase %s started: output=%s amount=%s invoice=%s",
                p.id, out.id, price, p.invoice_id)
    return Response({**_json(p), "message": "Enter your M-Pesa PIN on your phone."}, status=201)


@api_view(["GET"])
@permission_classes([IsFacilitator])
def purchase_status(request, purchase_id):
    p = OutputPurchase.objects.filter(pk=purchase_id, user=request.user).first()
    if not p:
        return Response({"error": "Not found."}, status=404)
    if p.status == OutputPurchase.PENDING and p.invoice_id:
        found = lookup_invoice(p.invoice_id)
        if found:
            state, amount, reference = found
            with transaction.atomic():
                p = OutputPurchase.objects.select_for_update().get(pk=p.pk)
                _settle(p, state, amount, reference)
    return Response(_json(p))


def settle_from_callback(invoice_id, state, amount, reference):
    """Called by the shared IntaSend webhook. True if the invoice was ours."""
    p = OutputPurchase.objects.select_for_update().filter(invoice_id=invoice_id).first()
    if not p:
        return False
    _settle(p, state, amount, reference)
    return True


# ── admin: the Prices page ────────────────────────────────────────────────
def _prices_payload():
    from library.models import Resource
    have = {r.tool: r for r in ToolPrice.objects.all()}
    tools = [{"tool": t, "label": label, "price_kes": getattr(have.get(t), "price_kes", None),
              "sold": OutputPurchase.objects.filter(tool=t, status=OutputPurchase.PAID).count()}
             for t, label in GeneratedOutput.TOOLS]
    docs = [{"id": r.id, "title": r.title, "category": r.get_category_display(), "status": r.status,
             "access": r.access, "price_kes": r.price_kes,
             "sold": r.purchases.filter(status="paid").count()}
            for r in Resource.objects.filter(kind__in=[Resource.KIND_PDF, Resource.KIND_BOOK])
                                     .exclude(status=Resource.ARCHIVED).order_by("title")[:300]]
    return {"tools": tools, "documents": docs}


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def admin_prices(request):
    if request.method == "POST":
        tool = (request.data or {}).get("tool")
        if tool not in dict(GeneratedOutput.TOOLS):
            return Response({"error": "Unknown document type."}, status=400)
        raw = (request.data or {}).get("price_kes")
        if raw in (None, ""):
            price = None
        else:
            try:
                price = int(raw)
            except (TypeError, ValueError):
                return Response({"error": "The price must be a whole number of shillings."}, status=400)
            if price < 1 or price > 100000:
                return Response({"error": "The price must be between KES 1 and KES 100,000."}, status=400)
        ToolPrice.objects.update_or_create(tool=tool, defaults={"price_kes": price, "updated_by": request.user})
    return Response(_prices_payload())
