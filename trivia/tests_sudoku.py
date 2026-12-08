from base64 import b64decode
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase

from . import sudoku as sd
from .models import Sudoku, SudokuProgress, TriviaProfile
from .tests import client_for


def ints(s):
    return [int(c) for c in s]


class SudokuRules(TestCase):
    def setUp(self):
        U = get_user_model()
        self.u = U.objects.create_user(username="sd", email="sd@t.local", password="x12345678!")
        self.admin = U.objects.create_user(username="sda", email="sda@t.local", password="x12345678!", is_staff=True)
        self.c = client_for(self.u)

    def test_seed_bank(self):
        """Every built-in puzzle has one solution, matches it, and really is its level."""
        need = {"easy": {1}, "medium": {1}, "hard": {2}, "expert": {3, 4}}
        for level in sd.LEVELS:
            qs = Sudoku.objects.filter(level=level)
            self.assertEqual(qs.count(), 60, level)
            lo, hi, *_ = sd.SPEC[level]
            for p in qs:
                self.assertEqual(sd.count_solutions(ints(p.givens)), 1)
                self.assertTrue(all(g in ("0", s) for g, s in zip(p.givens, p.solution)))
                self.assertEqual(sd.count_solutions(ints(p.solution)), 1)
                self.assertIn(sd.grade(ints(p.givens)), need[level])
                self.assertTrue(lo <= 81 - p.givens.count("0") <= hi)

    def test_hints_solve_every_level_correctly(self):
        """Following hint after hint from an empty start fills the right numbers."""
        for level in sd.LEVELS:
            for p in Sudoku.objects.filter(level=level)[:3]:
                g = list(p.givens)
                while "0" in g:
                    h = sd.hint(p.givens, p.solution, "".join(g))
                    self.assertFalse(h.get("wrong"))
                    self.assertEqual(str(h["digit"]), p.solution[h["cell"]])
                    self.assertEqual(g[h["cell"]], "0")
                    self.assertTrue(h["text"])
                    g[h["cell"]] = str(h["digit"])
                self.assertEqual("".join(g), p.solution)

    def test_wrong_number_hint_is_free(self):
        p = Sudoku.objects.filter(level="easy").first()
        i = p.givens.index("0")
        g = list(p.givens)
        g[i] = str(int(p.solution[i]) % 9 + 1)
        TriviaProfile.objects.filter(user=self.u).update(xp=0)
        r = self.c.post(f"/api/trivia/sudoku/{p.id}/hint/", {"grid": "".join(g)}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["wrong"])
        self.assertEqual(r.json()["cell"], i)

    def test_hint_rules_free_and_premium(self):
        from django.core.cache import cache
        cache.clear()
        easy = Sudoku.objects.filter(level="easy").first()
        hard = Sudoku.objects.filter(level="hard").first()
        # free: hard is behind the paywall, one free hint a day
        r = self.c.get(f"/api/trivia/sudoku/{hard.id}/")
        self.assertEqual(r.status_code, 403)
        self.assertTrue(r.json()["paywall"])
        TriviaProfile.objects.filter(user=self.u).update(xp=0)
        self.assertEqual(self.c.post(f"/api/trivia/sudoku/{easy.id}/hint/", {"grid": easy.givens}, format="json").status_code, 200)
        r = self.c.post(f"/api/trivia/sudoku/{easy.id}/hint/", {"grid": easy.givens}, format="json")
        self.assertEqual(r.status_code, 403)
        self.assertTrue(r.json()["paywall"])
        # premium: 15 XP each, 3 per puzzle
        with patch("library.entitlements.has_student_premium", return_value=True):
            self.assertEqual(self.c.get(f"/api/trivia/sudoku/{hard.id}/").status_code, 200)
            TriviaProfile.objects.filter(user=self.u).update(xp=100)
            for k in range(3):
                r = self.c.post(f"/api/trivia/sudoku/{hard.id}/hint/", {"grid": hard.givens}, format="json")
                self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["xp"], 100 - 3 * sd.HINT_XP)
            self.assertEqual(self.c.post(f"/api/trivia/sudoku/{hard.id}/hint/", {"grid": hard.givens}, format="json").status_code, 400)

    def test_three_mistakes_game_over_revive_restart(self):
        p = Sudoku.objects.filter(level="easy").first()
        url = f"/api/trivia/sudoku/{p.id}"
        r = self.c.post(f"{url}/save/", {"grid": p.solution, "mistakes": 3}, format="json").json()
        self.assertTrue(r["game_over"])
        self.assertFalse(r["solved"])
        self.c.get("/api/trivia/sudoku/")                     # makes the XP profile
        TriviaProfile.objects.filter(user=self.u).update(xp=50)
        r = self.c.post(f"{url}/revive/", format="json")
        self.assertEqual(r.json()["mistakes"], 2)
        self.assertEqual(r.json()["xp"], 50 - sd.REVIVE_XP)
        self.assertEqual(self.c.post(f"{url}/revive/", format="json").status_code, 400)   # nothing to continue yet
        r = self.c.post(f"{url}/save/", {"grid": p.solution, "mistakes": 2}, format="json").json()
        self.assertTrue(r["solved"])
        # a fresh attempt on another puzzle: restart clears it
        q = Sudoku.objects.filter(level="easy")[1]
        self.c.post(f"/api/trivia/sudoku/{q.id}/save/", {"grid": q.givens, "mistakes": 3}, format="json")
        self.c.post(f"/api/trivia/sudoku/{q.id}/restart/", format="json")
        prog = SudokuProgress.objects.get(user=self.u, puzzle=q)
        self.assertEqual((prog.mistakes, prog.grid, prog.revived), (0, "", False))

    def test_save_and_solve_pays_once(self):
        p = Sudoku.objects.filter(level="medium").first()
        d = self.c.get(f"/api/trivia/sudoku/{p.id}/").json()
        self.assertNotIn("solution", d)
        key = sd._key(p)
        decoded = "".join(str((int(ch) - 48 - k) % 10) for ch, k in zip(b64decode(d["key"]), key))
        self.assertEqual(decoded, p.solution)
        # a given can't be overwritten
        bad = "9" * 81
        r = self.c.post(f"/api/trivia/sudoku/{p.id}/save/", {"grid": bad, "notes": {"3": "129x"}}, format="json").json()
        self.assertFalse(r["solved"])
        prog = SudokuProgress.objects.get(user=self.u, puzzle=p)
        self.assertTrue(all(prog.grid[i] == p.givens[i] for i in range(81) if p.givens[i] != "0"))
        self.assertEqual(prog.notes, {"3": "129"})
        before = TriviaProfile.objects.get(user=self.u).xp
        r = self.c.post(f"/api/trivia/sudoku/{p.id}/save/", {"grid": p.solution}, format="json").json()
        self.assertTrue(r["solved"])
        self.assertEqual(r["xp"], sd.SOLVE_XP["medium"])
        r = self.c.post(f"/api/trivia/sudoku/{p.id}/save/", {"grid": p.solution}, format="json").json()
        self.assertEqual(r["xp"], 0)
        self.assertEqual(TriviaProfile.objects.get(user=self.u).xp, before + sd.SOLVE_XP["medium"])
        cards = self.c.get("/api/trivia/sudoku/").json()
        self.assertEqual(cards["solved"], 1)
        self.assertEqual(len(cards["levels"]["expert"]), 60)

    def test_techniques_explained(self):
        """A hard puzzle's hint names the trick it used on the way to the number."""
        p = Sudoku.objects.filter(level="hard").first()
        g = list(p.givens)
        for _ in range(81):
            h = sd.hint(p.givens, p.solution, "".join(g))
            if any(t in h["text"] for t in ("Pointing", "Claiming", "Naked pair", "Hidden pair")):
                return
            g[h["cell"]] = str(h["digit"])
            if "0" not in g:
                break
        self.fail("No technique was explained on a hard puzzle")

    def test_admin_generate(self):
        a = client_for(self.admin)
        self.assertEqual(self.c.post("/api/admin/trivia/sudoku/generate/", {"level": "easy", "count": 2}, format="json").status_code, 403)
        r = a.post("/api/admin/trivia/sudoku/generate/", {"level": "easy", "count": 2}, format="json").json()
        self.assertEqual(r["counts"]["easy"]["live"], 62)
        self.assertEqual(Sudoku.objects.filter(level="easy").order_by("-number").first().number, 62)

    def test_admin_makes_own_puzzle(self):
        a = client_for(self.admin)
        src = Sudoku.objects.filter(level="hard").first()
        mine = sd.generate("medium", seed=777)["givens"]
        # checks: too short, a repeated number, many solutions, then a good one
        self.assertIn("81", a.post("/api/admin/trivia/sudoku/check/", {"givens": "123"}, format="json").json()["problem"])
        dup = "11" + "0" * 79
        self.assertIn("two 1s in row 1", a.post("/api/admin/trivia/sudoku/check/", {"givens": dup}, format="json").json()["problem"])
        few = mine[:40] + "0" * 41
        self.assertEqual(a.post("/api/admin/trivia/sudoku/check/", {"givens": few}, format="json").json()["solutions"], 2)
        c = a.post("/api/admin/trivia/sudoku/check/", {"givens": mine}, format="json").json()
        self.assertTrue(c["ok"])
        self.assertEqual(c["suggested"], "medium")
        # a draft is hidden from players
        r = a.post("/api/admin/trivia/sudoku/", {"givens": mine, "status": "draft", "setter": "Mr Otieno"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        pid = r.json()["id"]
        self.assertEqual((r.json()["level"], r.json()["number"]), ("medium", 61))
        self.assertEqual(self.c.get(f"/api/trivia/sudoku/{pid}/").status_code, 404)
        self.assertEqual(a.post("/api/admin/trivia/sudoku/", {"givens": mine}, format="json").status_code, 400)   # no copies
        # publish it and move it to another level
        r = a.patch(f"/api/admin/trivia/sudoku/{pid}/", {"status": "live", "level": "easy"}, format="json").json()
        self.assertEqual((r["status"], r["level"], r["number"]), ("live", "easy", 61))
        self.assertEqual(self.c.get(f"/api/trivia/sudoku/{pid}/").json()["setter"], "Mr Otieno")
        self.assertEqual(a.patch(f"/api/admin/trivia/sudoku/{pid}/", {"givens": few}, format="json").status_code, 400)
        self.assertEqual(a.patch(f"/api/admin/trivia/sudoku/{pid}/", {"givens": src.givens}, format="json").status_code, 400)
        lst = a.get("/api/admin/trivia/sudoku/?source=admin").json()
        self.assertEqual([x["id"] for x in lst["items"]], [pid])
        self.assertEqual(a.delete(f"/api/admin/trivia/sudoku/{pid}/").status_code, 204)
        self.assertFalse(Sudoku.objects.filter(pk=pid).exists())
