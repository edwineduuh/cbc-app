"""Sample papers -> rule-based PaperExemplar profiles -> guidance in the
generation prompt, the admin upload page's API and its review queue.
No network and no AI: any call into questions.generation fails the test."""
import io
import shutil
import tempfile
from pathlib import Path
from unittest import mock

import docx
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from questions import assessments, paper_style
from questions.models import (PaperCandidate, PaperExemplar, Question, Subject, Substrand,
                              Topic)

MEDIA = tempfile.mkdtemp(prefix="paper-style-media-")

KNEC_TEXT = """THE KENYA NATIONAL EXAMINATIONS COUNCIL
KJSEA 2026
MATHEMATICS
Time: 2 hours
INSTRUCTIONS TO CANDIDATES
1. Write your name and assessment number in the spaces provided.
2. Answer all the questions in the answer sheet provided.
3. Each question has four options A, B, C and D.
1. Wanjiru bought three bags of maize at the market for two hundred shillings each. How much did she pay?
A. 300
B. 600
C. 900
D. 1200
2. Study the diagram below and name the shape labelled A, B and C.
A. triangle
B. square
C. circle
D. kite
3. Which number is the largest?
A. 12
B. 21
C. 9
D. 19
"""

OWN_TEXT = """ST. MARY'S JUNIOR SCHOOL END TERM 3 EXAM
GRADE 9 AGRICULTURE AND NUTRITION
Time: 1 hour 30 minutes
Instructions to candidates
1. Write your name in the spaces provided.
2. Answer ALL questions.
SECTION A (10 MARKS)
Answer ALL questions in this section.
1. Which of these farm tools is used for digging?
A. Panga
B. Jembe
C. Rake
D. Slasher
2. Name two farm tools used for digging hard soil. (2 marks)
3. State whether the statement is true or false: a rake breaks hard soil. (1 mark)
SECTION B (20 MARKS)
Answer ALL questions in this section.
4. Study the diagram below of a farm tool labelled X.
(a) Name the farm tool labelled X. (1 mark)
(b) Explain two ways of maintaining the farm tool. (4 marks)
5. Complete the table below showing crops and their seasons. (5 marks)
MARKING SCHEME
1. B
2. jembe, mattock; any two (1 mark each)
3. false
4. (a) a hoe (b) oil the blade; store in a dry place OWTTE
5. award 1 mark per correct entry
"""


def _no_ai(*a, **k):
    raise AssertionError("paper_style must never call an AI model")


class Fixture(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.agri = Subject.objects.create(name="Agriculture & Nutrition", slug="agri-n")
        cls.maths = Subject.objects.create(name="Mathematics", slug="maths")
        cls.core = Subject.objects.create(name="Core Mathematics", slug="core-maths")
        cls.cre = Subject.objects.create(name="Christian Religious Education", slug="cre")
        t = Topic.objects.create(subject=cls.agri, grade=9, name="Crop Production", slug="crops")
        cls.sub = Substrand.objects.create(topic=t, name="Farm Tools and Equipment",
                                           learning_outcomes=["identify farm tools used for digging",
                                                              "maintain farm tools"])
        cls.other_sub = Substrand.objects.create(topic=t, name="Soil Conservation",
                                                 learning_outcomes=["describe soil erosion"])
        Topic.objects.create(subject=cls.maths, grade=9, name="Numbers", slug="numbers")
        Topic.objects.create(subject=cls.core, grade=10, name="Algebra", slug="algebra")

    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        p = mock.patch("questions.generation.generate_json", side_effect=_no_ai)
        p.start()
        self.addCleanup(p.stop)
        t = mock.patch.object(paper_style, "tesseract_available", return_value=False)
        t.start()
        self.addCleanup(t.stop)

    def docx_bytes(self, text):
        # Word stamps the save time into the file, so the same text saved a
        # second later has different bytes: cache to keep "same file" identical.
        cache = self.__dict__.setdefault("_docx_cache", {})
        if text not in cache:
            cache[text] = self._make_docx(text)
        return cache[text]

    def _make_docx(self, text):
        doc = docx.Document()
        for line in text.split("\n"):
            doc.add_paragraph(line)
        buf = io.BytesIO()
        doc.save(buf)
        return buf.getvalue()

    def put(self, grade, area, name, text):
        d = self.root / f"Grade {grade}" / area
        d.mkdir(parents=True, exist_ok=True)
        p = d / name
        p.write_bytes(self.docx_bytes(text))
        return p

    def put_scan(self, grade, area, name):
        import fitz
        d = self.root / f"Grade {grade}" / area
        d.mkdir(parents=True, exist_ok=True)
        doc = fitz.open()
        for _ in range(3):
            doc.new_page().insert_text((50, 50), "CamScanner")
        p = d / name
        doc.save(str(p))
        return p

    def run_cmd(self, *args):
        out = io.StringIO()
        call_command("ingest_sample_papers", "--path", str(self.root), *args, stdout=out)
        return out.getvalue()


class Mapping(Fixture):
    def test_folder_names_map_to_subjects(self):
        self.assertEqual(paper_style.match_subject(9, "Agriculture and Nutrition"), self.agri)
        self.assertEqual(paper_style.match_subject(9, "Agriculture"), self.agri)
        self.assertEqual(paper_style.match_subject(10, "Core Mathematics"), self.core)
        self.assertEqual(paper_style.match_subject(10, "Core Maths"), self.core)
        self.assertIsNone(paper_style.match_subject(10, "Mathematics"))      # Core or Essential?
        self.assertEqual(paper_style.match_subject(9, "Mathematics"), self.maths)
        self.assertEqual(paper_style.match_subject(9, "CRE"), self.cre)
        self.assertIsNone(paper_style.match_subject(9, "Underwater Basket Weaving"))

    def test_location_and_source(self):
        p = self.root / "Grade 9" / "Kiswahili" / "x.pdf"
        self.assertEqual(paper_style.parse_location(p, self.root), (9, "Kiswahili"))
        self.assertEqual(paper_style.detect_source_kind(KNEC_TEXT), "own")   # every upload is the owner's own
        self.assertTrue(paper_style.looks_like_knec(KNEC_TEXT))
        self.assertFalse(paper_style.looks_like_knec(OWN_TEXT))
        self.assertEqual(paper_style.detect_source_kind(OWN_TEXT), "own")
        self.assertEqual(paper_style.detect_publisher("a examsite.co.ke b examsite.co.ke"), "examsite.co.ke")
        self.assertEqual(paper_style.detect_publisher("mail me at x@gmail.com"), "")


class Rules(Fixture):
    def test_own_paper_profile(self):
        res = paper_style.analyse_text(OWN_TEXT)
        p = res["profile"]
        self.assertEqual(res["source_kind"], "own")
        self.assertEqual(p["item_count"], 5)
        self.assertEqual([(s["name"], s["count"]) for s in p["sections"]], [("Section A", 3), ("Section B", 2)])
        self.assertEqual(p["sections"][0]["marks_total"], 10)
        self.assertEqual(p["total_marks"], 30)
        self.assertEqual(p["time_allowed"], "1 hour 30 minutes")
        t = p["item_types"]
        self.assertEqual(t["mcq"], 1)
        self.assertEqual(t["true_false"], 1)
        self.assertEqual(t["diagram_based"], 1)
        self.assertEqual(t["table_data"], 1)
        self.assertIn("1. (a)", p["numbering"])
        self.assertIn("Name", p["command_verbs"])
        self.assertIn("Explain", p["command_verbs"])
        self.assertTrue(set(p["bloom_spread"]) <= {"remember", "understand", "apply", "analyze",
                                                   "evaluate", "create"})
        self.assertIn("Study the diagram below", p["diagrams"]["referencing"])
        self.assertTrue(any("OWTTE" in s for s in p["scheme_conventions"]))
        self.assertTrue(any("any two" in s for s in p["scheme_conventions"]))
        self.assertEqual(p["document_kind"], "paper with marking scheme")
        self.assertEqual(p["instructions"][1], "Answer ALL questions.")
        # Candidates for the review queue, with answers from the scheme.
        c = {x["number"]: x for x in res["candidates"]}
        self.assertEqual(sorted(c), [1, 2, 3, 4, 5])
        self.assertEqual(c[1]["qtype"], "mcq")
        self.assertEqual(c[1]["data"]["correct_answer"], "B")
        self.assertEqual(c[1]["data"]["options"]["B"], "Jembe")
        self.assertTrue(c[4]["data"]["needs_figure"])
        self.assertEqual(c[4]["marks"], 5)
        self.assertIn("jembe", c[2]["data"]["scheme"])

    def test_exam_body_header_is_still_own(self):
        res = paper_style.analyse_text(KNEC_TEXT)
        p = res["profile"]
        self.assertEqual(res["source_kind"], "own")
        self.assertTrue(res["candidates"])
        self.assertEqual(p["item_types"]["mcq"], 3)
        self.assertEqual(p["item_count"], 3)
        self.assertTrue(res["sample_items"])


class Ingest(Fixture):
    def test_own_paper_queues_candidates_and_is_incremental(self):
        self.put(9, "Agriculture and Nutrition", "own.docx", OWN_TEXT)
        self.run_cmd()
        e = PaperExemplar.objects.get()
        self.assertEqual((e.source_kind, e.subject, e.grade, e.status), ("own", self.agri, 9, "learned"))
        cands = list(e.candidates.order_by("number"))
        self.assertEqual(len(cands), 5)
        self.assertTrue(all(c.status == "pending" for c in cands))
        self.assertEqual(cands[1].substrand, self.sub)                 # farm tools <-> "Farm Tools"
        self.assertEqual(Question.objects.count(), 0)                   # never auto-published
        out = self.run_cmd()
        self.assertIn("unchanged", out)
        self.run_cmd("--force")
        self.assertEqual(PaperExemplar.objects.count(), 1)
        self.assertEqual(PaperCandidate.objects.count(), 5)

    def test_exam_body_header_file_is_banked(self):
        self.put(9, "Mathematics", "kjsea.docx", KNEC_TEXT)
        self.run_cmd()
        e = PaperExemplar.objects.get()
        self.assertEqual((e.source_kind, e.subject), ("own", self.maths))
        self.assertGreater(e.candidates.count(), 0)

    def test_scan_without_tesseract_needs_typed_copy_and_batch_continues(self):
        self.put_scan(9, "Agriculture and Nutrition", "scan.pdf")
        self.put(9, "Mathematics", "kjsea.docx", KNEC_TEXT)
        out = self.run_cmd()
        self.assertIn("needs_text", out)
        scan = PaperExemplar.objects.get(original_name="scan.pdf")
        self.assertEqual(scan.status, "needs_text")
        self.assertIn("typed", scan.error)
        self.assertEqual(PaperExemplar.objects.get(original_name="kjsea.docx").status, "learned")
        self.assertEqual(paper_style.exemplars_for(9, self.agri), [])

    def test_dry_run_and_limit(self):
        self.put(9, "Mathematics", "a.docx", KNEC_TEXT)
        self.put(9, "Agriculture and Nutrition", "b.docx", OWN_TEXT)
        out = self.run_cmd("--dry-run")
        self.assertIn("would save (learned)", out)
        self.assertEqual(PaperExemplar.objects.count(), 0)
        self.run_cmd("--limit", "1")
        self.assertEqual(PaperExemplar.objects.count(), 1)
        self.run_cmd("--limit", "1")
        self.assertEqual(PaperExemplar.objects.count(), 2)

    def test_publisher_paper_is_queued(self):
        self.put(9, "Agriculture and Nutrition", "pub.docx",
                 OWN_TEXT + "\nexamsite.co.ke page 1\nexamsite.co.ke page 2")
        self.run_cmd()
        e = PaperExemplar.objects.get()
        self.assertEqual(e.profile["_meta"]["publisher"], "examsite.co.ke")
        self.assertEqual(e.candidates.count(), 5)


class Guidance(Fixture):
    def make(self, grade, subject, kind="knec", h="a", **kw):
        profile = paper_style.analyse_text(OWN_TEXT, source_kind=kind)["profile"]
        return PaperExemplar.objects.create(
            grade=grade, subject=subject, subject_name=subject.name, source_kind=kind,
            file_hash=h * 64, title="t", profile=profile,
            sample_items=[{"item_type": "structured", "marks": 5, "template": "TEMPLATE-" + h}], **kw)

    def test_prefers_same_grade_then_nearest(self):
        far = self.make(4, self.agri, h="a")
        near = self.make(8, self.agri, h="b")
        same = self.make(9, self.agri, h="c")
        self.make(9, self.maths, h="d")
        self.make(9, self.agri, h="e", retired=True)
        self.make(9, self.agri, h="f", status="failed")
        self.assertEqual(paper_style.exemplars_for(9, self.agri), [same, near])
        self.assertEqual(paper_style.exemplars_for(5, self.agri)[0], far)
        self.assertEqual(paper_style.guidance_for(9, self.cre), "")

    def test_prompt_carries_the_guidance(self):
        self.make(9, self.agri, h="c")
        prompt = assessments.build_prompt([self.sub], count=5)
        self.assertIn("HOW REAL PAPERS AT THIS LEVEL ARE SET", prompt)
        self.assertIn("TEMPLATE-c", prompt)
        self.assertIn("Study the diagram below", prompt)
        PaperExemplar.objects.all().delete()
        self.assertNotIn("HOW REAL PAPERS", assessments.build_prompt([self.sub], count=5))


@override_settings(MEDIA_ROOT=MEDIA, DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage",
                   PAPER_STYLE_SYNC=True)
class UploadApi(Fixture):
    def setUp(self):
        super().setUp()
        User = get_user_model()
        self.admin = User.objects.create_user("adm", "adm@x.invalid", "pw-123456", role="admin", is_staff=True)
        self.teacher = User.objects.create_user("tch", "tch@x.invalid", "pw-123456", role="teacher")
        self.api = APIClient()
        self.api.force_authenticate(self.admin)

    def upload(self, name, text, **data):
        f = SimpleUploadedFile(name, self.docx_bytes(text),
                               content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        with self.captureOnCommitCallbacks(execute=True):
            return self.api.post("/api/admin/papers/", {"files": [f], "grade": 9, "subject": self.agri.id,
                                                       **data}, format="multipart")

    def test_admin_only(self):
        api = APIClient()
        api.force_authenticate(self.teacher)
        self.assertEqual(api.get("/api/admin/papers/").status_code, 403)
        self.assertEqual(api.get("/api/admin/papers/meta/").status_code, 403)

    def test_meta_lists_learning_areas_by_grade(self):
        r = self.api.get("/api/admin/papers/meta/").json()
        self.assertEqual([s["name"] for s in r["subjects_by_grade"]["9"]], ["Agriculture & Nutrition", "Mathematics"])
        self.assertFalse(r["ocr_available"])

    def test_upload_learn_review_retire(self):
        r = self.upload("own.docx", OWN_TEXT)
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual(r.json()["results"][0]["outcome"], "queued")
        e = PaperExemplar.objects.get()
        self.assertEqual((e.status, e.source_kind, e.origin), ("learned", "own", "upload"))
        self.assertTrue(e.file)
        # Same file again: recognised, skipped.
        r = self.upload("copy.docx", OWN_TEXT)
        self.assertEqual(r.json()["results"][0]["outcome"], "duplicate")
        listing = self.api.get("/api/admin/papers/").json()
        self.assertEqual(listing["results"][0]["pending"], 5)
        self.assertEqual(listing["coverage"][0]["learned"], 1)
        # Review queue: approve one into a normal Question, reject one.
        q = self.api.get("/api/admin/papers/candidates/").json()
        self.assertEqual(q["count"], 5)
        mcq = next(c for c in q["results"] if c["qtype"] == "mcq")
        r = self.api.post(f"/api/admin/papers/candidates/{mcq['id']}/approve/",
                          {"substrand_id": self.sub.id}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        question = Question.objects.get()
        self.assertEqual((question.question_type, question.correct_answer, question.substrand),
                         ("mcq", "B", self.sub))
        self.assertEqual(question.option_b, "Jembe")
        other = next(c for c in q["results"] if c["qtype"] != "mcq")
        self.assertEqual(self.api.post(f"/api/admin/papers/candidates/{other['id']}/reject/").status_code, 200)
        self.assertEqual(self.api.get("/api/admin/papers/candidates/").json()["count"], 3)
        subs = self.api.get(f"/api/admin/papers/substrands/?grade=9&subject={self.agri.id}").json()["results"]
        self.assertEqual(len(subs), 2)
        # Retire: no longer guides generation.
        self.assertTrue(paper_style.exemplars_for(9, self.agri))
        self.api.post(f"/api/admin/papers/{e.id}/retire/", {"retired": True}, format="json")
        self.assertEqual(paper_style.exemplars_for(9, self.agri), [])

    def test_knec_override_and_detection(self):
        r = self.upload("k.docx", KNEC_TEXT)
        e = PaperExemplar.objects.get(pk=r.json()["results"][0]["id"])
        self.assertEqual((e.source_kind, e.kind_override), ("own", False))
        self.assertGreater(e.candidates.count(), 0)
        r = self.upload("o.docx", OWN_TEXT, source_kind="knec")
        e = PaperExemplar.objects.get(pk=r.json()["results"][0]["id"])
        self.assertEqual((e.source_kind, e.kind_override, e.candidates.count()), ("knec", True, 0))
        with self.captureOnCommitCallbacks(execute=True):
            self.api.patch(f"/api/admin/papers/{e.id}/", {"source_kind": "own"}, format="json")
        e.refresh_from_db()
        self.assertEqual((e.source_kind, e.status, e.candidates.count()), ("own", "learned", 5))

    def test_bad_input(self):
        f = SimpleUploadedFile("x.exe", b"MZ")
        r = self.api.post("/api/admin/papers/", {"files": [f], "grade": 9, "subject": self.agri.id},
                          format="multipart")
        self.assertEqual(r.json()["results"][0]["outcome"], "rejected")
        r = self.api.post("/api/admin/papers/", {"grade": 9}, format="multipart")
        self.assertEqual(r.status_code, 400)

    def test_failure_is_recorded(self):
        with mock.patch.object(paper_style, "learn_file", side_effect=RuntimeError("boom")):
            r = self.upload("own.docx", OWN_TEXT)
        e = PaperExemplar.objects.get(pk=r.json()["results"][0]["id"])
        self.assertEqual(e.status, "failed")
        self.assertIn("boom", e.error)
