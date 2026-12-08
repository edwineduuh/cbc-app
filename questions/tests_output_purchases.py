from unittest import mock

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from .models import GeneratedOutput, OutputPurchase, ToolPrice
from .tutor_views import _has_paid_access

User = get_user_model()


def client_for(u):
    c = APIClient()
    c.force_authenticate(u)
    return c


class TeacherPaysPerDocument(TestCase):
    def setUp(self):
        self.fac = User.objects.create_user("fac", "fac@x.invalid", "pw-123456", role="teacher")
        self.other = User.objects.create_user("fac2", "fac2@x.invalid", "pw-123456", role="teacher")
        self.admin = User.objects.create_user("adm", "adm@x.invalid", "pw-123456", role="admin", is_staff=True)
        self.out = GeneratedOutput.objects.create(teacher=self.fac, tool="lesson_plan", title="Plan",
                                                  payload={"x": 1})

    def item(self, u=None):
        return client_for(u or self.fac).get(f"/api/facilitator/library/{self.out.id}/").json()

    def buy(self, invoice="OUT1"):
        with mock.patch("questions.output_purchases.IntaSendAPI.stk_push",
                        return_value={"success": True, "invoice_id": invoice}):
            return client_for(self.fac).post(f"/api/facilitator/library/{self.out.id}/buy/",
                                             {"phone": "0712345678"}, format="json")

    def test_no_price_set_means_free_and_not_for_sale(self):
        self.assertEqual(ToolPrice.objects.count(), 0)          # no defaults
        self.assertEqual(self.item()["pdf"], {"price_kes": None, "paid": False, "locked": False})
        self.assertEqual(self.buy().status_code, 404)

    def test_admin_sets_price_then_teacher_pays_once(self):
        c = client_for(self.admin)
        self.assertEqual(c.post("/api/admin/prices/", {"tool": "lesson_plan", "price_kes": 0},
                                format="json").status_code, 400)
        rows = c.post("/api/admin/prices/", {"tool": "lesson_plan", "price_kes": 50}, format="json").json()
        self.assertEqual({t["tool"]: t["price_kes"] for t in rows["tools"]}["lesson_plan"], 50)
        self.assertEqual(self.item()["pdf"]["locked"], True)
        self.assertEqual(self.item()["pdf"]["price_kes"], 50)

        res = self.buy()
        self.assertEqual(res.status_code, 201)
        pid = res.json()["id"]
        with mock.patch("questions.output_purchases.lookup_invoice", return_value=("COMPLETE", 50, "QX1")):
            st = client_for(self.fac).get(f"/api/facilitator/output-purchases/{pid}/").json()
        self.assertEqual(st["status"], "paid")
        self.assertEqual(self.item()["pdf"]["locked"], False)
        self.assertEqual(self.buy().status_code, 409)
        # Someone else cannot poll or buy it.
        self.assertEqual(client_for(self.other).get(f"/api/facilitator/output-purchases/{pid}/").status_code, 404)

    def test_underpaid_stays_locked(self):
        ToolPrice.objects.create(tool="lesson_plan", price_kes=50)
        pid = self.buy().json()["id"]
        with mock.patch("questions.output_purchases.lookup_invoice", return_value=("COMPLETE", 10, "QX2")):
            client_for(self.fac).get(f"/api/facilitator/output-purchases/{pid}/")
        self.assertEqual(OutputPurchase.objects.get(pk=pid).status, "failed")
        self.assertTrue(self.item()["pdf"]["locked"])

    def test_clearing_a_price(self):
        c = client_for(self.admin)
        c.post("/api/admin/prices/", {"tool": "lesson_plan", "price_kes": 50}, format="json")
        c.post("/api/admin/prices/", {"tool": "lesson_plan", "price_kes": None}, format="json")
        self.assertFalse(self.item()["pdf"]["locked"])

    def test_teacher_cannot_set_prices(self):
        self.assertEqual(client_for(self.fac).get("/api/admin/prices/").status_code, 403)


class TeachersAreNotFreeOnStudentSide(TestCase):
    def test_tutor_not_free_for_teachers(self):
        t = User.objects.create_user("t", "t@x.invalid", "pw-123456", role="teacher")
        self.assertFalse(_has_paid_access(t))
        a = User.objects.create_user("a", "a@x.invalid", "pw-123456", role="admin", is_staff=True)
        self.assertTrue(_has_paid_access(a))
