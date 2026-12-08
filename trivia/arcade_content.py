"""Arcade content the admin owns: what's in it, how it's checked, how it's
served without repeats, and AI drafts the admin reviews before they go live.

Seven games read their rounds from here (riddles, emoji-riddle, who-am-i,
closest-wins, fuse, higher-lower, grid-hunt). The rest build every round from rules, so
they never run out.
"""
from __future__ import annotations

import random
import re

from django.db import transaction
from django.db.models import Count, F, Q

from .models import ArcadeItem, ArcadeSeen

# game -> (label, fields help, rounds served per play, default kinds)
SCHEMAS = {
    "riddles": {
        "label": "Riddles", "rounds": 8, "kinds": ["classic", "kitendawili", "brain"],
        "help": ("A real riddle with one clear answer. classic = English riddles, kitendawili = Kiswahili "
                 "vitendawili (players tap 'Tega!' first), brain = logic and number tricks. Give 3 wrong options "
                 "that sound possible but can't also be right; with fewer, wrong options come from other riddles."),
        "fields": [{"k": "q", "label": "Riddle", "type": "long"}, {"k": "a", "label": "Answer", "type": "text"},
                   {"k": "w", "label": "Wrong options (3, one per line)", "type": "list", "n": 3},
                   {"k": "h", "label": "Hint (optional, costs half the points)", "type": "text"},
                   {"k": "x", "label": "Explanation shown after answering (optional)", "type": "long"}],
    },
    "emoji-riddle": {
        "label": "Emoji Riddle", "rounds": 12, "kinds": ["word", "movie", "job"],
        "help": "Emojis that spell an answer. Wrong options come from other items of the same kind.",
        "fields": [{"k": "e", "label": "Emojis", "type": "text"}, {"k": "a", "label": "Answer", "type": "text"}],
    },
    "who-am-i": {
        "label": "Who Am I?", "rounds": 8, "kinds": ["animal", "place", "person"],
        "help": "Four clues, vaguest first, giveaway last.",
        "fields": [{"k": "a", "label": "Answer", "type": "text"},
                   {"k": "c", "label": "Clues (4, vague to giveaway)", "type": "list", "n": 4}],
    },
    "closest-wins": {
        "label": "Closest Wins", "rounds": 8, "kinds": [],
        "help": "A number question. The slider runs from min to max.",
        "fields": [{"k": "q", "label": "Question", "type": "text"}, {"k": "a", "label": "Answer", "type": "number"},
                   {"k": "min", "label": "Slider min", "type": "number"}, {"k": "max", "label": "Slider max", "type": "number"}],
    },
    "fuse": {
        "label": "Fuse", "rounds": 24, "kinds": [],
        "help": "A quick true-or-false statement. Mixed in with sums the game makes itself.",
        "fields": [{"k": "s", "label": "Statement", "type": "text"}, {"k": "v", "label": "True?", "type": "bool"}],
    },
    "higher-lower": {
        "label": "Higher or Lower", "rounds": 4, "kinds": [],
        "help": "A topic with at least 6 things and their values, e.g. Top speed in km/h.",
        "fields": [{"k": "m", "label": "Measure", "type": "text"}, {"k": "u", "label": "Unit", "type": "text"},
                   {"k": "items", "label": "Things (name = value, one per line)", "type": "pairs"}],
    },
    "grid-hunt": {
        "label": "Grid Hunt", "rounds": 4, "kinds": [],
        "help": "A theme and at least 8 words of 3 to 9 letters.",
        "fields": [{"k": "theme", "label": "Theme", "type": "text"}, {"k": "words", "label": "Words", "type": "list"}],
    },
}
KEY_FIELD = {"riddles": "q", "emoji-riddle": "a", "who-am-i": "a", "closest-wins": "q", "fuse": "s", "higher-lower": "m",
             "grid-hunt": "theme"}                   # the field that makes an item unique
DISTRACTOR_GAMES = {"riddles", "emoji-riddle", "who-am-i"}      # options come from other items
EXTRA_FOR_OPTIONS = 60


class ContentError(ValueError):
    pass


def _num(v, name):
    try:
        f = float(v)
    except (TypeError, ValueError):
        raise ContentError(f"{name} must be a number.")
    return int(f) if f == int(f) else f


def clean(game: str, data: dict) -> dict:
    """Check and normalise one item's fields. Raises ContentError."""
    if game not in SCHEMAS:
        raise ContentError("Unknown game.")
    d = data or {}

    def txt(k, name):
        v = str(d.get(k) or "").strip()
        if not v:
            raise ContentError(f"{name} is required.")
        return v
    if game == "riddles":
        a = txt("a", "Answer")[:80]
        wrong = []
        for w in d.get("w") or []:
            w = str(w).strip()[:80]
            if w and w.lower() != a.lower() and w.lower() not in [x.lower() for x in wrong]:
                wrong.append(w)
        out = {"q": txt("q", "Riddle")[:300], "a": a, "w": wrong[:3]}
        for k, n in (("h", 120), ("x", 300)):
            v = str(d.get(k) or "").strip()[:n]
            if v:
                out[k] = v
        return out
    if game == "emoji-riddle":
        return {"e": txt("e", "Emojis")[:40], "a": txt("a", "Answer")[:60]}
    if game == "who-am-i":
        clues = [str(c).strip() for c in (d.get("c") or []) if str(c).strip()]
        if len(clues) != 4:
            raise ContentError("Who Am I? needs exactly 4 clues.")
        return {"a": txt("a", "Answer")[:60], "c": [c[:160] for c in clues]}
    if game == "closest-wins":
        a, lo, hi = _num(d.get("a"), "Answer"), _num(d.get("min"), "Min"), _num(d.get("max"), "Max")
        if not lo <= a <= hi or lo == hi:
            raise ContentError("The answer must sit between min and max.")
        return {"q": txt("q", "Question")[:200], "a": a, "min": lo, "max": hi}
    if game == "fuse":
        v = d.get("v")
        if isinstance(v, str):
            v = v.strip().lower() in ("true", "t", "yes", "1")
        return {"s": txt("s", "Statement")[:140], "v": bool(v)}
    if game == "higher-lower":
        items = []
        for p in d.get("items") or []:
            name, val = (p[0], p[1]) if isinstance(p, (list, tuple)) and len(p) == 2 else (None, None)
            if name and str(name).strip():
                items.append([str(name).strip()[:50], _num(val, f"Value for {name}")])
        if len(items) < 6:
            raise ContentError("Higher or Lower needs at least 6 things with values.")
        return {"m": txt("m", "Measure")[:60], "u": str(d.get("u") or "").strip()[:20], "items": items}
    if game == "grid-hunt":
        words = []
        for w in d.get("words") or []:
            w = re.sub(r"[^A-Z]", "", str(w).upper())
            if 3 <= len(w) <= 9 and w not in words:
                words.append(w)
        if len(words) < 8:
            raise ContentError("Grid Hunt needs at least 8 words of 3 to 9 letters.")
        return {"theme": txt("theme", "Theme")[:40], "words": words}
    raise ContentError("Unknown game.")


def item_json(it: ArcadeItem) -> dict:
    return {"id": it.id, "game": it.game, "kind": it.kind, "data": it.data, "min_grade": it.min_grade,
            "max_grade": it.max_grade, "status": it.status, "source": it.source, "served": it.times_served,
            "created_at": it.created_at.isoformat() if it.created_at else None}


def _for_grade(qs, grade):
    if grade:
        qs = qs.exclude(min_grade__gt=grade).exclude(max_grade__lt=grade)
    return qs


def serve(user, game: str, grade=None) -> list:
    """Rounds for one play, unseen first. When a player has seen everything
    for this game, their history for it is wiped and the cycle starts again.
    Items come back as {id, k, ...fields}; the first `rounds` are the rounds,
    any after them are only there to make wrong options."""
    if game not in SCHEMAS:
        return []
    n = SCHEMAS[game]["rounds"]
    live = _for_grade(ArcadeItem.objects.filter(game=game, status=ArcadeItem.LIVE), grade)
    ids = list(live.values_list("id", flat=True))
    if not ids:
        return []
    seen = set(ArcadeSeen.objects.filter(user=user, game=game, item_id__in=ids).values_list("item_id", flat=True))
    fresh = [i for i in ids if i not in seen]
    random.shuffle(fresh)
    picked = fresh[:n]
    with transaction.atomic():
        if len(picked) < n:                                   # pool used up: start the cycle again
            ArcadeSeen.objects.filter(user=user, game=game).delete()
            rest = [i for i in ids if i not in picked]
            random.shuffle(rest)
            picked += rest[: n - len(picked)]
        ArcadeSeen.objects.bulk_create([ArcadeSeen(user=user, item_id=i, game=game) for i in picked],
                                       ignore_conflicts=True)
        ArcadeItem.objects.filter(id__in=picked).update(times_served=F("times_served") + 1)
    extra = []
    if game in DISTRACTOR_GAMES:
        others = [i for i in ids if i not in picked]
        extra = random.sample(others, min(EXTRA_FOR_OPTIONS, len(others)))
    rows = {it.id: it for it in ArcadeItem.objects.filter(id__in=picked + extra)}
    return [{"id": i, "k": rows[i].kind, **rows[i].data} for i in picked + extra if i in rows]


def counts() -> dict:
    """Live / draft items per game, for the admin."""
    out = {g: {"live": 0, "draft": 0} for g in SCHEMAS}
    for r in ArcadeItem.objects.values("game", "status").annotate(n=Count("id")):
        if r["game"] in out:
            out[r["game"]][r["status"]] = r["n"]
    return out


# ── AI drafts ────────────────────────────────────────────────

_SHAPE = {
    "riddles": ('{"kind": "classic|kitendawili|brain", "q": "the riddle", "a": "short answer", '
                '"w": ["wrong", "wrong", "wrong"], "h": "small hint", "x": "one line on why the answer works"}'),
    "emoji-riddle": '{"kind": "word|movie|job", "e": "2-4 emojis", "a": "answer"}',
    "who-am-i": '{"kind": "animal|place|person", "a": "answer", "c": ["vague clue", "clue", "sharper clue", "giveaway clue"]}',
    "closest-wins": '{"q": "question with a number answer", "a": 206, "min": 0, "max": 500}',
    "fuse": '{"s": "short statement", "v": true}',
    "higher-lower": '{"m": "measure, e.g. Top speed", "u": "unit, e.g. km/h", "items": [["name", 110], ...at least 8]}',
    "grid-hunt": '{"theme": "theme", "words": ["WORD", ...12 words, 3-9 letters, no spaces]}',
}


def draft_with_ai(game: str, n: int = 20, grade_from=None, grade_to=None, topic: str = "") -> list:
    """Ask the AI for new items, check them, drop duplicates, save as drafts."""
    from questions.generation import generate_json
    if game not in SCHEMAS:
        raise ContentError("Unknown game.")
    n = max(1, min(int(n or 20), 50))
    have = ArcadeItem.objects.filter(game=game)
    key = KEY_FIELD[game]
    existing = {str(it.data.get(key, "")).strip().lower() for it in have}
    level = (f"Grade {grade_from} to {grade_to} students in Kenya (ages about {int(grade_from or 4) + 5}"
             f" to {int(grade_to or 12) + 6})") if grade_from or grade_to else "students aged 9 to 18 in Kenya"
    avoid = ", ".join(sorted(existing)[:150])
    system = ("You write content for fast, fun brain games for school students. Facts must be true and "
              "checkable; numbers must be accurate. Mix Kenyan, African and world content. Return JSON only.")
    if game == "riddles":
        system += (" Riddles must be clever (wordplay, double meanings, a trick), have exactly one answer, and "
                   "none of the wrong options may also fit. Write vitendawili in correct, natural Kiswahili in "
                   "the traditional style, with Kiswahili answers and options.")
    prompt = (f"Write {n} NEW items for the game '{SCHEMAS[game]['label']}'. {SCHEMAS[game]['help']}\n"
              f"Audience: {level}. Fun, surprising, never babyish.\n"
              + (f"Topic focus: {topic}\n" if topic else "")
              + f"Do NOT repeat any of these: {avoid}\n"
              f'Return {{"items": [ {_SHAPE[game]}, ... ]}}')
    raw = generate_json(prompt, system, max_tokens=6000, task="trivia_arcade")
    rows = raw.get("items") if isinstance(raw, dict) else raw
    made = []
    for r in rows or []:
        if not isinstance(r, dict):
            continue
        try:
            data = clean(game, r)
        except ContentError:
            continue
        k = str(data.get(key, "")).strip().lower()
        if not k or k in existing:
            continue
        existing.add(k)
        kind = str(r.get("kind") or "").strip().lower()[:24]
        if SCHEMAS[game]["kinds"] and kind not in SCHEMAS[game]["kinds"]:
            kind = SCHEMAS[game]["kinds"][0]
        made.append(ArcadeItem.objects.create(game=game, kind=kind, data=data, status=ArcadeItem.DRAFT, source="ai",
                                              min_grade=grade_from or None, max_grade=grade_to or None))
    return made


def search(qs, text: str):
    t = (text or "").strip()
    return qs.filter(Q(data__icontains=t) | Q(kind__icontains=t)) if t else qs
