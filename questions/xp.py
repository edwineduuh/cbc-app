"""XP for quizzes and flash cards - the same XP trivia uses (one XP for the
whole app: one level, one set of badges, one leaderboard).

Quiz questions:  right without the hint 10, right with the hint 5, a wrong
try 1, blank 0. Marks never change - XP is the only thing a hint costs.
Each question pays at most once per student per day, so re-sitting the same
quiz cannot farm XP. Flash cards: 1 XP for each card marked "Got it",
once per card per day, at most FLASHCARD_DAILY_CAP a day.
"""
from __future__ import annotations

import hashlib
import logging
from datetime import timedelta

from django.utils import timezone

logger = logging.getLogger("grading")

XP_RIGHT, XP_RIGHT_WITH_HINT, XP_TRIED = 10, 5, 1
FLASHCARD_XP, FLASHCARD_DAILY_CAP = 1, 30


def _answered(value) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    if isinstance(value, (dict, list)):
        return any(_answered(v) for v in (value.values() if isinstance(value, dict) else value))
    return True


def question_xp(is_correct: bool, used_hint: bool, answered: bool) -> int:
    if is_correct:
        return XP_RIGHT_WITH_HINT if used_hint else XP_RIGHT
    return XP_TRIED if answered else 0


def award_quiz(user_id, attempt_id, questions, results, answers, started_at=None) -> int:
    """Pay XP for a graded attempt. Returns what was paid. Never raises."""
    from django.contrib.auth import get_user_model

    from questions.models import Attempt, HintUse
    from trivia.engine import award_xp
    try:
        user = get_user_model().objects.get(pk=user_id)
        since = (started_at or timezone.now()) - timedelta(minutes=10)
        hinted = set(HintUse.objects.filter(user_id=user_id, question_id__in=[q.id for q in questions],
                                            created_at__gte=since).values_list("question_id", flat=True))
        day = timezone.localdate().isoformat()
        total = 0
        for q, r in zip(questions, results):
            if r.get("unmarked"):
                continue
            amount = question_xp(bool(r.get("is_correct")), q.id in hinted, _answered(answers.get(str(q.id))))
            if amount:
                total += award_xp(user, amount, "quiz", f"quiz:{user_id}:{q.id}:{day}")
        if total:
            Attempt.objects.filter(pk=attempt_id).update(xp_earned=total)
        return total
    except Exception as e:
        logger.warning("quiz XP not paid for attempt %s: %s", attempt_id, e)
        return 0


def award_flashcard(user, card_front: str) -> dict:
    """1 XP for a card marked Got it (once per card per day, capped daily)."""
    from trivia.engine import award_xp, profile_for, xp_since
    today = timezone.localdate()
    start = timezone.make_aware(timezone.datetime.combine(today, timezone.datetime.min.time()))
    earned_today = xp_since(user, "flashcards", start)
    paid = 0
    if earned_today < FLASHCARD_DAILY_CAP:
        h = hashlib.sha1((card_front or "").strip().lower().encode()).hexdigest()[:16]
        paid = award_xp(user, FLASHCARD_XP, "flashcards", f"fc:{user.pk}:{h}:{today.isoformat()}")
    prof = profile_for(user)
    prof.refresh_from_db(fields=["xp"])
    return {"paid": paid, "xp": prof.xp, "today": earned_today + paid, "cap": FLASHCARD_DAILY_CAP}
