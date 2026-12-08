"""Sudoku: generated puzzles with exactly one solution, graded by the solving
techniques a person needs (not just by how many numbers are given):

  easy    singles only (naked + hidden), lots of givens
  medium  singles only, fewer givens, so you hunt for hidden singles
  hard    needs pointing / claiming or naked / hidden pairs
  expert  needs triples, X-Wing, Swordfish or XY-Wing

A grid is an 81-character string, row by row, "0" for an empty square.
Hints are worked out from the player's own grid and explained in words, so a
hint teaches the step instead of just filling a square.
"""
from __future__ import annotations

import random
import re
from base64 import b64encode

from django.db import transaction
from django.db.models import F
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from . import engine
from .models import Sudoku, SudokuProgress, TriviaProfile

LEVELS = ("easy", "medium", "hard", "expert")
SOLVE_XP = {"easy": 10, "medium": 20, "hard": 30, "expert": 45}
HINT_XP = 15                    # subscribers: each hint costs this much XP
MAX_HINTS = 3                   # subscribers: hints per puzzle
FREE_HINTS_PER_DAY = 1          # free accounts: hints per day, then the paywall
MAX_MISTAKES = 3                # the 3rd mistake ends the game
REVIVE_XP = 20                  # "second chance" after game over, once per attempt
FREE_LEVELS = ("easy", "medium")


def premium(user):
    from library.entitlements import has_student_premium
    return bool(user.is_staff or has_student_premium(user))


def paywall(msg):
    return Response({"error": msg, "paywall": True}, status=403)
# level -> (fewest givens, most givens, hardest technique allowed, hardest technique required)
SPEC = {"easy": (36, 40, 1, 1), "medium": (29, 33, 1, 1), "hard": (25, 31, 2, 2), "expert": (22, 30, 4, 3)}

ROWS = [[r * 9 + c for c in range(9)] for r in range(9)]
COLS = [[r * 9 + c for r in range(9)] for c in range(9)]
BOXES = [[(br * 3 + r) * 9 + bc * 3 + c for r in range(3) for c in range(3)] for br in range(3) for bc in range(3)]
UNITS = ROWS + COLS + BOXES
PEERS = [sorted({p for u in UNITS if i in u for p in u} - {i}) for i in range(81)]
BOX_NAMES = ["top-left", "top-middle", "top-right", "middle-left", "centre", "middle-right",
             "bottom-left", "bottom-middle", "bottom-right"]


def unit_name(u):
    k = UNITS.index(u) if not isinstance(u, int) else u
    if k < 9:
        return f"row {k + 1}"
    if k < 18:
        return f"column {k - 8}"
    return f"the {BOX_NAMES[k - 18]} box"


def where(i):
    return f"row {i // 9 + 1}, column {i % 9 + 1}"


def box_of(i):
    return (i // 27) * 3 + (i % 9) // 3


# ── Brute-force solving (uniqueness) ──────────────────────────

def count_solutions(grid, limit=2, out=None):
    """How many solutions, stopping at `limit`. grid: list of 81 ints.
    Pass a list as `out` to receive the first solution found."""
    g = list(grid)
    rows, cols, boxes = [0] * 9, [0] * 9, [0] * 9
    for i, v in enumerate(g):
        if v:
            b = 1 << v
            r, c, x = i // 9, i % 9, box_of(i)
            if rows[r] & b or cols[c] & b or boxes[x] & b:
                return 0
            rows[r] |= b; cols[c] |= b; boxes[x] |= b
    empties = [i for i in range(81) if not g[i]]
    found = 0

    def go():
        nonlocal found
        best, best_mask, best_n = -1, 0, 10
        for i in empties:
            if g[i]:
                continue
            mask = ~(rows[i // 9] | cols[i % 9] | boxes[box_of(i)]) & 0x3FE
            n = bin(mask).count("1")
            if n < best_n:
                best, best_mask, best_n = i, mask, n
                if n <= 1:
                    break
        if best < 0:
            found += 1
            if out is not None and not out:
                out.extend(g)
            return found >= limit
        if not best_n:
            return False
        r, c, x = best // 9, best % 9, box_of(best)
        for v in range(1, 10):
            b = 1 << v
            if best_mask & b:
                g[best] = v
                rows[r] |= b; cols[c] |= b; boxes[x] |= b
                if go():
                    return True
                rows[r] &= ~b; cols[c] &= ~b; boxes[x] &= ~b
                g[best] = 0
        return False

    go()
    return found


def full_grid(rng):
    g = [0] * 81

    def fill(i):
        if i == 81:
            return True
        vals = list(range(1, 10))
        rng.shuffle(vals)
        for v in vals:
            if all(g[p] != v for p in PEERS[i]):
                g[i] = v
                if fill(i + 1):
                    return True
        g[i] = 0
        return False

    fill(0)
    return g


# ── Logical solving (grading and hints) ───────────────────────

def candidates(g):
    return [set() if g[i] else {v for v in range(1, 10)} - {g[p] for p in PEERS[i]} for i in range(81)]


def _place(g, cand, i, v):
    g[i] = v
    cand[i] = set()
    for p in PEERS[i]:
        cand[p].discard(v)


def find_single(g, cand):
    """The next single: (cell, digit, kind, unit index or None)."""
    for i in range(81):
        if not g[i] and len(cand[i]) == 1:
            return i, next(iter(cand[i])), "naked", None
    for k, u in enumerate(UNITS):
        for v in range(1, 10):
            spots = [i for i in u if v in cand[i]]
            if len(spots) == 1 and not any(g[i] == v for i in u):
                return spots[0], v, "hidden", k
    return None


def find_elimination(cand, level):
    """One candidate-removing step of this level, as
    (name, removals {cell: {digits}}, words). Level 2: pointing, claiming,
    pairs. Level 3: triples and X-Wing."""
    from itertools import combinations
    if level == 2:
        for b, box in enumerate(BOXES):                  # pointing: a box's digit sits in one row/col
            for v in range(1, 10):
                spots = [i for i in box if v in cand[i]]
                if len(spots) < 2:
                    continue
                for line, lines, kind in ((spots[0] // 9, ROWS, "row"), (spots[0] % 9, COLS, "column")):
                    if all((i // 9 if kind == "row" else i % 9) == line for i in spots):
                        rm = {i: {v} for i in lines[line] if i not in box and v in cand[i]}
                        if rm:
                            return ("Pointing", rm, f"In the {BOX_NAMES[b]} box the {v} can only go in {kind} {line + 1}, "
                                    f"so no other square in {kind} {line + 1} can be {v}.")
        for k, line in enumerate(ROWS + COLS):           # claiming: a line's digit sits in one box
            for v in range(1, 10):
                spots = [i for i in line if v in cand[i]]
                if len(spots) < 2:
                    continue
                b = box_of(spots[0])
                if all(box_of(i) == b for i in spots):
                    rm = {i: {v} for i in BOXES[b] if i not in line and v in cand[i]}
                    if rm:
                        return ("Claiming", rm, f"In {unit_name(k)} the {v} can only go inside the {BOX_NAMES[b]} box, "
                                f"so the other squares of that box can't be {v}.")
    sizes = (2,) if level == 2 else (3,)
    for n in sizes:
        for k, u in enumerate(UNITS):                    # naked pair / triple
            open_ = [i for i in u if cand[i] and len(cand[i]) <= n]
            for group in combinations(open_, n):
                digits = set().union(*(cand[i] for i in group))
                if len(digits) == n:
                    rm = {i: cand[i] & digits for i in u if i not in group and cand[i] & digits}
                    if rm:
                        ds = " and ".join(map(str, sorted(digits)))
                        return (f"Naked {'pair' if n == 2 else 'triple'}", rm,
                                f"In {unit_name(k)}, {n} squares can only hold {ds}, so those numbers can't go anywhere else in {unit_name(k)}.")
        for k, u in enumerate(UNITS):                    # hidden pair / triple
            for digits in combinations(range(1, 10), n):
                spots = {i for i in u for v in digits if v in cand[i]}
                if len(spots) == n and all(any(v in cand[i] for i in u) for v in digits):
                    rm = {i: cand[i] - set(digits) for i in spots if cand[i] - set(digits)}
                    if rm:
                        ds = " and ".join(map(str, digits))
                        return (f"Hidden {'pair' if n == 2 else 'triple'}", rm,
                                f"In {unit_name(k)}, {ds} fit in only {n} squares, so those squares can't hold anything else.")
    if level == 3:
        for lines, cross, kind, other in ((ROWS, COLS, "row", "column"), (COLS, ROWS, "column", "row")):
            for v in range(1, 10):                       # X-Wing
                places = {}
                for k, line in enumerate(lines):
                    spots = tuple((i % 9 if kind == "row" else i // 9) for i in line if v in cand[i])
                    if len(spots) == 2:
                        places.setdefault(spots, []).append(k)
                for spots, ks in places.items():
                    if len(ks) == 2:
                        rm = {i: {v} for s in spots for i in cross[s] if v in cand[i]
                              and (i // 9 if kind == "row" else i % 9) not in ks}
                        if rm:
                            return ("X-Wing", rm, f"In {kind}s {ks[0] + 1} and {ks[1] + 1} the {v} can only sit in "
                                    f"{other}s {spots[0] + 1} and {spots[1] + 1}, so those {other}s can't have {v} anywhere else.")
    if level == 4:
        for lines, cross, kind, other in ((ROWS, COLS, "row", "column"), (COLS, ROWS, "column", "row")):
            for v in range(1, 10):                       # Swordfish
                places = []
                for k, line in enumerate(lines):
                    spots = {(i % 9 if kind == "row" else i // 9) for i in line if v in cand[i]}
                    if 2 <= len(spots) <= 3:
                        places.append((k, spots))
                for trio in combinations(places, 3):
                    spots = set().union(*(p[1] for p in trio))
                    ks = [p[0] for p in trio]
                    if len(spots) == 3:
                        rm = {i: {v} for s in spots for i in cross[s] if v in cand[i]
                              and (i // 9 if kind == "row" else i % 9) not in ks}
                        if rm:
                            ls = ", ".join(str(k + 1) for k in ks)
                            cs = ", ".join(str(x + 1) for x in sorted(spots))
                            return ("Swordfish", rm, f"In {kind}s {ls} the {v} can only sit in {other}s {cs}, "
                                    f"so those {other}s can't have {v} anywhere else.")
        for p in range(81):                              # XY-Wing
            if len(cand[p]) != 2:
                continue
            x, y = sorted(cand[p])
            wings = [q for q in PEERS[p] if len(cand[q]) == 2 and len(cand[q] & cand[p]) == 1]
            for a, b in combinations(wings, 2):
                z = (cand[a] - cand[p])
                if len(z) != 1 or z != (cand[b] - cand[p]) or cand[a] == cand[b]:
                    continue
                z = next(iter(z))
                rm = {i: {z} for i in set(PEERS[a]) & set(PEERS[b]) if i != p and z in cand[i]}
                if rm:
                    return ("XY-Wing", rm, f"{where(p)} is {x} or {y}. Either way, one of {where(a)} and {where(b)} "
                            f"must be {z}, so any square that sees both of them can't be {z}.")
    return None


def grade(grid):
    """Hardest technique level needed (1-4), or 9 when these techniques get stuck."""
    g = list(grid)
    cand = candidates(g)
    hardest = 1
    while 0 in g:
        s = find_single(g, cand)
        if s:
            _place(g, cand, s[0], s[1])
            continue
        for level in (2, 3, 4):
            e = find_elimination(cand, level)
            if e:
                for i, ds in e[1].items():
                    cand[i] -= ds
                hardest = max(hardest, level)
                break
        else:
            return 9
    return hardest


def generate(level, seed=None):
    """One puzzle of this level: {"givens", "solution", "grade"}."""
    lo, hi, allow, need = SPEC[level]
    rng = random.Random(seed)
    for _ in range(1500):
        sol = full_grid(rng)
        g = list(sol)
        order = list(range(41))                          # symmetric pairs (i, 80 - i)
        rng.shuffle(order)
        target = rng.randint(lo, hi) if need == 1 else lo
        clues = 81
        for i in order:
            if clues <= target:
                break
            pair = {i, 80 - i}
            if clues - len(pair) < lo:
                continue
            keep = {j: g[j] for j in pair}
            for j in pair:
                g[j] = 0
            if count_solutions(g) != 1 or (need == 1 and grade(g) > allow):
                for j, v in keep.items():
                    g[j] = v
            else:
                clues -= len(pair)
        gr = grade(g)
        if lo <= clues <= hi and need <= gr <= allow:
            return {"givens": "".join(map(str, g)), "solution": "".join(map(str, sol)), "grade": gr}
    raise RuntimeError(f"Couldn't make a {level} sudoku")


# ── Hints ─────────────────────────────────────────────────────

def hint(givens, solution, grid):
    """The next step from the player's grid, explained.
    Returns {cell, digit, text, focus, wrong?}."""
    g = [int(c) for c in grid]
    for i in range(81):                                  # a wrong number first
        if g[i] and g[i] != int(solution[i]):
            return {"cell": i, "digit": int(solution[i]), "wrong": True, "focus": [i],
                    "text": f"The {g[i]} at {where(i)} isn't right. Clear it and look again: it needs a different number."}
    cand = candidates(g)
    steps = []
    for _ in range(40):
        s = find_single(g, cand)
        if s:
            i, v, kind, k = s
            if kind == "naked":
                text = (f"Look at {where(i)}. Its row, column and box already use every number except {v}, "
                        f"so it must be {v}.")
                focus = [i] + [p for p in PEERS[i] if g[p]]
            else:
                text = f"In {unit_name(k)}, the {v} can only go in one square: {where(i)}. Every other open square there already sees a {v}."
                focus = [j for j in UNITS[k]]
            if steps:
                text = " ".join(steps) + " Then: " + text[0].lower() + text[1:]
            return {"cell": i, "digit": v, "text": text, "focus": focus}
        for level in (2, 3, 4):
            e = find_elimination(cand, level)
            if e:
                for c, ds in e[1].items():
                    cand[c] -= ds
                if len(steps) < 2:
                    steps.append(f"{e[0]}: {e[2]}")
                break
        else:
            break
    i = next(j for j in range(81) if not g[j])           # beyond these tricks: give the number
    return {"cell": i, "digit": int(solution[i]), "focus": [i],
            "text": f"This one needs a trick beyond the ones in our lessons, so here is a number to get you going: {where(i)} is {solution[i]}."}


# ── Player API ────────────────────────────────────────────────

def _key(p):
    return [(p.id * 7 + k * 13) % 10 for k in range(81)]


def _scramble(p):
    """The solution, lightly encoded so it isn't sitting in plain view."""
    return b64encode(bytes((int(ch) + k) % 10 + 48 for ch, k in zip(p.solution, _key(p)))).decode()


def _filled(p, prog):
    """Squares the player has filled (givens not counted)."""
    return sum(1 for g, c in zip(p.givens, prog.grid) if g == "0" and c != "0") if prog and prog.grid else 0


def _card(p, prog):
    return {"id": p.id, "number": p.number, "level": p.level, "givens": p.givens,
            "filled": _filled(p, prog), "open": p.givens.count("0"), "solved": bool(prog and prog.solved),
            "started": bool(prog and prog.grid)}


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def levels(request):
    live = list(Sudoku.objects.filter(status="live").order_by("level", "number", "id"))
    progs = {g.puzzle_id: g for g in SudokuProgress.objects.filter(user=request.user, puzzle__in=live)}
    out = {k: [] for k in LEVELS}
    for p in live:
        if p.level in out:
            out[p.level].append(_card(p, progs.get(p.id)))
    return Response({"levels": out, "solve_xp": SOLVE_XP, "hint_xp": HINT_XP, "premium": premium(request.user),
                     "free_levels": FREE_LEVELS, "solved": sum(1 for g in progs.values() if g.solved), "xp": engine.profile_for(request.user).xp})


def _get(pk):
    return Sudoku.objects.filter(status="live", pk=pk).first()


def _grid(raw, p):
    s = str(raw or "")
    if len(s) != 81 or not s.isdigit():
        return None
    return "".join(p.givens[i] if p.givens[i] != "0" else s[i] for i in range(81))


def _notes(raw):
    out = {}
    if isinstance(raw, dict):
        for k, v in list(raw.items())[:81]:
            if str(k).isdigit() and 0 <= int(k) < 81:
                ds = "".join(sorted({c for c in str(v) if c in "123456789"}))
                if ds:
                    out[str(int(k))] = ds
    return out


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def puzzle(request, pk):
    p = _get(pk)
    if not p:
        return Response({"error": "That sudoku isn't available."}, status=404)
    if p.level not in FREE_LEVELS and not premium(request.user):
        return paywall(f"{p.level.title()} sudoku is part of the full package.")
    prog = SudokuProgress.objects.filter(user=request.user, puzzle=p).first()
    same = list(Sudoku.objects.filter(status="live", level=p.level).order_by("number", "id").values_list("id", flat=True))
    at = same.index(p.id) if p.id in same else -1
    nxt = same[at + 1] if 0 <= at < len(same) - 1 else None
    return Response({"id": p.id, "level": p.level, "number": p.number, "givens": p.givens, "key": _scramble(p),
                     "grid": prog.grid if prog and prog.grid else p.givens, "notes": prog.notes if prog else {},
                     "mistakes": prog.mistakes if prog else 0, "hints": prog.hints if prog else 0,
                     "seconds": prog.seconds if prog else 0, "solved": bool(prog and prog.solved), "setter": p.setter,
                     "next": nxt, "solve_xp": SOLVE_XP[p.level], "hint_xp": HINT_XP, "max_hints": MAX_HINTS,
                     "max_mistakes": MAX_MISTAKES, "revive_xp": REVIVE_XP, "revived": bool(prog and prog.revived),
                     "premium": premium(request.user), "xp": engine.profile_for(request.user).xp})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def save(request, pk):
    """Store the player's grid and notes. A correct full grid pays XP once."""
    p = _get(pk)
    if not p:
        return Response({"error": "That sudoku isn't available."}, status=404)
    grid = _grid(request.data.get("grid"), p)
    if grid is None:
        return Response({"error": "That grid doesn't look right."}, status=400)
    with transaction.atomic():
        prog, _ = SudokuProgress.objects.select_for_update().get_or_create(user=request.user, puzzle=p)
        prog.grid = grid
        prog.notes = _notes(request.data.get("notes"))
        try:
            prog.mistakes = max(prog.mistakes, min(999, int(request.data.get("mistakes") or 0)))
            prog.seconds = max(prog.seconds, min(86400, int(request.data.get("seconds") or 0)))
        except (TypeError, ValueError):
            pass
        xp = 0
        if prog.mistakes >= MAX_MISTAKES:                # game over: nothing counts until a restart or second chance
            prog.save()
            return Response({"solved": False, "xp": 0, "game_over": True})
        if grid == p.solution and not prog.solved:
            prog.solved, prog.solved_at = True, timezone.now()
            xp = engine.award_xp(request.user, SOLVE_XP[p.level], "sudoku", f"sudoku:{request.user.pk}:{p.pk}")
            prog.xp = xp
        prog.save()
    return Response({"solved": prog.solved, "xp": xp})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def hint_view(request, pk):
    """The next logical step from the player's grid, for HINT_XP. A wrong
    number in the grid is pointed out for free."""
    p = _get(pk)
    if not p:
        return Response({"error": "That sudoku isn't available."}, status=404)
    grid = _grid(request.data.get("grid"), p)
    if grid is None:
        return Response({"error": "That grid doesn't look right."}, status=400)
    if "0" not in grid and grid == p.solution:
        return Response({"error": "This one is already solved."}, status=400)
    h = hint(p.givens, p.solution, grid)
    if not h.get("wrong"):
        if not premium(request.user):                    # free: one hint a day, no XP cost
            from django.core.cache import cache
            key = f"sudoku-hint:{request.user.pk}:{engine.local_today()}"
            if (cache.get(key) or 0) >= FREE_HINTS_PER_DAY:
                return paywall("That was today's free hint. The full package gives you hints in every puzzle.")
            cache.set(key, (cache.get(key) or 0) + 1, 60 * 60 * 26)
            prog, _ = SudokuProgress.objects.get_or_create(user=request.user, puzzle=p)
            SudokuProgress.objects.filter(pk=prog.pk).update(hints=F("hints") + 1)
        else:
            prog = SudokuProgress.objects.filter(user=request.user, puzzle=p).first()
            if prog and prog.hints >= MAX_HINTS:
                return Response({"error": f"You've used all {MAX_HINTS} hints for this puzzle. You can do the rest!"}, status=400)
            engine.profile_for(request.user)
            with transaction.atomic():
                paid = TriviaProfile.objects.filter(user=request.user, xp__gte=HINT_XP).update(xp=F("xp") - HINT_XP)
                if not paid:
                    return Response({"error": f"A hint costs {HINT_XP} XP. Solve puzzles and play games to earn XP."}, status=402)
                prog, _ = SudokuProgress.objects.select_for_update().get_or_create(user=request.user, puzzle=p)
                prog.hints += 1
                prog.save(update_fields=["hints"])
        h["hints_used"] = SudokuProgress.objects.get(user=request.user, puzzle=p).hints
    h["xp"] = engine.profile_for(request.user).xp
    return Response(h)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def restart(request, pk):
    """Start the puzzle again from the givens (after game over, or any time).
    Hints already used stay used."""
    p = _get(pk)
    if not p:
        return Response({"error": "That sudoku isn't available."}, status=404)
    SudokuProgress.objects.filter(user=request.user, puzzle=p, solved=False).update(grid="", notes={}, mistakes=0, seconds=0, revived=False)
    return Response({"grid": p.givens})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def revive(request, pk):
    """Second chance after the 3rd mistake: keep the grid, one more mistake
    allowed, for REVIVE_XP. Once per attempt."""
    p = _get(pk)
    prog = SudokuProgress.objects.filter(user=request.user, puzzle=p).first() if p else None
    if not prog or prog.mistakes < MAX_MISTAKES:
        return Response({"error": "Nothing to continue."}, status=400)
    if prog.revived:
        return Response({"error": "You've had your second chance on this one. Start again!"}, status=400)
    engine.profile_for(request.user)
    with transaction.atomic():
        paid = TriviaProfile.objects.filter(user=request.user, xp__gte=REVIVE_XP).update(xp=F("xp") - REVIVE_XP)
        if not paid:
            return Response({"error": f"A second chance costs {REVIVE_XP} XP."}, status=402)
        SudokuProgress.objects.filter(pk=prog.pk).update(mistakes=MAX_MISTAKES - 1, revived=True)
    return Response({"mistakes": MAX_MISTAKES - 1, "xp": engine.profile_for(request.user).xp})


# ── Admin API ─────────────────────────────────────────────────

def suggest_level(clues, gr):
    if gr >= 3:
        return "expert"
    if gr == 2:
        return "hard"
    return "easy" if clues >= 34 else "medium"


def check(givens):
    """What the admin needs to know about a grid they typed:
    {ok, solutions (0, 1 or 2 = more than one), clues, grade, suggested, solution, problem}."""
    s = re.sub(r"[^0-9]", "", str(givens or "").replace(".", "0"))
    if len(s) != 81:
        return {"ok": False, "problem": "A sudoku needs all 81 squares (use 0 or leave blank for empty ones)."}
    g = [int(c) for c in s]
    clues = sum(1 for v in g if v)
    for u in UNITS:
        seen = [g[i] for i in u if g[i]]
        if len(seen) != len(set(seen)):
            dup = next(v for v in seen if seen.count(v) > 1)
            return {"ok": False, "givens": s, "clues": clues, "solutions": 0,
                    "problem": f"There are two {dup}s in {unit_name(UNITS.index(u))}."}
    sol = []
    n = count_solutions(g, 2, sol)
    if n == 0:
        return {"ok": False, "givens": s, "clues": clues, "solutions": 0, "problem": "This grid has no solution: some number can't fit anywhere."}
    if n > 1:
        return {"ok": False, "givens": s, "clues": clues, "solutions": 2,
                "problem": "This grid has more than one solution. Add more numbers until only one answer fits."}
    gr = grade(g)
    return {"ok": True, "givens": s, "clues": clues, "solutions": 1, "grade": gr, "suggested": suggest_level(clues, gr),
            "solution": "".join(map(str, sol)),
            "note": "This one needs tricks beyond our hints (X-Wing, Swordfish, XY-Wing), so a hint will just give a number." if gr == 9 else ""}


def _admin_json(p, solvers=None):
    return {"id": p.id, "level": p.level, "number": p.number, "givens": p.givens, "grade": p.grade, "status": p.status,
            "source": p.source, "setter": p.setter, "clues": 81 - p.givens.count("0"),
            "solvers": solvers if solvers is not None else SudokuProgress.objects.filter(puzzle=p, solved=True).count()}


def _next_number(level):
    return (Sudoku.objects.filter(level=level).order_by("-number").values_list("number", flat=True).first() or 0) + 1


def _counts():
    return {k: {"live": Sudoku.objects.filter(level=k, status="live").count(), "draft": Sudoku.objects.filter(level=k).exclude(status="live").count()}
            for k in LEVELS}


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def admin_view(request):
    """GET ?level=&status=&source=: the puzzles. POST {givens, level, status, setter}: add your own."""
    if request.method == "POST":
        c = check(request.data.get("givens"))
        if not c["ok"]:
            return Response({"error": c["problem"]}, status=400)
        level = request.data.get("level") or c["suggested"]
        if level not in LEVELS:
            return Response({"error": "Pick a level."}, status=400)
        if Sudoku.objects.filter(givens=c["givens"]).exists():
            return Response({"error": "That exact puzzle is already in the bank."}, status=400)
        p = Sudoku.objects.create(level=level, number=_next_number(level), givens=c["givens"], solution=c["solution"], grade=c["grade"],
                                  status="live" if request.data.get("status") == "live" else "draft", source="admin",
                                  setter=str(request.data.get("setter") or "")[:60])
        return Response(_admin_json(p, 0), status=201)
    qs = Sudoku.objects.all()
    for k in ("level", "status", "source"):
        v = request.query_params.get(k)
        if v:
            qs = qs.filter(**{k: v})
    from django.db.models import Count, Q
    qs = qs.annotate(n_solved=Count("progress", filter=Q(progress__solved=True))).order_by("level", "number", "id")
    items = [_admin_json(p, p.n_solved) for p in qs]
    return Response({"items": items, "counts": _counts(), "solve_xp": SOLVE_XP, "hint_xp": HINT_XP})


@api_view(["POST"])
@permission_classes([IsAdminUser])
def admin_check(request):
    return Response(check(request.data.get("givens")))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def admin_generate(request):
    """{level, count, status}: make up to 10 new puzzles of that level."""
    level = request.data.get("level")
    if level not in LEVELS:
        return Response({"error": "Pick a level."}, status=400)
    try:
        count = max(1, min(10, int(request.data.get("count") or 5)))
    except (TypeError, ValueError):
        count = 5
    top = _next_number(level)
    status = "draft" if request.data.get("status") == "draft" else "live"
    made = [Sudoku(level=level, number=top + k, source="generated", status=status, **generate(level)) for k in range(count)]
    Sudoku.objects.bulk_create(made)
    return Response({"made": count, "counts": _counts()})


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAdminUser])
def admin_detail(request, pk):
    p = Sudoku.objects.filter(pk=pk).first()
    if not p:
        return Response({"error": "Not found."}, status=404)
    if request.method == "DELETE":
        p.delete()
        return Response(status=204)
    d = request.data
    if "givens" in d and str(d["givens"]) != p.givens:
        c = check(d["givens"])
        if not c["ok"]:
            return Response({"error": c["problem"]}, status=400)
        if Sudoku.objects.filter(givens=c["givens"]).exclude(pk=p.pk).exists():
            return Response({"error": "That exact puzzle is already in the bank."}, status=400)
        p.givens, p.solution, p.grade = c["givens"], c["solution"], c["grade"]
        SudokuProgress.objects.filter(puzzle=p, solved=False).update(grid="", notes={})     # old grids no longer fit
    if d.get("level") in LEVELS and d["level"] != p.level:
        p.level, p.number = d["level"], _next_number(d["level"])
    if "number" in d and str(d["number"]).isdigit():
        p.number = max(1, int(d["number"]))
    if d.get("status") in ("live", "draft"):
        p.status = d["status"]
    if "setter" in d:
        p.setter = str(d["setter"] or "")[:60]
    p.save()
    return Response(_admin_json(p))
