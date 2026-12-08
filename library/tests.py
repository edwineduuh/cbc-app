"""Every role x subscription x access combination for the resource library."""
import shutil
import tempfile
from datetime import timedelta
from unittest import mock

import fitz
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from questions.models import Subscription, SubscriptionPlan

from .models import Resource
from .stamp import FOOTER

User = get_user_model()
MEDIA = tempfile.mkdtemp()


def make_pdf(text="Photosynthesis notes"):
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


def client_for(user):
    c = APIClient()
    if user:
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}")
    return c


@override_settings(MEDIA_ROOT=MEDIA, DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage")
class LibraryAccess(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        # Uploading a PDF starts an AI analysis; not wanted in access tests.
        p = mock.patch("library.extraction.start_extraction")
        p.start()
        self.addCleanup(p.stop)
        self.free = User.objects.create_user("free", "free@x.invalid", "pw-123456", role="student")
        self.paid = User.objects.create_user("paid", "paid@x.invalid", "pw-123456", role="student")
        plan = SubscriptionPlan.objects.create(name="Monthly", slug="m", price_kes=999, duration_days=30)
        Subscription.objects.create(user=self.paid, plan=plan, start_date=timezone.now(),
                                    end_date=timezone.now() + timedelta(days=30))
        self.expired = User.objects.create_user("exp", "exp@x.invalid", "pw-123456", role="student")
        Subscription.objects.create(user=self.expired, plan=plan,
                                    start_date=timezone.now() - timedelta(days=60),
                                    end_date=timezone.now() - timedelta(days=30))
        self.fac = User.objects.create_user("fac", "fac@x.invalid", "pw-123456", role="teacher")
        self.admin = User.objects.create_user("adm", "adm@x.invalid", "pw-123456", role="admin", is_staff=True)

        def res(kind, category, access, **kw):
            r = Resource(kind=kind, category=category, title=f"{category} {access}", access=access, **kw)
            if kind != Resource.KIND_VIDEO:
                r.file.save("x.pdf", SimpleUploadedFile("x.pdf", make_pdf()), save=False)
            else:
                r.video_url = "https://video.example/abc"
            r.mark_published()
            r.save()
            return r

        self.free_pdf = res("pdf", "worksheets", "free")
        self.prem_pdf = res("pdf", "worksheets", "premium")
        self.free_notes = res("pdf", "revision_notes", "free")
        self.prem_notes = res("pdf", "revision_notes", "premium")
        self.prem_book = res("book", "textbook", "premium")
        self.prem_video = res("video", "topic_lesson", "premium")
        self.free_video = res("video", "topic_lesson", "free")
        self.draft = Resource.objects.create(kind="pdf", category="worksheets", title="draft", access="free")

    def open(self, user, r, portal="student"):
        base = "/api/library" if portal == "student" else "/api/facilitator/revision-notes"
        return client_for(user).get(f"{base}/{r.id}/open/")

    # ── Students ──
    def test_free_student_sees_everything_published_with_premium_locked(self):
        rows = client_for(self.free).get("/api/library/").json()["results"]
        titles = {r["title"]: r["locked"] for r in rows}
        self.assertNotIn("draft", titles)
        self.assertEqual(len(rows), 7)
        self.assertFalse(titles["worksheets free"])
        self.assertTrue(titles["worksheets premium"])

    def test_free_student_opens_free_items_only(self):
        for r in (self.free_pdf, self.free_notes, self.free_video):
            self.assertEqual(self.open(self.free, r).status_code, 200, r.title)
        for r in (self.prem_pdf, self.prem_book, self.prem_video, self.prem_notes):
            resp = self.open(self.free, r)
            self.assertEqual(resp.status_code, 402, r.title)
            self.assertEqual(resp.json()["code"], "premium_required")

    def test_premium_student_opens_everything(self):
        for r in (self.free_pdf, self.prem_pdf, self.prem_book, self.prem_video, self.prem_notes):
            self.assertEqual(self.open(self.paid, r).status_code, 200, r.title)

    def test_expired_subscription_is_free(self):
        self.assertEqual(self.open(self.expired, self.prem_pdf).status_code, 402)

    def test_drafts_and_unclassified_never_reach_students(self):
        self.assertEqual(self.open(self.paid, self.draft).status_code, 404)

    def test_pdf_is_stamped_with_footer(self):
        resp = self.open(self.free, self.free_pdf)
        self.assertEqual(resp["Content-Type"], "application/pdf")
        doc = fitz.open(stream=resp.content, filetype="pdf")
        self.assertIn("stadispace.co.ke", doc[0].get_text())
        self.assertIn("0717 946 924", doc[0].get_text())
        self.assertTrue(FOOTER)

    def test_signed_out_gets_nothing(self):
        self.assertEqual(APIClient().get("/api/library/").status_code, 401)
        self.assertEqual(APIClient().get(f"/api/library/{self.free_pdf.id}/open/").status_code, 401)

    # ── Facilitators ──
    def test_facilitator_student_view_is_a_free_student(self):
        # Teachers can switch to the student side but get no free premium.
        res = client_for(self.fac).get("/api/library/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(res.json()["has_premium"])
        self.assertEqual(self.open(self.fac, self.free_pdf).status_code, 200)
        self.assertEqual(self.open(self.fac, self.prem_book).status_code, 402)

    def test_facilitator_gets_all_revision_notes_free_and_premium(self):
        rows = client_for(self.fac).get("/api/facilitator/revision-notes/").json()["results"]
        self.assertEqual({r["id"] for r in rows}, {self.free_notes.id, self.prem_notes.id})
        self.assertEqual(self.open(self.fac, self.prem_notes, "facilitator").status_code, 200)

    def test_facilitator_notes_route_does_not_open_other_resources(self):
        for r in (self.prem_pdf, self.prem_book, self.prem_video):
            self.assertEqual(self.open(self.fac, r, "facilitator").status_code, 404, r.title)
        rows = client_for(self.fac).get("/api/facilitator/revision-notes/?category=worksheets&kind=book").json()
        self.assertTrue(all(r["category"] == "revision_notes" for r in rows["results"]))

    def test_students_cannot_use_facilitator_notes_route(self):
        self.assertEqual(client_for(self.paid).get("/api/facilitator/revision-notes/").status_code, 403)
        self.assertEqual(self.open(self.paid, self.free_notes, "facilitator").status_code, 404)

    # ── Admin ──
    def test_only_admin_manages_resources(self):
        for u in (self.free, self.paid, self.fac):
            self.assertEqual(client_for(u).get("/api/admin/library/").status_code, 403)
            r = client_for(u).post("/api/admin/library/", {"kind": "pdf", "category": "worksheets", "title": "x"})
            self.assertEqual(r.status_code, 403)

    def test_admin_upload_requires_classification_before_publish(self):
        c = client_for(self.admin)
        r = c.post("/api/admin/library/", {
            "kind": "pdf", "category": "practice_papers", "title": "Grade 7 paper",
            "file": SimpleUploadedFile("p.pdf", make_pdf(), content_type="application/pdf"),
        }, format="multipart")
        self.assertEqual(r.status_code, 201, r.content)
        rid = r.json()["id"]
        self.assertEqual(r.json()["page_count"], 1)
        bad = c.post(f"/api/admin/library/{rid}/publish/")
        self.assertEqual(bad.status_code, 400)
        self.assertIn("Free, Premium or Paid", bad.json()["error"])
        c.patch(f"/api/admin/library/{rid}/", {"access": "premium"}, format="json")
        self.assertEqual(c.post(f"/api/admin/library/{rid}/publish/").status_code, 200)
        self.assertEqual(Resource.objects.get(pk=rid).audit.count(), 3)

    def test_extraction_eligibility_is_independent_and_limited(self):
        c = client_for(self.admin)
        c.patch(f"/api/admin/library/{self.prem_pdf.id}/", {"extraction_eligible": True}, format="json")
        self.prem_pdf.refresh_from_db()
        self.assertTrue(self.prem_pdf.extraction_eligible)
        # eligibility gives the facilitator no access to the worksheet itself
        self.assertEqual(self.open(self.fac, self.prem_pdf, "facilitator").status_code, 404)
        # books and videos can never be generator sources
        c.patch(f"/api/admin/library/{self.prem_book.id}/", {"extraction_eligible": True}, format="json")
        self.prem_book.refresh_from_db()
        self.assertFalse(self.prem_book.extraction_eligible)

    def test_non_pdf_upload_is_refused(self):
        r = client_for(self.admin).post("/api/admin/library/", {
            "kind": "pdf", "category": "worksheets", "title": "x",
            "file": SimpleUploadedFile("x.exe", b"MZ...", content_type="application/octet-stream"),
        }, format="multipart")
        self.assertEqual(r.status_code, 400)

    def test_published_resource_is_archived_not_deleted(self):
        c = client_for(self.admin)
        self.assertEqual(c.delete(f"/api/admin/library/{self.free_pdf.id}/").status_code, 409)
        self.assertEqual(c.post(f"/api/admin/library/{self.free_pdf.id}/archive/").status_code, 200)
        self.assertEqual(self.open(self.free, self.free_pdf).status_code, 404)


class CloudinaryRead(APITestCase):
    """The account blocks public PDF delivery, so files are read by a signed API download."""

    def test_cloudinary_files_use_signed_download(self):
        from unittest import mock
        from .models import read_file

        class FakeStorage:
            def _prepend_prefix(self, name):
                return "media/" + name

            def _get_resource_type(self, name):
                return "raw"

        field = mock.Mock(storage=FakeStorage())
        field.name = "library/docs/paper.pdf"
        resp = mock.Mock(content=b"%PDF-1.4 x")
        with mock.patch("requests.get", return_value=resp) as get, \
                mock.patch("cloudinary.utils.private_download_url", return_value="https://api/x") as signed:
            self.assertEqual(read_file(field), b"%PDF-1.4 x")
        signed.assert_called_once_with("media/library/docs/paper.pdf", "", resource_type="raw", type="upload")
        get.assert_called_once()
        field.open.assert_not_called()


@override_settings(MEDIA_ROOT=MEDIA, DEFAULT_FILE_STORAGE="django.core.files.storage.FileSystemStorage")
class PaidDocuments(APITestCase):
    """A Paid document: bought once with M-Pesa, kept for good; a subscription
    doesn't include it."""

    def setUp(self):
        p = mock.patch("library.extraction.start_extraction")
        p.start()
        self.addCleanup(p.stop)
        self.student = User.objects.create_user("s", "s@x.invalid", "pw-123456", role="student")
        self.subscriber = User.objects.create_user("sub", "sub@x.invalid", "pw-123456", role="student")
        plan = SubscriptionPlan.objects.create(name="Monthly", slug="m", price_kes=999, duration_days=30)
        Subscription.objects.create(user=self.subscriber, plan=plan, start_date=timezone.now(),
                                    end_date=timezone.now() + timedelta(days=30))
        self.fac = User.objects.create_user("fac", "fac@x.invalid", "pw-123456", role="teacher")
        self.doc = self._paid("revision_notes")
        self.worksheet = self._paid("worksheets")

    def _paid(self, category, price=80):
        r = Resource(kind="pdf", category=category, title=f"{category} paid",
                     access="paid", price_kes=price)
        r.file.save("x.pdf", SimpleUploadedFile("x.pdf", make_pdf()), save=False)
        r.mark_published()
        r.save()
        return r

    def _buy(self, user, r, portal="student", invoice="INV9"):
        url = (f"/api/library/{r.id}/buy/" if portal == "student"
               else f"/api/facilitator/revision-notes/{r.id}/buy/")
        with mock.patch("library.purchases.IntaSendAPI.stk_push",
                        return_value={"success": True, "invoice_id": invoice}) as push:
            res = client_for(user).post(url, {"phone": "0712345678"}, format="json")
        return res, push

    def _poll(self, user, pid, found):
        with mock.patch("library.purchases.lookup_invoice", return_value=found):
            return client_for(user).get(f"/api/library/purchases/{pid}/")

    def _open(self, user, r, portal="student"):
        base = "/api/library" if portal == "student" else "/api/facilitator/revision-notes"
        return client_for(user).get(f"{base}/{r.id}/open/")

    def test_paid_needs_a_price_to_publish(self):
        r = Resource(kind="pdf", category="worksheets", title="no price", access="paid")
        r.file.save("x.pdf", SimpleUploadedFile("x.pdf", make_pdf()), save=False)
        self.assertTrue(any("price" in p.lower() for p in r.publish_problems()))

    def test_listed_locked_with_price_even_for_subscribers(self):
        for user in (self.student, self.subscriber):
            rows = {r["id"]: r for r in client_for(user).get("/api/library/").json()["results"]}
            row = rows[self.doc.id]
            self.assertEqual((row["lock"], row["price_kes"], row["owned"]), ("purchase", 80, False))
            res = self._open(user, self.doc)
            self.assertEqual(res.status_code, 402)
            self.assertEqual(res.json()["code"], "purchase_required")

    def test_buy_poll_paid_then_opens_for_good(self):
        res, push = self._buy(self.student, self.doc)
        self.assertEqual(res.status_code, 201)
        self.assertEqual(push.call_args.kwargs["amount"], 80)
        pid = res.json()["id"]
        self.assertEqual(self._poll(self.student, pid, ("PENDING", None, "")).json()["status"], "pending")
        self.assertEqual(self._poll(self.student, pid, ("COMPLETE", "80.00", "QX1")).json()["status"], "paid")
        self.assertEqual(self._open(self.student, self.doc).status_code, 200)
        row = {r["id"]: r for r in client_for(self.student).get("/api/library/").json()["results"]}[self.doc.id]
        self.assertTrue(row["owned"])
        self.assertEqual(row["lock"], "")
        again, _ = self._buy(self.student, self.doc)
        self.assertEqual(again.status_code, 409)

    def test_underpaid_or_failed_does_not_unlock(self):
        pid = self._buy(self.student, self.doc)[0].json()["id"]
        body = self._poll(self.student, pid, ("COMPLETE", "10", "QX2")).json()
        self.assertEqual(body["status"], "failed")
        self.assertEqual(self._open(self.student, self.doc).status_code, 402)
        pid = self._buy(self.student, self.doc, invoice="INV10")[0].json()["id"]
        self.assertEqual(self._poll(self.student, pid, ("FAILED", None, "")).json()["status"], "failed")
        self.assertEqual(self._open(self.student, self.doc).status_code, 402)

    def test_second_tap_reuses_the_pending_prompt(self):
        first, _ = self._buy(self.student, self.doc)
        second, push = self._buy(self.student, self.doc, invoice="INV-other")
        self.assertEqual(second.json()["id"], first.json()["id"])
        push.assert_not_called()

    def test_webhook_settles_after_asking_intasend(self):
        pid = self._buy(self.student, self.doc, invoice="INV77")[0].json()["id"]
        with mock.patch("questions.views._intasend_lookup_invoice", return_value=("COMPLETE", 80, "QX3")):
            client_for(None).post("/api/payments/callback/",
                                  {"invoice_id": "INV77", "state": "COMPLETE"}, format="json")
        self.assertEqual(self._poll(self.student, pid, None).json()["status"], "paid")
        self.assertEqual(self._open(self.student, self.doc).status_code, 200)

    def test_forged_webhook_does_nothing(self):
        pid = self._buy(self.student, self.doc, invoice="INV78")[0].json()["id"]
        with mock.patch("questions.views._intasend_lookup_invoice", return_value=("FAILED", None, "")):
            client_for(None).post("/api/payments/callback/",
                                  {"invoice_id": "INV78", "state": "COMPLETE", "value": 80}, format="json")
        self.assertEqual(self._poll(self.student, pid, None).json()["status"], "failed")
        self.assertEqual(self._open(self.student, self.doc).status_code, 402)

    def test_facilitator_buys_paid_notes_only(self):
        rows = {r["id"]: r for r in
                client_for(self.fac).get("/api/facilitator/revision-notes/").json()["results"]}
        self.assertEqual(rows[self.doc.id]["lock"], "purchase")
        self.assertNotIn(self.worksheet.id, rows)
        self.assertEqual(self._open(self.fac, self.doc, "facilitator").status_code, 402)
        self.assertEqual(self._buy(self.fac, self.worksheet, "facilitator")[0].status_code, 404)
        res, _ = self._buy(self.fac, self.doc, "facilitator")
        self.assertEqual(res.status_code, 201)
        self._poll(self.fac, res.json()["id"], ("COMPLETE", 80, "QX4"))
        self.assertEqual(self._open(self.fac, self.doc, "facilitator").status_code, 200)

    def test_someone_elses_purchase_is_private(self):
        pid = self._buy(self.student, self.doc)[0].json()["id"]
        self.assertEqual(client_for(self.subscriber).get(f"/api/library/purchases/{pid}/").status_code, 404)
