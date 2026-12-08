"""Email from the admin panel: pick who, write it, test it on yourself, send.

    GET  /api/auth/admin/email/                 history
    GET  /api/auth/admin/email/audience/?kind=&grade=&ids=   how many it would reach (+ a few names)
    GET  /api/auth/admin/email/people/?q=       search people to pick by hand
    POST /api/auth/admin/email/test/   {subject, body}            to you only
    POST /api/auth/admin/email/send/   {subject, body, audience}  to everyone chosen

Mail goes from DEFAULT_FROM_EMAIL (noreply@stadispace.co.ke) through the
configured backend (Resend). A send runs in the background and fills in its
history row as it goes; the page polls it. {name} becomes the first name.
"""
import threading
import time

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.db import close_old_connections, connection
from django.db.models import Q
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from questions.permissions import IsAdminUser
from .models import EmailBroadcast

User = get_user_model()

KINDS = {
    "all": "Everyone",
    "students": "All students",
    "teachers": "All teachers",
    "grade": "Students in one grade",
    "inactive": "Signed up but never did a quiz",
    "selected": "People I pick",
}
GAP_SECONDS = 0.6           # Resend allows a couple of sends a second


def _people(audience):
    """The accounts an audience reaches: real, reachable, not staff."""
    kind = (audience or {}).get("kind") or ""
    qs = (User.objects.exclude(email="").exclude(status__in=[User.STATUS_DELETED, User.STATUS_SUSPENDED,
                                                             User.STATUS_REJECTED])
          .filter(is_staff=False, is_superuser=False).exclude(role__in=["admin", "superadmin"]))
    if kind == "all":
        return qs
    if kind == "students":
        return qs.filter(role=User.ROLE_STUDENT)
    if kind == "teachers":
        return qs.filter(role=User.ROLE_TEACHER)
    if kind == "grade":
        try:
            return qs.filter(role=User.ROLE_STUDENT, grade=int(audience.get("grade")))
        except (TypeError, ValueError):
            return qs.none()
    if kind == "inactive":
        from questions.models import Attempt
        return qs.exclude(pk__in=Attempt.objects.values("student_id"))
    if kind == "selected":
        ids = [int(i) for i in (audience.get("ids") or []) if str(i).isdigit()]
        return qs.filter(pk__in=ids)
    return qs.none()


def _label(audience):
    kind = (audience or {}).get("kind") or ""
    base = KINDS.get(kind, "Nobody")
    if kind == "grade":
        return f"Students in Grade {audience.get('grade')}"
    if kind == "selected":
        return f"{len(audience.get('ids') or [])} people picked by hand"
    return base


def _name(u):
    return (u.first_name or "").strip() or "there"


def _fill(text, u):
    return (text or "").replace("{name}", _name(u))


def _check(d):
    subject = (d.get("subject") or "").strip()
    body = (d.get("body") or "").strip()
    if not subject or not body:
        return None, None, Response({"error": "Write a subject and a message."}, status=400)
    if len(subject) > 200:
        return None, None, Response({"error": "Keep the subject under 200 characters."}, status=400)
    return subject, body, None


def _row(b):
    return {"id": b.id, "subject": b.subject, "body": b.body, "audience": b.audience_label,
            "recipients": b.recipients, "sent": b.sent, "failed": b.failed, "status": b.status,
            "sent_by": (b.sent_by.first_name or b.sent_by.username) if b.sent_by else "",
            "created_at": b.created_at, "finished_at": b.finished_at}


@api_view(["GET"])
@permission_classes([IsAdminUser])
def history(request):
    return Response({"results": [_row(b) for b in EmailBroadcast.objects.select_related("sent_by")[:50]],
                     "kinds": KINDS, "from": settings.DEFAULT_FROM_EMAIL})


@api_view(["GET"])
@permission_classes([IsAdminUser])
def audience(request):
    p = request.query_params
    aud = {"kind": p.get("kind"), "grade": p.get("grade"),
           "ids": [i for i in (p.get("ids") or "").split(",") if i]}
    qs = _people(aud)
    return Response({"count": qs.count(), "label": _label(aud),
                     "sample": [(f"{u.first_name} {u.last_name}").strip() or u.username
                                for u in qs.order_by("-date_joined")[:8]]})


@api_view(["GET"])
@permission_classes([IsAdminUser])
def people(request):
    q = (request.query_params.get("q") or "").strip()
    qs = _people({"kind": "all"})
    if q:
        qs = qs.filter(Q(email__icontains=q) | Q(username__icontains=q)
                       | Q(first_name__icontains=q) | Q(last_name__icontains=q))
    return Response({"results": [{"id": u.id, "name": (f"{u.first_name} {u.last_name}").strip() or u.username,
                                  "email": u.email, "role": u.role, "grade": u.grade}
                                 for u in qs.order_by("-date_joined")[:30]]})


@api_view(["POST"])
@permission_classes([IsAdminUser])
def test(request):
    subject, body, bad = _check(request.data or {})
    if bad:
        return bad
    if not request.user.email:
        return Response({"error": "Your account has no email to send the test to."}, status=400)
    try:
        send_mail(f"[Test] {subject}", _fill(body, request.user), settings.DEFAULT_FROM_EMAIL,
                  [request.user.email], fail_silently=False)
    except Exception as e:
        return Response({"error": f"The email service refused it: {type(e).__name__}"}, status=502)
    return Response({"sent_to": request.user.email})


@api_view(["POST"])
@permission_classes([IsAdminUser])
def send(request):
    d = request.data or {}
    subject, body, bad = _check(d)
    if bad:
        return bad
    aud = d.get("audience") or {}
    ids = list(_people(aud).values_list("pk", flat=True))
    if not ids:
        return Response({"error": "Nobody matches who you chose."}, status=400)
    b = EmailBroadcast.objects.create(subject=subject, body=body, audience=aud, audience_label=_label(aud),
                                      sent_by=request.user, recipients=len(ids))
    if getattr(settings, "EMAIL_BROADCAST_SYNC", False):
        _deliver(b.pk, ids)
    else:
        threading.Thread(target=_deliver, args=(b.pk, ids), daemon=True).start()
    b.refresh_from_db()
    return Response(_row(b), status=201)


def _deliver(broadcast_id, ids):
    close_old_connections()
    try:
        b = EmailBroadcast.objects.get(pk=broadcast_id)
        sent = failed = 0
        for k, u in enumerate(User.objects.filter(pk__in=ids).order_by("pk")):
            try:
                send_mail(b.subject, _fill(b.body, u), settings.DEFAULT_FROM_EMAIL, [u.email], fail_silently=False)
                sent += 1
            except Exception:
                failed += 1
            if k % 5 == 4:
                EmailBroadcast.objects.filter(pk=b.pk).update(sent=sent, failed=failed)
            if not getattr(settings, "EMAIL_BROADCAST_SYNC", False):
                time.sleep(GAP_SECONDS)
        EmailBroadcast.objects.filter(pk=b.pk).update(sent=sent, failed=failed, status="done",
                                                      finished_at=timezone.now())
    finally:
        if not getattr(settings, "EMAIL_BROADCAST_SYNC", False):
            connection.close()
