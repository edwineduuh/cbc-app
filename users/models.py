from django.conf import settings
from django.db import models
from django.contrib.auth.models import AbstractUser
from django.utils.translation import gettext_lazy as _
from django.core.validators import MinValueValidator, MaxValueValidator
from django.utils import timezone
from datetime import timedelta
import random
import string


class User(AbstractUser):
    """
    Custom user model for CBC Edu Platform.
    """
    
    # Role choices
    ROLE_STUDENT = 'student'
    ROLE_TEACHER = 'teacher'
    ROLE_ADMIN = 'admin'
    ROLE_SUPERADMIN = 'superadmin'
    ROLE_SCHOOL_ADMIN = 'school_admin'

    ROLE_CHOICES = [
        (ROLE_STUDENT, _('Student')),
        (ROLE_TEACHER, _('Teacher')),
        (ROLE_ADMIN, _('Admin')),
        (ROLE_SUPERADMIN, _('Super Admin')),
        (ROLE_SCHOOL_ADMIN, _('School Admin')),
    ]

    # Core fields
    email = models.EmailField(
        _('email address'),
        unique=True,
        blank=True,
        null=True,
        default=None,
        error_messages={'unique': _("A user with that email already exists.")},
    )

    role = models.CharField(
        _('role'),
        max_length=20,
        choices=ROLE_CHOICES,
        default=ROLE_STUDENT,
        help_text=_("User's primary role in the platform."),
    )

    grade = models.PositiveIntegerField(
        _('grade'),
        null=True,
        blank=True,
        help_text=_("Student's current grade level (only for students)."),
    )

    # FREE TRIAL FIELDS (kept for migration compatibility - not used for access control)
    trial_start = models.DateTimeField(null=True, blank=True)
    trial_end = models.DateTimeField(null=True, blank=True)
    has_used_trial = models.BooleanField(default=False)

    school_name = models.CharField(max_length=150, blank=True, default='',
        help_text="School the student attends (optional, self-reported)")

    # Parent/Guardian info (for comms, receipts, progress reports)
    parent_name = models.CharField(max_length=150, blank=True, default='')
    parent_phone = models.CharField(max_length=15, blank=True, default='',
        help_text='Parent phone in 2547XXXXXXXX format')
    parent_email = models.EmailField(blank=True, default='',
        help_text='Parent email for receipts & progress reports')
    # The learner types the address, so its owner must say yes before any
    # results go there (users/parent_reports.py).
    parent_email_asked = models.BooleanField(default=False)
    parent_email_confirmed = models.BooleanField(default=False)
    parent_reports_stopped = models.BooleanField(default=False,
        help_text='The parent asked to stop the automatic messages')

    # FREE TIER - one free quiz per day, every day
    # Date-based rather than a counter: claiming the same day twice is a no-op,
    # so a retried submission can never cost a learner a quiz.
    last_free_quiz_date = models.DateField(
        null=True, blank=True,
        help_text='Date of the most recent free (unsubscribed) quiz'
    )
    # Retained for analytics and history. No longer gates access - the daily
    # allowance above does. Not decremented.
    quiz_credits = models.IntegerField(
        default=3,
        help_text='Legacy free-quiz counter (historical; access is now daily)'
    )
    free_quizzes_used = models.IntegerField(
        default=0,
        help_text='Lifetime count of free quizzes taken'
    )
    # Free taste of the AI tools: strand keys (e.g. "topic:5") previewed in the
    # Tutor / Flash Cards before subscribing. Re-opening a previewed strand is free.
    ai_previews_used = models.JSONField(
        default=list, blank=True,
        help_text='Strands previewed free in the AI Tutor / Flash Cards'
    )
    total_quizzes_taken = models.IntegerField(
        default=0,
        help_text='Total quizzes taken (analytics)'
    )

    # Email verification
    email_verified = models.BooleanField(default=False)

    # ACCOUNT STATUS - what the account may do, separate from its role.
    #   active     full access for the role
    #   pending    a new student awaiting email verification, or a new
    #              facilitator awaiting administrator approval
    #   suspended  blocked by an administrator (can be reinstated)
    #   rejected   facilitator application turned down
    # Every account that existed before this field is "active", so nobody
    # is locked out by the migration.
    STATUS_ACTIVE = 'active'
    STATUS_PENDING = 'pending'
    STATUS_SUSPENDED = 'suspended'
    STATUS_REJECTED = 'rejected'
    STATUS_DELETED = 'deleted'      # owner deleted the account; see users/deletion.py
    STATUS_CHOICES = [
        (STATUS_ACTIVE, _('Active')),
        (STATUS_PENDING, _('Pending')),
        (STATUS_SUSPENDED, _('Suspended')),
        (STATUS_REJECTED, _('Rejected')),
        (STATUS_DELETED, _('Deleted')),
    ]
    status = models.CharField(
        max_length=12, choices=STATUS_CHOICES, default=STATUS_ACTIVE,
        db_index=True,
        help_text=_("Account status, set by verification or by an administrator."),
    )

    # STREAK TRACKING
    current_streak = models.IntegerField(default=0, help_text='Current daily streak')
    longest_streak = models.IntegerField(default=0, help_text='All-time longest streak')
    last_activity_date = models.DateField(null=True, blank=True, help_text='Last quiz activity date')

    # Authentication settings
    USERNAME_FIELD = 'username'
    REQUIRED_FIELDS = ['email']

    class Meta:
        db_table = 'users'
        verbose_name = _('user')
        verbose_name_plural = _('users')
        ordering = ['username']

    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"

    # Helper properties
    @property
    def is_admin(self):
        return self.role in [self.ROLE_ADMIN, self.ROLE_SUPERADMIN, self.ROLE_SCHOOL_ADMIN]

    @property
    def is_super_admin(self):
        return self.role == self.ROLE_SUPERADMIN or self.is_superuser

    @property
    def is_teacher_or_above(self):
        return self.role in [self.ROLE_TEACHER, self.ROLE_SCHOOL_ADMIN] or self.is_admin

    @property
    def is_account_active(self):
        return self.status == self.STATUS_ACTIVE

    def set_status(self, new_status, *, by=None, reason=''):
        """Change status and write the audit row. Returns True if it changed."""
        old = self.status
        if old == new_status:
            return False
        self.status = new_status
        self.save(update_fields=['status'])
        RoleChange.objects.create(
            user=self, changed_by=by, field=RoleChange.FIELD_STATUS,
            old_value=old, new_value=new_status, reason=reason or '',
        )
        return True

    @property
    def free_quiz_available_today(self):
        """True if today's free quiz has not been used yet."""
        return self.last_free_quiz_date != timezone.now().date()

    @property
    def has_active_trial(self):
        """Kept for the admin list; now means 'today's free quiz is unused'."""
        return self.free_quiz_available_today

    @property
    def trial_quizzes_used(self):
        """Quizzes handed in since the trial started (the trial is usage-based)."""
        if not self.trial_start:
            return 0
        if not hasattr(self, "_trial_used"):
            from questions.models import Attempt
            self._trial_used = Attempt.objects.filter(
                student_id=self.pk, started_at__gte=self.trial_start,
                status__in=("completed", "grading")).count()
        return self._trial_used

    @property
    def in_trial(self):
        """Full access for the first TRIAL_QUIZZES quizzes, within TRIAL_DAYS days of signup."""
        from users.signals import TRIAL_QUIZZES
        return bool(self.trial_end and self.trial_end > timezone.now()
                    and self.trial_quizzes_used < TRIAL_QUIZZES)

    @property
    def has_access(self):
        """Can this user start a quiz - today's free one, or a subscription."""
        if self.in_trial:
            return True
        try:
            if self.subscription.is_valid:
                return True
        except Exception:
            pass
        return self.free_quiz_available_today

    def claim_free_quiz_today(self):
        """Consume today's free quiz. Returns True if it was still available.

        Idempotent by design: the WHERE clause only matches when today has not
        been claimed, so a duplicate or retried call cannot cost a second quiz
        the way decrementing a counter twice would.
        """
        from django.db.models import F

        today = timezone.now().date()
        rows_updated = User.objects.filter(pk=self.pk).exclude(
            last_free_quiz_date=today
        ).update(
            last_free_quiz_date=today,
            free_quizzes_used=F('free_quizzes_used') + 1,
            total_quizzes_taken=F('total_quizzes_taken') + 1,
        )

        if rows_updated > 0:
            self.refresh_from_db(
                fields=['last_free_quiz_date', 'free_quizzes_used', 'total_quizzes_taken'])
            return True
        return False

    def update_streak(self):
        """Update daily streak. Call after quiz completion."""
        today = timezone.now().date()
        if self.last_activity_date == today:
            return  # Already counted today

        if self.last_activity_date == today - timedelta(days=1):
            self.current_streak += 1
        elif self.last_activity_date != today:
            self.current_streak = 1

        self.last_activity_date = today
        if self.current_streak > self.longest_streak:
            self.longest_streak = self.current_streak
        self.save(update_fields=['current_streak', 'longest_streak', 'last_activity_date'])

    def save(self, *args, **kwargs):
        """Auto-set role and staff status for superusers"""
        if self.is_superuser:
            self.role = self.ROLE_SUPERADMIN
            self.is_staff = True
        # Normalize blank email to None so unique constraint allows multiple blanks
        if not self.email:
            self.email = None
        
        super().save(*args, **kwargs)


class Classroom(models.Model):
    """A class/stream taught by a teacher"""
    name = models.CharField(max_length=50)
    grade = models.IntegerField(validators=[MinValueValidator(4), MaxValueValidator(12)])
    subject = models.ForeignKey('questions.Subject', on_delete=models.CASCADE, related_name='classrooms', null=True, blank=True)
    teacher = models.ForeignKey(User, on_delete=models.CASCADE, related_name='classrooms_teaching')
    students = models.ManyToManyField(User, related_name='classrooms_enrolled', blank=True)
    
    join_code = models.CharField(max_length=12, unique=True, blank=True, editable=False)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'classrooms'
        ordering = ['-created_at']
        unique_together = ['teacher', 'name', 'subject', 'grade']
    
    def generate_unique_code(self):
        """Generate a random, unique join code"""
        while True:
            subject_code = self.subject.name[:4].upper() if self.subject else "GEN"
            grade_code = str(self.grade)
            name_code = self.name[:3].upper()
            random_code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))
            
            code = f"{subject_code}-{grade_code}-{name_code}-{random_code}"
            
            if not Classroom.objects.filter(join_code=code).exists():
                return code
    
    def save(self, *args, **kwargs):
        if not self.join_code:
            self.join_code = self.generate_unique_code()
        super().save(*args, **kwargs)
    
    def __str__(self):
        subj_name = self.subject.name if self.subject else "General"
        return f"{subj_name} - Grade {self.grade}{self.name} ({self.teacher.username})"
    
    @property
    def student_count(self):
        return self.students.count()


class ClassroomInvitation(models.Model):
    """Track when students join classrooms"""
    classroom = models.ForeignKey(Classroom, on_delete=models.CASCADE, related_name='invitations')
    student = models.ForeignKey(User, on_delete=models.CASCADE, related_name='classroom_invitations')
    joined_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        db_table = 'classroom_invitations'
        unique_together = ['classroom', 'student']
    
    def __str__(self):
        return f"{self.student.username} joined {self.classroom}"

class RoleChange(models.Model):
    """Audit trail: every change to an account's role or status.

    Written by User.set_status and by administrator actions, so "who
    approved this facilitator, and when" always has an answer. changed_by
    is null for system changes (e.g. email verification activating a
    student).
    """
    FIELD_ROLE = 'role'
    FIELD_STATUS = 'status'
    FIELD_CHOICES = [(FIELD_ROLE, 'Role'), (FIELD_STATUS, 'Status')]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='role_changes')
    changed_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True,
        related_name='role_changes_made')
    field = models.CharField(max_length=10, choices=FIELD_CHOICES)
    old_value = models.CharField(max_length=20, blank=True, default='')
    new_value = models.CharField(max_length=20)
    reason = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = 'role_changes'
        ordering = ['-created_at']

    def __str__(self):
        who = self.changed_by.username if self.changed_by else 'system'
        return f"{self.user.username}: {self.field} {self.old_value} -> {self.new_value} by {who}"


class DailyActivity(models.Model):
    """One row per user per day they were active (any authenticated request).
    Powers the admin "who used StadiSpace on day X" report. Recorded going
    forward only - see users/auth.py."""
    user = models.ForeignKey(
        'users.User', on_delete=models.CASCADE, related_name='daily_activity')
    date = models.DateField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'daily_activity'
        unique_together = ('user', 'date')
        ordering = ['-date']
        verbose_name_plural = 'Daily activity'

    def __str__(self):
        return f"{self.user.username} active {self.date}"


class EmailBroadcast(models.Model):
    """One email an administrator sent from the admin panel, kept as history."""
    subject = models.CharField(max_length=200)
    body = models.TextField()
    audience = models.JSONField(default=dict, help_text="Who it went to, as chosen on the page")
    audience_label = models.CharField(max_length=200, blank=True)
    sent_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True,
                                related_name="email_broadcasts")
    recipients = models.PositiveIntegerField(default=0)
    sent = models.PositiveIntegerField(default=0)
    failed = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=10, default="sending")       # sending | done
    created_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]


class ParentReportSettings(models.Model):
    """The switches for automatic parent messages. One row; all off at first."""
    weekly_email = models.BooleanField(default=False)
    trial_sms = models.BooleanField(default=False)
    trial_sms_since = models.DateTimeField(null=True, blank=True)

    @classmethod
    def load(cls):
        return cls.objects.get_or_create(pk=1)[0]


class ParentReport(models.Model):
    """One automatic message to a parent. The unique row is also the claim
    that stops two server processes sending the same one."""
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="parent_reports")
    kind = models.CharField(max_length=10)                          # ask | weekly | trial
    period = models.DateField(help_text="The day it belongs to: the Sunday, or the day the trial started")
    status = models.CharField(max_length=10, default="sending")     # sending | sent | failed
    quizzes = models.PositiveIntegerField(default=0)
    was_subscribed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["student", "kind", "period"], name="one_parent_report")]
