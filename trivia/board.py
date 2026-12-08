"""Chess and draughts (StadiPlay board games). The games run in the browser -
rules, the computer opponent and the tutorials - and report results here for
progress and XP. Levels open one at a time: beat a level to unlock the next."""
from django.db import transaction
from django.db.models import F
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

import datetime

from django.utils import timezone

from . import engine
from .models import BoardGameStat, TriviaProfile

LEVELS = 4                                   # computer levels per game
FREE_LEVELS = 2                              # free accounts: computer levels 1-2; the rest need the full package
HEARTS_MAX = 5                               # free accounts: lesson hearts, one back every HEART_REFILL
HEART_REFILL = 4 * 60 * 60
TUTORIAL_XP = 10
HINT_XP = 5                                  # a hint in a game against the computer costs this much XP
GAMES = {k for k, _ in BoardGameStat.GAMES}


def win_xp(level):
    return 10 + 10 * level


def _stat(user, game):
    return BoardGameStat.objects.get_or_create(user=user, game=game)[0]


def _out(s):
    return {"game": s.game, "level_beaten": s.level_beaten, "unlocked": min(LEVELS, s.level_beaten + 1), "levels": LEVELS,
            "wins": s.wins, "losses": s.losses, "draws": s.draws, "tutorial": s.tutorial,
            "friend": {"wins": s.friend_wins, "losses": s.friend_losses, "draws": s.friend_draws},
            "win_xp": {lv: win_xp(lv) for lv in range(1, LEVELS + 1)}, "hint_xp": HINT_XP, "free_levels": FREE_LEVELS}


def premium(user):
    from library.entitlements import has_student_premium
    return bool(user.is_staff or has_student_premium(user))


def paywall(msg):
    return Response({"error": msg, "paywall": True}, status=403)


def _hearts(prof):
    """Refill free hearts: one every HEART_REFILL, up to HEARTS_MAX. Returns (hearts, seconds to next)."""
    now = timezone.now()
    h, at = prof.hearts, prof.hearts_at or now
    if h >= HEARTS_MAX:
        return HEARTS_MAX, 0
    gained = int((now - at).total_seconds() // HEART_REFILL)
    if gained:
        h = min(HEARTS_MAX, h + gained)
        at = at + datetime.timedelta(seconds=gained * HEART_REFILL)
        TriviaProfile.objects.filter(pk=prof.pk).update(hearts=h, hearts_at=at)
    return h, (0 if h >= HEARTS_MAX else int(HEART_REFILL - (now - at).total_seconds()))


def hearts_out(user):
    if premium(user):
        return {"hearts": None, "unlimited": True, "max": HEARTS_MAX, "next_in": 0}
    h, nxt = _hearts(engine.profile_for(user))
    return {"hearts": h, "unlimited": False, "max": HEARTS_MAX, "next_in": nxt}


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def hearts(request):
    """GET: your lesson hearts. POST: a mistake in a lesson costs one (free accounts only)."""
    if request.method == "POST" and not premium(request.user):
        prof = engine.profile_for(request.user)
        h, _ = _hearts(prof)
        prof.refresh_from_db(fields=["hearts", "hearts_at"])
        if h > 0:                                   # a full set starts the refill clock now
            start = prof.hearts_at if h < HEARTS_MAX and prof.hearts_at else timezone.now()
            TriviaProfile.objects.filter(pk=prof.pk).update(hearts=h - 1, hearts_at=start)
    return Response(hearts_out(request.user))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def stats(request, game):
    if game not in GAMES:
        return Response({"error": "Unknown game."}, status=404)
    return Response({**_out(_stat(request.user, game)), "premium": premium(request.user), "hearts": hearts_out(request.user)})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def result(request, game):
    """A finished game against the computer: {level, result: win | loss | draw}.
    Wins pay XP once per level per day; draws pay a little."""
    if game not in GAMES:
        return Response({"error": "Unknown game."}, status=404)
    d = request.data or {}
    try:
        level = int(d.get("level"))
    except (TypeError, ValueError):
        return Response({"error": "Say which level."}, status=400)
    res = d.get("result")
    if res not in ("win", "loss", "draw") or not 1 <= level <= LEVELS:
        return Response({"error": "Send a level and a result."}, status=400)
    if level > FREE_LEVELS and not premium(request.user):
        return paywall("The harder computer levels are part of the full package.")
    with transaction.atomic():
        s = BoardGameStat.objects.select_for_update().get_or_create(user=request.user, game=game)[0]
        if level > s.level_beaten + 1:
            return Response({"error": "Beat the level before this one first."}, status=409)
        unlocked_now = res == "win" and level > s.level_beaten
        if res == "win":
            s.wins += 1
            s.level_beaten = max(s.level_beaten, level)
        elif res == "loss":
            s.losses += 1
        else:
            s.draws += 1
        s.save()
    today = engine.local_today().isoformat()
    xp = 0
    if res == "win":
        xp = engine.award_xp(request.user, win_xp(level), game, f"board:{game}:win:{level}:{today}")
    elif res == "draw":
        xp = engine.award_xp(request.user, 5, game, f"board:{game}:draw:{level}:{today}")
    return Response({**_out(s), "xp": xp, "unlocked_now": unlocked_now and level < LEVELS})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def tutorial(request, game):
    """A tutorial lesson finished: {step: "rook"}. Pays XP once per lesson."""
    if game not in GAMES:
        return Response({"error": "Unknown game."}, status=404)
    step = str((request.data or {}).get("step") or "")[:30]
    if not step:
        return Response({"error": "Say which lesson."}, status=400)
    with transaction.atomic():
        s = BoardGameStat.objects.select_for_update().get_or_create(user=request.user, game=game)[0]
        if step not in s.tutorial:
            s.tutorial = [*s.tutorial, step]
            s.save(update_fields=["tutorial", "updated_at"])
    xp = engine.award_xp(request.user, TUTORIAL_XP, game, f"board:{game}:tut:{step}")
    return Response({**_out(s), "xp": xp})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def hint(request, game):
    """Buy a hint in a game against the computer. Costs HINT_XP from your XP,
    so hints help when you're stuck but can't carry you through every game.
    (No hints in online games - that would be cheating.)"""
    if game not in GAMES:
        return Response({"error": "Unknown game."}, status=404)
    engine.profile_for(request.user)
    with transaction.atomic():
        paid = TriviaProfile.objects.filter(user=request.user, xp__gte=HINT_XP).update(xp=F("xp") - HINT_XP)
        if not paid:
            return Response({"error": f"A hint costs {HINT_XP} XP. Win a game or finish a lesson to earn more."}, status=402)
        BoardGameStat.objects.get_or_create(user=request.user, game=game)
        BoardGameStat.objects.filter(user=request.user, game=game).update(hints_used=F("hints_used") + 1)
    xp = TriviaProfile.objects.get(user=request.user).xp
    return Response({"cost": HINT_XP, "xp": xp})
