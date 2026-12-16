from questions import referrals
from django.urls import path
from django.conf import settings
from django.conf.urls.static import static
from django.db import connection
from django.http import JsonResponse
from . import views
from . import facilitator_views, learning_areas, output_purchases, studio_views
from . import paper_upload_views
from .diagram_views import diagram_file
from .draft_views import quiz_draft, my_quiz_drafts

def health(request):
    """Lightweight keep-warm endpoint. Touches the DB with a trivial query so a
    cron ping keeps both the web service and the database connection warm,
    avoiding cold-start delays for users.

    It also reports which commit is actually serving and whether the pieces a
    generated paper depends on are present. Without this the only way to tell
    a deployed fix from an undeployed one was to generate a paper and look at
    it, which is slow, costs money, and sent us round in circles more than
    once. Booleans and counts only - never a key, never a value.
    """
    import os

    try:
        with connection.cursor() as cur:
            cur.execute("SELECT 1")
        db = "ok"
    except Exception:
        db = "down"

    # Railway injects the deployed commit.
    commit = os.environ.get("RAILWAY_GIT_COMMIT_SHA") or ""

    diagrams = {}
    try:
        from .models import Diagram
        diagrams = {
            "table": True,
            "stored": Diagram.objects.count(),
            "can_draw": bool(getattr(settings, "OPENAI_API_KEY", "")),
        }
    except Exception as e:
        # The migration has not run, so the paper will show descriptions only.
        diagrams = {"table": False, "why": type(e).__name__}

    return JsonResponse({
        "status": "ok",
        "db": db,
        "commit": commit[:12],
        "debug": bool(settings.DEBUG),
        "generation": {
            "provider": getattr(settings, "GEN_PROVIDER", ""),
            "model": getattr(settings, "GEN_MODEL", "") or "(provider default)",
            "key": bool(getattr(settings, "OPENAI_API_KEY", "")),
        },
        "diagrams": diagrams,
        # Payment callbacks are only applied when one of these is set - see
        # mpesa_callback. Booleans only.
        "payments": {
            "intasend_api_token": bool(os.environ.get("INTASEND_API_TOKEN")),
            "intasend_challenge": bool(os.environ.get("INTASEND_CHALLENGE")),
        },
    })
from .authoring_analytics_views import QuestionAnalyticsView, AISuggestionsView
from .admin_analytics_extended_views import (
    AdminUserStatsView,
    AdminUserListView,
    AdminRevenueStatsView,
    AdminQuizPerformanceView,
    AdminEngagementView,
    AdminActiveUsersView,
    AdminStudentDetailView,
    AdminAttemptDetailView,
)
from .authoring_quiz_views import (
    QuizListCreateView,
    QuizDetailView as AdminQuizDetailView,
    QuizPublishView,
)
from .authoring_sets_views import QuestionSetListCreateView, QuestionSetDetailView
from .authoring_views import (
    QuestionCreateView,
    QuestionListManageView,
    QuestionUpdateView,
    BulkQuestionImportView,
    AdminQuizLibraryView,
    AdminQuizExportView,
    PassageListCreateView,
    PassageDetailView,
)
from .bulk_upload import BulkUploadView
from .tutor_views import teach_topic, tutor_chat, flashcards_feed
from . import knowledge_views
from .live_views import (
    live_availability, my_live_bookings, create_live_booking,
    pay_live_booking, cancel_live_booking,
)
from .views import (
    SubjectListView,
    TopicListView,
    SubstrandListView,
    SubstrandManageView,
    SubstrandDetailView,
    TopicManageView,
    TopicDetailView,
    QuizListView,
    QuizDetailView,
    AttemptListView,
    AttemptDetailView,
    AdminStatsView,
    QuestionGroupStatsView,
    submit_quiz,
    grade_one,
    get_attempt_grading_status,
    StudentAnalyticsView,
    SubscriptionPlanListView,
    SubscriptionStatusView,
    SubmitPaymentView,
    MyPaymentsView,
    AdminPaymentListView,
    AdminRejectPaymentView,
    AdminVerifyPaymentView,
    credits_status,
    start_guest_session,
    check_guest_quota,
    generate_quiz_questions,
    admin_grading_health,
    admin_marker_status,
    admin_grading_health_clear,
    admin_grading_cost,
    admin_prematch_mode,
)

urlpatterns = [
    # ── Health / keep-warm ───────────────────────────────────────
    path('health/', health, name='health'),

    # ── Public / Student ─────────────────────────────────────────
    path('subjects/', SubjectListView.as_view(), name='subject-list'),
    path('topics/', TopicListView.as_view(), name='topic-list'),
    path('substrands/', SubstrandListView.as_view(), name='substrand-list'),
    path('admin/substrands/', SubstrandManageView.as_view(), name='substrand-manage'),
    path('admin/substrands/<int:pk>/', SubstrandDetailView.as_view(), name='substrand-detail'),
    path('admin/topics/', TopicManageView.as_view(), name='topic-manage'),
    path('admin/topics/<int:pk>/', TopicDetailView.as_view(), name='topic-detail'),
    path('quizzes/', QuizListView.as_view(), name='quiz-list'),
    path('quizzes/<int:pk>/', QuizDetailView.as_view(), name='quiz-detail'),
    path('quizzes/submit/', submit_quiz, name='submit_quiz'),
    path('quizzes/grade-one/', grade_one, name='grade_one'),
    path('quizzes/questions/<int:pk>/hint/', knowledge_views.question_hint, name='question-hint'),
    path('quizzes/drafts/', my_quiz_drafts, name='my_quiz_drafts'),
    path('quizzes/<int:quiz_id>/draft/', quiz_draft, name='quiz_draft'),
    path('attempts/', AttemptListView.as_view(), name='attempt-list'),
    path('attempts/<int:pk>/', AttemptDetailView.as_view(), name='attempt-detail'),
    # (A second 'attempts/<int:attempt_id>/' -> get_attempt_results was here.
    # Django matches the first pattern, so it could never be reached.)
    path('attempts/<int:attempt_id>/grading-status/', get_attempt_grading_status, name='attempt_grading_status'),

    # ── Guest Session ────────────────────────────────────────────
    path('guest/session/', start_guest_session, name='guest-session'),
    path('guest/quota/', check_guest_quota, name='guest-quota'),

    # ── Analytics ────────────────────────────────────────────────
    path('analytics/student/', StudentAnalyticsView.as_view(), name='student-analytics'),

    # ── Credits & Subscription ───────────────────────────────────
    path('credits/status/', credits_status, name='credits_status'),
    path('plans/', SubscriptionPlanListView.as_view(), name='subscription-plans'),
    path('payments/submit/', SubmitPaymentView.as_view(), name='submit-payment'),
    path('payments/my/', MyPaymentsView.as_view(), name='my-payments'),
    path('payments/status/', SubscriptionStatusView.as_view(), name='subscription-status'),

    # ── Admin - Questions ─────────────────────────────────────────
    path('admin/questions/', QuestionListManageView.as_view(), name='admin-question-list'),
    path('admin/questions/create/', QuestionCreateView.as_view(), name='question-create'),
    path('admin/questions/manage/', QuestionListManageView.as_view(), name='question-manage'),
    path('admin/questions/stats/', QuestionGroupStatsView.as_view(), name='question-stats'),
    path('admin/questions/bulk-import/', BulkQuestionImportView.as_view(), name='bulk-import'),
    path('admin/questions/<int:pk>/', QuestionUpdateView.as_view(), name='question-update'),

    # ── Admin - Quizzes ───────────────────────────────────────────
    path('admin/quizzes/', QuizListCreateView.as_view(), name='quiz-list-create'),
    path('admin/quizzes/<int:pk>/', AdminQuizDetailView.as_view(), name='admin-quiz-detail'),
    path('admin/quizzes/<int:pk>/export/', AdminQuizExportView.as_view(), name='admin-quiz-export'),
    path('admin/quizzes/<int:pk>/publish/', QuizPublishView.as_view(), name='quiz-publish'),
    path('admin/quiz-library/', AdminQuizLibraryView.as_view(), name='admin-quiz-library'),

    # ── Admin - Stats & Analytics ─────────────────────────────────
    path('admin/stats/', AdminStatsView.as_view(), name='admin-stats'),
    path('admin/analytics/questions/', QuestionAnalyticsView.as_view(), name='question-analytics'),
    path('admin/analytics/suggestions/', AISuggestionsView.as_view(), name='ai-suggestions'),
    path('admin/analytics/quizzes/', AdminQuizPerformanceView.as_view(), name='admin-quiz-performance'),
    path('admin/analytics/engagement/', AdminEngagementView.as_view(), name='admin-engagement'),
    path('admin/analytics/active-users/', AdminActiveUsersView.as_view(), name='admin-active-users'),
    path('admin/users/<int:user_id>/detail/', AdminStudentDetailView.as_view(), name='admin-student-detail'),
    path('admin/attempts/<int:attempt_id>/detail/', AdminAttemptDetailView.as_view(), name='admin-attempt-detail'),
    path('admin/users/stats/', AdminUserStatsView.as_view(), name='admin-user-stats'),
    path('admin/users/', AdminUserListView.as_view(), name='admin-user-list'),
    path('admin/revenue/stats/', AdminRevenueStatsView.as_view(), name='admin-revenue-stats'),

    # ── Admin - Question Sets ─────────────────────────────────────
    path('admin/question-sets/', QuestionSetListCreateView.as_view(), name='question-set-list'),
    path('admin/question-sets/<int:pk>/', QuestionSetDetailView.as_view(), name='question-set-detail'),

    # ── Admin - Payments ──────────────────────────────────────────
    path('admin/marker-status/', admin_marker_status, name='admin-marker-status'),
    path('admin/grading-health/', admin_grading_health, name='admin-grading-health'),
    path('admin/grading-health/clear/', admin_grading_health_clear, name='admin-grading-health-clear'),
    path('admin/grading-cost/', admin_grading_cost, name='admin-grading-cost'),
    path('admin/prematch-mode/', admin_prematch_mode, name='admin-prematch-mode'),
    path('admin/payments/', AdminPaymentListView.as_view(), name='admin-payments'),
    path('admin/payments/<int:pk>/verify/', AdminVerifyPaymentView.as_view(), name='admin-verify-payment'),
    path('admin/payments/<int:pk>/reject/', AdminRejectPaymentView.as_view(), name='admin-reject-payment'),

    # ── Admin - Passages ──────────────────────────────────────────
    path('admin/passages/', PassageListCreateView.as_view(), name='passage-list'),
    path('admin/passages/<int:pk>/', PassageDetailView.as_view(), name='passage-detail'),

    # ── Admin - Bulk Upload ───────────────────────────────────────
    path('admin/bulk-upload/', BulkUploadView.as_view(), name='bulk_upload'),

    # ── LESSON PLANS ──────────────────────────────────────────────
    path("lessons/generate-questions/", generate_quiz_questions, name="generate-quiz-questions"),

    # ── M-Pesa STK Push & Callback ──────────────────────────────
    path('payments/stk-push/', views.initiate_stk_push, name='stk-push'),
    path('referrals/', referrals.my_referrals, name='my-referrals'),
    path('referrals/claim/', referrals.claim_code, name='claim-referral'),
    path('admin/referrals/', referrals.admin_referrals, name='admin-referrals'),
    path('payments/callback/', views.mpesa_callback, name='mpesa-callback'),
    path('payments/status/<int:payment_request_id>/', views.check_payment_status, name='check-payment-status'),

    # ── Admin Test ───────────────────────────────────────────────
    path('admin/test-notifications/', views.test_email_sms, name='test-notifications'),

    # ── Free Trial Access Check ──────────────────────────────────
    path('quiz-access/', views.check_quiz_access, name='quiz-access'),

# ── AI Tutor & Flash Cards ────────────────────────────────────
path('tutor/topics/<int:topic_id>/lesson/', teach_topic, name='tutor-teach-topic'),
path('tutor/chat/', tutor_chat, name='tutor-chat'),
path('flashcards/', flashcards_feed, name='flashcards-feed'),
path('flashcards/mine/', knowledge_views.my_deck, name='flashcards-mine'),
path('flashcards/got-it/', knowledge_views.flashcard_got_it, name='flashcards-got-it'),

# ── Live Lessons (group Zoom tuition) ─────────────────────────
path('live/availability/', live_availability, name='live-availability'),
path('live/bookings/', my_live_bookings, name='live-my-bookings'),
path('live/bookings/create/', create_live_booking, name='live-create-booking'),
path('live/bookings/<int:booking_id>/pay/', pay_live_booking, name='live-pay-booking'),
path('live/bookings/<int:booking_id>/cancel/', cancel_live_booking, name='live-cancel-booking'),

# ── Motivational Content ──────────────────────────────────────
path('motivational/', views.MotivationalContentListView.as_view(), name='motivational-content'),
path('admin/motivational/', views.MotivationalContentAdminListCreateView.as_view(), name='motivational-admin-list'),
path('admin/motivational/<int:pk>/', views.MotivationalContentAdminDetailView.as_view(), name='motivational-admin-detail'),

# ── Facilitators Portal (generated from the KICD curriculum designs) ──
path('facilitator/curriculum/', facilitator_views.curriculum_tree, name='facilitator-curriculum'),
path('facilitator/assessments/generate/', facilitator_views.generate_assessment_view, name='facilitator-generate-assessment'),
path('facilitator/library/', facilitator_views.my_library, name='facilitator-library'),
    path('facilitator/schemes/generate/', studio_views.generate_scheme, name='facilitator-generate-scheme'),
    path('facilitator/plans/generate/', studio_views.generate_plan, name='facilitator-generate-plan'),
    path('facilitator/records/', studio_views.create_record, name='facilitator-create-record'),
path('facilitator/library/<int:pk>/', facilitator_views.library_item, name='facilitator-library-item'),
path('facilitator/library/<int:pk>/buy/', output_purchases.buy, name='facilitator-library-buy'),
path('facilitator/output-purchases/<int:purchase_id>/', output_purchases.purchase_status, name='facilitator-output-purchase'),
path('admin/prices/', output_purchases.admin_prices, name='admin-prices'),
path('admin/learning-areas/', learning_areas.learning_areas, name='admin-learning-areas'),
path('admin/learning-areas/uploads/', learning_areas.uploads, name='admin-learning-area-uploads'),
path('admin/learning-areas/uploads/<int:pk>/', learning_areas.decide, name='admin-learning-area-decide'),
path('admin/learning-areas/<int:pk>/', learning_areas.learning_area, name='admin-learning-area'),
path('admin/learning-areas/<int:pk>/design/', learning_areas.upload_design, name='admin-learning-area-design'),
path('facilitator/library/<int:pk>/revise/', facilitator_views.revise_paper, name='facilitator-library-revise'),

    # Sample papers: how real papers are set, learned by rules (no AI). Admin only.
    path('admin/papers/', paper_upload_views.papers, name='admin-papers'),
    path('admin/papers/meta/', paper_upload_views.meta, name='admin-papers-meta'),
    path('admin/papers/candidates/', paper_upload_views.candidates, name='admin-papers-candidates'),
    path('admin/papers/substrands/', paper_upload_views.substrands, name='admin-papers-substrands'),
    path('admin/papers/candidates/<int:pk>/approve/', paper_upload_views.candidate_approve, name='admin-papers-approve'),
    path('admin/papers/candidates/<int:pk>/reject/', paper_upload_views.candidate_reject, name='admin-papers-reject'),
    path('admin/papers/<int:pk>/', paper_upload_views.paper_detail, name='admin-papers-detail'),
    path('admin/papers/<int:pk>/retire/', paper_upload_views.retire, name='admin-papers-retire'),
    path('admin/papers/<int:pk>/relearn/', paper_upload_views.relearn, name='admin-papers-relearn'),
    path('admin/papers/<int:pk>/figures/', paper_upload_views.paper_figures, name='admin-papers-figures'),
    path('admin/papers/figures/<int:fid>/image/', paper_upload_views.figure_image, name='admin-papers-figure-image'),
    path('admin/papers/candidates/<int:pk>/draft-scheme/', paper_upload_views.candidate_draft_scheme,
         name='admin-papers-draft-scheme'),

    # Public on purpose - an <img> cannot carry a token. See diagram_views.
    # The extension is cosmetic: a drawn diagram is a PNG and a plotted one is
    # an SVG, and the response's own content type is what the browser uses.
    path('diagrams/<str:name>', diagram_file, name='diagram-file'),
]

# Serve media files in development
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)