"""StadiSpace Code: learn to code in three tracks.

  quest  - Code Quest: blocks that steer a robot through mazes (Grades 4-6)
  python - real Python, run in the browser (Grades 7-9)
  build  - projects: web pages and Python apps, ending in a certificate (Grades 10-12)

A lesson's `payload` holds everything its player needs (see coding/content.py
for the shapes). Progress is one row per player per lesson.
"""
import secrets

from django.conf import settings
from django.db import models


class CodingTrack(models.Model):
    key = models.SlugField(max_length=20, unique=True)
    title = models.CharField(max_length=60)
    tagline = models.CharField(max_length=140, blank=True)
    description = models.TextField(blank=True)
    emoji = models.CharField(max_length=8, blank=True)
    color = models.CharField(max_length=9, default="#7C3AED")
    grade_min = models.PositiveSmallIntegerField(default=4)
    grade_max = models.PositiveSmallIntegerField(default=12)
    free_lessons = models.PositiveSmallIntegerField(default=5)      # lessons 1..N need no subscription
    order = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "coding_tracks"
        ordering = ["order", "id"]

    def __str__(self):
        return self.title


class CodingLesson(models.Model):
    MAZE, PYTHON, WEB, QUIZ, PARSONS, PROJECT = "maze", "python", "web", "quiz", "parsons", "project"
    KINDS = [(MAZE, "Maze (blocks)"), (PYTHON, "Python"), (WEB, "Web page"), (QUIZ, "Quiz / predict the output"),
             (PARSONS, "Put the code in order"), (PROJECT, "Capstone project")]
    SERVER_CHECKED = (MAZE, QUIZ, PARSONS)                           # graded here, not in the browser

    track = models.ForeignKey(CodingTrack, on_delete=models.CASCADE, related_name="lessons")
    order = models.PositiveSmallIntegerField(default=0)
    title = models.CharField(max_length=80)
    kind = models.CharField(max_length=8, choices=KINDS)
    unit = models.CharField(max_length=60, blank=True)             # e.g. "Loops"
    payload = models.JSONField(default=dict)
    xp = models.PositiveSmallIntegerField(default=20)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "coding_lessons"
        ordering = ["track__order", "order", "id"]
        indexes = [models.Index(fields=["track", "order"], name="coding_lesson_order")]

    def __str__(self):
        return f"{self.track.key} {self.order}: {self.title}"


class CodingProgress(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="coding_progress")
    lesson = models.ForeignKey(CodingLesson, on_delete=models.CASCADE, related_name="progress")
    attempts = models.PositiveIntegerField(default=0)
    passed = models.BooleanField(default=False)
    stars = models.PositiveSmallIntegerField(default=0)
    hints = models.PositiveSmallIntegerField(default=0)
    code = models.TextField(blank=True)                              # last code (or block program as JSON)
    meta = models.JSONField(default=dict, blank=True)                # projects: steps done, AI review, showcase
    first_passed_at = models.DateTimeField(null=True, blank=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "coding_progress"
        constraints = [models.UniqueConstraint(fields=["user", "lesson"], name="coding_progress_once")]


def _cert_code():
    return secrets.token_hex(5).upper()


class CodingCertificate(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="coding_certificates")
    track = models.ForeignKey(CodingTrack, on_delete=models.CASCADE, related_name="certificates")
    code = models.CharField(max_length=12, unique=True, default=_cert_code)
    name = models.CharField(max_length=120)                          # as printed
    issued_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "coding_certificates"
        constraints = [models.UniqueConstraint(fields=["user", "track"], name="coding_cert_once")]


def _slug():
    return secrets.token_urlsafe(6).replace("-", "x").replace("_", "y").lower()


class CodingShowcase(models.Model):
    """A finished capstone with its own link, so students can show what they built.
    Unlisted (only people with the link see it) and admins can take one down."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="coding_showcases")
    lesson = models.ForeignKey(CodingLesson, on_delete=models.CASCADE, related_name="showcases")
    slug = models.CharField(max_length=16, unique=True, default=_slug)
    lang = models.CharField(max_length=8)                            # python | web
    code = models.TextField()                                        # python source, or JSON {html, css, js}
    is_public = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "coding_showcases"
        ordering = ["-updated_at"]
        constraints = [models.UniqueConstraint(fields=["user", "lesson"], name="coding_showcase_once")]
