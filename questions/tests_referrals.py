from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from questions import referrals as R
from questions.models import PaymentRequest, Referral, Subscription, SubscriptionPlan

User = get_user_model()


class ReferAFriend(TestCase):
    def setUp(self):
        cache.clear()
        self.plan = SubscriptionPlan.objects.create(name="M", slug="m-ref", price_kes=750, duration_days=30)
        self.term = SubscriptionPlan.objects.create(name="T", slug="t-ref", price_kes=1850, duration_days=90)
        self.amina = self.user("amina", days=100)
        self.code = R.code_for(self.amina)
        self.n = 0

    def user(self, name, days=1, **kw):
        u = User.objects.create_user(username=name, email=f"{name}@test.com", password="x", **kw)
        User.objects.filter(pk=u.pk).update(date_joined=timezone.now() - timedelta(days=days))
        return User.objects.get(pk=u.pk)

    def api(self, u):
        c = APIClient()
        c.force_authenticate(u)
        return c

    def push(self, u, phone, plan=None, **kw):
        self.n += 1
        with mock.patch("questions.views.IntaSendAPI.stk_push", return_value={"success": True, "invoice_id": f"INV{self.n}"}) as s:
            r = self.api(u).post("/api/payments/stk-push/", {"plan_id": (plan or self.plan).pk, "phone_number": phone, **kw}, format="json")
        return r, (s.call_args.kwargs["amount"] if s.called else None)

    def pay(self, u, phone, plan=None, paid=None):
        r, amount = self.push(u, phone, plan)
        self.assertEqual(r.status_code, 200, r.content)
        with mock.patch("questions.views._intasend_lookup_invoice", return_value=("COMPLETE", paid or amount, "REF")):
            s = self.api(u).get(f"/api/payments/status/{r.json()['payment_request_id']}/")
        self.assertEqual(s.json()["status"], "verified")
        return amount

    def join(self, name, **kw):
        u = self.user(name, **kw)
        r = self.api(u).post("/api/referrals/claim/", {"code": self.code.lower()}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        return u

    def test_both_get_it_once(self):
        ben = self.join("ben")
        self.assertEqual(R.discount_for(self.amina)[0], "")                 # joining earns nothing
        self.assertEqual(self.api(ben).get("/api/referrals/").json()["prices"][str(self.plan.pk)], 600)
        self.assertEqual(self.pay(ben, "0712345678"), 600)
        self.assertTrue(Subscription.objects.filter(user=ben, is_active=True).exists())
        PaymentRequest.objects.update(submitted_at=timezone.now() - timedelta(hours=1))
        self.assertEqual(self.pay(ben, "0712345678"), 750)                  # first payment only
        self.assertEqual(self.pay(self.amina, "0722000001", self.term), 1480)
        PaymentRequest.objects.update(submitted_at=timezone.now() - timedelta(hours=1))
        self.assertEqual(self.pay(self.amina, "0722000001"), 750)           # used once

    def test_a_cancelled_prompt_does_not_use_it_up(self):
        ben = self.join("ben")
        r, amount = self.push(ben, "0712345678")
        PaymentRequest.objects.update(status="rejected")
        self.assertEqual(self.pay(ben, "0712345678"), 600)

    def test_who_cannot_claim(self):
        def no(u, code=None):
            r = self.api(u).post("/api/referrals/claim/", {"code": code or self.code}, format="json")
            self.assertEqual(r.status_code, 400, r.content)
        no(self.amina)                                                      # own code
        no(self.user("old", days=40))                                       # old account
        no(self.user("typo"), "NOPE22")
        ben = self.join("ben")
        no(ben)                                                             # a second code
        no(self.user("eldest", days=13), R.code_for(ben))                   # a newer account's code
        payer = self.user("payer")
        self.pay(payer, "0733000000")
        no(payer)                                                           # has paid already
        cfg = R.config(); cfg.enabled = False; cfg.save()
        no(self.user("late"))

    def test_a_known_number_gets_no_discount_and_earns_none(self):
        self.pay(self.amina, "0712345678")
        fake = self.join("fake")
        r, amount = self.push(fake, "+254712345678", expected_amount=600)
        self.assertEqual((r.status_code, amount, r.json()["amount"]), (409, None, 750))     # told first, not charged
        self.assertEqual(self.pay(fake, "0712345678"), 750)
        ref = Referral.objects.get(friend=fake)
        self.assertEqual((ref.status, ref.rewarded), ("paid", False))
        self.assertEqual(R.discount_for(self.amina)[0], "")

    def test_monthly_limit_and_one_per_payment(self):
        cfg = R.config(); cfg.monthly_limit = 2; cfg.save()
        for i in range(3):
            self.pay(self.join(f"f{i}"), f"071111111{i}")
        self.assertEqual(Referral.objects.filter(rewarded=True).count(), 2)
        self.assertEqual(self.api(self.amina).get("/api/referrals/").json()["rewards_ready"], 2)
        self.assertEqual(self.push(self.amina, "0722000001")[1], 600)
        r, amount = self.push(self.amina, "0722000001", self.term)          # a second prompt can't share the reward
        self.assertEqual((r.status_code, amount), (409, None))

    def test_webhook_checks_the_discounted_price(self):
        for name, paid, want in (("ok", 600, "verified"), ("short", 500, "rejected")):
            u = self.join(name)
            r, _ = self.push(u, "07" + str(10000000 + u.pk))
            with mock.patch("questions.views._intasend_lookup_invoice", return_value=("COMPLETE", paid, "REF")), \
                    mock.patch("questions.sms.send_payment_confirmation"), mock.patch("questions.emails.send_payment_receipt_email"):
                APIClient().post("/api/payments/callback/", {"invoice_id": f"INV{self.n}", "state": "COMPLETE"}, format="json")
            self.assertEqual(PaymentRequest.objects.get(pk=r.json()["payment_request_id"]).status, want)

    def test_price_sent_by_the_browser_is_ignored(self):
        u = self.user("plain")
        r, amount = self.push(u, "0712345678", expected_amount=1)
        self.assertEqual((r.status_code, amount), (409, None))
        self.assertEqual(self.push(u, "0712345678", amount=1, discount=99)[1], 750)

    def test_a_broken_referral_never_stops_a_payment(self):
        ben = self.join("ben")
        with mock.patch("questions.referrals._on_paid", side_effect=RuntimeError):
            self.pay(ben, "0712345678")
        self.assertTrue(Subscription.objects.filter(user=ben, is_active=True).exists())

    def test_admin(self):
        self.assertEqual(self.api(self.amina).get("/api/admin/referrals/").status_code, 403)
        boss = self.api(User.objects.create_superuser(username="boss", email="b@test.com", password="x"))
        self.pay(self.join("ben"), "0712345678")
        d = boss.post("/api/admin/referrals/", {"percent": 900, "monthly_limit": 3}, format="json").json()
        self.assertEqual((d["percent"], d["monthly_limit"], d["paid"], d["discount_kes"]), (50, 3, 1, 150))
        boss.post("/api/admin/referrals/", {"cancel": d["rows"][0]["id"]}, format="json")
        self.assertEqual(R.discount_for(self.amina)[0], "")
