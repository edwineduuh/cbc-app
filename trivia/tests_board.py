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
