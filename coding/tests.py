import contextlib
import io
import re
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from . import content, maze
from .models import CodingCertificate, CodingLesson, CodingProgress, CodingTrack

User = get_user_model()
PREMIUM = "library.entitlements.has_student_premium"


def client_for(user):
    c = APIClient(HTTP_HOST="localhost")
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}")
    return c


def run_python(code, stdin=""):
    """The same rules as the browser runner: run with stdin, capture stdout."""
    ns = {"__name__": "__main__"}
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf), mock.patch("sys.stdin", io.StringIO(stdin)):
        exec(compile(code, "<lesson>", "exec"), ns)
    return buf.getvalue(), ns


def passes(lesson_payload, code):
    for t in lesson_payload["tests"]:
        if t["type"] == "code_has":
            if not re.search(t["pattern"], code):
                return False, t["msg"]
            continue
        out, ns = run_python(code, t.get("input", ""))
        if t["type"] == "output" and out.strip() != t["expect"].strip():
            return False, f"expected {t['expect']!r} got {out!r}"
        if t["type"] == "contains" and t["expect"] not in out:
            return False, t["expect"]
        if t["type"] == "assert":
            with contextlib.redirect_stdout(io.StringIO()):
                exec(t["code"], ns)
    return True, ""


class Content(TestCase):
    def test_every_maze_solution_wins_with_three_stars(self):
        for m in content.MAZES:
            r = maze.run(m, m["solution"])
            self.assertTrue(r["ok"], m["title"])
            self.assertEqual(r["stars"], 3, m["title"])

    def test_every_python_solution_passes_its_tests_and_the_starter_does_not(self):
        lessons = content.PYTHON + [b for b in content.BUILD if b["kind"] == "python"]
        for p in lessons:
            ok, why = passes(p, p["solution"])
            self.assertTrue(ok, f"{p['title']}: {why}")
            try:
                ok, _ = passes(p, p["starter"])
            except Exception:
                ok = False
            self.assertFalse(ok, f"{p['title']}: the starter code already passes")

    def test_seeded(self):
        self.assertEqual(CodingTrack.objects.count(), 3)
        self.assertEqual(CodingLesson.objects.filter(track__key="quest").count(), len(content.MAZES))

    def test_maze_rules(self):
        lvl = content.MAZES[1]
        self.assertFalse(maze.run(lvl, [{"op": "move"}] * 5)["ok"])                       # walks into a wall
        self.assertIn("wall", maze.run(lvl, [{"op": "move"}] * 5)["reason"])
        forever = [{"op": "while", "cond": "not_goal", "body": [{"op": "left"}]}]
        self.assertIn("too long", maze.run(content.MAZES[12], forever)["reason"])
        self.assertIn("allow", maze.run(content.MAZES[0], [{"op": "repeat", "n": 4, "body": [{"op": "move"}]}])["reason"])
        gem = content.MAZES[10]
        self.assertFalse(maze.run(gem, [{"op": "move"}] * 3)["ok"])                       # skipped the gem


class Api(TestCase):
    def setUp(self):
        self.kid = User.objects.create_user("cd", "cd@example.invalid", "pw-12345!", role="student", grade=5,
                                            first_name="Neema", last_name="Wafula")
        self.c = client_for(self.kid)
        self.quest = CodingTrack.objects.get(key="quest")

    def lesson(self, n, track="quest"):
        return CodingLesson.objects.get(track__key=track, order=n)

    def test_home_recommends_by_grade(self):
        h = self.c.get("/api/coding/").json()
        self.assertEqual(h["recommended"], "quest")
        self.assertEqual(h["continue"]["order"], 1)
        self.assertEqual([t["key"] for t in h["tracks"]], ["quest", "python", "build"])

    def test_maze_pass_is_checked_by_the_server_and_pays_once(self):
        l1 = self.lesson(1)
        bad = self.c.post(f"/api/coding/lessons/{l1.id}/submit/", {"program": [{"op": "move"}]}, format="json").json()
        self.assertFalse(bad["passed"])
        good = self.c.post(f"/api/coding/lessons/{l1.id}/submit/", {"program": [{"op": "move"}] * 4}, format="json").json()
        self.assertTrue(good["passed"])
        self.assertEqual(good["stars"], 3)
        self.assertEqual(good["xp"], l1.xp + 15)
        again = self.c.post(f"/api/coding/lessons/{l1.id}/submit/", {"program": [{"op": "move"}] * 4}, format="json").json()
        self.assertEqual(again["xp"], 0)
        self.assertEqual(again["next"]["id"], self.lesson(2).id)
        self.assertEqual(self.c.get("/api/coding/").json()["streak"], 1)

    def test_lessons_past_the_free_ones_need_premium(self):
        l6 = self.lesson(6)
        r = self.c.get(f"/api/coding/lessons/{l6.id}/")
        self.assertEqual(r.status_code, 402)
        self.assertIn("lesson", r.json())
        with mock.patch(PREMIUM, return_value=True):
            r = self.c.get(f"/api/coding/lessons/{l6.id}/")
            self.assertEqual(r.status_code, 200)
            self.assertNotIn("solution", r.json()["payload"])

    def test_finishing_a_track_issues_a_public_certificate(self):
        with mock.patch(PREMIUM, return_value=True):
            for l in CodingLesson.objects.filter(track=self.quest):
                r = self.c.post(f"/api/coding/lessons/{l.id}/submit/", {"program": l.payload["solution"]}, format="json").json()
                self.assertTrue(r["passed"], l.title)
        self.assertTrue(r["certificate"])
        pub = APIClient(HTTP_HOST="localhost").get(f"/api/coding/certificates/{r['certificate']}/").json()
        self.assertEqual(pub["name"], "Neema Wafula")
        self.assertEqual(CodingCertificate.objects.count(), 1)

    def test_python_attempts_set_stars_and_hints_fall_back_without_ai(self):
        l = self.lesson(1, "python")
        self.c.post(f"/api/coding/lessons/{l.id}/submit/", {"passed": False, "code": "print('hi')"}, format="json")
        with mock.patch("questions.generation.generate", side_effect=RuntimeError("busy")):
            h = self.c.post(f"/api/coding/lessons/{l.id}/hint/", {"code": "print(hi)", "error": "NameError"}, format="json").json()
        self.assertTrue(h["hint"])
        r = self.c.post(f"/api/coding/lessons/{l.id}/submit/", {"passed": True, "code": "print('Hello, World!')"}, format="json").json()
        self.assertTrue(r["passed"])
        self.assertEqual(r["stars"], 2)                       # second attempt, one hint
        self.assertEqual(CodingProgress.objects.get(user=self.kid, lesson=l).hints, 1)


class Admin(TestCase):
    def setUp(self):
        self.admin = User.objects.create_user("ca", "ca@example.invalid", "pw-12345!", role="admin", is_staff=True)
        self.c = client_for(self.admin)

    def test_tracks_lessons_and_validation(self):
        ts = self.c.get("/api/admin/coding/tracks/").json()
        quest = next(t for t in ts if t["key"] == "quest")
        self.c.patch(f"/api/admin/coding/tracks/{quest['id']}/", {"free_lessons": 3}, format="json")
        self.assertEqual(CodingTrack.objects.get(key="quest").free_lessons, 3)
        bad = self.c.post("/api/admin/coding/lessons/", {"track": quest["id"], "kind": "maze", "title": "X",
                                                         "payload": {"grid": ["#S#"], "blocks": ["move"]}}, format="json")
        self.assertEqual(bad.status_code, 400)
        broken = {"grid": ["#####", "#S.G#", "#####"], "blocks": ["move"], "solution": [{"op": "move"}]}
        self.assertEqual(self.c.post("/api/admin/coding/lessons/", {"track": quest["id"], "kind": "maze", "title": "X",
                                                                   "payload": broken}, format="json").status_code, 400)
        broken["solution"] = [{"op": "move"}, {"op": "move"}]
        r = self.c.post("/api/admin/coding/lessons/", {"track": quest["id"], "kind": "maze", "title": "Two steps",
                                                       "payload": broken}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["payload"]["par"], 2)
        rows = self.c.get(f"/api/admin/coding/lessons/?track={quest['id']}").json()
        ids = [x["id"] for x in rows][::-1]
        self.assertEqual(self.c.post("/api/admin/coding/lessons/reorder/", {"track": quest["id"], "ids": ids}, format="json").status_code, 200)
        self.assertEqual(self.c.delete(f"/api/admin/coding/lessons/{r.json()['id']}/").status_code, 204)

    def test_students_cannot_use_admin(self):
        kid = User.objects.create_user("k9", "k9@example.invalid", "pw-12345!", role="student")
        self.assertEqual(client_for(kid).get("/api/admin/coding/tracks/").status_code, 403)
