import datetime
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from . import arcade, engine
from .config import save_config
from .models import ArcadePlay, TriviaProfile
from .tests import client_for

User = get_user_model()


class Arcade(TestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()
        self.kid = User.objects.create_user("ak", "ak@example.invalid", "pw-12345!", role="student", grade=7)
        self.c = client_for(self.kid)

    def start(self, game="colour-clash", code=201):
        r = self.c.post("/api/trivia/arcade/start/", {"game": game}, format="json")
        self.assertEqual(r.status_code, code, r.content)
        return r.json()

    def finish(self, pid, score, ago=60):
        ArcadePlay.objects.filter(pk=pid).update(started_at=timezone.now() - datetime.timedelta(seconds=ago))
        return self.c.post("/api/trivia/arcade/finish/", {"play_id": pid, "score": score}, format="json").json()

    def test_free_players_get_one_round_of_each_game_a_day(self):
        self.assertEqual(self.start("fuse")["plays_left"], 0)
        r = self.start("fuse", code=402)               # quitting never refunds it
        self.assertIn("Premium", r["error"])
        self.start("rush-sums")                        # every other game still has its round
        left = {g["key"]: g["left"] for g in self.c.get("/api/trivia/arcade/").json()["games"]}
        self.assertEqual(left["fuse"], 0)
        self.assertEqual(left["colour-clash"], 1)

    def test_premium_is_capped_too(self):
        with mock.patch("library.entitlements.has_student_premium", return_value=True):
            for i in range(5):
                self.assertEqual(self.start("fuse")["plays_left"], 4 - i)
            r = self.start("fuse", code=429)
            self.assertIn("midnight", r["error"])

    def test_score_is_clamped_to_time_and_ceiling_and_pays_xp_once(self):
        pid = self.start()["play_id"]
        r = self.finish(pid, 10 ** 9, ago=10)          # impossible in 10 seconds
        self.assertLessEqual(r["score"], 12 * 900 + 500)          # 10 s + test-run slack
        self.assertLess(r["score"], 60000)
        self.assertEqual(r["xp"], min(60, r["score"] // 100))
        again = self.c.post("/api/trivia/arcade/finish/", {"play_id": pid, "score": 5}, format="json").json()
        self.assertEqual(again["score"], r["score"])
        self.assertEqual(TriviaProfile.objects.get(user=self.kid).xp, r["xp"])

    def test_new_best_and_streak(self):
        save_config({"arcade": {"free_plays_per_game": 3}})
        r1 = self.finish(self.start()["play_id"], 1000)
        self.assertTrue(r1["first_play"])
        self.assertEqual(r1["streak"], 1)
        r2 = self.finish(self.start()["play_id"], 2000)
        self.assertTrue(r2["new_best"])
        self.assertEqual(r2["best"], 2000)
        self.assertEqual(r2["week_rank"], 1)

    def test_daily_mix_bonus_once_all_three_are_done(self):
        mix = arcade.daily_mix(engine.local_today())
        bonus = 0
        for g in mix:
            bonus += self.finish(self.start(g)["play_id"], 500)["mix_bonus"]
        self.assertEqual(bonus, 60)

    def test_unknown_game_and_other_players_plays_are_refused(self):
        self.start("not-a-game", code=404)
        pid = self.start()["play_id"]
        other = User.objects.create_user("ok", "ok@example.invalid", "pw-12345!", role="student", grade=7)
        r = client_for(other).post("/api/trivia/arcade/finish/", {"play_id": pid, "score": 5}, format="json")
        self.assertEqual(r.status_code, 404)

    def test_hub_and_board(self):
        self.finish(self.start()["play_id"], 1500)
        h = self.c.get("/api/trivia/arcade/").json()
        self.assertEqual(len(h["games"]), len(arcade.enabled_games()) + 1)  # + Trivia; retired games are off
        self.assertNotIn("grid-hunt", [g["key"] for g in h["games"]])
        self.assertIn("riddles", [g["key"] for g in h["games"]])
        self.assertEqual(next(g for g in h["games"] if g["key"] == "colour-clash")["best"], 1500)
        self.assertEqual(len(h["mix"]["games"]), 3)
        b = self.c.get("/api/trivia/arcade/board/?game=colour-clash").json()
        self.assertEqual(b["you"]["rank"], 1)
