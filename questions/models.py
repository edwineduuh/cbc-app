from django.db import models
from django.contrib.auth import get_user_model
from cloudinary_storage.storage import MediaCloudinaryStorage
# Create your models here.
User = get_user_model()

class Subject(models.Model):
    """
    Docstring for Subject
    Learning area 
    """
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    icon = models.CharField(max_length=50, blank=True, help_text="Icon or Emoji")
    # Grades the admin says this learning area is taught in. A grade with
    # strands counts anyway; this lets a learning area be offered in a grade
    # before its design is loaded (e.g. Grade 11 with no design yet).
    grades = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'subjects'
        ordering = ['name']

    def __str__(self):
        return self.name
    
class Topic(models.Model):
    """
    Docstring for Topic
    Example Math Grade 8- Algebra
    """
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='topics')
    grade = models.IntegerField(help_text="Grade level: 4 - 12")
    name = models.CharField(max_length=150, help_text="Topic name")
    slug = models.SlugField(max_length=150)
    description = models.TextField(blank=True)
    order = models.IntegerField(default=0, help_text="Display order within greade")
    cached_ai_lesson = models.JSONField(
        null=True,
        blank=True,
        default=None,
        help_text="Cached AI lesson for the WHOLE strand (fallback when no substrands)",
    )
    cached_flashcards = models.JSONField(
        null=True,
        blank=True,
        default=None,
        help_text="Cached AI flashcard deck for the WHOLE strand (fallback when no substrands)",
    )

    # ─── KICD curriculum design data ───────────────────────────────────────
    # The rationalised designs publish the assessment rubric once per STRAND,
    # not per sub-strand, so it lives here. Shape:
    #   [{"indicator": "...", "exceeds": "...", "meets": "...",
    #     "approaches": "...", "below": "..."}, ...]
    kicd_code = models.CharField(
        max_length=20, blank=True, default='',
        help_text='Strand number in the design, e.g. "1.0"',
    )
    assessment_rubric = models.JSONField(
        null=True, blank=True, default=None,
        help_text="Suggested Assessment Rubric: one entry per level indicator",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'topics'
        ordering = ['subject', 'grade', 'order', 'name']
        unique_together = [['subject', 'grade', 'slug']]
    
    def __str__(self):
        return f"{self.subject.name} - Grade {self.grade} - {self.name} "

class Substrand(models.Model):
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='substrands')
    name = models.CharField(max_length=150)
    slug = models.SlugField(max_length=150, blank=True)
    order = models.IntegerField(default=0)
    cached_ai_lesson = models.JSONField(
        null=True, blank=True, default=None,
        help_text="Cached AI lesson focused on this sub-strand",
    )
    cached_flashcards = models.JSONField(
        null=True, blank=True, default=None,
        help_text="Cached AI flashcard deck for this sub-strand",
    )

    # ─── KICD curriculum design data ───────────────────────────────────────
    # Ingested verbatim from the official rationalised designs by
    # `manage.py ingest_kicd`. Never paraphrased - marking keys, the tutor's
    # curriculum boundary and lesson plans all quote these directly.
    kicd_code = models.CharField(
        max_length=20, blank=True, default='',
        help_text='Sub-strand number in the design, e.g. "1.2"',
    )
    rationale = models.TextField(blank=True, default='')
    general_outcomes = models.JSONField(
        default=list, blank=True,
        help_text="Subject general learning outcomes for this grade",
    )
    learning_outcomes = models.JSONField(
        default=list, blank=True,
        help_text="Specific learning outcomes, verbatim from the design",
    )
    learning_experiences = models.JSONField(
        default=list, blank=True,
        help_text="Suggested learning experiences (the teaching activities)",
    )
    inquiry_questions = models.JSONField(
        default=list, blank=True,
        help_text="Suggested key inquiry question(s)",
    )
    core_competencies = models.JSONField(default=list, blank=True)
    values = models.JSONField(default=list, blank=True)
    pertinent_issues = models.JSONField(
        default=list, blank=True,
        help_text="Pertinent and contemporary issues (PCIs)",
    )
    links_to_other_areas = models.JSONField(default=list, blank=True)
    suggested_duration = models.CharField(
        max_length=40, blank=True, default='',
        help_text='Lesson count from the design, e.g. "6 lessons"',
    )
    resources = models.JSONField(
        default=list, blank=True,
        help_text="Suggested resources / non-formal activities",
    )
    kicd_source = models.CharField(
        max_length=160, blank=True, default='',
        help_text="Source PDF and page this was parsed from, for provenance",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'substrands'
        ordering = ['topic', 'order', 'name']
        unique_together = [['topic', 'name']]

    def save(self, *args, **kwargs):
        if not self.slug:
            from django.utils.text import slugify
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.topic.name} → {self.name}"


class Passage(models.Model):
    PASSAGE_TYPES = [
        ('prose', 'Prose'),
        ('poem', 'Poem'),
        ('dialogue', 'Dialogue'),
        ('excerpt', 'Excerpt'),
        ('article', 'Article'),
        ('cloze', 'Broken Passage / Cloze'),
    ]
    
    title = models.CharField(max_length=200)
    content = models.TextField(help_text="The full passage, poem or excerpt")
    passage_type = models.CharField(max_length=20, choices=PASSAGE_TYPES, default='prose')
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='passages')
    grade = models.IntegerField()
    author = models.CharField(max_length=100, blank=True, help_text="Author or source")
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'passages'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.title} (Grade {self.grade})"
    
# ===== DELETE THE FIRST QUESTION CLASS HERE (lines ~35-85) =====
class Question(models.Model):
    """
    Docstring for Question
    Individual MCQs
    Grade and Subjects are inherited from Topic
    """
    DIFFICULTY_CHOICES = [
        ('easy', 'Easy'),
        ('medium', 'Medium'),
        ('hard', 'Hard'),
    ]

    BLOOM_LEVELS = [
        ('remember', 'Remember'),
        ('understand', 'Understand'),
        ('apply', 'Apply'),
        ('analyze', 'Analyze'),
        ('evaluate', 'Evaluate'),
        ('create', 'Create'),
    ]

    QUESTION_TYPES = [
        ('mcq', 'Multiple Choice'),
        ('fill_blank', 'Fill in the Blank'),
        ('math', 'Mathematical Expression'),
        ('structured', 'Structured Answer'),
        ('essay', 'Essay'),
        ('table', 'Table'),
        ('multipart', 'Multipart'),
        ('financial_statement', 'Financial Statement'),
    ]

    STATEMENT_SUBTYPES = [
        ('balance_sheet', 'Balance Sheet'),
        ('income_statement', 'Income Statement'),
        ('trading_account', 'Trading / P&L Account'),
        ('cash_flow', 'Cash Flow Statement'),
        ('t_account', 'T-Account / Ledger'),
        ('trial_balance', 'Trial Balance'),
    ]

    # RELATIONSHIPS
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='questions')
    substrand = models.ForeignKey(
        'Substrand',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='questions',
        help_text="Optional substrand grouping within the topic",
    )
    passage = models.ForeignKey(
    Passage,
    on_delete=models.SET_NULL,
    null=True,
    blank=True,
    related_name='questions',
    help_text="Link to reading passage if this is a comprehension question"
)
    # QUESTION TYPE
    question_type = models.CharField(
        max_length=20,
        choices=QUESTION_TYPES,
        default='mcq'
    )
    
    # QUESTION TEXT
    question_text = models.TextField(help_text="The question itself")

    # MCQ FIELDS
    option_a = models.CharField(max_length=500, blank=True)
    option_b = models.CharField(max_length=500, blank=True)
    option_c = models.CharField(max_length=500, blank=True)
    option_d = models.CharField(max_length=500, blank=True)
    correct_answer = models.TextField(
    blank=True,
    help_text="For MCQ: A/B/C/D. For others: model answer text"
)

    # NON-MCQ FIELDS
    correct_answers = models.JSONField(
        default=list,
        blank=True,
        help_text="Array of accepted answers for fill_blank/math"
    )
    
    case_sensitive = models.BooleanField(default=False)
    
    # MATH OPTIONS
    math_options = models.JSONField(
        default=dict,
        blank=True,
        help_text="Math-specific settings"
    )

    # COMMON FIELDS
    explanation = models.TextField(blank=True, help_text="Optional explanation of answers")
    worked_solution = models.JSONField(null=True, blank=True, default=None, help_text="Step-by-step solution with LaTeX")   
    cached_ai_explanation = models.JSONField(null=True, blank=True, default=None, help_text="Cached AI explanation for MCQ - avoids repeat API calls")
    difficulty = models.CharField(max_length=10, choices=DIFFICULTY_CHOICES, default='medium')
    hint_on = models.BooleanField(default=True, db_default=True,
                                  help_text="Learners see the Hint button on this question")

    # KICD TAGGING - lets us balance a quiz across Bloom levels and report
    # which command verbs a learner is weak on. Derived from question_text by
    # `manage.py tag_questions_kicd`, no API call.
    bloom_level = models.CharField(
        max_length=12, choices=BLOOM_LEVELS, blank=True, default='',
    )
    command_verb = models.CharField(
        max_length=40, blank=True, default='',
        help_text='KICD command verb, e.g. State, Describe, Explain, Account for',
    )

    # METADATA
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    marking_scheme = models.JSONField(null=True, blank=True)
    max_marks = models.IntegerField(default=1)
    table_data = models.JSONField(null=True, blank=True, help_text="Table structure for table question type")
    statement_subtype = models.CharField(
        max_length=20,
        choices=STATEMENT_SUBTYPES,
        blank=True,
        default='',
        help_text="For financial_statement type: balance_sheet | income_statement | trading_account | cash_flow | t_account | trial_balance",
    )

    question_image = models.ImageField(
    upload_to='question_images/',
    null=True,
    blank=True,
    help_text="Optional diagram, graph, or illustration",
    storage=MediaCloudinaryStorage(),
)
    option_a_image = models.ImageField(upload_to='option_images/', null=True, blank=True, storage=MediaCloudinaryStorage())
    option_b_image = models.ImageField(upload_to='option_images/', null=True, blank=True, storage=MediaCloudinaryStorage())
    option_c_image = models.ImageField(upload_to='option_images/', null=True, blank=True, storage=MediaCloudinaryStorage())
    option_d_image = models.ImageField(upload_to='option_images/', null=True, blank=True, storage=MediaCloudinaryStorage())
    explanation_image = models.ImageField(
        upload_to='explanation_images/',
        null=True,
        blank=True,
        help_text="Optional diagram shown with the explanation/feedback",
        storage=MediaCloudinaryStorage(),
    )
    class Meta:
        db_table = 'questions'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['topic', '-created_at'], name='q_topic_created_idx'),
            models.Index(fields=['created_by', '-created_at'], name='q_author_created_idx'),
            models.Index(fields=['question_type'], name='q_type_idx'),
            models.Index(fields=['difficulty'], name='q_difficulty_idx'),
            models.Index(fields=['-created_at'], name='q_created_idx'),
        ]

    def __str__(self):
        return f"Q{self.id}: {self.question_text[:50]}..."
    
    @property
    def grade(self):
        """Get grade from topic"""
        return self.topic.grade
    
    @property
    def subject(self):
        """Get subject from topic"""
        return self.topic.subject

class QuestionPart(models.Model):
    PART_TYPES = [
        ('mcq', 'Multiple Choice'),
        ('structured', 'Structured Answer'),
        ('essay', 'Essay'),
        ('math', 'Mathematical Expression'),
        ('fill_blank', 'Fill in the Blank'),
        ('table', 'Table'),
        ('financial_statement', 'Financial Statement'),
    ]
    
    parent_question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name='parts'
    )
    part_label = models.CharField(
        max_length=10,
        help_text="e.g. a, b, c, i, ii, iii"
    )
    question_text = models.TextField()
    question_type = models.CharField(max_length=20, choices=PART_TYPES, default='structured')
    
    # MCQ fields
    option_a = models.CharField(max_length=500, blank=True)
    option_b = models.CharField(max_length=500, blank=True)
    option_c = models.CharField(max_length=500, blank=True)
    option_d = models.CharField(max_length=500, blank=True)
    correct_answer = models.TextField(blank=True)
    
    # Marking
    max_marks = models.IntegerField(default=1)
    marking_scheme = models.JSONField(null=True, blank=True)
    explanation = models.TextField(blank=True)
    cached_ai_explanation = models.JSONField(
        null=True, blank=True, default=None,
        help_text="Cached AI-rephrased version of this part's explanation",
    )

    # Financial statement / table part fields
    statement_subtype = models.CharField(max_length=50, blank=True, default='')
    table_data = models.JSONField(null=True, blank=True)

    order = models.IntegerField(default=0)
    
    class Meta:
        db_table = 'question_parts'
        ordering = ['order', 'part_label']
    
    def __str__(self):
        return f"Q{self.parent_question.id}({self.part_label}): {self.question_text[:50]}"
class Quiz(models.Model):
    """Collection of questions from quiz"""
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)

    # Link to grade and subject
    grade = models.IntegerField(help_text="Target grade level")
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name="quizzes")

    topic = models.ForeignKey(
        Topic, 
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='quizzes',
        help_text='Leave blank if it covers multiple topics'
    )

    questions = models.ManyToManyField(Question, related_name='quizzes')
    duration_minutes = models.IntegerField(default=30, help_text="Time limit in minutes, 0 = no limit")
    passing_score = models.IntegerField(default=50, help_text="Min % to pass")
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    assigned_classrooms = models.ManyToManyField(
        'users.Classroom',
        related_name='assigned_quizzes',
        blank=True,
        help_text="Classrooms this quiz is assigned to"
    )
    
    # Quiz type fields
    quiz_type = models.CharField(
        max_length=20,
        choices=[('topical', 'Topical Quiz'), ('exam', 'Exam')],
        default='topical',
        help_text='Type of assessment'
    )
    
    # NEW FIELDS FOR EXAMS
    term = models.IntegerField(
        choices=[(1, 'Term 1'), (2, 'Term 2'), (3, 'Term 3')],
        null=True,
        blank=True,
        help_text='Term for exams (null for topical quizzes)'
    )
    
    set_number = models.IntegerField(
        null=True,
        blank=True,
        help_text='Set number for exams (e.g., 1, 2, 3...)'
    )
    
    # Existing fields
    available_to_teachers = models.BooleanField(
        default=False,
        help_text="Admin marked this as available in teacher library"
    )
    
    owner_type = models.CharField(
        max_length=20,
        choices=[('admin', 'Admin Created'), ('teacher', 'Teacher Created')],
        default='teacher'
    )
    quiz_type = models.CharField(
    max_length=20,
    choices=[('topical', 'Topical Quiz'), ('exam', 'Exam')],
    default='topical',
    help_text='Type of assessment'
)
    class Meta:
        db_table = 'quizzes'
        verbose_name_plural = 'Quizzes'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['subject', 'is_active'], name='quiz_subj_active_idx'),
            models.Index(fields=['created_by', '-created_at'], name='quiz_author_date_idx'),
            models.Index(fields=['grade', 'is_active'], name='quiz_grade_active_idx'),
            models.Index(fields=['is_active', '-created_at'], name='quiz_active_date_idx'),
            models.Index(fields=['quiz_type'], name='quiz_type_idx'),
        ]
    
    def __str__(self):
        return f"{self.title} (Grade {self.grade})"
    
    def total_questions(self):
        return self.questions.count()


class Attempt(models.Model):
    """
    Student's attempt at a quiz
    """
    STATUS_CHOICES = [
        ('in_progress', 'In Progress'),
        ('grading', 'Grading'),
        ('completed', 'Completed'),
        ('grading_failed', 'Grading Failed'),
        ('abandoned', 'Abandoned'),
    ]
    
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='attempts')
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='quiz_attempts')
    
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='in_progress')
    
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    
    # Store answers as JSON: {"question_id": "A", "question_id": "B", ...}
    answers = models.JSONField(default=dict, help_text="Student's answers")
    
    score = models.FloatField(null=True, blank=True, help_text="Percentage score")
    total_questions = models.IntegerField(default=0)
    correct_answers = models.IntegerField(default=0)

    total_marks_awarded = models.FloatField(default=0, help_text="Actual marks earned")
    total_max_marks = models.FloatField(default=0, help_text="Maximum marks possible")

    detailed_feedback = models.JSONField(
        null=True,
        blank=True,
        help_text='Question-by-question AI feedback'
    )

    # Human mark override (audit trail) - lets an admin correct the AI's grade.
    marks_overridden = models.BooleanField(
        default=False,
        help_text="A human corrected the AI's marks on this attempt",
    )
    override_note = models.TextField(
        blank=True, default="",
        help_text="Why the marks were overridden (audit trail)",
    )

    # XP paid for this attempt (one XP for the whole app, held on the trivia
    # profile): 10 right without the hint, 5 with it, 1 for a wrong try.
    xp_earned = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = 'attempts'
        ordering = ['-started_at']
        indexes = [
            models.Index(fields=['quiz', 'student'], name='attempt_quiz_student_idx'),
            models.Index(fields=['student', '-started_at'], name='attempt_student_date_idx'),
            models.Index(fields=['status', '-started_at'], name='attempt_status_date_idx'),
            models.Index(fields=['quiz', 'status'], name='attempt_quiz_status_idx'),
            models.Index(fields=['-started_at'], name='attempt_started_idx'),
        ]
    
    def __str__(self):
        return f"{self.student.username} - {self.quiz.title} ({self.score}%)"
    
    def calculate_score(self):
        """
        Calculate score based on answers
        """
        if not self.answers:
            self.score = 0
            self.correct_answers = 0
            self.total_questions = 0
            return
        
        questions = self.quiz.questions.all()
        self.total_questions = questions.count()
        correct = 0
        
        for question in questions:
            student_answer = self.answers.get(str(question.id))
            if student_answer and student_answer.upper() == question.correct_answer:
                correct += 1
        
        self.correct_answers = correct
        self.score = (correct / self.total_questions * 100) if self.total_questions > 0 else 0
        self.save()

class QuestionSet(models.Model):
    """
    Saved collections of questions for teachers to reuse
    """
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    questions = models.ManyToManyField(Question, related_name='question_sets')
    created_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='question_sets')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'question_sets'
        ordering = ['-created_at']
    
    def __str__(self):
        return f"{self.name} ({self.questions.count()} questions)"
    
class ClassQuizAssignment(models.Model):
    """
    Links a quiz to a specific classroom (teacher assigns quiz to class)
    """
    quiz = models.ForeignKey(Quiz, on_delete=models.CASCADE, related_name='class_assignments')
    classroom = models.ForeignKey('users.Classroom', on_delete=models.CASCADE, related_name='quiz_assignments')
    assigned_by = models.ForeignKey(User, on_delete=models.CASCADE, related_name='assigned_quizzes')
    
    assigned_at = models.DateTimeField(auto_now_add=True)
    deadline = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    
    class Meta:
        db_table = 'class_quiz_assignments'
        unique_together = ['quiz', 'classroom']  # Prevent duplicate assignments
    
    def __str__(self):
        return f"{self.quiz.title} → {self.classroom}"
    
# ============================================================
# ADD THIS TO YOUR questions/models.py  (or payments/models.py)
# ============================================================

from django.db import models
from django.contrib.auth import get_user_model
from django.utils import timezone
from datetime import timedelta

User = get_user_model()


class SubscriptionPlan(models.Model):
    """
    The Darja tiers - configurable subscription plans
    """
    BILLING_CHOICES = [
        ('weekly', 'Weekly'),
        ('monthly', 'Monthly'),
        ('termly', 'Termly (3 months)'),
        ('annual', 'Annual'),
    ]

    name = models.CharField(max_length=100)          # e.g. "Darja Basic", "Darja Pro"
    slug = models.SlugField(unique=True)              # e.g. "darja-basic"
    description = models.TextField(blank=True)
    price_kes = models.IntegerField(help_text="Price in Kenyan Shillings")
    billing_period = models.CharField(max_length=20, choices=BILLING_CHOICES, default='monthly')
    duration_days = models.IntegerField(help_text="How many days this plan lasts")
    
    # Features
    max_quizzes_per_day = models.IntegerField(default=5, help_text="0 = unlimited")
    can_access_b2c = models.BooleanField(default=True)
    can_access_analytics = models.BooleanField(default=False)
    can_download_pdf = models.BooleanField(default=False)
    
    is_active = models.BooleanField(default=True)
    order = models.IntegerField(default=0, help_text="Display order")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'subscription_plans'
        ordering = ['order', 'price_kes']

    def __str__(self):
        return f"{self.name} - KES {self.price_kes}/{self.billing_period}"


class PaymentRequest(models.Model):
    """
    Manual M-Pesa payment - student submits transaction code, admin verifies
    """
    STATUS_CHOICES = [
        ('pending', 'Pending Verification'),
        ('verified', 'Verified - Active'),
        ('rejected', 'Rejected'),
        ('expired', 'Expired'),
    ]

    # Who is paying & what for
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='payment_requests')
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.PROTECT, related_name='payments')

    # M-Pesa details submitted by student
    mpesa_code = models.CharField(max_length=20, blank=True, default='')
    phone_number = models.CharField(
        max_length=15,
        help_text="Phone number used for payment e.g. 0712345678"
    )
    amount_paid = models.IntegerField(help_text="Amount student claims to have paid (KES)")

    # Status
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    
    # Admin verification
    verified_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True, blank=True,
        related_name='verified_payments'
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    admin_notes = models.TextField(blank=True)

    # Timestamps
    submitted_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    checkout_request_id = models.CharField(max_length=100, blank=True, null=True)
    merchant_request_id = models.CharField(max_length=100, blank=True, null=True)

    # Refer a friend: fixed when the M-Pesa prompt is sent (questions/referrals.py)
    amount_due = models.IntegerField(null=True, blank=True, help_text="Price asked for; empty = the plan price")
    discount_kes = models.IntegerField(default=0, db_default=0)
    discount_kind = models.CharField(max_length=10, blank=True, default='', db_default='')   # friend | reward
    referral = models.ForeignKey('Referral', on_delete=models.SET_NULL, null=True, blank=True, related_name='+')

    class Meta:
        db_table = 'payment_requests'
        ordering = ['-submitted_at']

    def __str__(self):
        return f"{self.user.username} | {self.mpesa_code} | {self.status}"

    def approve(self, admin_user):
        """Verify payment and activate/extend subscription"""
        self.status = 'verified'
        self.verified_by = admin_user
        self.verified_at = timezone.now()
        self.save()

        # Create or extend subscription
        subscription, created = Subscription.objects.get_or_create(
            user=self.user,
            defaults={
                'plan': self.plan,
                'start_date': timezone.now(),
                'end_date': timezone.now() + timedelta(days=self.plan.duration_days),
                'is_active': True,
                'payment': self,
            }
        )

        if not created:
            # Extend existing subscription
            if subscription.end_date > timezone.now():
                # Still active - extend from current end
                subscription.end_date += timedelta(days=self.plan.duration_days)
            else:
                # Expired - restart from now
                subscription.start_date = timezone.now()
                subscription.end_date = timezone.now() + timedelta(days=self.plan.duration_days)
            subscription.plan = self.plan
            subscription.is_active = True
            subscription.payment = self
            subscription.save()

        from .referrals import on_paid
        on_paid(self)
        return subscription

    def reject(self, admin_user, reason=''):
        self.status = 'rejected'
        self.verified_by = admin_user
        self.verified_at = timezone.now()
        self.rejection_reason = reason
        self.save()


class Subscription(models.Model):
    """
    Active subscription for a user - created when payment is verified
    """
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='subscription')
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.PROTECT)
    payment = models.ForeignKey(PaymentRequest, on_delete=models.SET_NULL, null=True, blank=True)

    start_date = models.DateTimeField()
    end_date = models.DateTimeField()
    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'subscriptions'

    def __str__(self):
        return f"{self.user.username} - {self.plan.name} - expires {self.end_date.date()}"

    @property
    def is_valid(self):
        """Check if subscription is currently active and not expired"""
        return self.is_active and self.end_date > timezone.now()

    @property
    def days_remaining(self):
        if not self.is_valid:
            return 0
        return (self.end_date - timezone.now()).days
    
# ═══════════════════════════════════════════════════════════════
# FREE TRIAL COUNTER
# ═══════════════════════════════════════════════════════════════

class UserProfile(models.Model):
    """User profile with free trial tracking"""
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    
    # Free trial counter
    free_quizzes_remaining = models.IntegerField(default=3)
    free_trial_exhausted = models.BooleanField(default=False)
    
    # Analytics
    total_quizzes_attempted = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        db_table = 'user_profiles'
    
    def __str__(self):
        return f"{self.user.username} - {self.free_quizzes_remaining} free quizzes"
    

# Auto-create profile when user is created
from django.db.models.signals import post_save
from django.dispatch import receiver

@receiver(post_save, sender=User)
def create_user_profile(sender, instance, created, **kwargs):
    if created:
        UserProfile.objects.create(user=instance)

@receiver(post_save, sender=User)
def save_user_profile(sender, instance, **kwargs):
    if hasattr(instance, 'profile'):
        instance.profile.save()
    
"""
AI GRADING CONTROLS - Adjust how strict/lenient the AI is

Add this to your Django settings or as a model
"""

from django.db import models
from django.core.validators import MinValueValidator, MaxValueValidator


class AIGradingSettings(models.Model):
    """
    Controls for AI grading behavior
    Can be global or per-subject/grade
    """
    
    # Scope
    subject = models.ForeignKey(
        'questions.Subject', 
        on_delete=models.CASCADE, 
        null=True, 
        blank=True,
        help_text="Leave blank for global settings"
    )
    grade = models.IntegerField(null=True, blank=True)
    
    # Strictness Level (1-10)
    # 1 = Very Lenient, 5 = Balanced, 10 = Very Strict
    strictness_level = models.IntegerField(
        default=5,
        validators=[MinValueValidator(1), MaxValueValidator(10)],
        help_text="1=Very Lenient, 10=Very Strict"
    )
    
    # Spelling Tolerance
    allow_spelling_errors = models.BooleanField(
        default=True,
        help_text="Accept minor spelling mistakes"
    )
    max_spelling_errors = models.IntegerField(
        default=2,
        help_text="Max spelling errors to still award marks"
    )
    
    # Grammar Tolerance
    require_perfect_grammar = models.BooleanField(
        default=False,
        help_text="Require grammatically correct answers"
    )
    
    # Partial Marks
    award_partial_marks = models.BooleanField(
        default=True,
        help_text="Give partial credit for partially correct answers"
    )
    partial_marks_threshold = models.FloatField(
        default=0.5,
        validators=[MinValueValidator(0), MaxValueValidator(1)],
        help_text="Minimum correctness to award partial marks (0.5 = 50%)"
    )
    
    # Duplicate Detection
    penalize_duplicate_points = models.BooleanField(
        default=True,
        help_text="Don't award marks for repeated/duplicate points"
    )
    
    # Context Awareness
    accept_synonyms = models.BooleanField(
        default=True,
        help_text="Accept synonyms and alternative phrasings"
    )
    
    # Feedback Style
    feedback_tone = models.CharField(
        max_length=20,
        choices=[
            ('encouraging', 'Encouraging'),
            ('neutral', 'Neutral'),
            ('professional', 'Professional')
        ],
        default='encouraging',
        help_text="Tone of AI feedback"
    )
    
    provide_study_tips = models.BooleanField(
        default=True,
        help_text="Include study tips in feedback"
    )
    
    # Manual Review Triggers
    flag_for_manual_review_below = models.FloatField(
        default=0.4,
        validators=[MinValueValidator(0), MaxValueValidator(1)],
        help_text="Flag for manual review if confidence < this (0.4 = 40%)"
    )
    
    auto_approve_above = models.FloatField(
        default=0.9,
        validators=[MinValueValidator(0), MaxValueValidator(1)],
        help_text="Auto-approve if confidence > this (0.9 = 90%)"
    )
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'ai_grading_settings'
        unique_together = ['subject', 'grade']
        ordering = ['subject', 'grade']
    
    def __str__(self):
        if self.subject and self.grade:
            return f"{self.subject.name} Grade {self.grade} - Strictness {self.strictness_level}"
        elif self.subject:
            return f"{self.subject.name} - Strictness {self.strictness_level}"
        else:
            return f"Global Settings - Strictness {self.strictness_level}"
    
    @classmethod
    def get_settings_for(cls, subject=None, grade=None):
        """Get applicable settings for a subject/grade"""
        
        # Try specific settings first
        if subject and grade:
            settings = cls.objects.filter(subject=subject, grade=grade).first()
            if settings:
                return settings
        
        # Try subject-level settings
        if subject:
            settings = cls.objects.filter(subject=subject, grade__isnull=True).first()
            if settings:
                return settings
        
        # Fall back to global settings
        settings = cls.objects.filter(subject__isnull=True, grade__isnull=True).first()
        if settings:
            return settings
        
        # Create default global settings
        return cls.objects.create(
            strictness_level=5,
            allow_spelling_errors=True,
            award_partial_marks=True
        )


# Updated AIGrader class to use settings
class AIGraderWithControls:
    """Enhanced AI Grader with configurable strictness"""
    
    def __init__(self, settings=None):
        self.settings = settings or AIGradingSettings.get_settings_for()
        self.client = None
    
    def _build_marking_prompt(self, question, student_answer):
        """Build prompt with strictness controls"""
        
        settings = self.settings
        
        # Base prompt
        prompt = f"""You are a Kenyan CBC curriculum teacher marking a student's answer.

QUESTION:
{question.question_text}

MODEL ANSWER:
{question.correct_answer}

STUDENT'S ANSWER:
{student_answer}

GRADING SETTINGS:
- Strictness Level: {settings.strictness_level}/10 (1=Very Lenient, 10=Very Strict)
- Spelling Errors: {'Accept up to ' + str(settings.max_spelling_errors) if settings.allow_spelling_errors else 'Must be perfect'}
- Grammar: {'Must be perfect' if settings.require_perfect_grammar else 'Focus on content, not grammar'}
- Partial Marks: {'Yes' if settings.award_partial_marks else 'No - all or nothing'}
- Synonyms: {'Accept' if settings.accept_synonyms else 'Must match exactly'}
- Duplicate Points: {'Penalize' if settings.penalize_duplicate_points else 'Allow'}

INSTRUCTIONS:
"""
        
        # Adjust instructions based on strictness
        if settings.strictness_level <= 3:
            # Lenient
            prompt += """
1. BE LENIENT - Accept answers that show understanding even if not perfectly worded
2. Accept synonyms and alternative explanations freely
3. Award full marks if the core concept is demonstrated
4. Ignore minor spelling/grammar issues completely
"""
        elif settings.strictness_level <= 7:
            # Balanced
            prompt += """
1. BE FAIR - Accept correct answers phrased differently
2. Award partial marks for partially correct answers
3. Be lenient with spelling but note serious errors
4. Focus on understanding, not perfect expression
"""
        else:
            # Strict
            prompt += """
1. BE STRICT - Require precise, accurate answers
2. Deduct marks for spelling errors
3. Require proper grammar and structure
4. Only award full marks for perfectly correct answers
"""
        
        # Add marking scheme
        if question.marking_scheme and 'points' in question.marking_scheme:
            prompt += "\nMARKING POINTS:\n"
            for i, point in enumerate(question.marking_scheme['points'], 1):
                marks = point.get('marks', 1)
                prompt += f"{i}. {point['description']} ({marks} mark{'s' if marks > 1 else ''})\n"
        
        # Common instructions
        prompt += f"""
5. {'Penalize duplicate/repeated points' if settings.penalize_duplicate_points else 'Accept related points'}
6. Maximum marks: {question.max_marks}
7. This is for Kenyan students where English may be a second language

Respond with JSON:
{{
  "marks_awarded": <0 to {question.max_marks}>,
  "confidence": <0.0 to 1.0>,
  "feedback": "<explanation>",
  "personalized_message": "<{settings.get_feedback_tone_display()} tone message>",
  "study_tip": "<specific improvement tip>",
  "points_earned": ["<list>"],
  "points_missed": ["<list>"],
  "spelling_errors": <count>,
  "grammar_issues": <count>
}}"""
        
        return prompt
    
    def should_flag_for_review(self, result):
        """Check if result should be manually reviewed"""
        confidence = result.get('confidence', 1.0)
        
        if confidence < self.settings.flag_for_manual_review_below:
            return True
        
        if confidence > self.settings.auto_approve_above:
            return False
        
        # Mid-range confidence - check other factors
        spelling_errors = result.get('spelling_errors', 0)
        grammar_issues = result.get('grammar_issues', 0)
        
        if spelling_errors > self.settings.max_spelling_errors:
            return True
        
        if self.settings.require_perfect_grammar and grammar_issues > 0:
            return True
        
        return False


# Django Admin Interface for Settings
# from django.contrib import admin


# ─────────────────────────────────────────────
#  LESSON PLANS
# ─────────────────────────────────────────────

class DesignUpload(models.Model):
    """A KICD curriculum design PDF the admin uploaded for one learning area
    and grade. Parsed into strands / sub-strands / outcomes in the background;
    the parsed result is kept so it survives redeploys."""
    RUNNING, DONE, FAILED, UNDONE = "running", "done", "failed", "undone"
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name="design_uploads")
    grade = models.IntegerField()
    filename = models.CharField(max_length=200, blank=True, default="")
    status = models.CharField(max_length=10, default=RUNNING)
    parsed = models.JSONField(default=dict, blank=True)
    strands = models.IntegerField(default=0)
    substrands = models.IntegerField(default=0)
    problems = models.JSONField(default=list, blank=True)
    log = models.TextField(blank=True, default="")
    result = models.JSONField(default=dict, blank=True, help_text="What changed, and what the admin still has to decide")
    before = models.JSONField(null=True, blank=True, default=None, help_text="Snapshot for Undo (latest upload only)")
    uploaded_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "design_uploads"
        ordering = ["-created_at"]


class CurriculumLoad(models.Model):
    """Fingerprint of the KICD data last loaded into this database.

    Exists so a deploy can reload the curriculum when - and only when - the
    parsed designs have actually changed. Counting rows cannot tell you that:
    a corrected parse can produce the same number of sub-strands as the wrong
    one it replaces, which is exactly what happened when strands were being
    merged together.
    """
    fingerprint = models.CharField(max_length=64, unique=True)
    substrands = models.IntegerField(default=0)
    loaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "curriculum_loads"
        ordering = ["-loaded_at"]

    def __str__(self):
        return f"{self.fingerprint[:12]} - {self.substrands} sub-strands"


class ApiCall(models.Model):
    """One row per AI call. Rule 5: if the bill spikes you have a bug, not a
    business - and you cannot see a spike you never recorded.

    Costs are computed at call time from the provider's price list, because
    prices change and back-calculating later is guesswork.
    """
    timestamp = models.DateTimeField(auto_now_add=True, db_index=True)
    user = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="api_calls",
    )
    task = models.CharField(
        max_length=40, db_index=True,
        help_text="assessment, lesson_plan, lesson_notes, scheme, tutor, mark_structured",
    )
    provider = models.CharField(max_length=20)
    model = models.CharField(max_length=60)
    tokens_in = models.IntegerField(default=0)
    tokens_out = models.IntegerField(default=0)
    cost_usd = models.FloatField(default=0.0)
    response_time_ms = models.IntegerField(default=0)
    error = models.TextField(blank=True, default="")

    class Meta:
        db_table = "api_calls"
        ordering = ["-timestamp"]
        indexes = [
            models.Index(fields=["-timestamp", "task"], name="apicall_ts_task_idx"),
            models.Index(fields=["user", "-timestamp"], name="apicall_user_ts_idx"),
        ]

    def __str__(self):
        return f"{self.task} {self.model} ${self.cost_usd:.5f}"


class GeneratedOutput(models.Model):
    """Anything a teacher tool produced, kept so it can be reopened and edited.

    One table for every tool rather than one per tool: it gives a single
    Output History, and it lets the tools chain - lesson notes start from a
    lesson plan, a record of work starts from a scheme - by pointing `source`
    at the output they were built from.
    """
    TOOLS = [
        ("assessment", "Assessment"),
        ("lesson_plan", "Lesson plan"),
        ("lesson_notes", "Lesson notes"),
        ("scheme_of_work", "Scheme of work"),
        ("record_of_work", "Record of work"),
    ]

    teacher = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="generated_outputs")
    tool = models.CharField(max_length=20, choices=TOOLS, db_index=True)
    title = models.CharField(max_length=200)

    # What it was generated from. Sub-strand is the anchor: it carries the
    # KICD outcomes the generation was grounded in.
    substrand = models.ForeignKey(
        "Substrand", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="generated_outputs")
    topic = models.ForeignKey(
        Topic, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="generated_outputs")
    grade = models.IntegerField(null=True, blank=True)
    subject = models.ForeignKey(
        Subject, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="generated_outputs")

    # The tool that fed this one, for chained workflows.
    source = models.ForeignKey(
        "self", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="derived")

    payload = models.JSONField(
        default=dict, help_text="The generated content, shape depends on tool")
    inputs = models.JSONField(
        default=dict, help_text="The form values used, so it can be regenerated")

    bookmarked = models.BooleanField(default=False)
    edited_at = models.DateTimeField(null=True, blank=True)
    model_used = models.CharField(max_length=60, blank=True, default="")

    # Building a paper takes about two minutes - writing it, checking every
    # question, then drawing. That is far too long to hold an HTTP request
    # open: gunicorn killed the worker at 120s and the browser reported
    # "Failed to fetch" for a paper that had in fact been generated. The row
    # is created first and filled in by a background thread, so nothing
    # depends on a connection staying up.
    STATUS_RUNNING = "running"
    STATUS_READY = "ready"
    STATUS_FAILED = "failed"
    STATUS_CHOICES = [
        (STATUS_RUNNING, "Generating"),
        (STATUS_READY, "Ready"),
        (STATUS_FAILED, "Failed"),
    ]
    # Rows that existed before this field are finished work, so "ready".
    status = models.CharField(max_length=12, choices=STATUS_CHOICES,
                              default=STATUS_READY, db_index=True)
    error = models.TextField(blank=True, default="")

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "generated_outputs"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["teacher", "-created_at"], name="genout_teacher_idx"),
            models.Index(fields=["tool", "-created_at"], name="genout_tool_idx"),
        ]

    def __str__(self):
        return f"{self.get_tool_display()}: {self.title}"


class ToolPrice(models.Model):
    """What a teacher pays to take one document from a tool away as PDF/Word.

    Set by the admin on the Prices page. There are no default prices: a tool
    with no price here prints as before, and nothing can be bought for it.
    """
    tool = models.CharField(max_length=20, choices=GeneratedOutput.TOOLS, unique=True)
    price_kes = models.PositiveIntegerField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True,
                                   related_name="+")

    class Meta:
        db_table = "tool_prices"

    def __str__(self):
        return f"{self.tool}: {self.price_kes}"


class OutputPurchase(models.Model):
    """A teacher paying (M-Pesa, IntaSend) to download/print one generated
    document. A paid row unlocks that document for good, edits included.
    Rows are never deleted, so who paid what survives."""
    PENDING, PAID, FAILED = "pending", "paid", "failed"
    STATUSES = [(PENDING, "Waiting for M-Pesa"), (PAID, "Paid"), (FAILED, "Failed")]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="output_purchases")
    output = models.ForeignKey(GeneratedOutput, on_delete=models.SET_NULL, null=True,
                               related_name="purchases")
    tool = models.CharField(max_length=20, choices=GeneratedOutput.TOOLS)
    title = models.CharField(max_length=200, blank=True, default="")
    amount_kes = models.PositiveIntegerField(help_text="Price at the time of purchase")
    phone = models.CharField(max_length=15)
    status = models.CharField(max_length=10, choices=STATUSES, default=PENDING, db_index=True)
    invoice_id = models.CharField(max_length=100, blank=True, default="", db_index=True)
    mpesa_code = models.CharField(max_length=40, blank=True, default="")
    failure_reason = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "output_purchases"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "output", "status"])]

    def __str__(self):
        return f"{self.user} | output {self.output_id} | KES {self.amount_kes} | {self.status}"


class Diagram(models.Model):
    """A generated diagram, stored as bytes in the database.

    Not on disk: Railway's filesystem is wiped on every deploy, so a diagram
    saved to media/ is gone by the next build and we pay to draw it again.
    Not on S3 either - these are a few hundred KB each, there will never be
    many of them (the key is a hash of the prompt, so the same picture is
    drawn once and reused forever), and a bucket is one more thing to
    configure wrongly.

    Served by questions.diagram_views.diagram_file, which is deliberately
    public: the key is unguessable and the picture holds nothing personal,
    and an <img> tag cannot send an Authorization header.
    """
    key = models.CharField(max_length=64, unique=True, db_index=True,
                           help_text="sha256 of the prompt - same prompt, same diagram")
    data = models.BinaryField(help_text="The PNG itself")
    content_type = models.CharField(max_length=40, default="image/png")
    byte_size = models.PositiveIntegerField(default=0)

    prompt = models.TextField(blank=True, default="")
    alt = models.TextField(blank=True, default="",
                           help_text="What the picture shows, in words")
    labels = models.JSONField(default=list, blank=True)

    model_used = models.CharField(max_length=60, blank=True, default="")
    cost_usd = models.DecimalField(max_digits=8, decimal_places=4, default=0)
    times_used = models.PositiveIntegerField(default=1)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "diagrams"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.alt[:60] or self.key}"

    @property
    def url(self) -> str:
        return f"/api/diagrams/{self.key}.png"


# ─────────────────────────────────────────────
#  CLASSROOMS (Kahoot-style)
# ─────────────────────────────────────────────

class LiveSession(models.Model):
    """
    Renamed from Classroom to avoid conflict with users.Classroom
    Represents a live quiz session for real-time gameplay
    """
    STATUS_CHOICES = [("waiting","Waiting"),("live","Live"),("ended","Ended")]

    teacher       = models.ForeignKey(User, on_delete=models.CASCADE, related_name="live_sessions")
    name          = models.CharField(max_length=200)
    subject       = models.CharField(max_length=80)
    grade         = models.CharField(max_length=20)
    join_code     = models.CharField(max_length=10, unique=True)
    time_per_question = models.PositiveSmallIntegerField(default=30)   # seconds
    status        = models.CharField(max_length=10, choices=STATUS_CHOICES, default="waiting")
    current_question_index = models.IntegerField(default=0)
    created_at    = models.DateTimeField(auto_now_add=True)
    started_at    = models.DateTimeField(null=True, blank=True)
    ended_at      = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        db_table = "live_sessions"

    def __str__(self):
        return f"{self.name} [{self.join_code}]"


class LiveQuestion(models.Model):
    TYPE_CHOICES = [("mcq","MCQ"),("truefalse","True/False"),("open","Open-Ended")]

    classroom   = models.ForeignKey(LiveSession, on_delete=models.CASCADE, related_name="questions")
    order       = models.PositiveSmallIntegerField(default=0)
    text        = models.TextField()
    question_type = models.CharField(max_length=12, choices=TYPE_CHOICES, default="mcq")
    options     = models.JSONField(default=list, blank=True)   # ["A","B","C","D"]
    correct_index = models.IntegerField(null=True, blank=True) # index into options, or None for open
    points      = models.PositiveSmallIntegerField(default=10)

    class Meta:
        ordering = ["order"]

    def __str__(self):
        return f"Q{self.order}: {self.text[:60]}"


# ─────────────────────────────────────────────
#  STUDENT SESSIONS (no account required)
# ─────────────────────────────────────────────

class StudentSession(models.Model):
    classroom   = models.ForeignKey(LiveSession, on_delete=models.CASCADE, related_name="sessions")
    student_name = models.CharField(max_length=100)
    joined_at   = models.DateTimeField(auto_now_add=True)
    total_score = models.IntegerField(default=0)
    is_active   = models.BooleanField(default=True)
    ai_report   = models.JSONField(null=True, blank=True)

    class Meta:
        unique_together = [("classroom","student_name")]

    def __str__(self):
        return f"{self.student_name} @ {self.classroom.join_code}"


class StudentAnswer(models.Model):
    session     = models.ForeignKey(StudentSession, on_delete=models.CASCADE, related_name="answers")
    question    = models.ForeignKey(LiveQuestion, on_delete=models.CASCADE)
    answer_text = models.TextField()                    # raw student answer
    selected_index = models.IntegerField(null=True, blank=True)  # for MCQ/TF
    is_correct  = models.BooleanField(null=True, blank=True)
    points_awarded = models.IntegerField(default=0)
    ai_feedback = models.TextField(blank=True)          # AI-generated feedback
    marked_at   = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.session.student_name} - Q{self.question.order}"

class GuestUsage(models.Model):
    fingerprint = models.CharField(max_length=64, unique=True)
    session_id = models.CharField(max_length=64, unique=True, null=True, blank=True)
    quizzes_taken = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    GUEST_LIMIT = 2

    def remaining(self):
        return max(0, self.GUEST_LIMIT - self.quizzes_taken)

    def __str__(self):
        return f"{self.fingerprint or self.session_id} - {self.quizzes_taken}"


class MotivationalContent(models.Model):
    CONTENT_TYPES = [
        ('quote', 'Quote'),
        ('story', 'Story'),
        ('tip', 'Tip'),
    ]
    CATEGORIES = [
        ('general', 'General'),
        ('exam', 'Exam Motivation'),
        ('study', 'Study Tips'),
        ('life', 'Life Skills'),
        ('success', 'Success Stories'),
    ]

    content_type = models.CharField(max_length=10, choices=CONTENT_TYPES, default='quote')
    category = models.CharField(max_length=20, choices=CATEGORIES, default='general')
    title = models.CharField(max_length=200, blank=True, help_text="Card title, e.g. 'Anger Management'")
    preview = models.CharField(max_length=300, blank=True, help_text="Short teaser shown on the card")
    text = models.TextField(help_text="The full content shown when user clicks the card")
    author = models.CharField(max_length=150, blank=True, help_text="Who said/wrote it (optional)")
    is_active = models.BooleanField(default=True)
    grade_min = models.IntegerField(default=4, help_text="Minimum grade to show this to")
    grade_max = models.IntegerField(default=12, help_text="Maximum grade to show this to")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'motivational_content'
        ordering = ['-created_at']
        verbose_name = 'Motivational Content'
        verbose_name_plural = 'Motivational Content'

    def __str__(self):
        preview = self.text[:60] + '...' if len(self.text) > 60 else self.text
        return f"[{self.get_content_type_display()}] {preview}"

# ─────────────────────────────────────────────────────────────
#  LIVE LESSONS - 1:1 Zoom tuition. Admin publishes fixed slots;
#  student requests → admin approves → student pays (manual M-Pesa,
#  same trusted pattern as PaymentRequest) → admin verifies & sets the
#  Zoom link → confirmed. Kept fully separate from the subscription
#  machinery so it can't affect that money path.
# ─────────────────────────────────────────────────────────────

# Fixed daily group-session windows (Kenya time). Each is a group Zoom class of
# a set length; any number of students can join. Change here to change the menu.
LIVE_WINDOWS = [
    {"key": "w0800", "label": "8:00 - 10:00 AM", "hour": 8},
    {"key": "w1030", "label": "10:30 - 12:30 PM", "hour": 10},
    {"key": "w1400", "label": "2:00 - 4:00 PM", "hour": 14},
    {"key": "w1630", "label": "4:30 - 6:30 PM", "hour": 16},
    {"key": "w1900", "label": "7:00 - 9:00 PM", "hour": 19},
]
LIVE_WINDOW_CHOICES = [(w["key"], w["label"]) for w in LIVE_WINDOWS]
LIVE_WINDOW_LABEL = {w["key"]: w["label"] for w in LIVE_WINDOWS}
LIVE_WINDOW_HOUR = {w["key"]: w["hour"] for w in LIVE_WINDOWS}
LIVE_SESSION_PRICE = 1500  # default flat price per group session (admin can override per rule)


class LiveAvailability(models.Model):
    """A date range + which of the fixed windows are open in it, plus the price.
    You set a few of these (e.g. August: all windows; term: evenings only)."""
    date_start = models.DateField(help_text="First date this applies (inclusive)")
    date_end = models.DateField(help_text="Last date this applies (inclusive)")
    label = models.CharField(max_length=80, blank=True, help_text="e.g. August holiday")
    price_kes = models.IntegerField(default=LIVE_SESSION_PRICE,
                                    help_text="Flat price per group session in this range")
    is_active = models.BooleanField(default=True)

    open_w0800 = models.BooleanField("8:00-10:00 AM", default=True)
    open_w1030 = models.BooleanField("10:30-12:30 PM", default=True)
    open_w1400 = models.BooleanField("2:00-4:00 PM", default=True)
    open_w1630 = models.BooleanField("4:30-6:30 PM", default=True)
    open_w1900 = models.BooleanField("7:00-9:00 PM", default=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "live_availability"
        ordering = ["date_start"]
        verbose_name_plural = "Live availability"

    def __str__(self):
        return f"{self.date_start} → {self.date_end} ({self.label or 'availability'})"

    def open_window_keys(self):
        return [w["key"] for w in LIVE_WINDOWS if getattr(self, f"open_{w['key']}", False)]


def live_availability_for(d):
    """The active rule covering date d, or None."""
    return (
        LiveAvailability.objects
        .filter(is_active=True, date_start__lte=d, date_end__gte=d)
        .order_by("date_start")
        .first()
    )


class LiveBooking(models.Model):
    """A student's request for a fixed group session, through payment to a
    confirmed lesson with a Zoom link. Many students may book the same session."""
    STATUS_CHOICES = [
        ("requested", "Requested"),
        ("approved", "Approved - awaiting payment"),
        ("payment_submitted", "Payment submitted - verifying"),
        ("confirmed", "Confirmed"),
        ("rejected", "Rejected"),
        ("cancelled", "Cancelled"),
        ("completed", "Completed"),
    ]

    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name="live_bookings")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="requested")

    # The chosen session (edit these to reschedule).
    session_date = models.DateField()
    window_key = models.CharField(max_length=10, choices=LIVE_WINDOW_CHOICES)

    # What the student wants - helps you brief the right teacher.
    learning_area = models.CharField(max_length=120, blank=True, help_text="Subject, or 'General'")
    strand = models.CharField(max_length=200, blank=True, help_text="Strand/topic, or 'General'")
    note = models.TextField(blank=True, help_text="What the student wants help with")

    phone = models.CharField(max_length=15, help_text="Contact / M-Pesa phone")
    amount_kes = models.IntegerField(help_text="Price snapshot at booking time")

    # Payment (IntaSend STK push - mirrors PaymentRequest, but self-contained).
    checkout_request_id = models.CharField(max_length=100, blank=True, default="")
    mpesa_code = models.CharField(max_length=20, blank=True, default="")

    # Set by admin (share the SAME Zoom link with everyone in a session).
    zoom_link = models.URLField(blank=True)
    admin_notes = models.TextField(blank=True)
    rejection_reason = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "live_bookings"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.student.username} → {self.session_date} {self.window_label} [{self.status}]"

    @property
    def window_label(self):
        return LIVE_WINDOW_LABEL.get(self.window_key, self.window_key)


class QuizDraft(models.Model):
    """A learner's unfinished quiz - answers, checked feedback, position - so
    they can continue on any device. Deleted when the quiz is submitted."""
    user = models.ForeignKey(get_user_model(), on_delete=models.CASCADE, related_name='quiz_drafts')
    quiz = models.ForeignKey('Quiz', on_delete=models.CASCADE, related_name='drafts')
    data = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'quiz'], name='one_draft_per_user_quiz')]

    def __str__(self):
        return f"Draft {self.user_id} / quiz {self.quiz_id}"


class BankQuestion(models.Model):
    """One reviewed assessment question, stored exactly as it prints, filed
    under its KICD sub-strand and reused by every later paper (questions/bank.py)."""
    OK, FLAGGED, RETIRED = "ok", "flagged", "retired"
    STATUS_CHOICES = [(OK, "OK"), (FLAGGED, "Flagged"), (RETIRED, "Retired")]

    substrand = models.ForeignKey('Substrand', on_delete=models.CASCADE, related_name='bank_questions')
    qtype = models.CharField(max_length=20, default='structured')
    marks = models.PositiveSmallIntegerField(default=1)
    has_figure = models.BooleanField(default=False)
    data = models.JSONField(help_text="The question exactly as a paper prints it")
    fingerprint = models.CharField(max_length=64, unique=True)
    source = models.CharField(max_length=20, default='generated', help_text="generated | teacher")
    # A question written by hand in the question editor, mirrored here so
    # teachers' papers use it. Kept in step with it on every paper build.
    source_question = models.OneToOneField('Question', on_delete=models.SET_NULL, null=True,
                                           blank=True, related_name='bank_copy')
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=OK, db_index=True)
    times_used = models.PositiveIntegerField(default=0)
    model_used = models.CharField(max_length=60, blank=True, default='')
    created_by = models.ForeignKey(get_user_model(), on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['substrand', 'status', 'qtype'])]

    def __str__(self):
        return f"[{self.qtype}] {str(self.data.get('question_text', ''))[:60]}"


class BankUse(models.Model):
    """A teacher has had this bank question - they will not get it again."""
    teacher = models.ForeignKey(get_user_model(), on_delete=models.CASCADE, related_name='bank_uses')
    question = models.ForeignKey(BankQuestion, on_delete=models.CASCADE, related_name='uses')
    used_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['teacher', 'question'], name='one_use_per_teacher_question')]


def _paper_storage():
    # The raw/document storage library Resources use (Cloudinary raw in production).
    from library.models import document_storage
    return document_storage()


class PaperExemplar(models.Model):
    """How one real Kenyan paper is SET - its sections, item types, diagrams and
    marking-scheme conventions - read off a sample paper by rules only, no AI
    (questions/paper_style.py), from `manage.py ingest_sample_papers` or the
    admin upload page, and shown to the paper generator as guidance. A KNEC
    paper keeps only abstracted structure, never its text."""
    KNEC, OWN = "knec", "own"
    SOURCE_CHOICES = [(KNEC, "KNEC"), (OWN, "Own / partner school")]
    QUEUED, READING, LEARNED, NEEDS_TEXT, FAILED = "queued", "reading", "learned", "needs_text", "failed"
    STATUS_CHOICES = [(QUEUED, "Queued"), (READING, "Reading"), (LEARNED, "Learned"),
                      (NEEDS_TEXT, "Needs typed copy"), (FAILED, "Failed")]

    # What the upload is. Papers teach the generator how papers are SET and
    # feed the knowledge bank with questions and marking points; notes feed it
    # with teaching content only (questions/knowledge.py).
    PAPER, NOTES, PLANS = "paper", "notes", "plans"
    DOC_KIND_CHOICES = [(PAPER, "Paper"), (NOTES, "Notes"), (PLANS, "Lesson plans")]
    doc_kind = models.CharField(max_length=8, choices=DOC_KIND_CHOICES, default=PAPER, db_index=True)
    doc_kind_auto = models.BooleanField(default=True, help_text="Detect paper / notes from the text")

    grade = models.IntegerField(null=True, blank=True, db_index=True)
    subject = models.ForeignKey(Subject, on_delete=models.SET_NULL, null=True, blank=True,
                                related_name='paper_exemplars')
    subject_name = models.CharField(max_length=120, blank=True, default='',
                                    help_text="Learning area as the folder or upload names it")
    source_kind = models.CharField(max_length=8, choices=SOURCE_CHOICES, default=OWN)
    kind_override = models.BooleanField(default=False, help_text="An admin chose KNEC/own; do not auto-detect")
    file_hash = models.CharField(max_length=64, unique=True)
    title = models.CharField(max_length=255, blank=True, default='')
    profile = models.JSONField(default=dict, blank=True)
    sample_items = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=LEARNED, db_index=True)
    error = models.CharField(max_length=500, blank=True, default='')
    file = models.FileField(upload_to='sample_papers/', storage=_paper_storage, null=True, blank=True,
                            max_length=255)
    original_name = models.CharField(max_length=255, blank=True, default='')
    origin = models.CharField(max_length=10, default='folder', help_text="folder | upload")
    retired = models.BooleanField(default=False, db_index=True)
    uploaded_by = models.ForeignKey(get_user_model(), on_delete=models.SET_NULL, null=True, blank=True,
                                    related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['grade', 'subject_name']

    def __str__(self):
        return f"[{self.source_kind}] G{self.grade} {self.subject_name}: {self.title[:60]}"


class PaperCandidate(models.Model):
    """A question split out of an OWN (school/partner) sample paper, waiting
    for an admin. Never published on its own: approving it creates a normal
    Question under the chosen sub-strand."""
    PENDING, APPROVED, REJECTED = "pending", "approved", "rejected"
    STATUS_CHOICES = [(PENDING, "Pending"), (APPROVED, "Approved"), (REJECTED, "Rejected")]

    exemplar = models.ForeignKey(PaperExemplar, on_delete=models.CASCADE, related_name='candidates')
    number = models.PositiveIntegerField(default=0)
    qtype = models.CharField(max_length=20, default='structured')
    question_text = models.TextField()
    marks = models.PositiveSmallIntegerField(default=1)
    data = models.JSONField(default=dict, blank=True,
                            help_text="options, correct_answer, parts, scheme text, item types")
    substrand = models.ForeignKey('Substrand', on_delete=models.SET_NULL, null=True, blank=True,
                                  related_name='+')
    match_score = models.FloatField(default=0)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=PENDING, db_index=True)
    question = models.ForeignKey('Question', on_delete=models.SET_NULL, null=True, blank=True,
                                 related_name='+')
    reviewed_by = models.ForeignKey(get_user_model(), on_delete=models.SET_NULL, null=True, blank=True,
                                    related_name='+')
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['exemplar', 'number']

    def __str__(self):
        return f"Q{self.number} of exemplar {self.exemplar_id} [{self.status}]"


# ── Knowledge bank (questions/knowledge.py) ──────────────────────────────────

class KnowledgeChunk(models.Model):
    """One searchable passage of what the admin uploaded on the Sample papers
    page: a stretch of notes, or one past-paper question with its marking
    points. Every AI feature reads these through knowledge.context_for(),
    next to the KICD design and the question bank. Students never see a chunk
    itself - only what the AI teaches from it."""
    NOTE, QUESTION, PLAN = "note", "question", "plan"
    KIND_CHOICES = [(NOTE, "Notes"), (QUESTION, "Past-paper question"), (PLAN, "Lesson plan / scheme")]
    OFFICIAL, DRAFT, CHECKED, NONE = "official", "draft", "checked", "none"
    SCHEME_CHOICES = [(OFFICIAL, "Official (came with the paper)"), (DRAFT, "Draft (AI-written)"),
                      (CHECKED, "Teacher-checked"), (NONE, "No marking scheme")]

    exemplar = models.ForeignKey(PaperExemplar, on_delete=models.CASCADE, related_name='chunks')
    kind = models.CharField(max_length=10, choices=KIND_CHOICES, db_index=True)
    grade = models.IntegerField(null=True, blank=True, db_index=True)
    subject = models.ForeignKey(Subject, on_delete=models.CASCADE, related_name='knowledge_chunks')
    substrand = models.ForeignKey('Substrand', on_delete=models.SET_NULL, null=True, blank=True,
                                  related_name='knowledge_chunks')
    match_score = models.FloatField(default=0)
    number = models.PositiveIntegerField(default=0, help_text="Question number on the paper")
    heading = models.CharField(max_length=200, blank=True, default='')
    text = models.TextField()
    answer = models.TextField(blank=True, default='', help_text="Marking points for a question")
    scheme_status = models.CharField(max_length=10, choices=SCHEME_CHOICES, default=NONE)
    marks = models.PositiveSmallIntegerField(null=True, blank=True)
    needs_figure = models.BooleanField(default=False)
    needs_check = models.BooleanField(default=False, help_text="Text looks garbled (OCR / maths)")
    tokens = models.TextField(blank=True, default='', help_text="Search terms, space separated")
    fingerprint = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'knowledge_chunks'
        ordering = ['exemplar', 'id']
        indexes = [models.Index(fields=['subject', 'grade', 'kind'], name='kchunk_subj_grade_idx'),
                   models.Index(fields=['substrand', 'kind'], name='kchunk_sub_idx')]
        constraints = [models.UniqueConstraint(fields=['subject', 'grade', 'kind', 'fingerprint'],
                                               name='kchunk_unique_text')]

    def __str__(self):
        return f"[{self.kind}] G{self.grade} {self.text[:60]}"


def _figure_storage():
    from library.models import document_storage
    return document_storage()


class KnowledgeFigure(models.Model):
    """A diagram pulled straight out of an uploaded file (no AI): the picture
    is kept so an admin can attach it to a question when approving it."""
    exemplar = models.ForeignKey(PaperExemplar, on_delete=models.CASCADE, related_name='figures')
    page = models.PositiveIntegerField(default=0)
    image = models.FileField(upload_to='knowledge_figures/', storage=_figure_storage, max_length=255)
    width = models.PositiveIntegerField(default=0)
    height = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'knowledge_figures'
        ordering = ['exemplar', 'page', 'id']


class QuestionHint(models.Model):
    """The one hint for a question. Written once (AI, grounded in the
    knowledge bank), checked never to give the answer away, then served to
    every student for free."""
    question = models.OneToOneField(Question, on_delete=models.CASCADE, related_name='hint')
    text = models.TextField()
    content_version = models.CharField(max_length=64, blank=True, default='',
                                       help_text="The question's content when the hint was written")
    sources = models.JSONField(default=list, blank=True, help_text="Knowledge chunk ids it was built from")
    model_used = models.CharField(max_length=60, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'question_hints'


class HintUse(models.Model):
    """A student opened the hint on a question. Marks never change; XP does."""
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='hint_uses')
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name='hint_uses')
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'hint_uses'
        indexes = [models.Index(fields=['user', 'question', 'created_at'], name='hintuse_user_q_idx')]


class QuestionStats(models.Model):
    """How students actually answer a question - counts only, no names.
    Feeds hints, feedback and difficulty."""
    question = models.OneToOneField(Question, on_delete=models.CASCADE, related_name='stats')
    attempts = models.PositiveIntegerField(default=0)
    correct = models.PositiveIntegerField(default=0)
    wrong_answers = models.JSONField(default=dict, blank=True,
                                     help_text="Common wrong answers -> count (top few kept)")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'question_stats'

    @property
    def percent_correct(self):
        return round(100 * self.correct / self.attempts) if self.attempts else None


class ReferralConfig(models.Model):
    """One row: the admin's switch and numbers for Refer a friend."""
    enabled = models.BooleanField(default=True)
    percent = models.PositiveIntegerField(default=20)
    monthly_limit = models.PositiveIntegerField(default=5, help_text="Rewards one person can earn in a month")

    class Meta:
        db_table = 'referral_config'


class ReferralCode(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='referral_code')
    code = models.CharField(max_length=12, unique=True)

    class Meta:
        db_table = 'referral_codes'


class Referral(models.Model):
    JOINED, PAID, CANCELLED = 'joined', 'paid', 'cancelled'
    referrer = models.ForeignKey(User, on_delete=models.CASCADE, related_name='referrals_made')
    friend = models.OneToOneField(User, on_delete=models.CASCADE, related_name='referred_by')
    status = models.CharField(max_length=10, default=JOINED,
                              choices=[(JOINED, 'Joined'), (PAID, 'Paid'), (CANCELLED, 'Cancelled')])
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    friend_payment = models.ForeignKey(PaymentRequest, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    rewarded = models.BooleanField(default=False)
    reward_payment = models.ForeignKey(PaymentRequest, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    note = models.CharField(max_length=120, blank=True, default='')

    class Meta:
        db_table = 'referrals'
        ordering = ['-created_at']
