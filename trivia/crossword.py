"""Crosswords: the admin writes every answer and clue; this module only fits
the words into a grid (the admin shuffles until they like the layout), serves
puzzles, keeps each player's progress and pays XP once per solved puzzle.

A puzzle's words are stored with their place in the grid:
  {"a": "NAIROBI", "c": "Capital city on the Nairobi River", "e": "7",
   "r": 0, "col": 3, "d": "a"}            d: "a" across, "d" down; e: enumeration
Players never receive the answers: each word comes with a short hash so the app
can tell the moment a word is right, and the server checks again before XP.
"""
from __future__ import annotations

import hashlib
import random
import re

from django.db import transaction
from django.db.models import F
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from . import engine
from .models import Crossword, CrosswordProgress, TriviaProfile

PACKS = ("easy", "medium", "hard")
SOLVE_XP = {"easy": 20, "medium": 35, "hard": 50}
REVEAL_XP = 3
MAX_W, MAX_H = 12, 14                   # what fits a phone screen comfortably


class LayoutError(ValueError):
    pass


# ── Words and grids ──────────────────────────────────────────

def norm(answer: str) -> tuple[str, str]:
    """'Mount Kenya' -> ('MOUNTKENYA', '5,5'). Letters only; the enumeration keeps word breaks."""
    parts = [re.sub(r"[^A-Za-z]", "", p) for p in re.split(r"[\s\-]+", str(answer or ""))]
    parts = [p for p in parts if p]
    return "".join(parts).upper(), ",".join(str(len(p)) for p in parts)


def cells_of(w):
    dr, dc = (0, 1) if w["d"] == "a" else (1, 0)
    return [(w["r"] + dr * i, w["col"] + dc * i) for i in range(len(w["a"]))]


def check_layout(words):
    """Letters must agree where words cross, and no two words may share a start and direction."""
    grid = {}
    starts = set()
    for w in words:
        if (w["r"], w["col"], w["d"]) in starts:
            raise LayoutError(f"Two words start in the same square: {w['a']}.")
        starts.add((w["r"], w["col"], w["d"]))
        for (r, c), ch in zip(cells_of(w), w["a"]):
            if r < 0 or c < 0:
                raise LayoutError("A word sticks out of the grid.")
            if grid.get((r, c), ch) != ch:
                raise LayoutError(f"{w['a']} clashes with another word.")
            grid[(r, c)] = ch
    return grid


def _fits(grid, word, r, c, d):
    """Crossings at a placement, or -1 if it breaks the rules (touching side by side, clashes)."""
    dr, dc = (0, 1) if d == "a" else (1, 0)
    pr, pc = dc, dr                                     # perpendicular step
    if grid.get((r - dr, c - dc)) or grid.get((r + dr * len(word), c + dc * len(word))):
        return -1                                       # would run straight into another word
    crosses = 0
    prev = False
    for i, ch in enumerate(word):
        y, x = r + dr * i, c + dc * i
        have = grid.get((y, x))
        if have and prev:
            return -1                                   # two filled squares in a row: lying along a word
        prev = bool(have)
        if have:
            if have != ch:
                return -1
            crosses += 1
        elif grid.get((y + pr, x + pc)) or grid.get((y - pr, x - pc)):
            return -1                                   # a new letter may not touch a word alongside
    return crosses


def _bounds(grid):
    rs = [r for r, _ in grid]
    cs = [c for _, c in grid]
    return min(rs), max(rs), min(cs), max(cs)


def _attempt(entries, rng, max_w, max_h):
    order = sorted(entries, key=lambda e: -len(e[0]) + rng.random() * 3)
    grid, placed, left = {}, [], []
    first = order[0]
    d0 = "a" if len(first[0]) <= max_w else "d"
    for i, ch in enumerate(first[0]):
        grid[(0, i) if d0 == "a" else (i, 0)] = ch
    placed.append({"a": first[0], "i": first[1], "r": 0, "col": 0, "d": d0})
    queue = order[1:]
    for _round in range(3):
        nxt = []
        for word, idx in queue:
            best, opts = float("-inf"), []
            for (y, x), ch in list(grid.items()):
                for k, wc in enumerate(word):
                    if wc != ch:
                        continue
                    for d in ("a", "d"):
                        r, c = (y, x - k) if d == "a" else (y - k, x)
                        n = _fits(grid, word, r, c, d)
                        if n <= 0:
                            continue
                        test = dict(grid)
                        dr, dc = (0, 1) if d == "a" else (1, 0)
                        for j, ch2 in enumerate(word):
                            test[(r + dr * j, c + dc * j)] = ch2
                        r0, r1, c0, c1 = _bounds(test)
                        h, w = r1 - r0 + 1, c1 - c0 + 1
                        if w > max_w or h > max_h:
                            continue
                        score = n * 12 - (h * w) / 6 - abs(h - w * 1.15)
                        if score > best + 1e-9:
                            best, opts = score, [(r, c, d)]
                        elif abs(score - best) < 1e-9:
                            opts.append((r, c, d))
            if not opts:
                nxt.append((word, idx))
                continue
            r, c, d = rng.choice(opts)
            dr, dc = (0, 1) if d == "a" else (1, 0)
            for j, ch in enumerate(word):
                grid[(r + dr * j, c + dc * j)] = ch
            placed.append({"a": word, "i": idx, "r": r, "col": c, "d": d})
        queue = nxt
    left = [idx for _, idx in queue]
    return grid, placed, left


def arrange(words, seed=None, max_w=MAX_W, max_h=MAX_H, tries=500):
    """Fit [{"a", "c"}] into a compact grid. Tries many orders, keeps the best:
    most words placed, then most crossings, then the smallest grid.
    -> {"width", "height", "words": [...placed, with r/col/d], "left": [answers that didn't fit]}"""
    entries = []
    for i, w in enumerate(words):
        a, e = norm(w.get("a"))
        if len(a) < 2:
            continue
        entries.append((a, i))
    if len(entries) < 2:
        raise LayoutError("Add at least 2 answers of 2 or more letters.")
    if any(len(a) > max(max_w, max_h) for a, _ in entries):
        raise LayoutError(f"Answers can be at most {max(max_w, max_h)} letters.")
    if len({a for a, _ in entries}) != len(entries):
        raise LayoutError("The same answer appears twice.")
    rng = random.Random(seed)
    best = None
    for _ in range(tries):
        grid, placed, left = _attempt(entries, rng, max_w, max_h)
        r0, r1, c0, c1 = _bounds(grid)
        crosses = sum(len(cells_of(p)) for p in placed) - len(grid)
        key = (len(placed), crosses, -((r1 - r0 + 1) * (c1 - c0 + 1)))
        if best is None or key > best[0]:
            best = (key, grid, placed, left)
    _, grid, placed, left = best
    r0, _, c0, _ = _bounds(grid)
    out = []
    for p in placed:
        src = words[p["i"]]
        a, e = norm(src.get("a"))
        out.append({"a": a, "e": e, "c": str(src.get("c") or "").strip(), "r": p["r"] - r0, "col": p["col"] - c0, "d": p["d"]})
    out.sort(key=lambda w: (w["r"], w["col"], w["d"]))
    r0, r1, c0, c1 = _bounds(check_layout(out))
    return {"width": c1 + 1, "height": r1 + 1, "words": out, "left": [str(words[i].get("a")) for i in left]}


def numbered(words):
    """Words in clue order with their printed number (reading order of start squares)."""
    starts = sorted({(w["r"], w["col"]) for w in words})
    num = {s: i + 1 for i, s in enumerate(starts)}
    return [{**w, "n": num[(w["r"], w["col"])]} for w in words]


def word_hash(pid, i, answer):
    return hashlib.sha256(f"{pid}:{i}:{answer}".encode()).hexdigest()[:16]


def clean_puzzle(d):
    """Check an admin's puzzle. -> fields for the model. Raises LayoutError."""
    title = str(d.get("title") or "").strip()[:80]
    if not title:
        raise LayoutError("Give the puzzle a title.")
    pack = d.get("pack") if d.get("pack") in PACKS else "easy"
    words = []
    for w in d.get("words") or []:
        a, e = norm(w.get("a"))
        c = str(w.get("c") or "").strip()[:200]
        if not a:
            continue
        if not c:
            raise LayoutError(f"{a} has no clue.")
        try:
            r, col = int(w["r"]), int(w["col"])
        except (KeyError, TypeError, ValueError):
            raise LayoutError("Arrange the grid before saving.")
        words.append({"a": a, "e": e or str(len(a)), "c": c, "r": r, "col": col, "d": "d" if w.get("d") == "d" else "a"})
    if len(words) < 2:
        raise LayoutError("A crossword needs at least 2 words.")
    grid = check_layout(words)
    _, r1, _, c1 = _bounds(grid)
    if min(r for r, _ in grid) != 0 or min(c for _, c in grid) != 0:
        raise LayoutError("Arrange the grid again: it should start at the top-left corner.")
    # every word must be joined to the rest
    seen, todo = set(), [0]
    while todo:
        i = todo.pop()
        if i in seen:
            continue
        seen.add(i)
        mine = set(cells_of(words[i]))
        todo += [j for j, w in enumerate(words) if j not in seen and mine & set(cells_of(w))]
    if len(seen) != len(words):
        raise LayoutError("Some words don't cross the others. Arrange again or remove them.")

    def grade(k):
        try:
            v = int(d.get(k))
            return v if 1 <= v <= 12 else None
        except (TypeError, ValueError):
            return None
    return {"title": title, "pack": pack, "theme": str(d.get("theme") or "").strip()[:60],
            "setter": str(d.get("setter") or "").strip()[:60], "words": words, "width": c1 + 1, "height": r1 + 1,
            "min_grade": grade("min_grade"), "max_grade": grade("max_grade"),
            "status": "live" if d.get("status") == "live" else "draft"}


def _mask(p):
    grid = {}
    for w in p.words:
        for cell in cells_of(w):
            grid[cell] = 1
    return "".join("".join("1" if (r, c) in grid else "0" for c in range(p.width)) for r in range(p.height))


def _correct(p, letters):
    """Indices of words the player has right. letters: {"r,c": "A"}."""
    out = []
    for i, w in enumerate(p.words):
        if all((letters.get(f"{r},{c}") or "").upper() == ch for (r, c), ch in zip(cells_of(w), w["a"])):
            out.append(i)
    return out


# ── Player API ───────────────────────────────────────────────

def _card(p, prog):
    return {"id": p.id, "number": p.number, "title": p.title, "theme": p.theme, "pack": p.pack,
            "width": p.width, "height": p.height, "mask": _mask(p), "words": len(p.words),
            "done_words": len(prog.correct) if prog else 0, "solved": bool(prog and prog.solved)}


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def packs(request):
    live = list(Crossword.objects.filter(status="live").order_by("pack", "number", "id"))
    progs = {g.puzzle_id: g for g in CrosswordProgress.objects.filter(user=request.user, puzzle__in=live)}
    out = {k: [] for k in PACKS}
    for p in live:
        out[p.pack].append(_card(p, progs.get(p.id)))
    from .board import premium
    return Response({"packs": out, "solve_xp": SOLVE_XP, "reveal_xp": REVEAL_XP, "premium": premium(request.user),
                     "solved": sum(1 for g in progs.values() if g.solved), "xp": engine.profile_for(request.user).xp})


def _get(pk, user=None):
    qs = Crossword.objects.all() if user and user.is_staff else Crossword.objects.filter(status="live")
    return qs.filter(pk=pk).first()


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def puzzle(request, pk):
    p = _get(pk, request.user)
    if not p:
        return Response({"error": "That crossword isn't available."}, status=404)
    from .board import paywall, premium
    if p.pack != "easy" and not premium(request.user):
        return paywall(f"{p.pack.title()} crosswords are part of the full package.")
    prog = CrosswordProgress.objects.filter(user=request.user, puzzle=p).first()
    words = [{"n": w["n"], "d": w["d"], "r": w["r"], "col": w["col"], "len": len(w["a"]), "e": w["e"], "c": w["c"],
              "h": word_hash(p.id, i, w["a"])} for i, w in enumerate(numbered(p.words))]
    same = list(Crossword.objects.filter(status="live", pack=p.pack).order_by("number", "id").values_list("id", flat=True))
    nxt = same[same.index(p.id) + 1] if p.id in same and same.index(p.id) + 1 < len(same) else None
    return Response({"id": p.id, "title": p.title, "theme": p.theme, "setter": p.setter, "pack": p.pack, "number": p.number,
                     "width": p.width, "height": p.height, "words": words, "next": nxt,
                     "letters": prog.letters if prog else {}, "correct": prog.correct if prog else [],
                     "solved": bool(prog and prog.solved), "solve_xp": SOLVE_XP[p.pack], "reveal_xp": REVEAL_XP,
                     "xp": engine.profile_for(request.user).xp})


def _letters(raw, p):
    cells = set()
    for w in p.words:
        cells.update(cells_of(w))
    out = {}
    for k, v in (raw or {}).items() if isinstance(raw, dict) else []:
        try:
            r, c = (int(x) for x in str(k).split(","))
        except ValueError:
            continue
        ch = re.sub(r"[^A-Z]", "", str(v or "").upper())[:1]
        if (r, c) in cells and ch:
            out[f"{r},{c}"] = ch
    return out


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def save(request, pk):
    """Store the player's letters. Solving the whole grid pays XP once."""
    p = _get(pk, request.user)
    if not p:
        return Response({"error": "That crossword isn't available."}, status=404)
    letters = _letters(request.data.get("letters"), p)
    with transaction.atomic():
        prog, _ = CrosswordProgress.objects.select_for_update().get_or_create(user=request.user, puzzle=p)
        prog.letters = letters
        prog.correct = _correct(p, letters)
        xp = 0
        if len(prog.correct) == len(p.words) and not prog.solved:
            from django.utils import timezone
            prog.solved, prog.solved_at = True, timezone.now()
            xp = engine.award_xp(request.user, SOLVE_XP[p.pack], "crossword", f"crossword:{request.user.pk}:{p.pk}")
            prog.xp = xp
        prog.save()
    return Response({"correct": prog.correct, "solved": prog.solved, "xp": xp})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def reveal(request, pk):
    """One letter, for REVEAL_XP. Body: {cell: "r,c"}."""
    p = _get(pk, request.user)
    if not p:
        return Response({"error": "That crossword isn't available."}, status=404)
    letter = None
    want = str(request.data.get("cell") or "")
    for w in p.words:
        for (r, c), ch in zip(cells_of(w), w["a"]):
            if f"{r},{c}" == want:
                letter = ch
    if not letter:
        return Response({"error": "Pick a square first."}, status=400)
    engine.profile_for(request.user)
    with transaction.atomic():
        paid = TriviaProfile.objects.filter(user=request.user, xp__gte=REVEAL_XP).update(xp=F("xp") - REVEAL_XP)
        if not paid:
            return Response({"error": f"You need {REVEAL_XP} XP to reveal a letter. Solve words and play games to earn XP."}, status=402)
        prog, _ = CrosswordProgress.objects.select_for_update().get_or_create(user=request.user, puzzle=p)
        prog.reveals += 1
        prog.save(update_fields=["reveals"])
    return Response({"cell": want, "letter": letter, "xp": engine.profile_for(request.user).xp})


# ── Admin API ────────────────────────────────────────────────

def admin_json(p):
    return {"id": p.id, "title": p.title, "pack": p.pack, "number": p.number, "theme": p.theme, "setter": p.setter,
            "min_grade": p.min_grade, "max_grade": p.max_grade, "status": p.status, "source": p.source,
            "width": p.width, "height": p.height, "words": numbered(p.words), "mask": _mask(p),
            "solvers": CrosswordProgress.objects.filter(puzzle=p, solved=True).count()}


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def admin_list(request):
    if request.method == "GET":
        qs = Crossword.objects.all().order_by("pack", "number", "id")
        if request.query_params.get("pack") in PACKS:
            qs = qs.filter(pack=request.query_params["pack"])
        return Response({"items": [admin_json(p) for p in qs], "packs": PACKS})
    try:
        f = clean_puzzle(request.data)
    except LayoutError as e:
        return Response({"error": str(e)}, status=400)
    last = Crossword.objects.filter(pack=f["pack"]).order_by("-number").values_list("number", flat=True).first() or 0
    p = Crossword.objects.create(number=int(request.data.get("number") or last + 1), source="admin", **f)
    return Response(admin_json(p), status=201)


@api_view(["PATCH", "DELETE"])
@permission_classes([IsAdminUser])
def admin_detail(request, pk):
    p = Crossword.objects.filter(pk=pk).first()
    if not p:
        return Response({"error": "Not found."}, status=404)
    if request.method == "DELETE":
        p.delete()
        return Response(status=204)
    try:
        f = clean_puzzle({**admin_json(p), **request.data})
    except LayoutError as e:
        return Response({"error": str(e)}, status=400)
    for k, v in f.items():
        setattr(p, k, v)
    if request.data.get("number"):
        p.number = int(request.data["number"])
    p.save()
    if "words" in request.data:        # answers may have changed: everyone's progress is re-checked
        for prog in CrosswordProgress.objects.filter(puzzle=p, solved=False):
            prog.correct = _correct(p, prog.letters)
            prog.save(update_fields=["correct"])
    return Response(admin_json(p))


@api_view(["POST"])
@permission_classes([IsAdminUser])
def admin_arrange(request):
    """Fit the admin's words into a grid. Body: {words: [{a, c}], seed}."""
    try:
        return Response(arrange(request.data.get("words") or [], seed=request.data.get("seed")))
    except LayoutError as e:
        return Response({"error": str(e)}, status=400)


@api_view(["POST"])
@permission_classes([IsAdminUser])
def admin_clue(request):
    """Only when the admin asks: three clue ideas for one answer. Nothing is saved."""
    from questions.generation import generate_json
    a, _ = norm(request.data.get("answer"))
    if not a:
        return Response({"error": "Type the answer first."}, status=400)
    grade = str(request.data.get("grade") or "").strip()
    theme = str(request.data.get("theme") or "").strip()[:60]
    try:
        raw = generate_json(
            f"Write 3 different crossword clues for the answer '{a}'"
            + (f" in a puzzle themed '{theme}'" if theme else "")
            + (f" for Grade {grade} students in Kenya" if grade else " for students in Kenya")
            + ". Short (under 12 words), fair, accurate, never containing the answer. Return {\"clues\": [\"...\", \"...\", \"...\"]}",
            "You are a careful crossword setter for a Kenyan school app. Return JSON only.", max_tokens=400, task="trivia_arcade")
    except Exception:
        return Response({"error": "Suggestions aren't available right now. Try again in a minute."}, status=503)
    clues = [str(c).strip()[:200] for c in (raw.get("clues") if isinstance(raw, dict) else []) or [] if str(c).strip()]
    return Response({"clues": [c for c in clues if a.lower() not in c.lower().replace(" ", "")][:3]})
