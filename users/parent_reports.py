"""Automatic messages to parents.

Permission     - the learner types the parent's email, so nobody knows whose it
                 is. One email asks its owner to say yes; results go only to an
                 address that did.
Weekly report  - Sunday evening (Nairobi time), by email.
Trial ended    - one SMS when a child's free trial finishes. Phone numbers are
                 not confirmed, so it carries no scores.

Everything is OFF until an administrator switches it on (ParentReportSettings).
A child who did no quiz this week gets at most two "hasn't practised" notes,
then silence until they come back. Every message carries a stop link.

Runs from a small thread in the web server (users/apps.py). Each message is
claimed by creating its ParentReport row first, so several server processes
can never send the same one twice.
"""
import logging
import time
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import EmailMultiAlternatives
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Avg
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from django.utils.html import escape as e
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from questions.permissions import IsAdminUser
from .models import ParentReport, ParentReportSettings

User = get_user_model()
logger = logging.getLogger("emails")

SITE = "https://stadispace.co.ke"
NAIROBI = ZoneInfo("Africa/Nairobi")
SEND_DAY, SEND_FROM, SEND_UNTIL = 6, 18, 21      # Sunday, 6 pm to 9 pm
DAY_FROM, DAY_UNTIL = 8, 20                      # the other messages: never at night
QUIET_AFTER = timedelta(days=21)                 # = two quiet weeks, then stop
GAP_SECONDS = 0.6


# ── links in the messages ──────────────────────────────────────────────────

def _code(u, action):
    # The yes-link belongs to one address: change the email and it dies.
    value = f"{u.pk}:{u.parent_email}" if action == "yes" else str(u.pk)
    return f"{u.pk}-{salted_hmac('parent-reports-' + action, value).hexdigest()[:16]}"


def link(u, action):
    return f"{SITE}/parent-reports?{action}={_code(u, action)}"


def _student_from_code(code, action):
    pk = str(code or "").split("-")[0]
    u = User.objects.filter(pk=int(pk)).first() if pk.isascii() and pk.isdigit() and len(pk) < 12 else None
    return u if u and constant_time_compare(_code(u, action), str(code)) else None


# ── what the week looked like ──────────────────────────────────────────────

def child_name(u):
    return " ".join((u.first_name or u.username or "Your child").split())[:40]


def is_subscribed(u):
    try:
        return bool(u.subscription.is_valid)
    except Exception:
        return False


def week_summary(u, now=None):
    from questions.models import Attempt
    now = now or timezone.now()
    done = Attempt.objects.filter(student=u, status="completed", score__isnull=False).order_by()
    week = done.filter(completed_at__gt=now - timedelta(days=7), completed_at__lte=now)
    before = done.filter(completed_at__gt=now - timedelta(days=14), completed_at__lte=now - timedelta(days=7))
    subjects = list(week.values("quiz__subject__name").annotate(avg=Avg("score")).order_by("-avg"))
    best = subjects[0]["quiz__subject__name"] if subjects else None
    weak = subjects[-1]["quiz__subject__name"] if len(subjects) > 1 else None
    topic = None
    if weak:
        topic = (week.filter(quiz__subject__name=weak, quiz__topic__isnull=False)
                 .values("quiz__topic__name").annotate(avg=Avg("score")).order_by("avg")
                 .values_list("quiz__topic__name", flat=True).first())
    avg, prev = week.aggregate(a=Avg("score"))["a"], before.aggregate(a=Avg("score"))["a"]
    return {"quizzes": week.count(), "average": None if avg is None else round(avg),
            "previous": None if prev is None else round(prev),
            "best": best, "weak": weak, "weak_topic": topic}


# ── the words ──────────────────────────────────────────────────────────────

def _page(title, hello, intro, middle, foot):
    return (
        '<!doctype html><html lang="en"><body style="margin:0;background:#F3F5F8;padding:24px 12px">'
        '<div style="max-width:520px;margin:0 auto;background:#FFFFFF;border-radius:10px;padding:26px;'
        'font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#14243A">'
        '<p style="margin:0 0 18px;font-weight:bold;color:#0F8F81">StadiSpace</p>'
        f'<h1 style="font-size:21px;line-height:1.3;margin:0 0 14px">{e(title)}</h1>'
        f'<p style="margin:0">{e(hello)}</p><p style="margin:8px 0 0">{e(intro)}</p>{middle}'
        '<p style="margin:26px 0 0;padding-top:14px;border-top:1px solid #E3E8EE;font-size:12px;color:#5B6B7D">'
        f'{foot}</p></div></body></html>')


def _button(url, label):
    return (f'<a href="{e(url)}" style="display:inline-block;background:#0F8F81;color:#FFFFFF;'
            f'text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">{e(label)}</a>')


def _hello(u):
    parent = " ".join((u.parent_name or "").split())
    return f"Hi {parent}," if parent else "Hello,"


def compose_weekly(u, s, subscribed):
    """(subject, plain text, html) for one weekly report."""
    from .signals import TRIAL_QUIZZES
    name, rows = child_name(u), []
    if s["quizzes"]:
        subject = f"{name}'s week on StadiSpace"
        intro = f"Here is how {name} did this week."
        change = ""
        if s["previous"] is not None and s["previous"] != s["average"]:
            change = f" ({'up' if s['average'] > s['previous'] else 'down'} from {s['previous']}% last week)"
        rows = [("Quizzes done", str(s["quizzes"])), ("Average score", f"{s['average']}%{change}")]
        if s["best"]:
            rows.append(("Strongest" if s["weak"] else "Subject", s["best"]))
        if s["weak"]:
            rows.append(("Needs practice", s["weak"] + (f": {s['weak_topic']}" if s["weak_topic"] else "")))
    else:
        subject = f"{name} hasn't practised this week"
        intro = (f"{name} did not do a quiz on StadiSpace this week. "
                 "One short quiz is enough to get going again.")
    ask = ""
    if not subscribed and u.in_trial:
        left = TRIAL_QUIZZES - u.trial_quizzes_used
        ask = (f"{name} is on the free trial, with {left} full quiz{'zes' if left != 1 else ''} left. "
               "Subscribe to keep everything open.")
    elif not subscribed:
        ask = f"{name} is on the free plan, one quiz a day. Subscribe for unlimited practice."
    how = f"Sign in with {name}'s account to subscribe."
    pay_url, stop_url = f"{SITE}/subscribe", link(u, "stop")

    text = [_hello(u), "", intro, ""]
    if rows:
        text += [f"{k}: {v}" for k, v in rows] + [""]
    if ask:
        text += [ask, pay_url, how, ""]
    text += ["StadiSpace", "", f"Stop these reports: {stop_url}"]

    middle = ""
    if rows:
        cell = "padding:10px 0;border-top:1px solid #E3E8EE"
        middle = '<table width="100%" cellspacing="0" style="font-size:15px;margin:18px 0">' + "".join(
            f'<tr><td style="{cell};color:#5B6B7D">{e(k)}</td>'
            f'<td style="{cell};text-align:right;font-weight:bold">{e(v)}</td></tr>' for k, v in rows) + "</table>"
    if ask:
        middle += (f'<p style="margin:22px 0 14px">{e(ask)}</p>{_button(pay_url, "Subscribe")}'
                   f'<p style="font-size:13px;color:#5B6B7D">{e(how)}</p>')
    foot = (f'You get this because you agreed to receive {e(name)}&#x27;s weekly progress. '
            f'<a href="{e(stop_url)}" style="color:#5B6B7D">Stop these reports</a>')
    return subject, "\n".join(text), _page(subject, _hello(u), intro, middle, foot)


def compose_permission(u):
    name = child_name(u)
    subject = f"Would you like {name}'s weekly progress?"
    intro = (f"{name} is learning on StadiSpace and gave this address as their parent or guardian. "
             "Would you like one short email every Sunday showing how their week went?")
    ignore = "If you don't know this learner, ignore this email. We won't write again."
    yes = link(u, "yes")
    text = "\n".join([_hello(u), "", intro, "", f"Yes, send them: {yes}", "", ignore, "", "StadiSpace"])
    middle = f'<p style="margin:22px 0 0">{_button(yes, "Yes, send me the reports")}</p>'
    return subject, text, _page(subject, _hello(u), intro, middle, e(ignore))


def compose_trial_sms(u):
    return (f"{child_name(u)} has finished the free trial on StadiSpace. Sign in to their account to see "
            f"the results and subscribe: {SITE}/subscribe Stop: {link(u, 'stop')}")


# ── sending ────────────────────────────────────────────────────────────────

def send_email(to, subject, text, html, stop=None):
    m = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, [to],
                               headers={"List-Unsubscribe": f"<{stop}>"} if stop else None)
    m.attach_alternative(html, "text/html")
    m.send(fail_silently=False)
    return True


def _families():
    """Learners whose parent may be written to."""
    return (User.objects.filter(role=User.ROLE_STUDENT, is_active=True, is_staff=False, is_superuser=False,
                                parent_reports_stopped=False)
            .exclude(status__in=[User.STATUS_DELETED, User.STATUS_SUSPENDED, User.STATUS_REJECTED]))


def _deliver(u, kind, period, send, gap, quizzes=0, subscribed=False):
    """Claim the message, send it, note how it went. 1 if it went."""
    try:
        with transaction.atomic():
            row = ParentReport.objects.create(student=u, kind=kind, period=period, quizzes=quizzes,
                                              was_subscribed=subscribed)
    except IntegrityError:
        return 0                        # another process has it, or it already went
    ok = False
    try:
        ok = bool(send())
    except Exception as err:
        logger.error("Parent message (%s) for student %s failed: %s", kind, u.pk, type(err).__name__)
    ParentReport.objects.filter(pk=row.pk).update(status="sent" if ok else "failed")
    time.sleep(gap)
    return int(ok)


def _daytime(now):
    return DAY_FROM <= now.astimezone(NAIROBI).hour < DAY_UNTIL


def run_permission(now=None, gap=GAP_SECONDS):
    """Ask each new parent address once."""
    now = now or timezone.now()
    if not ParentReportSettings.load().weekly_email or not _daytime(now):
        return 0
    sent = 0
    for u in _families().filter(parent_email_confirmed=False, parent_email_asked=False).exclude(parent_email=""):
        went = _deliver(u, "ask", now.astimezone(NAIROBI).date(),
                        lambda: send_email(u.parent_email, *compose_permission(u)), gap)
        if went:
            User.objects.filter(pk=u.pk, parent_email=u.parent_email).update(parent_email_asked=True)
        sent += went
    return sent


def run_weekly(now=None, gap=GAP_SECONDS):
    """Send this Sunday's reports that have not gone yet."""
    now = now or timezone.now()
    local = now.astimezone(NAIROBI)
    if local.weekday() != SEND_DAY or not SEND_FROM <= local.hour < SEND_UNTIL:
        return 0
    if not ParentReportSettings.load().weekly_email:
        return 0
    done = ParentReport.objects.filter(kind="weekly", period=local.date()).values("student_id")
    people = (_families().filter(parent_email_confirmed=True, quiz_attempts__status="completed",
                                 quiz_attempts__completed_at__gt=now - QUIET_AFTER)
              .exclude(parent_email="").exclude(pk__in=done).distinct().order_by("pk"))
    sent = 0
    for u in people:
        s, subscribed = week_summary(u, now), is_subscribed(u)
        sent += _deliver(u, "weekly", local.date(),
                         lambda: send_email(u.parent_email, *compose_weekly(u, s, subscribed), link(u, "stop")),
                         gap, s["quizzes"], subscribed)
    return sent


def _trial_ended_at(u):
    from questions.models import Attempt
    from .signals import TRIAL_QUIZZES
    if u.trial_quizzes_used < TRIAL_QUIZZES:
        return u.trial_end
    ends = list(Attempt.objects.filter(student=u, started_at__gte=u.trial_start, status="completed",
                                       completed_at__isnull=False)
                .order_by("completed_at").values_list("completed_at", flat=True)[:TRIAL_QUIZZES])
    if len(ends) < TRIAL_QUIZZES:
        return None                     # the last quiz is still being marked
    return min(ends[-1], u.trial_end)


def run_trial_sms(now=None, gap=GAP_SECONDS):
    """One SMS per child whose trial ended after this was switched on."""
    from questions.sms import send_sms
    now, conf = now or timezone.now(), ParentReportSettings.load()
    if not conf.trial_sms or not conf.trial_sms_since or not _daytime(now):
        return 0
    told = ParentReport.objects.filter(kind="trial").values("student_id")
    people = (_families().filter(trial_start__isnull=False, trial_end__gte=conf.trial_sms_since)
              .exclude(parent_phone="").exclude(pk__in=told))
    sent = 0
    for u in people:
        if u.in_trial or is_subscribed(u) or not u.trial_quizzes_used:
            continue
        ended = _trial_ended_at(u)
        if ended and ended >= conf.trial_sms_since:
            sent += _deliver(u, "trial", u.trial_start.astimezone(NAIROBI).date(),
                             lambda: send_sms(u.parent_phone, compose_trial_sms(u)), gap, u.trial_quizzes_used)
    return sent


def loop():
    from django.db import connection
    time.sleep(45)
    while True:
        for job in (run_permission, run_weekly, run_trial_sms):
            try:
                job()
            except Exception as err:
                logger.error("Parent messages: %s", type(err).__name__)
        connection.close()
        time.sleep(300)


# ── administrator ──────────────────────────────────────────────────────────

SWITCHES = ("weekly_email", "trial_sms")


def _state():
    conf, fam, rows = ParentReportSettings.load(), _families(), ParentReport.objects.all()
    weeks = {}
    for r in rows.filter(kind="weekly").values("period", "status"):
        w = weeks.setdefault(r["period"], {"date": r["period"], "sent": 0, "failed": 0})
        w["sent"] += r["status"] == "sent"
        w["failed"] += r["status"] == "failed"
    first = {}
    for r in (rows.filter(status="sent", was_subscribed=False, kind__in=["weekly", "trial"])
              .order_by("created_at").select_related("student__subscription")):
        first.setdefault(r.student_id, r)
    paid = sum(1 for r in first.values()
               if getattr(r.student, "subscription", None) and r.student.subscription.start_date > r.created_at)
    return {
        **{k: getattr(conf, k) for k in SWITCHES},
        "confirmed": fam.filter(parent_email_confirmed=True).exclude(parent_email="").count(),
        "waiting": fam.filter(parent_email_confirmed=False).exclude(parent_email="").count(),
        "phone_only": fam.filter(parent_email="").exclude(parent_phone="").count(),
        "stopped": User.objects.filter(parent_reports_stopped=True).count(),
        "subscribed_after": paid,
        "trial_sent": rows.filter(kind="trial", status="sent").count(),
        "trial_failed": rows.filter(kind="trial", status="failed").count(),
        "weeks": sorted(weeks.values(), key=lambda w: w["date"], reverse=True)[:12],
    }


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def admin_state(request):
    """GET the numbers; POST {switch: true/false} to turn a message on or off."""
    if request.method == "POST":
        conf = ParentReportSettings.load()
        for k in SWITCHES:
            if isinstance(request.data.get(k), bool):
                if k == "trial_sms" and request.data[k] and not conf.trial_sms:
                    conf.trial_sms_since = timezone.now()     # nobody from before
                setattr(conf, k, request.data[k])
        conf.save()
    return Response(_state())


def send_sample(to, student):
    """The weekly report as a free-plan parent would get it, sent to `to` only."""
    subject, text, html = compose_weekly(student, week_summary(student), False)
    # Its stop link would really stop this learner's reports.
    real = link(student, "stop")
    text, html = (t.replace(real, f"{SITE}/parent-reports") for t in (text, html))
    send_email(to, f"[Sample] {subject}", text, html)
    return {"sent_to": to, "subject": subject}


@api_view(["POST"])
@permission_classes([IsAdminUser])
def admin_sample(request):
    """The latest active learner's report, to the administrator only."""
    if not request.user.email:
        return Response({"error": "Your account has no email to send the sample to."}, status=400)
    student = (_families().filter(quiz_attempts__status="completed", quiz_attempts__completed_at__isnull=False)
               .order_by("-quiz_attempts__completed_at").first())
    if not student:
        return Response({"error": "No learner has finished a quiz yet."}, status=400)
    try:
        return Response(send_sample(request.user.email, student))
    except Exception as err:
        return Response({"error": f"The email service refused it: {type(err).__name__}"}, status=502)


# ── the family ─────────────────────────────────────────────────────────────

@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def parent_email(request):
    """The learner's parent email: read it, set it, or clear it with ''."""
    u = request.user
    if u.role != User.ROLE_STUDENT:
        return Response({"show": False})
    if request.method == "POST":
        value = str(request.data.get("parent_email") or "").strip().lower()
        if value:
            try:
                validate_email(value)
            except Exception:
                return Response({"error": "That email doesn't look right. Check it and try again."}, status=400)
            if value == (u.email or "").lower():
                return Response({"error": "That is your own email. Enter your parent's."}, status=400)
        if value != (u.parent_email or "").lower():
            u.parent_email, u.parent_email_confirmed, u.parent_email_asked = value, False, False
            u.save(update_fields=["parent_email", "parent_email_confirmed", "parent_email_asked"])
    return Response({"show": True, "parent_email": u.parent_email, "confirmed": u.parent_email_confirmed})


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def answer(request):
    """{"yes": code} or {"stop": code}: the parent pressed the button on the
    page the message links to (a button, so mail scanners can't press it)."""
    for action in ("yes", "stop"):
        u = _student_from_code(request.data.get(action), action) if request.data.get(action) else None
        if u:
            if action == "yes":
                User.objects.filter(pk=u.pk).update(parent_email_confirmed=True, parent_reports_stopped=False)
            else:
                User.objects.filter(pk=u.pk).update(parent_reports_stopped=True)
            return Response({"done": action})
    return Response({"error": "This link is incomplete or old. Open it again from the newest message."}, status=400)
