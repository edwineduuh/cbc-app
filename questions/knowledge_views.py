"""Student endpoints for the knowledge bank features.

    POST /api/quizzes/questions/<id>/hint/   the one hint for a question
    GET  /api/flashcards/mine/               revision deck from my wrong answers (no AI)
    POST /api/flashcards/got-it/             {front} - 1 XP, once per card per day
"""
from __future__ import annotations

from django.core.cache import cache
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from questions import hints, knowledge, xp
from questions.models import HintUse, Question


def _rate_ok(user) -> bool:
    key = f"hints-hour:{user.pk}"
    try:
        if cache.add(key, 1, 3600):
            return True
        return cache.incr(key) <= hints.MAX_HINTS_PER_HOUR
    except Exception:
        return True


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def question_hint(request, pk):
    q = (Question.objects.select_related("topic__subject", "substrand").prefetch_related("parts")
         .filter(pk=pk).first())
    if q is None:
        return Response({"error": "Question not found."}, status=404)
    if not q.hint_on:                       # switched off in the question form
        return Response({"question_id": q.pk, "hint": ""})
    if not _rate_ok(request.user):
        return Response({"error": "That's a lot of hints for one hour - try the question yourself first."},
                        status=429)
    text = hints.hint_for(q)
    if not text:                            # no good hint: nothing shown, no XP lost
        return Response({"question_id": q.pk, "hint": ""})
    HintUse.objects.create(user=request.user, question=q)
    return Response({"question_id": q.pk, "hint": text,
                     "note": "Using the hint never changes your marks. It halves the XP for this question."})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_deck(request):
    from questions.tutor_views import _CHAT_PAYWALL, _has_paid_access
    if not _has_paid_access(request.user):
        return Response({**_CHAT_PAYWALL, "error": "Your mistakes deck is for subscribers."}, status=402)
    cards = knowledge.personal_deck(request.user)
    return Response({"cards": cards, "count": len(cards)})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def flashcard_got_it(request):
    front = str(request.data.get("front") or "").strip()
    if not front:
        return Response({"error": "front is required"}, status=400)
    return Response(xp.award_flashcard(request.user, front[:500]))
