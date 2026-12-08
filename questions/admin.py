from django.contrib import admin
from django.core.cache import caches
from .models import Subject, Topic, Substrand, Question, Quiz, Attempt, AIGradingSettings



@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ['name', 'slug', 'grades', 'icon', 'created_at']
    prepopulated_fields = {'slug': ('name',)}
    search_fields = ['name']
    ordering = ['name']

from .models import QuestionPart

class QuestionPartInline(admin.TabularInline):
    model = QuestionPart
    extra = 3
    fields = ['part_label', 'question_text', 'question_type', 'max_marks', 'correct_answer', 'option_a', 'option_b', 'option_c', 'option_d', 'order']


class SubstrandInline(admin.TabularInline):
    model = Substrand
    extra = 1
    fields = ['kicd_code', 'name', 'slug', 'suggested_duration', 'order', 'outcome_count']
    readonly_fields = ['outcome_count']
    ordering = ['order', 'kicd_code']

    def outcome_count(self, obj):
        return len(obj.learning_outcomes or []) if obj and obj.pk else '-'
    outcome_count.short_description = 'Outcomes'


class HasKicdDataFilter(admin.SimpleListFilter):
    """Find the gaps: which sub-strands still have no curriculum data."""
    title = 'KICD data'
    parameter_name = 'kicd'

    def lookups(self, request, model_admin):
        return [('yes', 'Has learning outcomes'), ('no', 'Missing learning outcomes')]

    def queryset(self, request, qs):
        if self.value() == 'yes':
            return qs.exclude(learning_outcomes=[]).exclude(learning_outcomes=None)
        if self.value() == 'no':
            return qs.filter(learning_outcomes__in=[[], None])
        return qs


@admin.register(Substrand)
class SubstrandAdmin(admin.ModelAdmin):
    list_display = ['kicd_code', 'name', 'topic', 'suggested_duration',
                    'outcome_count', 'question_count', 'kicd_source']
    list_filter = [HasKicdDataFilter, 'topic__subject', 'topic__grade']
    search_fields = ['name', 'topic__name', 'kicd_code']
    ordering = ['topic__grade', 'topic__subject__name', 'topic__order', 'order', 'name']
    readonly_fields = ['kicd_source']

    fieldsets = (
        ('Identity', {
            'fields': ('topic', 'kicd_code', 'name', 'slug', 'order',
                       'suggested_duration')
        }),
        ('KICD curriculum design - quoted verbatim from the official design', {
            'description': 'Ingested by <code>manage.py ingest_kicd</code>. These are '
                           'the statements marking keys, the AI tutor and lesson plans '
                           'quote. Edit only to correct a parsing error.',
            'fields': ('learning_outcomes', 'inquiry_questions', 'learning_experiences',
                       'core_competencies', 'values', 'pertinent_issues',
                       'links_to_other_areas', 'resources', 'general_outcomes',
                       'rationale', 'kicd_source'),
        }),
        ('Cached AI content', {
            'fields': ('cached_ai_lesson', 'cached_flashcards'),
            'classes': ('collapse',),
        }),
    )

    def outcome_count(self, obj):
        return len(obj.learning_outcomes or [])
    outcome_count.short_description = 'Outcomes'

    def question_count(self, obj):
        return obj.questions.count()
    question_count.short_description = 'Questions'


from .models import Passage
@admin.register(Passage)
class PassageAdmin(admin.ModelAdmin):
    list_display = ['title', 'passage_type', 'subject', 'grade', 'created_at']
    list_filter = ['passage_type', 'subject', 'grade']
    search_fields = ['title', 'content']
   
@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    inlines = [QuestionPartInline]
    list_display = ['id', 'question_text_short', 'topic', 'substrand', 'question_type',
                    'bloom_level', 'command_verb', 'difficulty', 'max_marks', 'has_image']
    list_filter = ['question_type', 'bloom_level', 'difficulty', 'topic__subject',
                   'topic__grade', 'substrand']
    search_fields = ['question_text', 'id', 'command_verb']
    ordering = ['-created_at']
    autocomplete_fields = ['substrand']

    fieldsets = (
        ('Basic Info', {
            'fields': ('topic', 'substrand', 'passage', 'question_type', 'difficulty', 'max_marks', 'question_text', 'question_image')
        }),
        ('KICD tagging', {
            'description': 'Set by <code>manage.py tag_questions_kicd</code>. Lets a '
                           'quiz be balanced across Bloom levels and shows which '
                           'command verbs a learner struggles with.',
            'fields': ('bloom_level', 'command_verb'),
        }),
        ('MCQ Options', {
            'fields': ('option_a', 'option_b', 'option_c', 'option_d'),
            'classes': ('collapse',)
        }),
        ('Answer & Grading', {
            'fields': ('correct_answer', 'explanation', 'marking_scheme')
        }),
        ('Metadata', {
            'fields': ('created_by',),
            'classes': ('collapse',)
        })
    )
    
    def question_text_short(self, obj):
        return obj.question_text[:80] + '...' if len(obj.question_text) > 80 else obj.question_text
    question_text_short.short_description = 'Question'
    
    def has_image(self, obj):
        return "✓" if obj.question_image else "✗"
    has_image.short_description = 'Image'

class TopicHasRubricFilter(admin.SimpleListFilter):
    title = 'KICD rubric'
    parameter_name = 'rubric'

    def lookups(self, request, model_admin):
        return [('yes', 'Has assessment rubric'), ('no', 'Missing assessment rubric')]

    def queryset(self, request, qs):
        if self.value() == 'yes':
            return qs.exclude(assessment_rubric=None).exclude(assessment_rubric=[])
        if self.value() == 'no':
            return qs.filter(assessment_rubric__in=[None, []])
        return qs


@admin.register(Topic)
class TopicAdmin(admin.ModelAdmin):
    """A Topic is a KICD strand. Sub-strands and the rubric hang off it."""
    inlines = [SubstrandInline]
    list_display = ['kicd_code', 'name', 'subject', 'grade', 'order',
                    'substrand_count', 'outcome_total', 'rubric_rows', 'question_count']
    list_filter = [TopicHasRubricFilter, 'subject', 'grade']
    search_fields = ['name', 'subject__name', 'kicd_code']
    prepopulated_fields = {'slug': ('name',)}
    ordering = ['grade', 'subject__name', 'order', 'name']

    fieldsets = (
        ('Strand', {
            'fields': ('subject', 'grade', 'kicd_code', 'name', 'slug',
                       'description', 'order')
        }),
        ('KICD assessment rubric', {
            'description': 'Published once per strand in the design, as one entry per '
                           'level indicator with Exceeds / Meets / Approaches / Below '
                           'Expectations descriptors.',
            'fields': ('assessment_rubric',),
        }),
        ('Cached AI content', {
            'fields': ('cached_ai_lesson', 'cached_flashcards'),
            'classes': ('collapse',),
        }),
    )

    def substrand_count(self, obj):
        return obj.substrands.count()
    substrand_count.short_description = 'Sub-strands'

    def outcome_total(self, obj):
        return sum(len(s.learning_outcomes or []) for s in obj.substrands.all())
    outcome_total.short_description = 'Outcomes'

    def rubric_rows(self, obj):
        return len(obj.assessment_rubric or [])
    rubric_rows.short_description = 'Rubric'

    def question_count(self, obj):
        return obj.questions.count()
    question_count.short_description = 'Questions'


@admin.register(Quiz)
class QuizAdmin(admin.ModelAdmin):
    list_display = ['title', 'grade', 'subject', 'quiz_type', 'term', 'set_number', 'is_active', 'created_at']
    list_filter = ['grade', 'subject', 'quiz_type', 'is_active']
    search_fields = ['title', 'description']
    filter_horizontal = ['questions']
    ordering = ['grade', 'subject__name', '-created_at']
    
    fieldsets = (
        ('Basic Info', {
            'fields': ('title', 'description', 'grade', 'subject', 'topic')
        }),
        ('Quiz Type', {
            'fields': ('quiz_type', 'term', 'set_number'),
            'description': 'Set quiz_type to "exam" for exams, "topical" for topical quizzes'
        }),
        ('Questions', {
            'fields': ('questions',)
        }),
        ('Settings', {
            'fields': ('duration_minutes', 'passing_score', 'is_active', 'owner_type', 'available_to_teachers')
        })
    )
    
    def question_preview(self, obj):
        return obj.question_text[:50] + "..."
    question_preview.short_description = 'Question'
    
    def get_grade(self, obj):
        return f"Grade {obj.topic.grade}"
    get_grade.short_description = 'Grade'
    get_grade.admin_order_field = 'topic__grade'
    
    def get_subject(self, obj):
        return obj.topic.subject.name
    get_subject.short_description = 'Subject'
    get_subject.admin_order_field = 'topic__subject__name'
    
    def get_topic_with_order(self, obj):
        if obj.topic.order > 0:
            return f"{obj.topic.name} ({obj.topic.order})"
        return obj.topic.name
    get_topic_with_order.short_description = 'Topic'
    get_topic_with_order.admin_order_field = 'topic__order'


# @admin.register(Quiz)
# class QuizAdmin(admin.ModelAdmin):
#     list_display = ['title', 'grade', 'subject', 'topic', 'total_questions', 'is_active', 'created_at']
#     list_filter = ['grade', 'subject', 'is_active', 'owner_type', 'available_to_teachers']
#     search_fields = ['title', 'description']
#     filter_horizontal = ['questions']
#     ordering = ['grade', 'subject__name', '-created_at']  # ← Grade first
    
#     fieldsets = (
#         ('Basic Info', {
#             'fields': ('title', 'description', 'grade', 'subject', 'topic')
#         }),
#         ('Questions', {
#             'fields': ('questions',)
#         }),
#         ('Settings', {
#             'fields': ('duration_minutes', 'passing_score', 'is_active', 'owner_type', 'available_to_teachers')
#         })
#     )


@admin.register(Attempt)
class AttemptAdmin(admin.ModelAdmin):
    list_display = ['student', 'quiz', 'score', 'marks_overridden', 'status', 'started_at', 'completed_at']
    list_filter = ['status', 'marks_overridden', 'quiz__grade', 'quiz__subject']
    search_fields = ['student__username', 'quiz__title']
    # Marks are now EDITABLE so an admin can override a grade the AI got wrong.
    # Identity + timestamps + the student's raw answers stay locked.
    readonly_fields = ['started_at', 'completed_at', 'student', 'quiz', 'total_questions', 'answers']
    fields = [
        'student', 'quiz', 'status',
        'score', 'total_marks_awarded', 'total_max_marks', 'correct_answers',
        'detailed_feedback', 'marks_overridden', 'override_note',
        'total_questions', 'answers', 'started_at', 'completed_at',
    ]
    ordering = ['-started_at']
    actions = ['recompute_from_feedback']

    @admin.action(description="Recompute score from the per-question marks (detailed_feedback)")
    def recompute_from_feedback(self, request, queryset):
        """After editing a question's marks_awarded in detailed_feedback, run this to
        re-total the attempt and update the student's score. Flags it as overridden."""
        updated = 0
        for att in queryset:
            fb = att.detailed_feedback or {}
            items = fb.values() if isinstance(fb, dict) else (fb if isinstance(fb, list) else [])
            awarded = max_marks = 0.0
            for it in items:
                if isinstance(it, dict):
                    awarded += float(it.get('marks_awarded') or 0)
                    max_marks += float(it.get('max_marks') or 0)
            if max_marks > 0:
                att.total_marks_awarded = awarded
                att.total_max_marks = max_marks
                att.score = round(awarded / max_marks * 100, 1)
                att.marks_overridden = True
                att.save(update_fields=[
                    'total_marks_awarded', 'total_max_marks', 'score', 'marks_overridden',
                ])
                updated += 1
        self.message_user(request, f"Recomputed {updated} attempt(s) from per-question marks.")

    def save_model(self, request, obj, form, change):
        # Any manual edit to the marks flags the attempt as human-overridden.
        if change and any(f in form.changed_data for f in
                          ('score', 'total_marks_awarded', 'total_max_marks',
                           'correct_answers', 'detailed_feedback')):
            obj.marks_overridden = True
        super().save_model(request, obj, form, change)

   
@admin.register(AIGradingSettings)
class AIGradingSettingsAdmin(admin.ModelAdmin):
    list_display = ['__str__', 'strictness_level', 'model_health', 'updated_at']
    readonly_fields = ['model_health']
    actions = ['clear_model_alert']

    def _grades_cache(self):
        try:
            return caches['grades']
        except Exception:
            return caches['default']

    @admin.display(description='Grading model health')
    def model_health(self, obj=None):
        """Surfaces the flag _call_claude sets when a model is retired/unavailable
        and grading auto-falls-back - so a silent phase-out is actually visible -
        and the models that actually mark right now."""
        try:
            from .ai_grading import marking_models
            m = marking_models()
            using = f" (marking: {m['marking']}; Kiswahili: {m['marking_kiswahili']})"
        except Exception:
            using = ""
        try:
            dead = self._grades_cache().get('ai_grading:dead_model')
        except Exception:
            dead = None
        if dead:
            return (f"⚠ Model '{dead}' was UNAVAILABLE - grading auto-fell-back to keep "
                    f"working{using}. ACTION: update the route in questions/ai_routing.py "
                    f"(or CLAUDE_MODEL in ai_grading.py), then run the "
                    f"'Clear the grading-model alert' action below.")
        return f"✓ All grading models healthy{using}"

    @admin.action(description="Clear the grading-model alert (after updating the model)")
    def clear_model_alert(self, request, queryset):
        try:
            self._grades_cache().delete('ai_grading:dead_model')
            self.message_user(request, "Cleared the grading-model alert.")
        except Exception as e:
            self.message_user(request, f"Could not clear the alert: {e}", level='error')


from .models import SubscriptionPlan, PaymentRequest, Subscription

@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ['name', 'price_kes', 'billing_period', 'duration_days', 'is_active']

@admin.register(PaymentRequest)
class PaymentRequestAdmin(admin.ModelAdmin):
    list_display = ['user', 'plan', 'mpesa_code', 'status', 'submitted_at']

@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = ['user', 'plan', 'start_date', 'end_date', 'is_active']


from .models import MotivationalContent

@admin.register(MotivationalContent)
class MotivationalContentAdmin(admin.ModelAdmin):
    list_display = ['title', 'content_type', 'category', 'author', 'is_active', 'grade_range', 'created_at']
    list_filter = ['content_type', 'category', 'is_active']
    search_fields = ['title', 'text', 'author']
    list_editable = ['is_active']
    ordering = ['-created_at']

    def grade_range(self, obj):
        return f"G{obj.grade_min}-G{obj.grade_max}"
    grade_range.short_description = 'Grades'




# ─────────────────────────────────────────────────────────────
#  LIVE LESSONS - publish slots, manage bookings (approve → confirm)
# ─────────────────────────────────────────────────────────────
from urllib.parse import quote
from django.utils import timezone as _tz
from django.utils.html import format_html
from .models import LiveAvailability, LiveBooking
from .intasend_api import IntaSendAPI


@admin.register(LiveAvailability)
class LiveAvailabilityAdmin(admin.ModelAdmin):
    list_display = ("date_start", "date_end", "label", "price_kes",
                    "windows_summary", "is_active")
    list_editable = ("is_active",)
    ordering = ("date_start",)
    fields = ("label", "date_start", "date_end", "price_kes", "is_active",
              "open_w0800", "open_w1030", "open_w1400", "open_w1630", "open_w1900")

    def windows_summary(self, obj):
        keys = obj.open_window_keys()
        return f"{len(keys)} window(s)" if keys else "none"
    windows_summary.short_description = "Open"


@admin.register(LiveBooking)
class LiveBookingAdmin(admin.ModelAdmin):
    list_display = ("id", "student", "session_date", "window_label",
                    "learning_area", "strand", "status", "amount_kes",
                    "whatsapp", "has_zoom")
    list_filter = ("status", "learning_area", "session_date")
    search_fields = ("student__username", "student__email", "phone", "mpesa_code",
                     "learning_area", "strand")
    readonly_fields = ("whatsapp", "checkout_request_id", "mpesa_code",
                       "confirmed_at", "created_at", "updated_at")
    fields = ("student", "status",
              # reschedule: edit the date / window below
              "session_date", "window_key",
              "learning_area", "strand", "amount_kes",
              "phone", "whatsapp", "note",
              "zoom_link", "admin_notes", "rejection_reason",
              "checkout_request_id", "mpesa_code", "confirmed_at",
              "created_at", "updated_at")
    actions = ("approve_bookings", "mark_confirmed", "reject_bookings")

    def window_label(self, obj):
        return obj.window_label
    window_label.short_description = "Window"

    def has_zoom(self, obj):
        return bool(obj.zoom_link)
    has_zoom.boolean = True
    has_zoom.short_description = "Zoom set"

    def whatsapp(self, obj):
        """One-tap click-to-chat link to the student's WhatsApp."""
        phone, err = IntaSendAPI.normalize_phone(obj.phone or "")
        if err or not phone:
            return obj.phone or "-"
        msg = (f"Hi! About your StadiSpace live lesson ({obj.learning_area or 'General'}) "
               f"on {obj.session_date} {obj.window_label} - ")
        url = f"https://wa.me/{phone}?text={quote(msg)}"
        return format_html('<a href="{}" target="_blank" rel="noopener">💬 WhatsApp</a>', url)
    whatsapp.short_description = "Message"

    @admin.action(description="Approve → student can pay (set the Zoom link first!)")
    def approve_bookings(self, request, queryset):
        n = queryset.filter(status="requested").update(status="approved")
        self.message_user(request, f"Approved {n} booking(s). "
                                   f"Make sure each has a Zoom link so it's ready.")

    @admin.action(description="Mark CONFIRMED (paid) - reveals Zoom link to student")
    def mark_confirmed(self, request, queryset):
        n = queryset.exclude(status="confirmed").update(
            status="confirmed", confirmed_at=_tz.now())
        self.message_user(request, f"Confirmed {n} booking(s).")

    @admin.action(description="Reject bookings")
    def reject_bookings(self, request, queryset):
        n = queryset.update(status="rejected")
        self.message_user(request, f"Rejected {n} booking(s).")
