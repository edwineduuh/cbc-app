from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from .board import win_xp

User = get_user_model()


class BoardGames(TestCase):
    def setUp(self):
        self.u = User.objects.create_user("bg", "bg@example.invalid", "pw-12345!", role="student", grade=7)
        self.c = APIClient(HTTP_HOST="localhost")
        self.c.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.u).access_token}")

    def post(self, path, body):
        return self.c.post(f"/api/trivia/board/{path}", body, format="json")

    def test_levels_unlock_in_order_and_wins_pay_once_a_day(self):
        s = self.c.get("/api/trivia/board/chess/").json()
        self.assertEqual(s["unlocked"], 1)
        self.assertEqual(self.post("chess/result/", {"level": 2, "result": "win"}).status_code, 409)
        r = self.post("chess/result/", {"level": 1, "result": "win"}).json()
        self.assertEqual(r["xp"], win_xp(1))
        self.assertTrue(r["unlocked_now"])
        self.assertEqual(r["unlocked"], 2)
        self.assertEqual(self.post("chess/result/", {"level": 1, "result": "win"}).json()["xp"], 0)   # same level, same day
        r = self.post("chess/result/", {"level": 2, "result": "loss"}).json()
        self.assertEqual((r["wins"], r["losses"], r["xp"]), (2, 1, 0))
        self.assertEqual(self.c.get("/api/trivia/board/draughts/").json()["unlocked"], 1)           # games are separate

    def test_tutorial_lessons_pay_once(self):
        self.assertEqual(self.post("draughts/tutorial/", {"step": "move"}).json()["xp"], 10)
        r = self.post("draughts/tutorial/", {"step": "move"}).json()
        self.assertEqual((r["xp"], r["tutorial"]), (0, ["move"]))

    def test_bad_input(self):
        self.assertEqual(self.c.get("/api/trivia/board/ludo/").status_code, 404)
        self.assertEqual(self.post("chess/result/", {"level": 9, "result": "win"}).status_code, 400)
        self.assertEqual(APIClient(HTTP_HOST="localhost").get("/api/trivia/board/chess/").status_code, 401)


@patch("trivia.board.premium", new=lambda user: True)
class OnlineMatches(TestCase):
    def setUp(self):
        self.a = User.objects.create_user("ma", "ma@example.invalid", "pw-12345!", role="student", grade=7, first_name="Amani")
        self.b = User.objects.create_user("mb", "mb@example.invalid", "pw-12345!", role="student", grade=7, first_name="Baraka")
        self.ca, self.cb = APIClient(HTTP_HOST="localhost"), APIClient(HTTP_HOST="localhost")
        self.ca.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.a).access_token}")
        self.cb.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(self.b).access_token}")

    def new(self, game="chess", **body):
        r = self.ca.post(f"/api/trivia/board/{game}/matches/", body, format="json")
        self.assertEqual(r.status_code, 201)
        code = r.json()["code"]
        self.assertEqual(self.cb.post(f"/api/trivia/board/match/{code}/join/").json()["you"], "b")
        return code

    def mv(self, client, code, move, ply=None):
        body = {"move": move}
        if ply is not None:
            body["ply"] = ply
        return client.post(f"/api/trivia/board/match/{code}/move/", body, format="json")

    def test_a_friend_joins_by_code_and_the_server_checks_every_move(self):
        code = self.new()
        m = self.cb.get(f"/api/trivia/board/match/{code.lower()}/").json()          # codes aren't case-sensitive
        self.assertEqual((m["white"], m["black"], m["status"]), ("Amani", "Baraka", "active"))
        self.assertEqual(self.mv(self.cb, code, "e7e5").status_code, 409)           # not black's turn
        self.assertEqual(self.mv(self.ca, code, "e2e5").status_code, 400)           # not a legal move
        self.assertEqual(self.mv(self.ca, code, "e2e4", ply=3).status_code, 409)    # stale screen
        # Fool's mate, the other way round: black mates in 2.
        for client, u in ((self.ca, "f2f3"), (self.cb, "e7e5"), (self.ca, "g2g4")):
            self.assertEqual(self.mv(client, code, u).status_code, 200)
        r = self.mv(self.cb, code, "d8h4").json()
        self.assertEqual((r["status"], r["result"], r["reason"], r["xp"]), ("over", "b", "checkmate", 15))
        self.assertEqual(self.mv(self.ca, code, "a2a3").status_code, 409)           # game over
        self.assertEqual(self.cb.get(f"/api/trivia/board/match/{code}/").json()["xp"], 15)            # the winner sees it later too
        self.assertEqual(self.ca.get(f"/api/trivia/board/match/{code}/").json()["xp"], 0)
        stats = self.cb.get("/api/trivia/board/chess/").json()["friend"]
        self.assertEqual(stats["wins"], 1)
        # A third player can't see or join a running game.
        c3 = APIClient(HTTP_HOST="localhost")
        u3 = User.objects.create_user("mc", "mc@example.invalid", "pw-12345!", role="student", grade=7)
        c3.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(u3).access_token}")
        self.assertEqual(c3.get(f"/api/trivia/board/match/{code}/").status_code, 404)
        self.assertEqual(c3.post(f"/api/trivia/board/match/{code}/join/").status_code, 409)
        # Rematch swaps colours, and both players land in the same new game.
        r1 = self.ca.post(f"/api/trivia/board/match/{code}/rematch/").json()
        r2 = self.cb.post(f"/api/trivia/board/match/{code}/rematch/").json()
        self.assertEqual(r1["code"], r2["code"])
        self.assertEqual((r1["you"], r2["you"], r1["status"]), ("b", "w", "active"))

    def test_friend_wins_pay_a_few_times_per_opponent_per_day(self):
        paid = []
        for _ in range(4):
            code = self.new()
            paid.append(self.cb.post(f"/api/trivia/board/match/{code}/resign/").json().get("result"))
        self.assertEqual(paid, ["w"] * 4)
        from .models import TriviaXP
        self.assertEqual(TriviaXP.objects.filter(user=self.a, key__contains=":friend:").count(), 3)

    def test_draughts_moves_follow_the_rules(self):
        code = self.new("draughts", rules="street")
        # White man from row 5 col 0 (index 40) to row 4 col 1 (33).
        self.assertEqual(self.mv(self.ca, code, {"from": 40, "path": [24]}).status_code, 400)   # too far
        r = self.mv(self.ca, code, {"from": 40, "path": [33]})
        self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json()["turn"], r.json()["state"][33]), ("b", "w"))
        r = self.mv(self.cb, code, {"from": 17, "path": [24]})                            # black steps in front
        self.assertEqual(r.status_code, 200)
        moves = self.cb.get(f"/api/trivia/board/match/{code}/").json()          # both players see the same game
        self.assertEqual(moves["ply"], 2)

    def test_cancel_an_invitation_nobody_joined(self):
        code = self.ca.post("/api/trivia/board/chess/matches/", {}, format="json").json()["code"]
        self.assertEqual(self.ca.get("/api/trivia/board/chess/matches/").json()["waiting"][0]["code"], code)
        self.assertTrue(self.ca.post(f"/api/trivia/board/match/{code}/resign/").json()["cancelled"])
        self.assertEqual(self.cb.post(f"/api/trivia/board/match/{code}/join/").status_code, 404)



class Hints(TestCase):
    def test_hints_cost_xp_and_stop_when_you_run_out(self):
        from .models import BoardGameStat, TriviaProfile
        from . import engine
        u = User.objects.create_user("hx", "hx@example.invalid", "pw-12345!", role="student", grade=7)
        c = APIClient(HTTP_HOST="localhost")
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(u).access_token}")
        self.assertEqual(c.post("/api/trivia/board/chess/hint/").status_code, 402)          # no XP yet
        engine.award_xp(u, 12, "test", "test:hx")
        self.assertEqual(c.post("/api/trivia/board/chess/hint/").json()["xp"], 7)
        self.assertEqual(c.post("/api/trivia/board/chess/hint/").json()["xp"], 2)
        self.assertEqual(c.post("/api/trivia/board/chess/hint/").status_code, 402)          # 2 XP left: not enough
        self.assertEqual(TriviaProfile.objects.get(user=u).xp, 2)
        self.assertEqual(BoardGameStat.objects.get(user=u, game="chess").hints_used, 2)


@patch("trivia.board.premium", new=lambda user: True)
class DraughtsRules(TestCase):
    """The server's rules match the documented rule sets (and the browser's)."""
    def board(self, pieces):
        b = ["."] * 64
        for (r, c), p in pieces.items():
            b[r * 8 + c] = p
        return "".join(b)

    def test_street_rules_are_east_african_drafti(self):
        from .draughts_rules import RULES, legal_moves
        b = self.board({(2, 1): "w", (1, 2): "b", (2, 5): "b"})
        moves = [(m["path"], m["caps"], m["crown"]) for m in legal_moves(b, "w", RULES["street"])]
        self.assertEqual(moves, [([3], [10], True)])                 # reaching the far row mid-capture ends the move
        self.assertEqual([m["path"] for m in legal_moves(self.board({(4, 3): "w", (5, 2): "b"}), "w", RULES["street"])], [[26], [28]])  # men never capture backwards
        fly = legal_moves(self.board({(7, 0): "W"}), "w", RULES["street"])
        self.assertEqual(sorted(m["path"][0] for m in fly), [7, 14, 21, 28, 35, 42, 49])   # kings fly along the diagonal

    def test_street_equal_kings_draw(self):
        from . import draughts_rules as dr
        self.assertTrue(dr.equal_kings(self.board({(7, 0): "W", (0, 7): "B"})))
        self.assertFalse(dr.equal_kings(self.board({(7, 0): "W", (0, 7): "B", (0, 5): "B"})))
        self.assertFalse(dr.equal_kings(self.board({(7, 0): "W", (0, 7): "b"})))

    def test_classic_rules_are_english_draughts(self):
        from .draughts_rules import RULES, legal_moves
        b = self.board({(2, 1): "w", (1, 2): "b", (2, 5): "b"})
        self.assertEqual([(m["path"], m["crown"]) for m in legal_moves(b, "w", RULES["classic"])], [([3], True)])   # crowning ends the move
        self.assertEqual([m["path"] for m in legal_moves(self.board({(4, 3): "w", (5, 2): "b"}), "w", RULES["classic"])], [[26], [28]])
        self.assertEqual([m["path"] for m in legal_moves(self.board({(7, 0): "W", (4, 3): "b"}), "w", RULES["classic"])], [[49]])

    def test_classic_online_games_start_with_dark(self):
        a = User.objects.create_user("da", "da@example.invalid", "pw-12345!", role="student", grade=7)
        c = APIClient(HTTP_HOST="localhost")
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(a).access_token}")
        self.assertEqual(c.post("/api/trivia/board/draughts/matches/", {"rules": "classic"}, format="json").json()["turn"], "b")
        self.assertEqual(c.post("/api/trivia/board/draughts/matches/", {"rules": "street"}, format="json").json()["turn"], "w")


class DraughtsRulesAudit(TestCase):
    """Rules checked against the East African drafti (street) and English (classic) rulebooks."""
    def board(self, pieces):
        b = ["."] * 64
        for (r, c), p in pieces.items():
            b[r * 8 + c] = p
        return "".join(b)

    def test_flying_king_must_land_where_it_keeps_capturing(self):
        from . import draughts_rules as dr
        b = self.board({(7, 0): "W", (5, 2): "b", (2, 3): "b"})
        moves = dr.legal_moves(b, "w", dr.RULES["street"])
        self.assertTrue(moves and all(len(m["caps"]) == 2 for m in moves), moves)
        free = dr.legal_moves(self.board({(7, 0): "W", (5, 2): "b"}), "w", dr.RULES["street"])
        self.assertEqual(sorted(m["path"][0] for m in free), [7, 14, 21, 28, 35])

    def test_draws(self):
        from . import draughts_rules as dr
        self.assertIsNone(dr.draw_reason([], "street", "w"))
        # men moving back and forth is impossible; build a repetition with kings from a custom start
        b0 = self.board({(7, 2): "W", (7, 6): "W", (0, 5): "B"})
        orig = dr.initial
        dr.initial = lambda: b0
        try:
            seq = [(58, 51), (5, 12), (51, 58), (12, 5)] * 2
            moves = [{"from": f, "path": [t], "caps": [], "crown": False} for f, t in seq]
            self.assertEqual(dr.draw_reason(moves, "street", "w"), "same position three times")
            self.assertIsNone(dr.draw_reason(moves[:4], "street", "w"))
        finally:
            dr.initial = orig


class PaywallAndHearts(TestCase):
    def setUp(self):
        from django.contrib.auth import get_user_model
        from .tests import client_for
        self.u = get_user_model().objects.create_user(username="pw", email="pw@t.local", password="x12345678!")
        self.c = client_for(self.u)

    def test_free_levels_online_and_hearts(self):
        from unittest.mock import patch
        from .models import BoardGameStat, TriviaProfile
        BoardGameStat.objects.create(user=self.u, game="chess", level_beaten=2)
        r = self.c.post("/api/trivia/board/chess/result/", {"level": 3, "result": "win"}, format="json")
        self.assertEqual(r.status_code, 403)
        self.assertTrue(r.json()["paywall"])
        self.assertEqual(self.c.post("/api/trivia/board/chess/matches/", {}, format="json").status_code, 403)
        h = self.c.get("/api/trivia/board/hearts/").json()
        self.assertEqual(h["hearts"], 5)
        for k in range(6):
            h = self.c.post("/api/trivia/board/hearts/").json()
        self.assertEqual(h["hearts"], 0)
        self.assertGreater(h["next_in"], 0)
        import datetime
        TriviaProfile.objects.filter(user=self.u).update(hearts_at=TriviaProfile.objects.get(user=self.u).hearts_at - datetime.timedelta(hours=9))
        self.assertEqual(self.c.get("/api/trivia/board/hearts/").json()["hearts"], 2)     # one back every 4 hours
        with patch("library.entitlements.has_student_premium", return_value=True):
            self.assertTrue(self.c.get("/api/trivia/board/hearts/").json()["unlimited"])
            self.assertEqual(self.c.post("/api/trivia/board/chess/result/", {"level": 3, "result": "win"}, format="json").status_code, 200)

    def test_trial_on_signup_once_per_phone(self):
        from django.contrib.auth import get_user_model
        from users.signals import start_trial
        U = get_user_model()
        a = U.objects.create_user(username="ta", email="ta@t.local", password="x", parent_phone="254700000001")
        start_trial(a)
        self.assertTrue(a.in_trial)
        from library.entitlements import has_student_premium
        self.assertTrue(has_student_premium(a))
        b = U.objects.create_user(username="tb", email="tb@t.local", password="x", parent_phone="254700000001")
        start_trial(b)
        self.assertFalse(b.in_trial)
        self.assertFalse(self.u.in_trial)                    # accounts made outside signup get no trial
