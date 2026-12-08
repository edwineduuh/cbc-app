"""Online chess and draughts against a friend. One player creates a match and
shares its code (or link); the other joins from their own device. Both screens
poll the match; every move is checked here against the real rules, so nobody
can fake a move or a win. Wins pay a little XP, capped per opponent per day."""
import secrets

import chess
from django.db import transaction
from django.db.models import Q
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import draughts_rules as dr
from . import engine
from .board import GAMES
from .models import BoardGameStat, BoardMatch

FRIEND_WIN_XP = 15
FRIEND_WINS_PAID = 3          # paid wins against the same opponent per day
MAX_WAITING = 5               # open invitations a player can have at once
CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _name(user):
    from .views import display_name
    return display_name(user) if user else None


def _new_code():
    while True:
        code = "".join(secrets.choice(CODE_CHARS) for _ in range(6))
        if not BoardMatch.objects.filter(code=code).exists():
            return code


def _colour(m, user):
    return "w" if m.white_id == user.id else "b" if m.black_id == user.id else None


def _out(m, user, **extra):
    return {"code": m.code, "game": m.game, "rules": m.rules, "you": _colour(m, user),
            "white": _name(m.white), "black": _name(m.black), "state": m.state, "turn": m.turn,
            "last": m.moves[-1] if m.moves else None, "ply": len(m.moves), "status": m.status,
            "result": m.result, "reason": m.reason, "rematch": m.rematch,
            "xp": m.winner_xp if m.result and m.result == _colour(m, user) else 0,
            "updated": m.updated_at.isoformat(), **extra}


def _start_state(game):
    return chess.STARTING_FEN if game == "chess" else dr.initial()


def _create(user, game, rules, white=None, black=None):
    turn = dr.RULES[rules]["first"] if game == "draughts" else "w"      # English draughts: dark moves first
    return BoardMatch.objects.create(code=_new_code(), game=game, rules=rules if game == "draughts" else "",
                                     white=white or user, black=black, state=_start_state(game), turn=turn,
                                     status=BoardMatch.ACTIVE if black else BoardMatch.WAITING)


def _finish(m, result, reason):
    """End the match, record it for both players and pay the winner. Returns the winner's XP."""
    m.status, m.result, m.reason = BoardMatch.OVER, result, reason
    for colour, u in (("w", m.white), ("b", m.black)):
        s = BoardGameStat.objects.select_for_update().get_or_create(user=u, game=m.game)[0]
        if result == "draw":
            s.friend_draws += 1
        elif result == colour:
            s.friend_wins += 1
        else:
            s.friend_losses += 1
        s.save()
    if result in ("w", "b"):
        winner, loser = (m.white, m.black) if result == "w" else (m.black, m.white)
        today = engine.local_today().isoformat()
        for n in range(1, FRIEND_WINS_PAID + 1):
            xp = engine.award_xp(winner, FRIEND_WIN_XP, m.game, f"board:{m.game}:friend:{winner.id}:{loser.id}:{today}:{n}")
            if xp:
                m.winner_xp = xp
                return xp
    return 0


def _get(code):
    return BoardMatch.objects.select_related("white", "black").filter(code=str(code).upper()[:8]).first()


@api_view(["GET", "POST"])
@permission_classes([IsAuthenticated])
def matches(request, game):
    """GET: your recent online matches. POST {rules?}: create a match and get its code."""
    if game not in GAMES:
        return Response({"error": "Unknown game."}, status=404)
    me = request.user
    if request.method == "GET":
        mine = (BoardMatch.objects.select_related("white", "black").filter(game=game, black__isnull=False)
                .filter(Q(white=me) | Q(black=me)).order_by("-updated_at")[:12])
        waiting = BoardMatch.objects.select_related("white").filter(game=game, white=me, status=BoardMatch.WAITING).order_by("-created_at")[:MAX_WAITING]
        return Response({"matches": [_out(m, me) for m in mine], "waiting": [_out(m, me) for m in waiting]})
    from .board import paywall, premium
    if not premium(me):
        return paywall("Making an online game is part of the full package. Joining a friend's game is free.")
    rules = (request.data or {}).get("rules") or "street"
    if game == "draughts" and rules not in dr.RULES:
        return Response({"error": "Pick street or classic rules."}, status=400)
    old = BoardMatch.objects.filter(game=game, white=me, status=BoardMatch.WAITING).order_by("-created_at")
    for stale in old[MAX_WAITING - 1:]:
        stale.delete()
    return Response(_out(_create(me, game, rules), me), status=201)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def match(request, code):
    m = _get(code)
    me = request.user
    if not m or (_colour(m, me) is None and m.status != BoardMatch.WAITING):
        return Response({"error": "That game code doesn't exist, or the game already has two players."}, status=404)
    return Response(_out(m, me))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def join(request, code):
    me = request.user
    with transaction.atomic():
        m = BoardMatch.objects.select_for_update().filter(code=str(code).upper()[:8]).first()
        if not m:
            return Response({"error": "No game has that code. Check it and try again."}, status=404)
        if _colour(m, me):
            return Response(_out(m, me))
        if m.status != BoardMatch.WAITING:
            return Response({"error": "That game already has two players."}, status=409)
        m.black, m.status = me, BoardMatch.ACTIVE
        m.save()
    return Response(_out(m, me))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def move(request, code):
    """{move, ply}. Chess: UCI like "e2e4" or "e7e8q". Draughts: {from, path}.
    ply is how many moves the sender has seen, so a stale screen can't move twice."""
    me = request.user
    d = request.data or {}
    with transaction.atomic():
        m = BoardMatch.objects.select_for_update().filter(code=str(code).upper()[:8]).first()
        if not m or not _colour(m, me):
            return Response({"error": "You're not in this game."}, status=404)
        if m.status != BoardMatch.ACTIVE:
            return Response({"error": "This game isn't being played.", "match": _out(m, me)}, status=409)
        if m.turn != _colour(m, me):
            return Response({"error": "It's not your turn.", "match": _out(m, me)}, status=409)
        if d.get("ply") is not None and int(d.get("ply")) != len(m.moves):
            return Response({"error": "The board changed. Look again.", "match": _out(m, me)}, status=409)
        xp = 0
        if m.game == "chess":
            board = chess.Board()
            for u in m.moves:
                board.push_uci(u)
            try:
                mv = chess.Move.from_uci(str(d.get("move") or "")[:5])
            except ValueError:
                return Response({"error": "That isn't a move."}, status=400)
            piece = board.piece_at(mv.from_square)
            if piece and piece.piece_type == chess.PAWN and chess.square_rank(mv.to_square) in (0, 7) and not mv.promotion:
                mv.promotion = chess.QUEEN
            if mv not in board.legal_moves:
                return Response({"error": "That move isn't allowed."}, status=400)
            board.push(mv)
            m.moves = [*m.moves, mv.uci()]
            m.state, m.turn = board.fen(), "w" if board.turn == chess.WHITE else "b"
            out = board.outcome(claim_draw=True)
            if out:
                reason = {chess.Termination.CHECKMATE: "checkmate", chess.Termination.STALEMATE: "stalemate",
                          chess.Termination.INSUFFICIENT_MATERIAL: "not enough pieces to win",
                          chess.Termination.THREEFOLD_REPETITION: "same position three times",
                          chess.Termination.FIFTY_MOVES: "fifty moves with no capture or pawn move"}.get(out.termination, "draw")
                xp = _finish(m, "draw" if out.winner is None else ("w" if out.winner else "b"), reason)
        else:
            mv = d.get("move") or {}
            try:
                frm, path = int(mv.get("from")), [int(x) for x in mv.get("path") or []][:20]
            except (TypeError, ValueError, AttributeError):
                return Response({"error": "That isn't a move."}, status=400)
            rules = dr.RULES[m.rules or "street"]
            legal = dr.find_move(m.state, m.turn, rules, frm, path)
            if not legal:
                return Response({"error": "That move isn't allowed."}, status=400)
            m.state = dr.apply(m.state, legal)
            m.moves = [*m.moves, legal]
            m.turn = "b" if m.turn == "w" else "w"
            draw = dr.draw_reason(m.moves, m.rules or "street", rules["first"])
            if not dr.legal_moves(m.state, m.turn, rules):
                xp = _finish(m, "b" if m.turn == "w" else "w", "no moves left")
            elif draw:
                xp = _finish(m, "draw", draw)
        m.save()
    return Response(_out(m, me, xp=xp))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def resign(request, code):
    me = request.user
    with transaction.atomic():
        m = BoardMatch.objects.select_for_update().filter(code=str(code).upper()[:8]).first()
        if not m or not _colour(m, me):
            return Response({"error": "You're not in this game."}, status=404)
        if m.status == BoardMatch.WAITING:
            m.delete()                                  # nobody joined: just cancel it
            return Response({"cancelled": True})
        if m.status == BoardMatch.ACTIVE:
            _finish(m, "b" if _colour(m, me) == "w" else "w", "resigned")
            m.save()
    return Response(_out(m, me))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def rematch(request, code):
    """Play again with colours swapped. Both players land in the same new match."""
    me = request.user
    with transaction.atomic():
        m = BoardMatch.objects.select_for_update().filter(code=str(code).upper()[:8]).first()
        if not m or not _colour(m, me) or m.status != BoardMatch.OVER or not m.black_id:
            return Response({"error": "There's no finished game to replay."}, status=404)
        if not m.rematch:
            new = _create(me, m.game, m.rules, white=m.black, black=m.white)
            m.rematch = new.code
            m.save(update_fields=["rematch", "updated_at"])
    return Response(_out(_get(m.rematch), me))
