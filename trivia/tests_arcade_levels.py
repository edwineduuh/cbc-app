import datetime
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from . import arcade, arcade_content
from .config import save_config
from .models import ArcadeItem, ArcadePlay, ArcadeProgress, ArcadeSeen
from .tests import client_for

User = get_user_model()
PREMIUM = "library.entitlements.has_student_premium"


class Levels(TestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()
        save_config({"arcade": {"free_plays_per_game": 50, "premium_plays_per_game": 50,
                                "targets": {"fuse": [1000, 4000]}, "levels_per_season": 30, "free_level_cap": 5}})
        self.kid = User.objects.create_user("lv", "lv@example.invalid", "pw-12345!", role="student", grade=7)
        self.c = client_for(self.kid)

    def play(self, score, game="fuse"):
        s = self.c.post("/api/trivia/arcade/start/", {"game": game}, format="json").json()
        ArcadePlay.objects.filter(pk=s["play_id"]).update(started_at=timezone.now() - datetime.timedelta(seconds=120))
        r = self.c.post("/api/trivia/arcade/finish/", {"play_id": s["play_id"], "score": score, "level": 99},
                        format="json").json()
        return s, r

    def test_targets_rise_from_first_to_last_level(self):
        self.assertEqual(arcade.target("fuse", 1), 1000)
        self.assertEqual(arcade.target("fuse", 30), 4000)
        self.assertTrue(all(arcade.target("fuse", i) <= arcade.target("fuse", i + 1) for i in range(1, 30)))
        self.assertEqual(arcade.tier(1), "Bronze")
        self.assertEqual(arcade.tier(15), "Silver")
        self.assertEqual(arcade.tier(30), "Gold")

    def test_pass_moves_up_fail_stays_and_client_level_is_ignored(self):
        s, r = self.play(500)
        self.assertEqual(s["level"], 1)
        self.assertFalse(r["level_result"]["passed"])
        s, r = self.play(2000)                        # 2x target = 3 stars
        self.assertEqual(r["level_result"]["stars"], 3)
        self.assertTrue(r["level_result"]["up"])
        self.assertEqual(r["levels"]["next"], 2)
        self.assertEqual(ArcadePlay.objects.get(pk=s["play_id"]).level, 1)

    def test_free_players_stop_at_the_cap_premium_climbs_and_masters(self):
        for _ in range(6):
            self.play(10 ** 4)
        prog = ArcadeProgress.objects.get(user=self.kid, game="fuse")
        self.assertEqual(prog.cleared, 5)
        s, _ = self.play(10 ** 4)
        self.assertEqual(s["level"], 5)
        self.assertTrue(s["locked"])
        with mock.patch(PREMIUM, return_value=True):
            for _ in range(30):
                s, r = self.play(10 ** 4)
            prog.refresh_from_db()
            self.assertEqual(prog.cleared, 30)
            self.assertIsNotNone(prog.mastered_at)
            hub = self.c.get("/api/trivia/arcade/").json()
            fuse = next(g for g in hub["games"] if g["key"] == "fuse")
            self.assertTrue(fuse["levels"]["mastered"])
            self.assertEqual(fuse["crowns"], 1)
            self.assertIn("days_left", hub["season"])

    def test_new_month_starts_a_new_season(self):
        self.play(10 ** 4)
        ArcadeProgress.objects.filter(user=self.kid).update(season="2000-01")
        s, _ = self.play(0)
        self.assertEqual(s["level"], 1)

    def test_season_board_ranks_by_level_then_stars(self):
        other = User.objects.create_user("lv2", "lv2@example.invalid", "pw-12345!", role="student", grade=7)
        season = arcade.season_info()["key"]
        ArcadeProgress.objects.create(user=other, game="fuse", season=season, cleared=3, stars={"1": 3, "2": 3, "3": 3})
        ArcadeProgress.objects.create(user=self.kid, game="fuse", season=season, cleared=4, stars={"1": 1, "2": 1, "3": 1, "4": 1})
        b = self.c.get("/api/trivia/arcade/board/?game=fuse&scope=season").json()
        self.assertEqual(b["rows"][0]["level"], 4)
        self.assertTrue(b["rows"][0]["you"])


class Content(TestCase):
    def setUp(self):
        self.kid = User.objects.create_user("ct", "ct@example.invalid", "pw-12345!", role="student", grade=5)

    def test_seeded_content_exists(self):
        for g in arcade_content.SCHEMAS:
            self.assertGreater(ArcadeItem.objects.filter(game=g, status="live").count(), 0, g)

    def test_no_repeats_until_the_pool_is_used_up(self):
        ArcadeItem.objects.filter(game="who-am-i").delete()
        for i in range(20):
            ArcadeItem.objects.create(game="who-am-i", kind="animal", data={"a": f"A{i}", "c": ["1", "2", "3", "4"]})
        a = [x["id"] for x in arcade_content.serve(self.kid, "who-am-i")[:8]]
        b = [x["id"] for x in arcade_content.serve(self.kid, "who-am-i")[:8]]
        self.assertFalse(set(a) & set(b))
        c = [x["id"] for x in arcade_content.serve(self.kid, "who-am-i")[:8]]   # only 4 fresh left -> cycle restarts
        self.assertEqual(len(set(c)), 8)
        fresh = set(ArcadeItem.objects.filter(game="who-am-i").values_list("id", flat=True)) - set(a) - set(b)
        self.assertTrue(fresh <= set(c))                     # the 4 never-seen ones come first
        self.assertEqual(ArcadeSeen.objects.filter(user=self.kid, game="who-am-i").count(), 8)

    def test_grade_range_and_drafts_are_respected(self):
        ArcadeItem.objects.filter(game="fuse").delete()
        ArcadeItem.objects.create(game="fuse", data={"s": "Hard", "v": True}, min_grade=9)
        ArcadeItem.objects.create(game="fuse", data={"s": "Draft", "v": True}, status="draft")
        ArcadeItem.objects.create(game="fuse", data={"s": "Ok", "v": False})
        self.assertEqual([x["s"] for x in arcade_content.serve(self.kid, "fuse", grade=5)], ["Ok"])

    def test_clean_rejects_bad_items(self):
        with self.assertRaises(arcade_content.ContentError):
            arcade_content.clean("who-am-i", {"a": "X", "c": ["only one"]})
        with self.assertRaises(arcade_content.ContentError):
            arcade_content.clean("closest-wins", {"q": "Q", "a": 900, "min": 0, "max": 100})
        g = arcade_content.clean("grid-hunt", {"theme": "T", "words": ["lion", "ze bra", "x", "hippo", "rhino", "tiger",
                                                                       "camel", "snake", "eagle", "shark"]})
        self.assertIn("ZEBRA", g["words"])
        self.assertNotIn("X", g["words"])


class AdminArcade(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user("ad", "ad@example.invalid", "pw-12345!", role="admin",
                                              is_staff=True, is_superuser=True)
        self.c = client_for(self.admin)

    def test_crud_bulk_import_insights(self):
        r = self.c.post("/api/admin/trivia/arcade/items/", {"game": "fuse", "data": {"s": "Cats purr.", "v": True},
                                                             "status": "draft"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        pid = r.json()["id"]
        r = self.c.post("/api/admin/trivia/arcade/items/bulk/", {"ids": [pid], "action": "publish"}, format="json")
        self.assertEqual(ArcadeItem.objects.get(pk=pid).status, "live")
        csv_text = "kind,a,c\nanimal,Zebra,Striped|Grazes|Africa|Black and white\nanimal,Bad,one\n"
        r = self.c.post("/api/admin/trivia/arcade/items/import/", {"game": "who-am-i", "text": csv_text}, format="json").json()
        self.assertEqual(r["created"], 1)
        self.assertEqual(len(r["errors"]), 1)
        lst = self.c.get("/api/admin/trivia/arcade/items/?game=who-am-i&status=draft&q=zebra").json()
        self.assertEqual(lst["total"], 1)
        ins = self.c.get("/api/admin/trivia/arcade/insights/").json()
        self.assertEqual(len(ins["games"]), len(arcade.GAMES) + 1)      # + Trivia
        r = self.c.post("/api/admin/trivia/arcade/autotune/", {}, format="json").json()
        self.assertIn("fuse", r["skipped"])
        self.assertEqual(self.c.delete(f"/api/admin/trivia/arcade/items/{pid}/").status_code, 204)

    def test_ai_drafts_are_checked_and_deduplicated(self):
        fake = {"items": [{"s": "Kenya has 47 counties.", "v": True}, {"s": "New fact here.", "v": False}, {"x": 1}]}
        with mock.patch("questions.generation.generate_json", return_value=fake):
            r = self.c.post("/api/admin/trivia/arcade/items/draft/", {"game": "fuse", "n": 3}, format="json").json()
        self.assertEqual(r["created"], 1)
        self.assertEqual(r["items"][0]["status"], "draft")


from .tests import Base as TriviaBase  # noqa: E402


class TriviaIsOneOfTheGames(TriviaBase):
    def test_quick_play_climbs_the_trivia_ladder_and_shows_in_the_hub(self):
        save_config({"arcade": {"targets": {"trivia": [500, 2000]}}})
        _, last = self.play(right=True)                       # 10 easy right = 1000+ points
        lr = last["results"]["level_result"]
        self.assertTrue(lr["passed"])
        self.assertEqual(lr["played"], 1)
        self.assertTrue(lr["up"])
        _, last = self.play(right=False)
        self.assertFalse(last["results"]["level_result"]["passed"])
        hub = self.c.get("/api/trivia/arcade/").json()
        self.assertEqual(hub["games"][0]["key"], "trivia")
        self.assertEqual(hub["games"][0]["levels"]["cleared"], 1)
        b = self.c.get("/api/trivia/arcade/board/?game=trivia").json()
        self.assertTrue(b["rows"][0]["you"])

    def test_admin_can_switch_trivia_off_in_the_hub(self):
        save_config({"arcade": {"disabled": ["trivia"]}})
        hub = self.c.get("/api/trivia/arcade/").json()
        self.assertNotIn("trivia", [g["key"] for g in hub["games"]])


class TriviaModesThatCount(TriviaBase):
    def test_daily_and_survival_count_category_does_not(self):
        save_config({"arcade": {"targets": {"trivia": [300, 2000]}}})
        _, last = self.play(mode="daily", right=True)
        self.assertTrue(last["results"]["level_result"]["passed"])
        _, last = self.play(mode="survival", right=True)      # runs out of questions -> /finish/ response
        res = last.get("results", last)
        self.assertIsNotNone(res["level_result"])
        _, last = self.play(mode="category", right=True, category=self.sci.pk)
        self.assertIsNone(last["results"]["level_result"])


class Riddles(TestCase):
    def test_clean_seed_and_serve(self):
        from django.contrib.auth import get_user_model
        from . import arcade, arcade_content
        from .models import ArcadeItem
        d = arcade_content.clean("riddles", {"q": " What has keys? ", "a": "A piano", "w": ["a piano", "A map", "A map", "A door", "A diary", "x"], "h": "", "x": "Music"})
        self.assertEqual(d, {"q": "What has keys?", "a": "A piano", "w": ["A map", "A door", "A diary"], "x": "Music"})
        with self.assertRaises(arcade_content.ContentError):
            arcade_content.clean("riddles", {"q": "", "a": "x"})
        # the migration seeded the starter set, all three kinds, every one valid
        live = ArcadeItem.objects.filter(game="riddles", status="live")
        self.assertGreaterEqual(live.count(), 120)
        self.assertEqual(set(live.values_list("kind", flat=True)), {"classic", "kitendawili", "brain"})
        for it in live:
            self.assertEqual(arcade_content.clean("riddles", it.data)["a"], it.data["a"])
        u = get_user_model().objects.create_user(username="riddler", email="r@t.local", password="x12345678!")
        r = arcade.start(u, "riddles")
        self.assertEqual(len(r["items"][:8]), 8)
        self.assertTrue(all(i["q"] and i["a"] for i in r["items"]))
        with self.assertRaises(arcade.ArcadeError):
            arcade.start(u, "grid-hunt")          # retired: switched off
