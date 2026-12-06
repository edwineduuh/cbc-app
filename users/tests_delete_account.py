"""Self-service account deletion: personal data goes, payment records stay."""
from datetime import timedelta

from allauth.socialaccount.models import SocialAccount
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from library.models import DocumentPurchase, Resource
from questions.models import (
    Attempt,
    PaymentRequest,
    Quiz,
    Subject,
    Subscription,
    SubscriptionPlan,
)
from users.models import DailyActivity

User = get_user_model()
URL = "/api/auth/delete-account/"


def client_for(user):
    c = APIClient()
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}")
    return c


class DeleteAccount(APITestCase):
    def setUp(self):
        self.kid = User.objects.create_user(
            "amina", "amina@x.invalid", "pw-123456", role="student", grade=7,
            first_name="Amina", last_name="Otieno", parent_name="Mama Amina",
            parent_phone="254712345678", parent_email="mama@x.invalid", school_name="Hill School")
        self.other = User.objects.create_user("baraka", "baraka@x.invalid", "pw-123456", role="student")

        subject = Subject.objects.create(name="Science", slug="science")
        quiz = Quiz.objects.create(title="Q", grade=7, subject=subject, is_active=True)
        Attempt.objects.create(quiz=quiz, student=self.kid, status="completed")
        Attempt.objects.create(quiz=quiz, student=self.other, status="completed")
        DailyActivity.objects.create(user=self.kid, date=timezone.now().date())
        SocialAccount.objects.create(user=self.kid, provider="google", uid="g-123")

        plan = SubscriptionPlan.objects.create(name="Monthly", slug="m", price_kes=999, duration_days=30)
        self.pay = PaymentRequest.objects.create(user=self.kid, plan=plan, phone_number="0712345678",
                                                 amount_paid=999, mpesa_code="QAB12CD", status="verified")
        Subscription.objects.create(user=self.kid, plan=plan, start_date=timezone.now(),
                                    end_date=timezone.now() + timedelta(days=30), payment=self.pay)
        doc = Resource.objects.create(kind="pdf", category="revision_notes", title="Notes",
                                      access="paid", price_kes=80)
        self.buy = DocumentPurchase.objects.create(user=self.kid, resource=doc, amount_kes=80,
                                                   phone="254712345678", status="paid", mpesa_code="QXY99")

    def test_needs_the_word_delete(self):
        r = client_for(self.kid).post(URL, {"confirm": "yes"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.kid.refresh_from_db()
        self.assertTrue(self.kid.is_active)
        self.assertEqual(self.kid.first_name, "Amina")

    def test_erases_personal_data_and_keeps_payments(self):
        r = client_for(self.kid).post(URL, {"confirm": "DELETE"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)

        u = User.objects.get(pk=self.kid.pk)
        self.assertEqual(u.username, f"deleted-{u.pk}")
        for field in ("first_name", "last_name", "parent_name", "parent_phone",
                      "parent_email", "school_name"):
            self.assertEqual(getattr(u, field), "", field)
        self.assertIsNone(u.email)
        self.assertIsNone(u.grade)
        self.assertFalse(u.is_active)
        self.assertFalse(u.has_usable_password())
        self.assertEqual(u.status, User.STATUS_DELETED)

        # Their own records are gone...
        self.assertFalse(Attempt.objects.filter(student=u).exists())
        self.assertFalse(DailyActivity.objects.filter(user=u).exists())
        self.assertFalse(SocialAccount.objects.filter(user=u).exists())
        self.assertFalse(Subscription.objects.filter(user=u).exists())
        # ...other learners' are not.
        self.assertTrue(Attempt.objects.filter(student=self.other).exists())

        # Money records survive for the tax books, without the phone number.
        self.pay.refresh_from_db()
        self.buy.refresh_from_db()
        self.assertEqual((self.pay.amount_paid, self.pay.mpesa_code, self.pay.phone_number),
                         (999, "QAB12CD", ""))
        self.assertEqual((self.buy.amount_kes, self.buy.mpesa_code, self.buy.phone), (80, "QXY99", ""))

    def test_cannot_sign_in_afterwards_and_email_is_free_again(self):
        client_for(self.kid).post(URL, {"confirm": "DELETE"}, format="json")
        r = APIClient().post("/api/auth/login/", {"username": "amina", "password": "pw-123456"}, format="json")
        self.assertNotEqual(r.status_code, 200)
        # The old token no longer works either.
        self.assertEqual(client_for(User.objects.get(pk=self.kid.pk)).get("/api/auth/me/").status_code, 401)
        # The same email can sign up again.
        User.objects.create_user("amina2", "amina@x.invalid", "pw-123456", role="student")

    def test_staff_cannot_delete_themselves(self):
        admin = User.objects.create_user("adm", "adm@x.invalid", "pw-123456", role="admin", is_staff=True)
        r = client_for(admin).post(URL, {"confirm": "DELETE"}, format="json")
        self.assertEqual(r.status_code, 403)
        admin.refresh_from_db()
        self.assertTrue(admin.is_active)

    def test_deleted_accounts_leave_the_admin_list(self):
        admin = User.objects.create_user("adm", "adm@x.invalid", "pw-123456", role="admin", is_staff=True)
        client_for(self.kid).post(URL, {"confirm": "DELETE"}, format="json")
        r = client_for(admin).get("/api/auth/admin/accounts/")
        self.assertEqual(r.status_code, 200)
        ids = [row["id"] for row in (r.data.get("results") or r.data.get("accounts") or [])]
        self.assertNotIn(self.kid.pk, ids)
