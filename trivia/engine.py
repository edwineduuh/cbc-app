"""The Trivia game engine: picking questions, serving them, marking answers,
scoring, XP, streaks and badges. Every mode runs through these functions.

Trust rules: the server decides which question is on screen, when it was
served, the order its options were shown in, whether the answer was in time
and how many points it earned. The browser only says which option it chose.
"""
import datetime
import hashlib
import random
import re
import unicodedata
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import F, Sum
from django.utils import timezone

from .config import get_config, level_for
from .models import (TriviaAchievement, TriviaAnswer, TriviaCategory, TriviaDailyChallenge, TriviaGame,
                     TriviaPlayerAchievement, TriviaProfile, TriviaQuestion, TriviaXP)

DIFF_ORDER = {"easy": 0, "medium": 1, "hard": 2, "expert": 3}
FAST_MS = 5000


class GameError(Exception):
    """Something the player can be told plainly (bad mode, no questions, ...)."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


# ── Small helpers ────────────────────────────────────────────

def _norm(text: str) -> str:
    t = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode().lower()
    t = re.sub(r"[^a-z0-9 ]+", " ", t)
    t = re.sub(r"\b(the|a|an)\b", " ", t)
    return " ".join(t.split())


def fingerprint(text: str) -> str:
    return hashlib.sha1(_norm(text).encode()).hexdigest()


def _tz(cfg=None):
    """The game's timezone. Kenya is UTC+3 all year, so if the server has no
    timezone database (some slim images don't) that is a safe stand-in."""
    name = (cfg or get_config()).get("timezone") or "Africa/Nairobi"
    try:
        return ZoneInfo(name)
    except Exception:
        return datetime.timezone(datetime.timedelta(hours=3), "EAT")


def local_today(cfg=None) -> datetime.date:
    return timezone.now().astimezone(_tz(cfg)).date()


def local_day_start(day: datetime.date, cfg=None) -> datetime.datetime:
    return datetime.datetime.combine(day, datetime.time.min, tzinfo=_tz(cfg))


def time_limit(q: TriviaQuestion, cfg) -> int:
    return int(q.time_limit or cfg["timers"].get(q.difficulty) or 15)


def profile_for(user) -> TriviaProfile:
    p, _ = TriviaProfile.objects.get_or_create(user=user)
    return p


def image_url(field, request=None):
    try:
        if not field:
            return None
        url = field.url
        return request.build_absolute_uri(url) if (request and url.startswith("/")) else url
    except Exception:
        return None


# ── Picking questions ────────────────────────────────────────

def _pool(mode, category=None, difficulty=None, grade=None):
    qs = TriviaQuestion.objects.filter(status=TriviaQuestion.PUBLISHED, category__is_active=True)
    if mode == TriviaGame.PICTURE:
        qs = qs.filter(qtype=TriviaQuestion.PICTURE)
    elif mode == TriviaGame.TRUE_FALSE:
        qs = qs.filter(qtype=TriviaQuestion.TRUE_FALSE)
    elif mode == TriviaGame.TEASERS:
        qs = qs.filter(is_teaser=True)
    if category is not None:
        qs = qs.filter(category=category)
    if difficulty and difficulty != "mixed":
        qs = qs.filter(difficulty=difficulty)
    if grade:
        qs = qs.exclude(min_grade__gt=grade).exclude(max_grade__lt=grade)
        if grade <= 6:
            qs = qs.exclude(difficulty="expert")
    return qs


def pick_questions(user, mode, n, *, category=None, difficulty="mixed", cfg=None, grade=None) -> list:
    """Up to n question ids for a game, avoiding this player's recent ones
    while the bank allows, and following the difficulty mix for mixed games."""
    cfg = cfg or get_config()
    rows = list(_pool(mode, category, difficulty, grade).values_list("id", "difficulty"))
    if not rows:
        return []
    recent = set()
    if user is not None:
        recent = set(TriviaAnswer.objects.filter(game__user=user)
                     .order_by("-answered_at")
                     .values_list("question_id", flat=True)[: cfg.get("avoid_repeat_last", 300)])
    random.shuffle(rows)
    fresh = [r for r in rows if r[0] not in recent]
    seen = [r for r in rows if r[0] in recent]
    ordered = fresh + seen                       # unseen first, repeats only to fill

    chosen = []
    if difficulty in (None, "", "mixed"):
        mix = cfg.get("mix") or {}
        for diff, share in mix.items():
            want = round(n * float(share))
            chosen += [r for r in ordered if r[1] == diff and r not in chosen][:want]
    taken = {r[0] for r in chosen}
    chosen += [r for r in ordered if r[0] not in taken][: max(0, n - len(chosen))]
    chosen = chosen[:n]
    if mode == TriviaGame.SURVIVAL:
        chosen.sort(key=lambda r: DIFF_ORDER.get(r[1], 1))   # survival gets harder as you go
    else:
        random.shuffle(chosen)
    return [r[0] for r in chosen]


def daily_challenge(day=None, cfg=None) -> TriviaDailyChallenge:
    """The day's shared questions, chosen once (the first time anyone asks)."""
    cfg = cfg or get_config()
    day = day or local_today(cfg)
    found = TriviaDailyChallenge.objects.filter(date=day).first()
    if found:
        return found
    m = cfg["modes"]["daily"]
    ids = pick_questions(None, TriviaGame.DAILY, int(m.get("questions") or 10),
                         difficulty=m.get("difficulty") or "mixed", cfg=cfg)
    if not ids:
        raise GameError("Today's challenge isn't ready yet - there are no trivia questions published.", 404)
    try:
        with transaction.atomic():
            return TriviaDailyChallenge.objects.create(date=day, question_ids=ids,
                                                       difficulty=m.get("difficulty") or "mixed")
    except IntegrityError:
        return TriviaDailyChallenge.objects.get(date=day)


# ── Starting, serving and answering ─────────────────────────

def daily_question_limit(user, cfg=None) -> int:
    """Questions per day outside the Daily Challenge (0 = no limit)."""
    from library.entitlements import has_student_premium
    cfg = cfg or get_config()
    key = "daily_questions_premium" if has_student_premium(user) else "daily_questions"
    return int(cfg.get(key) or 0)


def questions_left_today(user, cfg=None):
    """How many more questions this player can get today outside the Daily
    Challenge (None = no limit). A question counts once it has been shown."""
    cfg = cfg or get_config()
    limit = daily_question_limit(user, cfg)
    if limit <= 0:
        return None
    start = local_day_start(local_today(cfg), cfg)
    shown = sum(c + 1 for c in TriviaGame.objects.filter(user=user, started_at__gte=start, current__gte=0)
                .exclude(mode=TriviaGame.DAILY).values_list("current", flat=True))
    return max(0, limit - shown)


def start_game(user, mode, *, category_id=None, difficulty="mixed") -> TriviaGame:
    cfg = get_config()
    modes = cfg["modes"]
    if mode not in modes:
        raise GameError("That game mode doesn't exist.")
    if not modes[mode].get("enabled", True):
        raise GameError("That game mode is switched off right now.")
    if difficulty not in ("mixed", "easy", "medium", "hard", "expert"):
        difficulty = "mixed"
    category = None
    if category_id:
        category = TriviaCategory.objects.filter(pk=category_id, is_active=True).first()
        if category is None:
            raise GameError("That category isn't available.")
    if mode == TriviaGame.CATEGORY and category is None:
        raise GameError("Pick a category first.")

    # A game left open is closed before another starts (no XP for it).
    TriviaGame.objects.filter(user=user, status=TriviaGame.ACTIVE).exclude(mode=TriviaGame.DAILY) \
        .update(status=TriviaGame.ABANDONED, finished_at=timezone.now())

    n = int(modes[mode].get("questions") or 10)
    if mode == TriviaGame.DAILY:
        day = local_today(cfg)
        existing = TriviaGame.objects.filter(user=user, mode=TriviaGame.DAILY, daily_date=day).first()
        if existing:
            if existing.status == TriviaGame.ACTIVE:
                return existing                    # resume - the clock on the open question kept running
            raise GameError("You've already played today's challenge. A new one starts at midnight.", 409)
        ch = daily_challenge(day, cfg)
        try:
            with transaction.atomic():
                return TriviaGame.objects.create(user=user, mode=mode, difficulty=ch.difficulty,
                                                 daily_date=day, question_ids=list(ch.question_ids),
                                                 total=len(ch.question_ids))
        except IntegrityError:
            raise GameError("You've already played today's challenge.", 409)

    left = questions_left_today(user, cfg)
    if left is not None:
        if left <= 0:
            raise GameError(f"You've played all {daily_question_limit(user, cfg)} questions for today. "
                            "Come back tomorrow for more - the Daily Challenge is still yours if you haven't played it.", 429)
        n = min(n, left)

    grade = getattr(user, "grade", None) if getattr(user, "role", "") == "student" else None
    ids = pick_questions(user, mode, n, category=category, difficulty=difficulty, cfg=cfg, grade=grade)
    if not ids:
        raise GameError("There are no questions for that choice yet. Try another category or difficulty.", 404)
    return TriviaGame.objects.create(
        user=user, mode=mode, category=category, difficulty=difficulty, question_ids=ids,
        total=None if mode == TriviaGame.SURVIVAL else len(ids))


def public_question(q: TriviaQuestion, order: list, position: int, game: TriviaGame, cfg, request=None):
    """What the player may see before answering: never the answer."""
    data = {
        "position": position,
        "mode": game.mode,
        "number": position + 1,
        "total": game.total,
        "type": q.qtype,
        "text": q.text,
        "category": {"id": q.category_id, "name": q.category.name, "icon": q.category.icon,
                     "color": q.category.color},
        "difficulty": q.difficulty,
        "time_limit": time_limit(q, cfg),
        "image": image_url(q.image, request),
        "image_alt": q.image_alt or "",
    }
    if q.qtype != TriviaQuestion.SHORT:
        data["options"] = [q.options[i] for i in order]
    return data


# ── Power-ups ────────────────────────────────────────────────
POWERUPS = {
    "fifty": ("50/50", "✂️", "Removes two wrong answers"),
    "time": ("Extra time", "⏳", "More seconds on the clock"),
    "second": ("Second chance", "🛡️", "One more try if you get it wrong"),
    "double": ("Double points", "💎", "Doubles the points for this question"),
}


def _q_state(game) -> dict:
    """Power-up state for the question on screen (reset for every new question)."""
    st = game.power_state or {}
    q = st.get("q") or {}
    if q.get("position") != game.current:
        q = {"position": game.current, "hidden": [], "extra": 0, "second": False, "double": False,
             "used": [], "wrong": []}
    return q


def inventory(prof: TriviaProfile, cfg) -> dict:
    """What the player holds; the first time, the starting allowance."""
    pc = cfg["powerups"]
    if prof.powerups is None:
        prof.powerups = {k: int((pc.get(k) or {}).get("start", 0)) for k in POWERUPS}
        prof.save(update_fields=["powerups", "updated_at"])
    return {k: int(prof.powerups.get(k, 0)) for k in POWERUPS}


def _grant(prof: TriviaProfile, kind: str, cfg) -> bool:
    inv = inventory(prof, cfg)
    if inv[kind] >= int(cfg["powerups"][kind].get("max", 3)):
        return False
    inv[kind] += 1
    prof.powerups = inv
    return True


def _powers_allowed(game, cfg) -> bool:
    pc = cfg["powerups"]
    return bool(pc.get("enabled")) and (game.mode != TriviaGame.DAILY or bool(pc.get("in_daily")))


def power_public(game, prof, cfg) -> dict:
    pc = cfg["powerups"]
    used = (game.power_state or {}).get("used") or []
    q = _q_state(game)
    return {
        "allowed": _powers_allowed(game, cfg),
        "left_this_game": max(0, int(pc.get("per_game", 3)) - len(used)),
        "inventory": inventory(prof, cfg),
        "kinds": [{"key": k, "name": n, "icon": i, "description": d}
                  for k, (n, i, d) in POWERUPS.items() if (pc.get(k) or {}).get("enabled")],
        "q": {"hidden": q["hidden"], "extra": q["extra"], "second": q["second"], "double": q["double"],
              "used": q["used"], "wrong": q["wrong"]},
    }


def use_powerup(game: TriviaGame, kind: str, position: int) -> dict:
    cfg = get_config()
    pc = cfg["powerups"]
    with transaction.atomic():
        game = TriviaGame.objects.select_for_update().get(pk=game.pk)
        prof = TriviaProfile.objects.select_for_update().get_or_create(user=game.user)[0]
        if game.status != TriviaGame.ACTIVE or position != game.current or game.served_at is None:
            raise GameError("That question isn't on screen any more.", 409)
        if TriviaAnswer.objects.filter(game=game, position=position).exists():
            raise GameError("You've already answered this one.", 409)
        if kind not in POWERUPS or not (pc.get(kind) or {}).get("enabled"):
            raise GameError("That power-up isn't available.")
        if not _powers_allowed(game, cfg):
            raise GameError("Power-ups are off in this game - the Daily Challenge is the same for everyone.")
        st = dict(game.power_state or {})
        used = list(st.get("used") or [])
        if len(used) >= int(pc.get("per_game", 3)):
            raise GameError("You've used all your power-ups for this game.")
        q_state = _q_state(game)
        if kind in q_state["used"]:
            raise GameError("Already used on this question.")
        inv = inventory(prof, cfg)
        if inv[kind] <= 0:
            raise GameError("You don't have that power-up yet - keep playing to earn one.")
        q = TriviaQuestion.objects.get(pk=game.question_ids[position])
        base_limit = time_limit(q, cfg)
        elapsed = (timezone.now() - game.served_at).total_seconds()
        if elapsed > base_limit + q_state["extra"]:
            raise GameError("Time's already up.", 409)

        effect = {}
        if kind == "fifty":
            if q.qtype not in (TriviaQuestion.MCQ, TriviaQuestion.PICTURE) or len(q.options) < 3:
                raise GameError("50/50 works on questions with three or more choices.")
            correct_shown = game.shown_order.index(q.correct_index)
            wrong = [i for i in range(len(game.shown_order))
                     if i != correct_shown and i not in q_state["wrong"] and i not in q_state["hidden"]]
            random.shuffle(wrong)
            # Remove two wrong answers, always leaving at least one wrong choice.
            remove = wrong[: min(2, max(0, len(wrong) - 1))]
            q_state["hidden"] = sorted(q_state["hidden"] + remove)
            effect["hidden"] = q_state["hidden"]
        elif kind == "time":
            add = int(pc["time"].get("seconds", 10))
            q_state["extra"] += add
            effect["added_seconds"] = add
        elif kind == "second":
            q_state["second"] = True
        elif kind == "double":
            q_state["double"] = True

        q_state["used"].append(kind)
        used.append({"type": kind, "position": position})
        st["used"], st["q"] = used, q_state
        game.power_state = st
        game.save(update_fields=["power_state"])
        inv[kind] -= 1
        prof.powerups = inv
        prof.save(update_fields=["powerups", "updated_at"])
        return {"used": kind, **effect,
                "seconds_left": max(0, round(base_limit + q_state["extra"] - elapsed, 1)),
                "power": power_public(game, prof, cfg)}


def serve(game: TriviaGame, request=None) -> dict:
    """The question now on screen; moves on when the current one is answered.
    Calling it twice without answering returns the same question and clock."""
    cfg = get_config()
    with transaction.atomic():
        game = TriviaGame.objects.select_for_update().get(pk=game.pk)
        if game.status != TriviaGame.ACTIVE:
            raise GameError("This game has ended.", 409)
        answered_current = game.current >= 0 and TriviaAnswer.objects.filter(
            game=game, position=game.current).exists()
        if game.current < 0 or answered_current:
            nxt = game.current + 1
            # Skip questions deleted or unpublished since the game was planned.
            while nxt < len(game.question_ids):
                q = TriviaQuestion.objects.select_related("category").filter(pk=game.question_ids[nxt]).first()
                if q and q.status == TriviaQuestion.PUBLISHED:
                    break
                nxt += 1
            else:
                q = None
            if q is None:
                if game.total is not None:
                    game.total = game.answered
                game.save(update_fields=["total"])
                return {"done": True}
            order = list(range(len(q.options or [])))
            if q.qtype in (TriviaQuestion.MCQ, TriviaQuestion.PICTURE):
                random.shuffle(order)               # true/false keeps True first
            game.current, game.served_at, game.shown_order = nxt, timezone.now(), order
            game.save(update_fields=["current", "served_at", "shown_order"])
        else:
            q = TriviaQuestion.objects.select_related("category").get(pk=game.question_ids[game.current])
        out = public_question(q, game.shown_order, game.current, game, cfg, request)
        elapsed = (timezone.now() - game.served_at).total_seconds()
        out["seconds_left"] = max(0, round(out["time_limit"] + _q_state(game)["extra"] - elapsed, 1))
        out["score"], out["streak"] = game.score, game.streak
        out["power"] = power_public(game, profile_for(game.user), cfg)
        return out


def _is_right(q: TriviaQuestion, given, order):
    """(correct?, what the player gave as text)."""
    if q.qtype == TriviaQuestion.SHORT:
        text = str(given or "")[:300]
        accepted = {_norm(a) for a in (q.accepted_answers or []) if str(a).strip()}
        return (_norm(text) in accepted and bool(text.strip())), text
    try:
        shown = int(given)
        original = order[shown]
    except (TypeError, ValueError, IndexError):
        return False, ""
    return original == q.correct_index, q.options[original]


def submit(game: TriviaGame, position: int, given, request=None) -> dict:
    """Mark the answer to the question on screen. `given` is the index of the
    option as shown (or typed text); None means the time ran out."""
    cfg = get_config()
    with transaction.atomic():
        game = TriviaGame.objects.select_for_update().get(pk=game.pk)
        if game.status != TriviaGame.ACTIVE:
            raise GameError("This game has ended.", 409)
        if position != game.current or game.served_at is None:
            raise GameError("That isn't the question on screen.", 409)
        if TriviaAnswer.objects.filter(game=game, position=position).exists():
            raise GameError("You've already answered this one.", 409)
        q = TriviaQuestion.objects.select_related("category").filter(pk=game.question_ids[position]).first()
        if q is None:
            raise GameError("This question was removed. Carry on to the next one.", 409)

        now = timezone.now()
        q_state = _q_state(game)
        limit = time_limit(q, cfg) + q_state["extra"]
        elapsed = (now - game.served_at).total_seconds()
        timed_out = given is None or elapsed > limit + float(cfg.get("grace_seconds", 2))
        right, given_text = (False, "") if given is None else _is_right(q, given, game.shown_order)
        correct = right and not timed_out

        # Second chance: a wrong (not late) answer is forgiven once - same
        # question, same clock, that choice crossed out.
        if not correct and not timed_out and q_state["second"]:
            q_state["second"] = False
            wrong_idx = None
            if q.qtype != TriviaQuestion.SHORT:
                try:
                    wrong_idx = int(given)
                    q_state["wrong"].append(wrong_idx)
                except (TypeError, ValueError):
                    pass
            st = dict(game.power_state or {})
            st["q"] = q_state
            game.power_state = st
            game.save(update_fields=["power_state"])
            return {"retry": True, "wrong_index": wrong_idx,
                    "seconds_left": max(0, round(limit - elapsed, 1))}

        points = 0
        if correct:
            points = int(cfg["points"].get(q.difficulty, 100))
            frac = max(0.0, 1.0 - min(elapsed, limit) / limit)
            points += round(int(cfg.get("speed_bonus_max", 0)) * frac)
            if q_state["double"]:
                points *= 2

        correct_text = (", ".join(q.accepted_answers[:1]) if q.qtype == TriviaQuestion.SHORT
                        else (q.options[q.correct_index] if q.correct_index is not None else ""))
        snapshot = {
            "text": q.text, "type": q.qtype, "difficulty": q.difficulty,
            "category_id": q.category_id, "category": q.category.name,
            "options": [q.options[i] for i in game.shown_order] if q.qtype != TriviaQuestion.SHORT else [],
            "correct": correct_text, "explanation": q.explanation,
            "explanation_image": image_url(q.explanation_image, request),
            "image": image_url(q.image, request), "image_alt": q.image_alt,
            "powerups": list(q_state["used"]),
        }
        TriviaAnswer.objects.create(game=game, question=q, position=position, snapshot=snapshot,
                                    given=given_text, is_correct=correct, timed_out=timed_out,
                                    points=points, ms=int(min(elapsed, 3600) * 1000))
        TriviaQuestion.objects.filter(pk=q.pk).update(
            times_answered=q.times_answered + 1, times_correct=q.times_correct + (1 if correct else 0))

        game.answered += 1
        game.score += points
        if correct:
            game.correct += 1
            game.streak += 1
            game.best_streak = max(game.best_streak, game.streak)
        else:
            game.streak = 0
        game.save(update_fields=["answered", "score", "correct", "streak", "best_streak"])

        prof = TriviaProfile.objects.select_for_update().get_or_create(user=game.user)[0]
        prof.answered += 1
        if correct:
            prof.correct += 1
            prof.current_streak += 1
            prof.best_streak = max(prof.best_streak, prof.current_streak)
        else:
            prof.current_streak = 0
        earned = []
        pc = cfg["powerups"]
        if correct and pc.get("enabled"):
            for kind in POWERUPS:
                rule = pc.get(kind) or {}
                n = int(rule.get("earn_streak") or 0)
                if rule.get("enabled") and n and game.streak % n == 0 and _grant(prof, kind, cfg):
                    earned.append({"key": kind, "name": POWERUPS[kind][0], "icon": POWERUPS[kind][1]})
        prof.save(update_fields=["answered", "correct", "current_streak", "best_streak", "powerups", "updated_at"])

        shown_correct = None
        if q.qtype != TriviaQuestion.SHORT and q.correct_index is not None:
            shown_correct = game.shown_order.index(q.correct_index)
        last = game.total is not None and game.answered >= game.total
        survival_over = game.mode == TriviaGame.SURVIVAL and not correct
        out = {
            "correct": correct, "timed_out": timed_out, "points": points,
            "correct_index": shown_correct, "correct_answer": correct_text,
            "explanation": q.explanation, "score": game.score, "streak": game.streak,
            "explanation_image": snapshot["explanation_image"],
            "milestone": game.streak if (correct and game.streak in cfg.get("streak_milestones", [])) else None,
            "answered": game.answered, "game_over": bool(last or survival_over),
            "feedback_ms": int(cfg.get("feedback_ms", 2200)),
            "double": bool(correct and q_state["double"]),
            "earned_powerups": earned,
        }
    if out["game_over"]:
        out["results"] = finish(game, request=request)
    return out


# ── Finishing: XP, records, badges ───────────────────────────

def _award(user, amount, reason, key, game=None) -> int:
    """Pay XP once per key. Returns what was actually paid."""
    if amount <= 0:
        return 0
    try:
        with transaction.atomic():
            TriviaXP.objects.create(user=user, amount=amount, reason=reason, key=key, game=game)
    except IntegrityError:
        return 0                                    # already paid
    TriviaProfile.objects.filter(user=user).update(xp=F("xp") + amount)
    return amount


def award_xp(user, amount, reason, key) -> int:
    """One XP for the whole app: quizzes and flash cards pay into the same
    profile, levels, badges and leaderboard as trivia. Once per key."""
    profile_for(user)
    return _award(user, int(amount), reason[:40], key[:80])


def xp_since(user, reason, start) -> int:
    return TriviaXP.objects.filter(user=user, reason=reason, created_at__gte=start) \
        .aggregate(s=Sum("amount"))["s"] or 0


def _xp_today(user, cfg) -> int:
    start = local_day_start(local_today(cfg), cfg)
    return TriviaXP.objects.filter(user=user, reason="answers", created_at__gte=start) \
        .aggregate(s=Sum("amount"))["s"] or 0


def _badge_met(a: TriviaAchievement, user, prof: TriviaProfile, game: TriviaGame, answers) -> bool:
    c, n = a.condition, a.threshold
    if c == a.GAMES:
        return prof.games_played >= n
    if c == a.PERFECT:
        return bool(game.total) and game.correct == game.total and game.total >= n
    if c == a.FAST:
        return sum(1 for x in answers if x.is_correct and x.ms < FAST_MS) >= n
    if c == a.CATEGORY:
        if not a.category_id:
            return False
        return TriviaAnswer.objects.filter(game__user=user, is_correct=True,
                                           snapshot__category_id=a.category_id).count() >= n
    if c == a.MODE:
        return bool(a.mode) and TriviaGame.objects.filter(
            user=user, mode=a.mode, status=TriviaGame.FINISHED).count() >= n
    if c == a.DAILY:
        return prof.daily_done >= n
    if c == a.SURVIVAL:
        return prof.best_survival >= n
    if c == a.STREAK:
        return prof.best_streak >= n
    if c == a.LEVEL:
        return level_for(prof.xp)["level"] >= n
    if c == a.COLLECTOR:
        return TriviaPlayerAchievement.objects.filter(user=user).count() >= n
    return False


def _check_badges(user, game, answers) -> list:
    new = []
    for _ in range(3):                              # collector/level badges can unlock each other
        prof = TriviaProfile.objects.get(user=user)
        have = set(TriviaPlayerAchievement.objects.filter(user=user).values_list("achievement_id", flat=True))
        found = False
        for a in TriviaAchievement.objects.filter(is_active=True).exclude(pk__in=have):
            if _badge_met(a, user, prof, game, answers):
                try:
                    with transaction.atomic():
                        TriviaPlayerAchievement.objects.create(user=user, achievement=a, game=game)
                except IntegrityError:
                    continue
                paid = _award(user, a.xp_reward, "badge", f"badge:{a.pk}:{user.pk}", game)
                new.append({"code": a.code, "name": a.name, "description": a.description,
                            "icon": a.icon, "xp": paid})
                found = True
        if not found:
            break
    return new


def finish(game: TriviaGame, *, abandoned=False, request=None) -> dict:
    """Close a game. Finished games earn XP and badges once; an abandoned
    quick game earns nothing (survival may be ended at any time and counts)."""
    cfg = get_config()
    user = game.user
    with transaction.atomic():
        game = TriviaGame.objects.select_for_update().get(pk=game.pk)
        first_close = game.status == TriviaGame.ACTIVE
        if first_close:
            ends_normally = (not abandoned) or game.mode == TriviaGame.SURVIVAL
            game.status = TriviaGame.FINISHED if (ends_normally and game.answered > 0) else TriviaGame.ABANDONED
            game.finished_at = timezone.now()
            if game.mode == TriviaGame.SURVIVAL:
                game.total = game.answered
            game.save(update_fields=["status", "finished_at", "total"])

    prof = profile_for(user)
    before = level_for(prof.xp, cfg)
    record, new_badges, xp_parts, earned_powerups = {}, [], [], []
    answers = list(game.answers.all())

    if first_close and game.status == TriviaGame.FINISHED:
        with transaction.atomic():
            prof = TriviaProfile.objects.select_for_update().get(user=user)
            record = {
                "best_score": game.score > prof.best_score and game.score > 0,
                "best_survival": game.mode == TriviaGame.SURVIVAL and game.correct > prof.best_survival,
            }
            prof.games_played += 1
            prof.best_score = max(prof.best_score, game.score)
            if game.mode == TriviaGame.SURVIVAL:
                prof.best_survival = max(prof.best_survival, game.correct)
            if game.mode == TriviaGame.DAILY:
                prof.daily_done += 1
                pc = cfg["powerups"]
                for kind in POWERUPS:
                    rule = pc.get(kind) or {}
                    if pc.get("enabled") and rule.get("enabled") and rule.get("earn_daily") \
                            and _grant(prof, kind, cfg):
                        earned_powerups.append({"key": kind, "name": POWERUPS[kind][0],
                                                "icon": POWERUPS[kind][1]})
            prof.save()

        earned = sum(int(cfg["xp"].get(x.snapshot.get("difficulty"), 10)) for x in answers if x.is_correct)
        room = max(0, int(cfg.get("xp_daily_cap", 10 ** 9)) - _xp_today(user, cfg))
        paid = _award(user, min(earned, room), "answers", f"game:{game.pk}:answers", game)
        if paid:
            xp_parts.append({"label": "Correct answers", "xp": paid})
        if earned > room:
            xp_parts.append({"label": "Daily XP limit reached - play on for fun and records", "xp": 0})
        if game.mode == TriviaGame.DAILY:
            bonus = _award(user, int(cfg.get("xp_daily_bonus", 0)), "daily", f"game:{game.pk}:daily", game)
            if bonus:
                xp_parts.append({"label": "Daily Challenge complete", "xp": bonus})
        new_badges = _check_badges(user, game, answers)
        for b in new_badges:
            if b["xp"]:
                xp_parts.append({"label": f"Badge: {b['name']}", "xp": b["xp"]})
        total_xp = sum(p["xp"] for p in xp_parts)
        TriviaGame.objects.filter(pk=game.pk).update(xp_earned=total_xp)
        game.xp_earned = total_xp

    level_result = None
    if first_close and game.status == TriviaGame.FINISHED:
        from .arcade import record_trivia
        level_result = record_trivia(game, cfg)

    prof.refresh_from_db()
    after = level_for(prof.xp, cfg)
    return results(game, request=request, extra={
        "level_result": level_result,
        "xp_breakdown": xp_parts, "new_badges": new_badges, "records": record,
        "level_before": before, "level": after, "level_up": after["level"] > before["level"],
        "earned_powerups": earned_powerups,
    })


def results(game: TriviaGame, request=None, extra=None) -> dict:
    answers = list(game.answers.all())
    secs = sum(a.ms for a in answers) / 1000
    out = {
        "id": game.pk, "mode": game.mode, "mode_label": dict(TriviaGame.MODES).get(game.mode, game.mode),
        "status": game.status, "category": game.category.name if game.category_id else None,
        "difficulty": game.difficulty, "score": game.score, "correct": game.correct,
        "answered": game.answered, "wrong": game.answered - game.correct,
        "total": game.total if game.total is not None else game.answered,
        "accuracy": round(100 * game.correct / game.answered) if game.answered else 0,
        "seconds": round(secs, 1), "best_streak": game.best_streak, "xp_earned": game.xp_earned,
        "daily_date": game.daily_date.isoformat() if game.daily_date else None,
        "finished_at": game.finished_at.isoformat() if game.finished_at else None,
        "review": [{
            "number": a.position + 1, "text": a.snapshot.get("text"), "type": a.snapshot.get("type"),
            "category": a.snapshot.get("category"), "image": a.snapshot.get("image"),
            "image_alt": a.snapshot.get("image_alt"), "options": a.snapshot.get("options") or [],
            "your_answer": a.given, "correct_answer": a.snapshot.get("correct"),
            "is_correct": a.is_correct, "timed_out": a.timed_out, "points": a.points,
            "seconds": round(a.ms / 1000, 1), "explanation": a.snapshot.get("explanation"),
            "explanation_image": a.snapshot.get("explanation_image"),
        } for a in answers],
    }
    if extra:
        out.update(extra)
    else:
        out["level"] = level_for(profile_for(game.user).xp)
    return out
