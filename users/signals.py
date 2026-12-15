"""Signup helpers. start_trial() gives a new student full access for their
first TRIAL_QUIZZES quizzes, used within TRIAL_DAYS days - once per person: an account whose parent phone already had a trial gets none.
Called from the email signup and Google sign-in, so accounts made by admins
or scripts never get one."""
from datetime import timedelta

from django.utils import timezone

TRIAL_DAYS = 14        # the trial ends after TRIAL_QUIZZES quizzes or this many days
TRIAL_QUIZZES = 5


def start_trial(user):
    if user.has_used_trial or getattr(user, "role", "student") not in ("student", ""):
        return
    phone = (getattr(user, "parent_phone", "") or "").strip()
    if phone and type(user).objects.filter(parent_phone=phone, has_used_trial=True).exclude(pk=user.pk).exists():
        return
    now = timezone.now()
    user.trial_start, user.trial_end, user.has_used_trial = now, now + timedelta(days=TRIAL_DAYS), True
    type(user).objects.filter(pk=user.pk).update(trial_start=now, trial_end=user.trial_end, has_used_trial=True)
