from django.contrib.auth import get_user_model
from django.test import TestCase

from . import crossword as cw
from .models import Crossword, TriviaProfile
from .tests import client_for


def fill(p, upto=None):
    out = {}
    for w in p.words[:upto]:
        for (r, c), ch in zip(cw.cells_of(w), w["a"]):
            out[f"{r},{c}"] = ch
    return out


class Crosswords(TestCase):
    def setUp(self):
        U = get_user_model()
        self.u = U.objects.create_user(username="cw", email="cw@t.local", password="x12345678!")
        self.admin = U.objects.create_user(username="ad", email="ad@t.local", password="x12345678!", is_staff=True)
        self.c = client_for(self.u)

    def test_seed_is_valid(self):
        live = Crossword.objects.filter(source="builtin")
        self.assertEqual(live.count(), 12)
        self.assertFalse(live.filter(status="live").exists())       # starters stay hidden until the admin publishes
        seed_words = {"easy": 6 * 8, "medium": 4 * 10, "hard": 11 + 12}
        for pack, n in seed_words.items():
            self.assertEqual(sum(len(p.words) for p in live.filter(pack=pack)), n, pack)   # nothing dropped
        for p in live:
            cw.clean_puzzle({"title": p.title, "pack": p.pack, "words": p.words})
            self.assertLessEqual(p.width, cw.MAX_W)
            self.assertLessEqual(p.height, cw.MAX_H)
        mau = next(w for p in live for w in p.words if w["a"] == "MAUMAU")
        self.assertEqual(mau["e"], "3,3")

    def test_arrange_rules(self):
        lay = cw.arrange([{"a": a, "c": "x"} for a in ["Nairobi", "Mombasa", "Kisumu", "Nakuru", "Lamu", "Thika"]], seed=4)
        self.assertEqual(lay["left"], [])
        cw.clean_puzzle({"title": "T", "words": lay["words"]})
        with self.assertRaises(cw.LayoutError):
            cw.arrange([{"a": "cat"}, {"a": "Cat"}])
        with self.assertRaises(cw.LayoutError):      # disconnected words are refused
            cw.clean_puzzle({"title": "T", "words": [{"a": "CAT", "c": "x", "r": 0, "col": 0, "d": "a"},
                                                      {"a": "DOG", "c": "x", "r": 3, "col": 0, "d": "a"}]})
        with self.assertRaises(cw.LayoutError):      # letters must agree at crossings
            cw.clean_puzzle({"title": "T", "words": [{"a": "CAT", "c": "x", "r": 0, "col": 0, "d": "a"},
                                                      {"a": "DOG", "c": "x", "r": 0, "col": 0, "d": "d"}]})

    def test_play_save_solve_once_and_reveal(self):
        self.assertEqual(self.c.get("/api/trivia/crosswords/").json()["packs"]["easy"], [])
        Crossword.objects.filter(pack="easy").update(status="live")
        p = Crossword.objects.filter(pack="easy").first()
        packs = self.c.get("/api/trivia/crosswords/").json()
        self.assertEqual(len(packs["packs"]["easy"]), 6)
        d = self.c.get(f"/api/trivia/crosswords/{p.id}/").json()
        self.assertNotIn("a", d["words"][0])                    # answers never sent
        self.assertEqual(d["words"][0]["h"], cw.word_hash(p.id, 0, cw.numbered(p.words)[0]["a"]))
        r = self.c.post(f"/api/trivia/crosswords/{p.id}/save/", {"letters": fill(p, 2)}, format="json").json()
        self.assertGreaterEqual(len(r["correct"]), 2)
        self.assertFalse(r["solved"])
        r = self.c.post(f"/api/trivia/crosswords/{p.id}/save/", {"letters": fill(p)}, format="json").json()
        self.assertTrue(r["solved"])
        self.assertEqual(r["xp"], cw.SOLVE_XP["easy"])
        r = self.c.post(f"/api/trivia/crosswords/{p.id}/save/", {"letters": fill(p)}, format="json").json()
        self.assertEqual(r["xp"], 0)                             # paid once
        xp = TriviaProfile.objects.get(user=self.u).xp
        w = p.words[0]
        r = self.c.post(f"/api/trivia/crosswords/{p.id}/reveal/", {"cell": f"{w['r']},{w['col']}"}, format="json")
        self.assertEqual(r.json()["letter"], w["a"][0])
        self.assertEqual(TriviaProfile.objects.get(user=self.u).xp, xp - cw.REVEAL_XP)
        TriviaProfile.objects.filter(user=self.u).update(xp=0)
        r = self.c.post(f"/api/trivia/crosswords/{p.id}/reveal/", {"cell": f"{w['r']},{w['col']}"}, format="json")
        self.assertEqual(r.status_code, 402)

    def test_admin_create_and_drafts_hidden(self):
        a = client_for(self.admin)
        self.assertEqual(self.c.get("/api/admin/trivia/crosswords/").status_code, 403)
        lay = a.post("/api/admin/trivia/crosswords/arrange/", {"words": [{"a": "Simba", "c": "Lion"}, {"a": "Maji", "c": "Water"},
                                                                         {"a": "Shule", "c": "School"}], "seed": 2}, format="json").json()
        r = a.post("/api/admin/trivia/crosswords/", {"title": "Mine", "pack": "easy", "words": lay["words"], "status": "draft"}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        pid = r.json()["id"]
        self.assertEqual(self.c.get(f"/api/trivia/crosswords/{pid}/").status_code, 404)
        a.patch(f"/api/admin/trivia/crosswords/{pid}/", {"status": "live"}, format="json")
        self.assertEqual(self.c.get(f"/api/trivia/crosswords/{pid}/").status_code, 200)
