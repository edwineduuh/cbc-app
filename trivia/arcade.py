"""Arcade: quick brain games that run in the browser.

The server's job is everything a player could cheat or that has to be fair:
  - the daily cap - every game has its own (free: one round of each game a
    day, premium: a few more) - spent when a round STARTS, so quitting never
    refunds it;
  - the clock - a play is opened and closed once, and a score is clamped to
    the game's ceiling and to what is possible in the time that passed;
  - XP into the one app-wide profile (capped per day), personal bests, the
    day streak, today's Daily Mix and the weekly board per game.
"""
from __future__ import annotations

import datetime
import hashlib

from django.db import transaction
from django.db.models import Count, Max
from django.utils import timezone

from . import engine
from .config import get_config, level_for
from . import arcade_content
from .models import ArcadePlay, ArcadeProgress

# key: (name, max score in one play, most points a second a superb player can make)
GAMES = {
    "riddles":        ("Riddles", 40000, 900),
    "colour-clash":   ("Colour Clash", 60000, 900),
    "bubble-burst":   ("Bubble Burst", 60000, 900),
    "fuse":           ("Fuse", 80000, 900),
    "light-trail":    ("Light Trail", 60000, 600),
    "flip-frenzy":    ("Flip Frenzy", 40000, 900),
    "secret-word":    ("Secret Word", 6000, 400),
    "word-ladder":    ("Word Ladder", 10000, 400),
    "grid-hunt":      ("Grid Hunt", 40000, 900),
    "emoji-riddle":   ("Emoji Riddle", 40000, 900),
    "who-am-i":       ("Who Am I?", 40000, 900),
    "whats-next":     ("What's Next?", 40000, 900),
    "higher-lower":   ("Higher or Lower", 60000, 900),
    "map-drop":       ("Map Drop", 40000, 900),
    "rush-sums":      ("Rush Sums", 80000, 900),
    "closest-wins":   ("Closest Wins", 20000, 900),
}
# Trivia is one of the StadiPlay games too. It runs on its own engine (modes,
# categories, the Daily Challenge); Quick Play, the Daily Challenge and
# Survival rounds climb the same levels.
TRIVIA = "trivia"
TRIVIA_LEVEL_MODES = ("quick", "daily", "survival")
XP_PER_POINTS = 100          # 1 XP for every 100 points
XP_PER_PLAY_MAX = 60


class ArcadeError(engine.GameError):
    pass


def cfg_arcade(cfg=None) -> dict:
    return (cfg or get_config())["arcade"]


def enabled_games(cfg=None) -> list:
    off = set((cfg_arcade(cfg).get("disabled") or []))
    return [k for k in GAMES if k not in off]


def is_premium(user) -> bool:
    from library.entitlements import has_student_premium
    return has_student_premium(user)


def plays_allowed(user, cfg=None) -> int:
    """Rounds of EACH game this player gets per day. Every game has a cap."""
    a = cfg_arcade(cfg)
    key = "premium_plays_per_game" if is_premium(user) else "free_plays_per_game"
    return max(1, int(a.get(key) or 1))


def plays_left_by_game(user, cfg=None) -> dict:
    cfg = cfg or get_config()
    allowed = plays_allowed(user, cfg)
    used = dict(ArcadePlay.objects.filter(user=user, day=engine.local_today(cfg))
                .values_list("game").annotate(n=Count("id")))
    return {g: max(0, allowed - used.get(g, 0)) for g in enabled_games(cfg)}


def plays_left(user, game, cfg=None) -> int:
    return plays_left_by_game(user, cfg).get(game, 0)


def plays_allowed_premium(cfg=None) -> int:
    return max(1, int(cfg_arcade(cfg).get("premium_plays_per_game") or 1))


# ── Levels and seasons ───────────────────────────────────────
TIERS = ("Bronze", "Silver", "Gold")
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September",
          "October", "November", "December")


def season_key(day: datetime.date) -> str:
    return f"{day.year}-{day.month:02d}"


def season_info(cfg=None) -> dict:
    today = engine.local_today(cfg)
    nxt = (today.replace(day=28) + datetime.timedelta(days=4)).replace(day=1)
    return {"key": season_key(today), "name": f"{MONTHS[today.month - 1]} {today.year}",
            "days_left": (nxt - today).days, "ends": nxt.isoformat()}


def max_levels(cfg=None) -> int:
    return max(3, min(100, int(cfg_arcade(cfg).get("levels_per_season") or 30)))


def free_cap(cfg=None) -> int:
    return max(1, int(cfg_arcade(cfg).get("free_level_cap") or 5))


def tier(level: int, cfg=None) -> str:
    n = max_levels(cfg)
    return TIERS[min(2, (max(1, level) - 1) * 3 // n)]


def target(game: str, level: int, cfg=None) -> int:
    """Score needed to pass a level: rises evenly (geometric) from level 1 to the last."""
    lo, hi = (cfg_arcade(cfg).get("targets") or {}).get(game) or [1000, 4000]
    lo, hi = max(50, int(lo)), max(50, int(hi))
    n = max_levels(cfg)
    f = (max(1, min(level, n)) - 1) / max(1, n - 1)
    return int(round(lo * (hi / lo) ** f / 50.0)) * 50


def thresholds(game, level, cfg=None) -> list:
    t = target(game, level, cfg)
    ratios = (cfg_arcade(cfg).get("star_ratios") or [1, 1.4, 1.9])[:3]
    return [int(round(t * float(r) / 50.0)) * 50 for r in ratios]


def stars_for(score, game, level, cfg=None) -> int:
    return sum(1 for x in thresholds(game, level, cfg) if score >= x)


def progress(user, game, cfg=None, create=False):
    key = season_key(engine.local_today(cfg))
    if create:
        return ArcadeProgress.objects.get_or_create(user=user, game=game, season=key)[0]
    return ArcadeProgress.objects.filter(user=user, game=game, season=key).first()


def level_to_play(cleared: int, premium: bool, cfg=None) -> tuple:
    """(level, locked): the next level, held at the free cap for free players.
    A player who has mastered every level replays the last one."""
    lv = min(cleared + 1, max_levels(cfg))
    if not premium and lv > free_cap(cfg):
        return free_cap(cfg), True
    return lv, False


def level_card(user, game, cfg, premium, prog=None) -> dict:
    prog = prog if prog is not None else progress(user, game, cfg)
    cleared = prog.cleared if prog else 0
    stars = (prog.stars if prog else {}) or {}
    lv, locked = level_to_play(cleared, premium, cfg)
    n = max_levels(cfg)
    return {"cleared": cleared, "next": lv, "locked": locked, "max": n, "free_cap": free_cap(cfg),
            "tier": tier(lv, cfg), "target": target(game, lv, cfg), "thresholds": thresholds(game, lv, cfg),
            "stars": sum(int(v) for v in stars.values()), "stars_max": n * 3,
            "mastered": cleared >= n, "level_stars": {str(k): int(v) for k, v in stars.items()}}


def trivia_enabled(cfg=None) -> bool:
    return TRIVIA not in set(cfg_arcade(cfg).get("disabled") or [])


def record_trivia(game, cfg=None) -> dict | None:
    """A finished Trivia Quick Play counts as a round of the Trivia level
    ladder: stars against the level's target, passing moves you up."""
    if game.mode not in TRIVIA_LEVEL_MODES or game.status != "finished":
        return None
    cfg = cfg or get_config()
    user = game.user
    premium = is_premium(user)
    day = engine.local_today(cfg)
    with transaction.atomic():
        prog = ArcadeProgress.objects.select_for_update().get_or_create(user=user, game=TRIVIA, season=season_key(day))[0]
        lv, _ = level_to_play(prog.cleared, premium, cfg)
        stars = stars_for(game.score, TRIVIA, lv, cfg)
        before = prog.cleared
        if stars:
            prog.stars[str(lv)] = max(stars, int(prog.stars.get(str(lv), 0)))
            if lv == prog.cleared + 1:
                prog.cleared = lv
                if lv >= max_levels(cfg) and not prog.mastered_at:
                    prog.mastered_at = timezone.now()
            prog.save()
    return {"played": lv, "stars": stars, "passed": stars > 0, "up": prog.cleared > before,
            "target": target(TRIVIA, lv, cfg), "thresholds": thresholds(TRIVIA, lv, cfg),
            "levels": level_card(user, TRIVIA, cfg, premium, prog)}


def trivia_tile(user, cfg, premium, progs, mastered) -> dict:
    from .models import TriviaGame
    prof = engine.profile_for(user)
    today = engine.local_today(cfg)
    left = engine.questions_left_today(user, cfg)
    daily = TriviaGame.objects.filter(user=user, mode=TriviaGame.DAILY, daily_date=today,
                                      status=TriviaGame.FINISHED).exists()
    return {"key": TRIVIA, "name": "Trivia", "best": prof.best_score, "plays": prof.games_played,
            "left": left if left is not None else 999, "questions_left": left, "daily_done": daily,
            "levels": level_card(user, TRIVIA, cfg, premium, progs.get(TRIVIA) or False),
            "crowns": mastered.get(TRIVIA, 0)}


def daily_mix(day: datetime.date, cfg=None) -> list:
    """Three games for everyone today - the same three, so friends can compare."""
    games = enabled_games(cfg)
    if len(games) <= 3:
        return games
    ranked = sorted(games, key=lambda g: hashlib.sha256(f"{day.isoformat()}:{g}".encode()).hexdigest())
    return ranked[:3]


def day_streak(user, today) -> int:
    """Days in a row (ending today or yesterday) with at least one finished game."""
    days = set(ArcadePlay.objects.filter(user=user, status=ArcadePlay.FINISHED,
                                         day__gte=today - datetime.timedelta(days=400))
               .values_list("day", flat=True).distinct())
    d = today if today in days else today - datetime.timedelta(days=1)
    n = 0
    while d in days:
        n += 1
        d -= datetime.timedelta(days=1)
    return n


def _week_start(cfg):
    today = engine.local_today(cfg)
    monday = today - datetime.timedelta(days=today.weekday())
    return engine.local_day_start(monday, cfg)


def start(user, game: str) -> dict:
    cfg = get_config()
    if not cfg_arcade(cfg).get("enabled", True):
        raise ArcadeError("The Arcade is closed right now.", 404)
    if game not in enabled_games(cfg):
        raise ArcadeError("That game isn't available.", 404)
    with transaction.atomic():
        engine.profile_for(user)
        left = plays_left(user, game, cfg)
        if left <= 0:
            name = GAMES[game][0]
            if is_premium(user):
                raise ArcadeError(f"That's all your {name} rounds for today. Try another game - "
                                  f"{name} is back at midnight.", 429)
            raise ArcadeError(f"That's today's free round of {name}. Go Premium for "
                              f"{plays_allowed_premium(cfg)} rounds of every game a day, plus every quiz.", 402)
        premium = is_premium(user)
        prog = progress(user, game, cfg)
        lv, locked = level_to_play(prog.cleared if prog else 0, premium, cfg)
        play = ArcadePlay.objects.create(user=user, game=game, day=engine.local_today(cfg), level=lv)
    return {"play_id": play.pk, "plays_left": left - 1, "level": lv, "locked": locked, "tier": tier(lv, cfg),
            "target": target(game, lv, cfg), "thresholds": thresholds(game, lv, cfg), "max": max_levels(cfg),
            "items": arcade_content.serve(user, game, getattr(user, "grade", None))}


def finish(user, play_id, score, level=0, stats=None) -> dict:
    cfg = get_config()
    try:
        play_id = int(play_id)
    except (TypeError, ValueError):
        raise ArcadeError("That game wasn't found.", 404)
    with transaction.atomic():
        play = ArcadePlay.objects.select_for_update().filter(pk=play_id, user=user).first()
        if not play:
            raise ArcadeError("That game wasn't found.", 404)
        name, ceiling, rate = GAMES.get(play.game, ("", 0, 0))
        if play.status == ArcadePlay.FINISHED:
            return result(play, cfg, already=True)
        now = timezone.now()
        seconds = max(1.0, (now - play.started_at).total_seconds())
        try:
            score = max(0, int(score))
        except (TypeError, ValueError):
            score = 0
        score = min(score, ceiling, int(seconds * rate) + 500)
        prev_best = (ArcadePlay.objects.filter(user=user, game=play.game, status=ArcadePlay.FINISHED)
                     .aggregate(b=Max("score"))["b"] or 0)
        play.score = score
        play.stats = {k: v for k, v in (stats or {}).items()
                      if isinstance(k, str) and isinstance(v, (int, float, str, bool))} if isinstance(stats, dict) else {}
        play.status = ArcadePlay.FINISHED
        play.finished_at = now

        # XP: from the score, capped per play and per day.
        a = cfg_arcade(cfg)
        start_today = engine.local_day_start(play.day, cfg)
        earned_today = engine.xp_since(user, "arcade", start_today) + engine.xp_since(user, "arcade_mix", start_today)
        room = max(0, int(a.get("xp_daily_cap", 600)) - earned_today)
        xp = min(XP_PER_PLAY_MAX, score // XP_PER_POINTS, room)
        play.xp = engine.award_xp(user, xp, "arcade", f"arcade:{play.pk}") if xp else 0
        play.save()

        # Levels: stars for this level; passing the next level moves you up.
        lv = play.level or 1
        stars = stars_for(score, play.game, lv, cfg)
        prog = ArcadeProgress.objects.select_for_update().get_or_create(
            user=user, game=play.game, season=season_key(play.day))[0]
        before = prog.cleared
        if stars:
            prog.stars[str(lv)] = max(stars, int(prog.stars.get(str(lv), 0)))
            if lv == prog.cleared + 1:
                prog.cleared = lv
                if lv >= max_levels(cfg) and not prog.mastered_at:
                    prog.mastered_at = now
            prog.save()
        level_up = {"played": lv, "stars": stars, "passed": stars > 0, "up": prog.cleared > before,
                    "mastered_now": prog.cleared > before and prog.cleared >= max_levels(cfg)}

        # Daily Mix: all three of today's games finished -> one bonus.
        mix = daily_mix(play.day, cfg)
        done = set(ArcadePlay.objects.filter(user=user, day=play.day, status=ArcadePlay.FINISHED, game__in=mix)
                   .values_list("game", flat=True))
        mix_bonus = 0
        if play.game in mix and set(mix) <= done:
            mix_bonus = engine.award_xp(user, int(a.get("daily_mix_bonus", 60)), "arcade_mix",
                                        f"arcade_mix:{user.pk}:{play.day.isoformat()}")
    return result(play, cfg, prev_best=prev_best, mix_bonus=mix_bonus, level_up=level_up)


def result(play, cfg, prev_best=None, mix_bonus=0, already=False, level_up=None) -> dict:
    user = play.user
    best = (ArcadePlay.objects.filter(user=user, game=play.game, status=ArcadePlay.FINISHED)
            .aggregate(b=Max("score"))["b"] or 0)
    week = (ArcadePlay.objects.filter(game=play.game, status=ArcadePlay.FINISHED, finished_at__gte=_week_start(cfg))
            .values("user_id").annotate(b=Max("score")))
    mine = next((r["b"] for r in week if r["user_id"] == user.pk), 0)
    rank = 1 + sum(1 for r in week if r["b"] > mine) if mine else None
    prof = engine.profile_for(user)
    mix = daily_mix(play.day, cfg)
    done = set(ArcadePlay.objects.filter(user=user, day=play.day, status=ArcadePlay.FINISHED, game__in=mix)
               .values_list("game", flat=True))
    return {
        "game": play.game, "score": play.score, "xp": play.xp, "mix_bonus": mix_bonus,
        "best": best, "new_best": prev_best is not None and play.score > prev_best and play.score > 0,
        "first_play": prev_best == 0 and not already,
        "week_rank": rank, "week_players": len(week),
        "level": level_for(prof.xp, cfg), "streak": day_streak(user, engine.local_today(cfg)),
        "mix": {"games": mix, "done": [g for g in mix if g in done]},
        "plays_left": plays_left(user, play.game, cfg),
        "premium": is_premium(user),
        "level_result": level_up or {"played": play.level, "stars": stars_for(play.score, play.game, play.level or 1, cfg),
                                     "passed": False, "up": False, "mastered_now": False},
        "levels": level_card(user, play.game, cfg, is_premium(user)),
        "season": season_info(cfg),
    }


def hub(user) -> dict:
    cfg = get_config()
    today = engine.local_today(cfg)
    mine = {r["game"]: r for r in ArcadePlay.objects.filter(user=user, status=ArcadePlay.FINISHED)
            .values("game").annotate(best=Max("score"), plays=Count("id"))}
    mix = daily_mix(today, cfg)
    done = set(ArcadePlay.objects.filter(user=user, day=today, status=ArcadePlay.FINISHED, game__in=mix)
               .values_list("game", flat=True))
    prof = engine.profile_for(user)
    left = plays_left_by_game(user, cfg)
    premium = is_premium(user)
    season = season_info(cfg)
    progs = {p.game: p for p in ArcadeProgress.objects.filter(user=user, season=season["key"])}
    mastered = dict(ArcadeProgress.objects.filter(user=user, mastered_at__isnull=False)
                    .values_list("game").annotate(n=Count("id")))
    featured = cfg_arcade(cfg).get("featured") or ""
    games = [{"key": k, "name": GAMES[k][0], "best": mine.get(k, {}).get("best", 0),
              "plays": mine.get(k, {}).get("plays", 0), "left": left.get(k, 0),
              "levels": level_card(user, k, cfg, premium, progs.get(k) or False),
              "crowns": mastered.get(k, 0)} for k in enabled_games(cfg)]
    if trivia_enabled(cfg):
        games.insert(0, trivia_tile(user, cfg, premium, progs, mastered))
    return {
        "enabled": cfg_arcade(cfg).get("enabled", True),
        "games": games, "season": season,
        "featured": featured if featured in [g["key"] for g in games] else "",
        "season_stars": sum(g["levels"]["stars"] for g in games),
        "season_cleared": sum(g["levels"]["cleared"] for g in games),
        "mix": {"games": mix, "done": [g for g in mix if g in done],
                "bonus": int(cfg_arcade(cfg).get("daily_mix_bonus", 60))},
        "streak": day_streak(user, today),
        "plays_per_game": plays_allowed(user, cfg), "premium": premium,
        "premium_plays_per_game": plays_allowed_premium(cfg),
        "rounds_left": sum(left.values()),
        "trivia_enabled": trivia_enabled(cfg),
        "level": level_for(prof.xp, cfg), "grade": getattr(user, "grade", None),
    }


def board(user, game: str, scope: str = "week") -> dict:
    from django.contrib.auth import get_user_model
    from .models import TriviaProfile
    from .views import display_name
    cfg = get_config()
    if game not in GAMES and game != TRIVIA:
        raise ArcadeError("Unknown game.", 404)
    hidden = set(TriviaProfile.objects.filter(show_on_leaderboard=False).values_list("user_id", flat=True))
    if scope == "season":           # furthest up the levels this season, stars break ties
        season = season_info(cfg)["key"]
        rows_ = ArcadeProgress.objects.filter(game=game, season=season, cleared__gt=0).values("user_id", "cleared", "stars")
        ranked = sorted(((r["user_id"], r["cleared"], sum(int(v) for v in (r["stars"] or {}).values())) for r in rows_),
                        key=lambda x: (-x[1], -x[2]))
        pairs = [(u, c * 1000 + st) for u, c, st in ranked if u not in hidden or u == user.pk]
    else:
        pairs = None
    if pairs is None and game == TRIVIA:      # weekly: best Quick Play score
        from .models import TriviaGame
        pairs = [(r["user_id"], r["b"]) for r in
                 TriviaGame.objects.filter(mode__in=TRIVIA_LEVEL_MODES, status=TriviaGame.FINISHED,
                                           finished_at__gte=_week_start(cfg))
                 .values("user_id").annotate(b=Max("score")).order_by("-b")
                 if r["user_id"] not in hidden or r["user_id"] == user.pk]
    pairs = pairs if pairs is not None else [(r["user_id"], r["b"]) for r in
             ArcadePlay.objects.filter(game=game, status=ArcadePlay.FINISHED, finished_at__gte=_week_start(cfg))
             .values("user_id").annotate(b=Max("score")).order_by("-b")
             if r["user_id"] not in hidden or r["user_id"] == user.pk]
    users = {u.pk: u for u in get_user_model().objects.filter(pk__in=[u for u, _ in pairs[:50]] + [user.pk])}
    rows, you = [], None
    for i, (uid, b) in enumerate(pairs, start=1):
        if i <= 50:
            rows.append({"rank": i, "name": display_name(users[uid]) if uid in users else "Player",
                         "grade": getattr(users.get(uid), "grade", None), "value": b, "you": uid == user.pk,
                         **({"level": b // 1000, "stars": b % 1000} if scope == "season" else {})})
        if uid == user.pk:
            you = {"rank": i, "value": b, **({"level": b // 1000, "stars": b % 1000} if scope == "season" else {})}
    return {"game": game, "name": GAMES[game][0] if game in GAMES else "Trivia", "rows": rows, "you": you, "scope": scope}
