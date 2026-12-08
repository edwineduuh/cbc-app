import contextlib
import io
import re
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from . import content, maze, service
from .admin_views import _check_payload
from .models import CodingCertificate, CodingLesson, CodingProgress, CodingShowcase, CodingTrack

User = get_user_model()
PREMIUM = "library.entitlements.has_student_premium"


def reach(user, lesson):
    """Mark every lesson before this one as passed, so it's open in order."""
    for l in CodingLesson.objects.filter(track=lesson.track, order__lt=lesson.order):
        CodingProgress.objects.update_or_create(user=user, lesson=l, defaults={"passed": True, "stars": 1})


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
        lessons = [p for p in content.PYTHON if p.get("kind", "python") == "python"] + [b for b in content.BUILD if b["kind"] == "python"]
        for p in lessons:
            ok, why = passes(p, p["solution"])
            self.assertTrue(ok, f"{p['title']}: {why}")
            try:
                ok, _ = passes(p, p["starter"])
            except Exception:
                ok = False
            self.assertFalse(ok, f"{p['title']}: the starter code already passes")

    def test_every_lesson_passes_the_admin_checks(self):
        import copy
        for key in ("quest", "python", "build"):
            for l in content.lessons_for(key):
                _check_payload(l["kind"], copy.deepcopy(l["payload"]))

    def test_capstone_steps_each_need_new_work(self):
        """Each code step's solution passes it; the code from the step before does not."""
        projects = [p for p in content.PYTHON + content.BUILD if p.get("kind") == "project"]
        self.assertEqual(len(projects), 8)
        for p in projects:
            prev = p["starter"]
            for st in p["steps"]:
                if st["type"] == "quiz":
                    for q in st["questions"]:
                        self.assertTrue(0 <= q["answer"] < len(q["options"]), f"{p['title']}: {q['q']}")
                    continue
                self.assertIn("solution", st, f"{p['title']} / {st['title']}")
                if p["lang"] == "python":
                    ok, why = passes(st, st["solution"])
                    self.assertTrue(ok, f"{p['title']} / {st['title']}: {why}")
                    try:
                        ok, _ = passes(st, prev)
                    except Exception:
                        ok = False
                    self.assertFalse(ok, f"{p['title']} / {st['title']}: already passes with the previous step's code")
                prev = st["solution"]

    def test_quiz_answers_and_puzzles_are_sound(self):
        for p in content.PYTHON + content.BUILD:
            if p.get("kind") == "quiz":
                self.assertGreaterEqual(len(p["questions"]), 3, p["title"])
                for q in p["questions"]:
                    self.assertTrue(0 <= q["answer"] < len(q["options"]), q["q"])
                    self.assertEqual(len(set(q["options"])), len(q["options"]), q["q"])
            if p.get("kind") == "parsons":
                self.assertTrue(service.check_parsons(p, p["lines"])[0], p["title"])
                self.assertFalse(service.check_parsons(p, p["lines"][::-1])[0], p["title"])
                for d in p["distractors"]:
                    self.assertNotIn(d, p["lines"], p["title"])

    def test_sync_keeps_ids_and_is_repeatable(self):
        first = CodingLesson.objects.get(track__key="python", title="Hello, World!")
        n = CodingLesson.objects.count()
        content.sync(CodingTrack, CodingLesson)
        content.sync(CodingTrack, CodingLesson)
        self.assertEqual(CodingLesson.objects.count(), n)
        self.assertEqual(CodingLesson.objects.get(track__key="python", title="Hello, World!").id, first.id)
        self.assertEqual(n, sum(len(content.lessons_for(k)) for k in ("quest", "python", "build")))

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
            self.assertEqual(r.status_code, 423)                 # premium, but lessons 1-5 aren't done
            self.assertEqual(r.json()["need"]["id"], self.lesson(1).id)
            reach(self.kid, l6)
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


class NewKinds(TestCase):
    def setUp(self):
        self.kid = User.objects.create_user("nk", "nk@example.invalid", "pw-12345!", role="student", grade=8, first_name="Baraka")
        self.c = client_for(self.kid)

    def get(self, title):
        return CodingLesson.objects.get(title=title)

    def post(self, l, body):
        return self.c.post(f"/api/coding/lessons/{l.id}/submit/", body, format="json").json()

    def test_quizzes_are_graded_by_the_server_and_answers_stay_hidden(self):
        l = self.get("What will it print?")
        reach(self.kid, l)
        pub = self.c.get(f"/api/coding/lessons/{l.id}/").json()["payload"]
        self.assertNotIn("answer", pub["questions"][0])
        right = [q["answer"] for q in l.payload["questions"]]
        bad = self.post(l, {"answers": [0, 0, 0, 0]})
        self.assertFalse(bad["passed"])
        self.assertEqual(len(bad["results"]), 4)
        good = self.post(l, {"answers": right})
        self.assertTrue(good["passed"])
        self.assertEqual(good["stars"], 2)                       # second try
        self.assertEqual(good["xp"], l.xp + 10)

    def test_parsons_pieces_are_shuffled_and_checked(self):
        l = self.get("Order it: the change")
        reach(self.kid, l)
        with mock.patch(PREMIUM, return_value=True):
            pub = self.c.get(f"/api/coding/lessons/{l.id}/").json()["payload"]
            self.assertNotIn("lines", pub)
            self.assertEqual(sorted(pub["pieces"]), sorted(l.payload["lines"] + l.payload["distractors"]))
            wrong = self.post(l, {"order": [l.payload["lines"][0], l.payload["lines"][2]]})
            self.assertFalse(wrong["passed"])
            self.assertEqual(wrong["right"], 1)
            self.assertTrue(self.post(l, {"order": l.payload["lines"]})["passed"])

    def test_a_capstone_runs_step_by_step_then_reviews_and_publishes(self):
        l = self.get("Capstone: Matatu fare app")
        reach(self.kid, l)
        steps = l.payload["steps"]
        with mock.patch(PREMIUM, return_value=True):
            pub = self.c.get(f"/api/coding/lessons/{l.id}/").json()["payload"]
            self.assertNotIn("solution", pub["steps"][0])
            self.assertNotIn("answer", pub["steps"][3]["questions"][0])
            self.assertEqual(self.c.post(f"/api/coding/lessons/{l.id}/submit/", {"step": 2, "passed": True}, format="json").status_code, 409)
            for i, st in enumerate(steps[:-1]):
                body = {"step": i, "answers": [q["answer"] for q in st["questions"]]} if st["type"] == "quiz" \
                    else {"step": i, "passed": True, "code": st["solution"]}
                r = self.post(l, body)
                self.assertTrue(r["step_passed"], st["title"])
                self.assertFalse(r["passed"])
                self.assertEqual(r["steps_done"], i + 1)
            with mock.patch("questions.generation.generate", return_value='Sure! {"works": ["Clear fare maths"], "better": ["Name 50"], "stretch": "Add night fares"}'):
                last = self.post(l, {"step": len(steps) - 1, "passed": True, "code": steps[-1]["solution"]})
        self.assertTrue(last["passed"])
        self.assertEqual(last["review"]["works"], ["Clear fare maths"])
        self.assertTrue(last["review"]["ai"])
        self.assertEqual(last["xp"], l.xp + 5 * last["stars"])
        page = APIClient(HTTP_HOST="localhost").get(f"/api/coding/showcase/{last['showcase']}/").json()
        self.assertEqual(page["by"], "Baraka")
        self.assertIn("fare", page["code"])
        self.assertNotIn("review", page)
        CodingShowcase.objects.update(is_public=False)
        self.assertEqual(APIClient(HTTP_HOST="localhost").get(f"/api/coding/showcase/{last['showcase']}/").status_code, 404)

    def test_lessons_open_in_order_and_checkpoints_let_you_test_out(self):
        get = lambda l: self.c.get(f"/api/coding/lessons/{l.id}/")
        with mock.patch(PREMIUM, return_value=True):
            boxes = self.get("Boxes called variables")        # first lesson of unit 2
            r = get(boxes)
            self.assertEqual(r.status_code, 423)
            self.assertEqual(r.json()["need"]["title"], "Hello, World!")
            self.assertEqual(self.c.post(f"/api/coding/lessons/{boxes.id}/submit/", {"passed": True}, format="json").status_code, 423)
            check1 = self.get("What will it print?")          # unit 1 checkpoint: test out of unit 1
            self.assertTrue(get(check1).json()["testout"])
            self.assertEqual(get(self.get("Variables checkpoint")).status_code, 423)   # can't jump two units
            self.assertTrue(self.post(check1, {"answers": [q["answer"] for q in check1.payload["questions"]]})["passed"])
            self.assertEqual(get(self.get("Many lines")).status_code, 200)        # all of unit 1 is open now
            self.assertEqual(get(boxes).status_code, 200)                          # and the next lesson
            self.assertTrue(get(self.get("Variables checkpoint")).json()["testout"])
        rows = next(t for t in self.c.get("/api/coding/").json()["tracks"] if t["key"] == "python")["lessons"]
        self.assertTrue(any(x["blocked"] for x in rows))

    def test_teachers_and_admins_can_preview_anything(self):
        t = User.objects.create_user("tc", "tc@example.invalid", "pw-12345!", role="teacher")
        last = CodingLesson.objects.filter(track__key="python").order_by("-order").first()
        with mock.patch(PREMIUM, return_value=True):
            self.assertEqual(client_for(t).get(f"/api/coding/lessons/{last.id}/").status_code, 200)

    def test_review_falls_back_when_the_ai_is_down(self):
        l = self.get("Capstone: Matatu fare app")
        with mock.patch("questions.generation.generate", side_effect=RuntimeError("down")):
            r = service._review(l, "print(1)")
        self.assertFalse(r["ai"])
        self.assertIn("night", r["stretch"])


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

    def test_new_kinds_are_validated(self):
        t = CodingTrack.objects.get(key="python")
        bad_quiz = {"questions": [{"q": "?", "options": ["a", "b"], "answer": 5}]}
        self.assertEqual(self.c.post("/api/admin/coding/lessons/", {"track": t.id, "kind": "quiz", "payload": bad_quiz}, format="json").status_code, 400)
        bad_project = {"lang": "python", "steps": [{"title": "One", "task": "Do it"}]}
        self.assertEqual(self.c.post("/api/admin/coding/lessons/", {"track": t.id, "kind": "project", "payload": bad_project}, format="json").status_code, 400)
        rows = self.c.get("/api/admin/coding/showcases/").json()
        self.assertEqual(rows, [])

    def test_students_cannot_use_admin(self):
        kid = User.objects.create_user("k9", "k9@example.invalid", "pw-12345!", role="student")
        self.assertEqual(client_for(kid).get("/api/admin/coding/tracks/").status_code, 403)
