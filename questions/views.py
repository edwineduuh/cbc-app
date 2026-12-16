from rest_framework.parsers import MultiPartParser, FormParser, JSONParser 
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.views import APIView
from django.utils import timezone
from .models import (
    Subject, Topic, Substrand, Question, Quiz, Attempt, Subscription,
    LiveSession, SubscriptionPlan, PaymentRequest, QuestionPart
)
from django.contrib.auth import get_user_model
from .serializers import (
    SubjectSerializer, TopicSerializer, SubstrandSerializer, QuestionDetailSerializer,
    QuizListSerializer, QuizDetailSerializer, SubmitQuizSerializer,
    AttemptSerializer, AttemptDetailSerializer, SubscriptionPlanSerializer, PaymentRequestSerializer,
)
from .permissions import (
    IsAdminUser, IsContentStaff,
    IsCurriculumManager, is_platform_admin,
)
import json
import os
import string
import random
from django.db import transaction
import logging

_log = logging.getLogger(__name__)

User = get_user_model()

from datetime import timedelta

import re

def clean_correct_answer(text):
    if not text:
        return ""
    text = re.sub(r'\*\*(.*?)\*\*', r'\1', text)
    text = re.sub(r'^#{1,6}\s+', '', text, flags=re.MULTILINE)
    text = re.sub(r'^-{3,}$', '', text, flags=re.MULTILINE)
    text = re.sub(r'^\*?Answer:?\*?\s*', '', text, flags=re.MULTILINE)
    text = re.sub(r'^Step\s+\d+:.*$', '', text, flags=re.MULTILINE)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()
class AdminQuestionListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]  # ADD THIS
    serializer_class = QuestionDetailSerializer
    queryset = Question.objects.all()

    def get_queryset(self):
        queryset = Question.objects.all().select_related('topic__subject', 'hint')

        subject_id = self.request.query_params.get('subject')
        topic_id   = self.request.query_params.get('topic')
        grade      = self.request.query_params.get('grade')
        difficulty = self.request.query_params.get('difficulty')
        search     = self.request.query_params.get('search')

        if subject_id:
            queryset = queryset.filter(topic__subject_id=subject_id)
        if topic_id:
            queryset = queryset.filter(topic_id=topic_id)
        if grade:
            queryset = queryset.filter(topic__grade=grade)
        if difficulty:
            queryset = queryset.filter(difficulty=difficulty)
        if search:
            queryset = queryset.filter(question_text__icontains=search)

        return queryset

    def perform_create(self, serializer):
        # Handle image upload on creation
        if 'question_image' in self.request.FILES:
            instance = serializer.save(created_by=self.request.user, question_image=self.request.FILES['question_image'])
        else:
            instance = serializer.save(created_by=self.request.user)
        _save_parts(instance, self.request.data.get('parts'))
        save_typed(instance, self.request.data)


from .hints import save_typed  # noqa: E402
from .authoring_views import _save_parts  # noqa: E402  (one way of saving parts)


class AdminQuestionDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]  # ADD THIS
    serializer_class = QuestionDetailSerializer
    queryset = Question.objects.all()

    def perform_update(self, serializer):
        # Handle image deletion
        if self.request.data.get('delete_image') == 'true':
            instance = self.get_object()
            if instance.question_image:
                instance.question_image.delete(save=False)
            instance = serializer.save(question_image=None)
        # Handle image upload
        elif 'question_image' in self.request.FILES:
            instance = serializer.save(question_image=self.request.FILES['question_image'])
        else:
            instance = serializer.save()
        _save_parts(instance, self.request.data.get('parts'))
        save_typed(instance, self.request.data)


class AdminBulkImportView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        """Download CSV templates"""
        template_type = request.query_params.get('template', 'mcq')
        
        if template_type == 'mcq':
            csv_content = (
                "subject_name,topic_name,grade,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,difficulty,max_marks\n"
                "Mathematics,Algebra,8,Solve: 2x + 5 = 15,x=5,x=10,x=15,x=20,A,Subtract 5 from both sides then divide by 2,medium,1\n"
                "Science,Physics,9,What is the SI unit of force?,Newton,Joule,Watt,Pascal,A,Force is measured in Newtons (N),easy,1"
            )
        else:  # structured/essay/math
            csv_content = (
                'subject_name,topic_name,grade,question_type,question_text,model_answer,marking_scheme,max_marks,difficulty,explanation\n'
                'Science,Plants,7,structured,"State 3 characteristics of metals","Hard, Good conductors, Dense","{""points"":[{""description"":""Physical property"",""marks"":1},{""description"":""Conductivity"",""marks"":1},{""description"":""Another property"",""marks"":1}]}",3,medium,"Metals have multiple distinguishing properties"\n'
                'Mathematics,Algebra,8,math,"Solve: 3x + 7 = 22","x = 5","{}",2,medium,"Subtract 7 from both sides then divide by 3"\n'
                'English,Composition,9,essay,"Write about your favorite season","[Essay answer]","{}",5,medium,"Full essay expected"'
            )
        
        response = Response(csv_content, content_type='text/csv')
        response['Content-Disposition'] = f'attachment; filename="template_{template_type}.csv"'
        return response

    def post(self, request):
        action = request.data.get('action', 'preview')  # 'preview' or 'confirm'
        
        if action == 'preview':
            # Extract and preview (don't save yet)
            file = request.FILES.get('file')
            subject_id = request.data.get('subject')
            grade = request.data.get('grade')
            
            if not file or not subject_id or not grade:
                return Response({'error': 'file, subject, and grade required'}, status=400)
            
            try:
                subject = Subject.objects.get(id=subject_id)
            except Subject.DoesNotExist:
                return Response({'error': 'Subject not found'}, status=404)
            
            # Extract questions (don't save)
            from .bulk_upload import BulkExamUploader
            uploader = BulkExamUploader()
            
            text = uploader._extract_text_from_file(file)
            questions_data = uploader._parse_questions_with_ai(text, subject_id, grade)
            
            # Convert images to base64 for preview
            preview_questions = []
            for q in questions_data:
                q_preview = {**q}
                
                # Add base64 image if exists
                image_index = q.get('image_index')
                if image_index is not None and image_index < len(uploader.extracted_images):
                    img_data = uploader.extracted_images[image_index]
                    import base64
                    q_preview['image_base64'] = base64.b64encode(img_data['bytes']).decode('utf-8')
                    q_preview['image_ext'] = img_data['ext']
                
                preview_questions.append(q_preview)
            
            # Store in session or cache (for confirm step)
            request.session[f'preview_{subject_id}_{grade}'] = {
                'questions': questions_data,
                'images': [
                    {
                        'base64': base64.b64encode(img['bytes']).decode('utf-8'),
                        'ext': img['ext']
                    }
                    for img in uploader.extracted_images
                ]
            }
            
            return Response({
                'action': 'preview',
                'questions': preview_questions,
                'total': len(preview_questions)
            })
        
        elif action == 'confirm':
            # Save to database with modifications
            questions_data = request.data.get('questions', [])
            subject_id = request.data.get('subject')
            grade = request.data.get('grade')
            
            if not questions_data:
                return Response({'error': 'No questions to save'}, status=400)
            
            try:
                subject = Subject.objects.get(id=subject_id)
                topic, _ = Topic.objects.get_or_create(
                    subject=subject,
                    grade=grade,
                    name=f"Imported Questions - Grade {grade}",
                    defaults={'slug': f'imported-grade-{grade}'}
                )
            except Subject.DoesNotExist:
                return Response({'error': 'Subject not found'}, status=404)
            
            created_questions = []
            
            for q_data in questions_data:
                question = Question.objects.create(
                    topic=topic,
                    question_type=q_data.get('question_type', 'mcq'),
                    question_text=q_data.get('question_text', ''),
                    option_a=q_data.get('option_a', ''),
                    option_b=q_data.get('option_b', ''),
                    option_c=q_data.get('option_c', ''),
                    option_d=q_data.get('option_d', ''),
                    correct_answer=q_data.get('correct_answer', ''),
                    explanation=q_data.get('explanation', ''),
                    difficulty=q_data.get('difficulty', 'medium'),
                    max_marks=q_data.get('max_marks', 1),
                    created_by=request.user
                )
                
                # Handle image (base64 from frontend)
                if q_data.get('image_base64'):
                    import base64
                    from django.core.files.base import ContentFile
                    
                    image_data = base64.b64decode(q_data['image_base64'])
                    ext = q_data.get('image_ext', 'png')
                    question.question_image.save(
                        f'question_{question.id}.{ext}',
                        ContentFile(image_data),
                        save=True
                    )
                
                created_questions.append({
                    'id': question.id,
                    'question_text': question.question_text[:100],
                    'type': question.question_type,
                    'has_image': bool(question.question_image)
                })
            
            return Response({
                'action': 'confirmed',
                'questions_created': len(created_questions),
                'questions': created_questions
            }, status=201)

class AdminStatsView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):

        stats = {
            'total_questions': Question.objects.all().count(),
            'questions_by_subject': list(
                Question.objects.all()
                .values('topic__subject__name')
                .annotate(count=Count('id'))
                .order_by('-count')
            ),
            'questions_by_grade': list(
                Question.objects.all()
                .values('topic__grade')
                .annotate(count=Count('id'))
                .order_by('topic__grade')
            ),
            'questions_by_difficulty': list(
                Question.objects.all()
                .values('difficulty')
                .annotate(count=Count('id'))
            ),
            'total_students': User.objects.filter(role='student').count(),
            'total_teachers': User.objects.filter(role='teacher').count(),
            'subscribed_students': User.objects.filter(role='student').count(),
            'total_quizzes': Quiz.objects.filter(is_active=True).count(),
            'total_attempts': Attempt.objects.filter(status='completed').count(),
            'average_score': Attempt.objects.filter(
                status='completed'
            ).aggregate(avg=Avg('score'))['avg'] or 0,
        }

        return Response(stats)


# Curriculum staff see every strand (to tidy or move questions); everyone else
# sees only the official KICD strands.
_SEES_ALL_STRANDS = ("admin", "superadmin", "content_editor")


def official_topics(queryset, user=None):
    """Only official strands: ones with KICD sub-strands. Hides the legacy
    "Imported Questions - Grade N" / "Assorted Questions" buckets. Their
    questions are untouched - deleting a strand would delete them too."""
    if user is not None and getattr(user, "is_authenticated", False) and (
            getattr(user, "is_staff", False) or getattr(user, "role", "") in _SEES_ALL_STRANDS):
        return queryset
    from django.db.models import Exists, OuterRef
    kicd = Substrand.objects.filter(topic=OuterRef("pk")).exclude(learning_outcomes=[])
    return queryset.filter(Exists(kicd)).exclude(name__istartswith="Imported Questions")


class SubjectListView(generics.ListAPIView):
    serializer_class = SubjectSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        grade = self.request.query_params.get('grade')
        if grade:
            # Only return subjects that have at least one topic
            # with at least one question at this grade
            topics = official_topics(Topic.objects.filter(grade=grade), self.request.user)
            ids = set(Subject.objects.filter(topics__in=topics).values_list("id", flat=True))
            # ...and any the admin says are taught in this grade, design or not.
            try:
                g = int(grade)
                ids |= {s.id for s in Subject.objects.only("id", "grades") if g in (s.grades or [])}
            except (TypeError, ValueError):
                pass
            return Subject.objects.filter(id__in=ids)
        return Subject.objects.all()

    def get_serializer_context(self):
        context = super().get_serializer_context()
        grade = self.request.query_params.get('grade')
        if grade:
            context['grade'] = int(grade)
        return context



class TopicListView(generics.ListAPIView):
    serializer_class = TopicSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        # ?official=1 - KICD strands only, whoever asks (admin pickers use it so
        # nothing gets filed under an old hand-typed strand).
        who = None if self.request.query_params.get('official') else self.request.user
        queryset = official_topics(Topic.objects.select_related('subject'), who)
        subject_id = self.request.query_params.get('subject')
        grade = self.request.query_params.get('grade')
        
        if subject_id:
            queryset = queryset.filter(subject_id=subject_id)
        
        if grade:
            queryset = queryset.filter(grade=grade)
        
        return queryset


class SubstrandListView(generics.ListAPIView):
    serializer_class = SubstrandSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        topic_id = self.request.query_params.get('topic')
        if not topic_id:
            return Substrand.objects.none()
        # topic__subject and the question count are serialized now, so fetch
        # them in the same query rather than one extra query per sub-strand.
        return (Substrand.objects
                .select_related('topic', 'topic__subject')
                .filter(topic_id=topic_id)
                .order_by('order', 'kicd_code', 'name'))


class SubstrandManageView(generics.ListCreateAPIView):
    """GET /api/admin/substrands/?topic=<id>   POST /api/admin/substrands/"""
    serializer_class = SubstrandSerializer
    permission_classes = [IsCurriculumManager]

    def get_queryset(self):
        topic_id = self.request.query_params.get('topic')
        if not topic_id:
            return Substrand.objects.none()
        # topic__subject and the question count are serialized now, so fetch
        # them in the same query rather than one extra query per sub-strand.
        return (Substrand.objects
                .select_related('topic', 'topic__subject')
                .filter(topic_id=topic_id)
                .order_by('order', 'kicd_code', 'name'))


class SubstrandDetailView(generics.RetrieveUpdateDestroyAPIView):
    """GET/PATCH/DELETE /api/admin/substrands/<id>/"""
    queryset = Substrand.objects.select_related('topic', 'topic__subject')
    serializer_class = SubstrandSerializer
    permission_classes = [IsCurriculumManager]


class TopicManageView(generics.ListCreateAPIView):
    """GET /api/admin/topics/?subject=&grade=   POST /api/admin/topics/"""
    serializer_class = TopicSerializer
    permission_classes = [IsCurriculumManager]

    def get_queryset(self):
        queryset = Topic.objects.select_related('subject')
        subject_id = self.request.query_params.get('subject')
        grade = self.request.query_params.get('grade')
        if subject_id:
            queryset = queryset.filter(subject_id=subject_id)
        if grade:
            queryset = queryset.filter(grade=grade)
        return queryset

    def perform_create(self, serializer):
        from django.utils.text import slugify
        name = serializer.validated_data.get('name', '')
        subject = serializer.validated_data.get('subject')
        grade = serializer.validated_data.get('grade')
        base_slug = slugify(name)
        slug = base_slug
        counter = 1
        while Topic.objects.filter(subject=subject, grade=grade, slug=slug).exists():
            slug = f"{base_slug}-{counter}"
            counter += 1
        serializer.save(slug=slug)


class TopicDetailView(generics.RetrieveUpdateDestroyAPIView):
    """GET/PATCH/DELETE /api/admin/topics/<id>/"""
    queryset = Topic.objects.select_related('subject')
    serializer_class = TopicSerializer
    permission_classes = [IsCurriculumManager]

    def perform_update(self, serializer):
        from django.utils.text import slugify
        name = serializer.validated_data.get('name', serializer.instance.name)
        slug = slugify(name)
        serializer.save(slug=slug)


class QuizListView(generics.ListAPIView):
    serializer_class = QuizListSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        queryset = Quiz.objects.filter(is_active=True).select_related('subject', 'topic')

        subject_id = self.request.query_params.get('subject')
        if subject_id:
            queryset = queryset.filter(subject_id=subject_id)

        topic_id = self.request.query_params.get('topic')
        if topic_id:
            queryset = queryset.filter(topic_id=topic_id)

        grade = self.request.query_params.get('grade')
        if grade:
            queryset = queryset.filter(grade=grade)

        quiz_type = self.request.query_params.get('quiz_type')
        if quiz_type:
            queryset = queryset.filter(quiz_type=quiz_type)

        return queryset
    
    def get_serializer_context(self):
        """Pass request to serializer"""
        context = super().get_serializer_context()
        context['request'] = self.request
        return context


class QuizDetailView(generics.RetrieveAPIView):
    queryset = Quiz.objects.filter(is_active=True).prefetch_related(
        'questions', 'questions__topic', 'questions__topic__subject',
        'questions__passage', 'questions__parts',
    ).select_related('subject')
    serializer_class = QuizDetailSerializer
    permission_classes = [AllowAny]


class AttemptListView(generics.ListAPIView):
    serializer_class = AttemptSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = Attempt.objects.filter(student=self.request.user).select_related('quiz', 'quiz__subject', 'student')
        status_filter = self.request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)
        return qs.order_by('-completed_at')


class AttemptDetailView(generics.RetrieveAPIView):
    serializer_class = AttemptDetailSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Attempt.objects.filter(
            student=self.request.user
        ).select_related(
            'quiz', 'quiz__subject', 'student'
        ).prefetch_related(
            'quiz__questions', 'quiz__questions__topic',
            'quiz__questions__topic__subject', 'quiz__questions__passage',
            'quiz__questions__parts',
        )


class QuestionUpdateView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = QuestionDetailSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Question.objects.filter(created_by=self.request.user)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        self.perform_destroy(instance)
        return Response({'message': 'Question deleted successfully'}, status=status.HTTP_200_OK)


class QuestionGroupStatsView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        from datetime import timedelta

        grouped = (
            Question.objects
            .values(
                'topic__subject__id',
                'topic__subject__name',
                'topic__subject__icon',
                'topic__grade',
            )
            .annotate(count=Count('id'))
            .order_by('topic__subject__name', 'topic__grade')
        )

        subjects = {}
        for row in grouped:
            sid = row['topic__subject__id']
            if sid not in subjects:
                subjects[sid] = {
                    'id':     sid,
                    'name':   row['topic__subject__name'],
                    'icon':   row['topic__subject__icon'],
                    'grades': []
                }
            subjects[sid]['grades'].append({
                'grade': row['topic__grade'],
                'count': row['count']
            })

        now = timezone.now()
        recent = {
            'today':        Question.objects.filter(created_at__date=now.date()).count(),
            'last_7_days':  Question.objects.filter(created_at__gte=now - timedelta(days=7)).count(),
            'last_30_days': Question.objects.filter(created_at__gte=now - timedelta(days=30)).count(),
            'total':        Question.objects.count(),
        }

        return Response({
            'by_subject': list(subjects.values()),
            'recent':     recent,
        })








class SubmitQuizView(APIView):
    permission_classes = [IsAuthenticated]
    
    def post(self, request):
        serializer = SubmitQuizSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)
        
        quiz_id = serializer.validated_data['quiz_id']
        answers = serializer.validated_data['answers']
        
        try:
            quiz = Quiz.objects.get(id=quiz_id, is_active=True)
        except Quiz.DoesNotExist:
            return Response({'error': 'Quiz not found'}, status=404)
        
        attempt = Attempt.objects.create(
            quiz=quiz,
            student=request.user,
            answers=answers,
            status='completed',
            completed_at=timezone.now()
        )
        # Update started_at if frontend provided it
        raw_started_at = request.data.get('started_at')
        if raw_started_at:
            from django.utils.dateparse import parse_datetime
            parsed = parse_datetime(raw_started_at)
            if parsed:
                Attempt.objects.filter(pk=attempt.pk).update(started_at=parsed)
        
        # Mark each question based on type
        total_score = 0
        total_possible = len(quiz.questions.all())
        question_results = []

        for question in quiz.questions.all():
            student_answer = answers.get(str(question.id), '')
            
            if question.question_type == 'mcq':
                is_correct = student_answer == question.correct_answer
                score = 1 if is_correct else 0
                feedback = 'Correct!' if is_correct else f'Correct answer is {question.correct_answer}'
                
            else:
                score = 0
                feedback = 'Not implemented'
            
            total_score += score
            question_results.append({
                'question_id': question.id,
                'correct': score >= 1,
                'score': score,
                'feedback': feedback
            })
        
        attempt.score = (total_score / total_possible) * 100 if total_possible > 0 else 0
        attempt.correct_answers = total_score
        attempt.total_questions = total_possible
        attempt.save()

        # Update streak
        request.user.update_streak()
        
        return Response({
            'id': attempt.id,
            'score': attempt.score,
            'correct_answers': attempt.correct_answers,
            'total_questions': attempt.total_questions,
            'question_results': question_results
        }, status=201)


class StudentAnalyticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from django.db.models import Max, F, ExpressionWrapper, DurationField
        from django.db.models.functions import TruncDate
        from datetime import timedelta
        from django.utils import timezone
        import datetime

        user = request.user
        attempts = Attempt.objects.filter(student=user, status='completed')

        # Unique quizzes attempted (distinct quiz_ids)
        unique_quizzes = attempts.values('quiz').distinct().count()

        # Total sessions including retakes
        total_sessions = attempts.count()

        avg_score = attempts.aggregate(avg=Avg('score'))['avg'] or 0
        best_score = attempts.aggregate(best=Max('score'))['best'] or 0

        # Total questions answered across all sessions
        total_questions_answered = attempts.aggregate(
            total=Sum('total_questions')
        )['total'] or 0

        # Best score per unique quiz
        from django.db.models import Max as DMax
        quiz_best_scores = (
            attempts
            .values('quiz')
            .annotate(best=DMax('score'))
        )

        # Perfect scores: quizzes where best score is 100%
        perfect_scores = sum(1 for q in quiz_best_scores if q['best'] >= 99.9)

        # Quizzes passed: best score >= 75%
        quizzes_passed = sum(1 for q in quiz_best_scores if q['best'] >= 75)

        # Study time: use DB aggregation for tracked durations, estimate for old data
        timed_attempts = attempts.filter(
            completed_at__isnull=False, started_at__isnull=False
        ).annotate(
            duration=ExpressionWrapper(
                F('completed_at') - F('started_at'), output_field=DurationField()
            )
        )
        # Sum real tracked durations (between 10s and 2h)
        tracked = timed_attempts.filter(
            duration__gt=timedelta(seconds=10),
            duration__lt=timedelta(hours=2)
        ).aggregate(total=Sum('duration'))['total'] or timedelta()
        # Estimate untracked: ~1.5 min per question
        untracked_questions = timed_attempts.exclude(
            duration__gt=timedelta(seconds=10),
            duration__lt=timedelta(hours=2)
        ).aggregate(total=Sum('total_questions'))['total'] or 0
        # Also count attempts with no timestamps
        no_time_questions = attempts.filter(
            completed_at__isnull=True
        ).aggregate(total=Sum('total_questions'))['total'] or 0
        estimated = timedelta(minutes=1.5 * (untracked_questions + no_time_questions))
        total_duration = tracked + estimated
        time_studied_hours = total_duration.total_seconds() / 3600

        # Current streak: consecutive days (up to today) with at least 1 completed attempt
        current_streak = 0
        attempt_dates = (
            attempts
            .filter(completed_at__isnull=False)
            .annotate(day=TruncDate('completed_at'))
            .values_list('day', flat=True)
            .distinct()
            .order_by('-day')
        )
        unique_days = sorted(set(d for d in attempt_dates if d), reverse=True)
        today = timezone.now().date()
        if unique_days:
            # Allow streak to start from today or yesterday
            expected = today
            if unique_days[0] == today or unique_days[0] == today - datetime.timedelta(days=1):
                expected = unique_days[0]
                for day in unique_days:
                    if day == expected:
                        current_streak += 1
                        expected -= datetime.timedelta(days=1)
                    elif day < expected:
                        break

        # Last active date
        last_active = None
        if unique_days:
            last_active = unique_days[0].isoformat()

        return Response({
            'quizzes_completed':       unique_quizzes,
            'total_sessions':          total_sessions,
            'total_retakes':           max(0, total_sessions - unique_quizzes),
            'total_questions_answered': total_questions_answered,
            'quizzes_passed':          quizzes_passed,
            'perfect_scores':          perfect_scores,
            'average_score':           round(avg_score, 1),
            'best_score':              round(best_score, 1),
            'time_studied_hours':      round(time_studied_hours, 2),
            'current_streak':          current_streak,
            'longest_streak':          getattr(user, 'longest_streak', current_streak),
            'last_active':             last_active,
        })
    
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from .ai_grading import grade_answer

from rest_framework.permissions import IsAuthenticated, AllowAny
from .models import Quiz, Question, GuestUsage
from .parallel_grading import grade_quiz_fast
import uuid


# ============== GUEST SESSION TRACKING ==============


@api_view(['POST'])
@permission_classes([AllowAny])
def start_guest_session(request):
    """
    POST /api/guest/session/
    Creates guest session ID for tracking free quizzes
    """
    session_id = str(uuid.uuid4())
    GuestUsage.objects.create(session_id=session_id, quizzes_taken=0)
    
    return Response({
        'session_id': session_id,
        'quizzes_remaining': GuestUsage.GUEST_LIMIT
    })


@api_view(['GET'])
@permission_classes([AllowAny])
def check_guest_quota(request):
    """
    GET /api/guest/quota/?session_id=xxx
    Check how many free quizzes guest has left
    """
    session_id = request.query_params.get('session_id')
    
    if not session_id:
        return Response({'error': 'session_id required'}, status=400)
    
    try:
        guest = GuestUsage.objects.get(session_id=session_id)
        taken = guest.quizzes_taken
    except GuestUsage.DoesNotExist:
        taken = 0
    
    remaining = max(0, GuestUsage.GUEST_LIMIT - taken)
    
    return Response({
        'quizzes_taken': taken,
        'quizzes_remaining': remaining,
        'can_take_quiz': remaining > 0
    })


# ============== QUIZ SUBMISSION (Guest + Authenticated) ==============

import atexit
import logging
from concurrent.futures import ThreadPoolExecutor
from django.db import close_old_connections
from django.db.models import F as _F

_grading_logger = logging.getLogger('grading')

# Shared pool - 20 concurrent grading jobs across all workers on this process.
# Each job internally uses up to 5 AI threads, so max ~100 parallel AI calls.
_GRADING_EXECUTOR = ThreadPoolExecutor(max_workers=20, thread_name_prefix='grader')
atexit.register(_GRADING_EXECUTOR.shutdown, wait=False)


def _build_detailed_feedback(questions, results, answers, working_images):
    """Build the detailed_feedback dict from grading results. Pure function, no DB."""
    detailed_feedback = {}
    for question, result in zip(questions, results):
        if question.question_type == 'multipart' or result.get('part_results'):
            detailed_feedback[str(question.id)] = {
                'question_text': question.question_text,
                'question_type': 'multipart',
                'marks_awarded': result['marks_awarded'],
                'max_marks':     result['max_marks'],
                'is_correct':    result['is_correct'],
                'part_results':  result.get('part_results', []),
            }
            continue

        display_correct = question.correct_answer
        display_student = answers.get(str(question.id), "")

        if not display_student and str(question.id) in working_images:
            display_student = "📸 Working image provided"

        if question.question_type == 'mcq':
            options_map = {
                'A': question.option_a, 'B': question.option_b,
                'C': question.option_c, 'D': question.option_d,
            }
            correct_text = options_map.get(str(question.correct_answer).upper(), '')
            student_text = options_map.get(str(display_student).upper(), '')
            if correct_text:
                display_correct = f"{question.correct_answer}: {correct_text}"
            if student_text:
                display_student = f"{display_student.upper()}: {student_text}"
        elif question.question_type == 'table' and question.table_data:
            rows = question.table_data.get('rows', [])
            cell_answers = display_student if isinstance(display_student, dict) else {}
            lines = []
            for r_idx, row in enumerate(rows):
                for c_idx, cell in enumerate(row):
                    if cell.get('e'):
                        key = f"{r_idx}_{c_idx}"
                        given = cell_answers.get(key, '')
                        if isinstance(given, list):
                            given = ', '.join(given) if given else '(blank)'
                        elif not given:
                            given = '(blank)'
                        lines.append(f"Cell ({r_idx+1},{c_idx+1}): {given}")
            display_student = ' | '.join(lines) if lines else '(no answers)'
            correct_lines, has_cell_answers = [], False
            for r_idx, row in enumerate(rows):
                for c_idx, cell in enumerate(row):
                    if cell.get('e'):
                        cell_a = cell.get('a', '')
                        if cell_a:
                            has_cell_answers = True
                        correct_lines.append(f"Cell ({r_idx+1},{c_idx+1}): {cell_a}")
            if has_cell_answers:
                display_correct = ' | '.join(correct_lines)
            else:
                display_correct = question.correct_answer or (' | '.join(correct_lines) if correct_lines else '')

        _img_url = None
        if question.question_image:
            try:
                _img_url = question.question_image.url
            except Exception:
                pass

        _expl_img_url = None
        if question.explanation_image:
            try:
                _expl_img_url = question.explanation_image.url
            except Exception:
                pass

        detailed_feedback[str(question.id)] = {
            'question_text':        question.question_text,
            'question_type':        question.question_type,
            'question_image_url':   _img_url,
            'explanation_image_url': _expl_img_url,
            'option_a':             question.option_a,
            'option_b':             question.option_b,
            'option_c':             question.option_c,
            'option_d':             question.option_d,
            'table_data':           question.table_data if question.question_type == 'table' else None,
            'marking_scheme':       question.marking_scheme if question.question_type == 'financial_statement' else None,
            'student_answer':       (
                answers.get(str(question.id), {})
                if question.question_type == 'table'
                else display_student
            ),
            'marks_awarded':        result['marks_awarded'],
            'max_marks':            result['max_marks'],
            'feedback':             result['feedback'],
            'is_correct':           result['is_correct'],
            'correct_answer': (
                None if question.question_type in ('table', 'financial_statement')
                else clean_correct_answer(display_correct) if not result['is_correct'] else None
            ),
            'worked_solution':      question.worked_solution,
            'points_earned':        result.get('points_earned', []),
            'points_missed':        result.get('points_missed', []),
            'personalized_message': result.get('personalized_message', ''),
            'study_tip':            result.get('study_tip', ''),
            'videos':               result.get('videos', []),
        }
    return detailed_feedback


def _run_grading_task(attempt_id, quiz_id, questions, answers, working_images,
                      user_id, has_subscription, parsed_started_at):
    """
    Background grading task - runs in _GRADING_EXECUTOR thread pool.
    Grades the quiz then writes results back to the Attempt row.
    """
    close_old_connections()
    try:
        results = grade_quiz_fast(questions, answers, working_images=working_images)

        total_marks_awarded = sum(r['marks_awarded'] for r in results)
        total_max_marks     = sum(r['max_marks']     for r in results if not r.get('unmarked'))
        score_pct = (total_marks_awarded / total_max_marks * 100) if total_max_marks > 0 else 0
        correct   = sum(1 for r in results if r['is_correct'])

        detailed_feedback = _build_detailed_feedback(questions, results, answers, working_images)

        # How students answer each question (counts only) feeds hints and
        # feedback; XP joins the one app-wide total. Neither touches marks.
        # Paid before the attempt shows as completed, so the results page has it.
        from questions import knowledge, xp as quiz_xp
        knowledge.record_results(questions, results, answers)
        started = parsed_started_at or Attempt.objects.filter(pk=attempt_id).values_list(
            'started_at', flat=True).first()
        quiz_xp.award_quiz(user_id, attempt_id, questions, results, answers, started_at=started)

        with transaction.atomic():
            Attempt.objects.filter(pk=attempt_id).update(
                status              = 'completed',
                score               = score_pct,
                total_questions     = len(questions),
                correct_answers     = correct,
                total_marks_awarded = total_marks_awarded,
                total_max_marks     = total_max_marks,
                completed_at        = timezone.now(),
                detailed_feedback   = detailed_feedback,
            )
            if parsed_started_at:
                Attempt.objects.filter(pk=attempt_id).update(started_at=parsed_started_at)

            if not has_subscription:
                # Claim today's free quiz. Date-based and idempotent, so a
                # re-run of this task cannot burn a second day's allowance.
                _today = timezone.now().date()
                User.objects.filter(pk=user_id).exclude(
                    last_free_quiz_date=_today
                ).update(
                    last_free_quiz_date=_today,
                    free_quizzes_used=_F('free_quizzes_used') + 1,
                )

        # Streak update - fetch fresh user object in this thread
        try:
            user_obj = User.objects.get(pk=user_id)
            user_obj.update_streak()
        except Exception:
            pass

        _grading_logger.info("Grading completed: attempt=%s score=%.1f%%", attempt_id, score_pct)

    except Exception as exc:
        _grading_logger.exception("Grading failed for attempt %s: %s", attempt_id, exc)
        Attempt.objects.filter(pk=attempt_id).update(status='grading_failed')
    finally:
        close_old_connections()


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_attempt_grading_status(request, attempt_id):
    """
    GET /api/attempts/<attempt_id>/grading-status/
    Lightweight polling endpoint - returns status + score when done.
    Only the learner who sat the attempt (or an admin) may poll it; the
    attempt page already sends the login token.
    """
    owned = Attempt.objects.all()
    if not is_platform_admin(request.user):
        owned = owned.filter(student=request.user)
    try:
        attempt = owned.only(
            'status', 'score', 'xp_earned', 'total_marks_awarded', 'total_max_marks',
            'total_questions', 'correct_answers',
        ).get(pk=attempt_id)
    except Attempt.DoesNotExist:
        return Response({'error': 'Not found'}, status=404)

    if attempt.status == 'completed':
        return Response({
            'status': 'completed',
            'attempt_id': attempt_id,
            'xp_earned': attempt.xp_earned,
            'score': round(attempt.score, 1),
            'total_marks_awarded': attempt.total_marks_awarded,
            'total_max_marks': attempt.total_max_marks,
            'total_questions': attempt.total_questions,
            'correct_answers': attempt.correct_answers,
        })
    if attempt.status == 'grading_failed':
        return Response({'status': 'grading_failed', 'attempt_id': attempt_id})

    return Response({'status': 'grading', 'attempt_id': attempt_id})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def grade_one(request):
    """
    POST /api/quizzes/grade-one/
    Grade a SINGLE question for Practice mode (immediate feedback).

    Body: { question_id, answer, working_image? }

    Reuses grade_answer() — identical grading rules and caching. Because
    grade_answer caches by question+answer, grading here pre-warms the cache,
    so the normal end-of-quiz submit re-grades the same answers as free cache
    hits (no double AI cost). Returns the same per-question feedback shape the
    results page renders.
    """

    question_id = request.data.get('question_id')
    answer = request.data.get('answer', '')
    working_image = request.data.get('working_image')

    if not question_id:
        return Response({'error': 'question_id required'}, status=400)
    try:
        question = Question.objects.select_related('passage').get(id=question_id)
    except Question.DoesNotExist:
        return Response({'error': 'Question not found'}, status=404)

    if request.data.get('quick'):
        # Right or wrong at once, when the key alone settles it; the full
        # feedback comes from the normal request sent at the same time.
        from questions.ai_grading import quick_verdict
        return Response({'verdict': None if working_image else quick_verdict(question, answer)})

    try:
        result = grade_answer(question, answer, working_image)
    except Exception as exc:
        return Response({'error': f'Grading failed: {type(exc).__name__}'}, status=502)
    if result.get('unmarked'):
        # No marker answered - not a verdict. The learner sees the saved answer
        # and moves on; the question is left out of the score.
        from questions.ai_grading import saved_answer_for
        return Response({'error': "This one couldn't be marked, so it won't count against your score.",
                         'model_answer': saved_answer_for(question), 'unmarked': True}, status=503)

    wi = {str(question.id): working_image} if working_image else {}
    fb = _build_detailed_feedback([question], [result], {str(question.id): answer}, wi)

    return Response({
        'question_id': question.id,
        'marks_awarded': result.get('marks_awarded', 0),
        'max_marks': result.get('max_marks', question.max_marks),
        'is_correct': result.get('is_correct', False),
        'feedback': fb.get(str(question.id), {}),
    })


@api_view(['POST'])
@permission_classes([AllowAny])  # Allow both guest and authenticated
def submit_quiz(request):
    """
    POST /api/quizzes/submit/
    
    Handles BOTH:
    - Guest users (with session_id in body)
    - Authenticated users (with credits system)
    
    Body: {
        "quiz_id": 1,
        "answers": {...},
        "session_id": "xxx"  // For guests only
    }
    """
    data = request.data
    quiz_id = data.get('quiz_id')
    answers = data.get('answers', {})
    session_id = data.get('session_id')  # For guests
    raw_started_at = data.get('started_at')  # ISO timestamp from frontend
    
    if not quiz_id:
        return Response({'error': 'quiz_id required'}, status=400)
    
    try:
        quiz = Quiz.objects.get(id=quiz_id)
    except Quiz.DoesNotExist:
        return Response({'error': 'Quiz not found'}, status=404)
    
    # ========== GUEST USER FLOW ==========
    if not request.user.is_authenticated:
        if not session_id:
            return Response({'error': 'session_id required for guests'}, status=400)
        
        # Atomic check and increment guest quota (prevents race conditions)
        from django.db.models import F
        
        with transaction.atomic():
            guest, created = GuestUsage.objects.select_for_update().get_or_create(
                session_id=session_id,
                defaults={'quizzes_taken': 0}
            )
            
            if guest.quizzes_taken >= GuestUsage.GUEST_LIMIT:
                return Response({
                    'error': 'Guest quota exceeded',
                    'message': 'Sign up to unlock 4 more free quizzes!',
                    'quota_exceeded': True,
                    'quizzes_taken': guest.quizzes_taken
                }, status=402)  # Payment Required
            
            # Increment immediately to prevent concurrent abuse
            GuestUsage.objects.filter(pk=guest.pk).update(
                quizzes_taken=F('quizzes_taken') + 1
            )
            guest.refresh_from_db()
        
        # Grade quiz for guest
        working_images_raw = data.get('working_images', {})
        questions = list(quiz.questions.all())
        # Map working images by question ID (support both ID and index lookups)
        working_images = {}
        for idx, q in enumerate(questions):
            img = working_images_raw.get(str(q.id)) or working_images_raw.get(str(idx))
            if img:
                working_images[str(q.id)] = img
        results = grade_quiz_fast(questions, answers, working_images=working_images)
        
        total_marks_awarded = sum(r['marks_awarded'] for r in results)
        total_max_marks = sum(r['max_marks'] for r in results if not r.get('unmarked'))
        score_percentage = (total_marks_awarded / total_max_marks * 100) if total_max_marks > 0 else 0
        
        # Build feedback
        detailed_feedback = {}
        for question, result in zip(questions, results):
            if question.question_type == 'multipart' or result.get('part_results'):
                detailed_feedback[str(question.id)] = {
                    'question_text': question.question_text,
                    'question_type': 'multipart',
                    'marks_awarded': result['marks_awarded'],
                    'max_marks':     result['max_marks'],
                    'is_correct':    result['is_correct'],
                    'part_results':  result.get('part_results', []),
                }
                continue

            display_correct = question.correct_answer
            display_student = answers.get(str(question.id), "")

            # If no text answer but working image provided, show that
            if not display_student and str(question.id) in working_images:
                display_student = "📸 Working image provided"

            if question.question_type == 'mcq':
                options_map = {
                    'A': question.option_a,
                    'B': question.option_b,
                    'C': question.option_c,
                    'D': question.option_d
                }
                correct_text = options_map.get(str(question.correct_answer).upper(), '')
                student_text = options_map.get(str(display_student).upper(), '')
                if correct_text:
                    display_correct = f"{question.correct_answer}: {correct_text}"
                if student_text:
                    display_student = f"{display_student.upper()}: {student_text}"
            elif question.question_type == 'table' and question.table_data:
                rows = question.table_data.get('rows', [])
                cell_answers = display_student if isinstance(display_student, dict) else {}
                lines = []
                for r_idx, row in enumerate(rows):
                    for c_idx, cell in enumerate(row):
                        if cell.get('e'):
                            key = f"{r_idx}_{c_idx}"
                            given = cell_answers.get(key, '')
                            if isinstance(given, list):
                                given = ', '.join(given) if given else '(blank)'
                            elif not given:
                                given = '(blank)'
                            lines.append(f"Cell ({r_idx+1},{c_idx+1}): {given}")
                display_student = ' | '.join(lines) if lines else '(no answers)'
                correct_lines = []
                has_cell_answers = False
                for r_idx, row in enumerate(rows):
                    for c_idx, cell in enumerate(row):
                        if cell.get('e'):
                            cell_a = cell.get('a', '')
                            if cell_a:
                                has_cell_answers = True
                            correct_lines.append(f"Cell ({r_idx+1},{c_idx+1}): {cell_a}")
                if has_cell_answers:
                    display_correct = ' | '.join(correct_lines)
                else:
                    # Cells have no stored answers - fall back to question's correct_answer field
                    display_correct = question.correct_answer or (' | '.join(correct_lines) if correct_lines else '')

            _img_url2 = None
            if question.question_image:
                try:
                    _img_url2 = (
                        request.build_absolute_uri(question.question_image.url)
                        if request else question.question_image.url
                    )
                except Exception:
                    pass

            _expl_img_url2 = None
            if question.explanation_image:
                try:
                    _expl_img_url2 = (
                        request.build_absolute_uri(question.explanation_image.url)
                        if request else question.explanation_image.url
                    )
                except Exception:
                    pass

            detailed_feedback[str(question.id)] = {
                'question_text': question.question_text,
                'question_type': question.question_type,
                'question_image_url': _img_url2,
                'explanation_image_url': _expl_img_url2,
                'option_a': question.option_a,
                'option_b': question.option_b,
                'option_c': question.option_c,
                'option_d': question.option_d,
                'table_data': question.table_data if question.question_type == 'table' else None,
                'marking_scheme': question.marking_scheme if question.question_type == 'financial_statement' else None,
                'student_answer': (
                    answers.get(str(question.id), {})
                    if question.question_type == 'table'
                    else display_student
                ),
                'marks_awarded': result['marks_awarded'],
                'max_marks': result['max_marks'],
                'feedback': result['feedback'],
                'is_correct': result['is_correct'],
                'correct_answer': (
                    None
                    if question.question_type in ('table', 'financial_statement')
                    else clean_correct_answer(display_correct) if not result['is_correct'] else None
                ),
                'points_earned': result.get('points_earned', []),
                'points_missed': result.get('points_missed', []),
                'personalized_message': result.get('personalized_message', ''),
                'study_tip': result.get('study_tip', ''),
                'videos': result.get('videos', []),
            }

        # Guest counter already incremented atomically above
        remaining = guest.remaining()
        
        return Response({
            'id': None,  # No saved attempt for guests
            'score': round(score_percentage, 1),
            'total_marks_awarded': total_marks_awarded,
            'total_max_marks': total_max_marks,
            'total_questions': len(questions),
            'correct_answers': sum(1 for r in results if r['is_correct']),
            'passed': score_percentage >= quiz.passing_score,
            'detailed_feedback': detailed_feedback,
            'results': [
                {
                    'question_id': q.id,
                    'marks_awarded': r['marks_awarded'],
                    'max_marks': r['max_marks'],
                    'is_correct': r['is_correct']
                }
                for q, r in zip(questions, results)
            ],
            'message': 'Quiz completed! ✅',
            
            # Guest quota info
            'is_guest': True,
            'guest_quizzes_taken': guest.quizzes_taken,
            'guest_quizzes_remaining': remaining,
            'show_signup_prompt': remaining == 0,
            
        }, status=200)
    
    # ========== AUTHENTICATED USER FLOW ==========
    else:
        user = request.user

        has_subscription = False
        try:
            subscription = Subscription.objects.get(user=user)
            has_subscription = subscription.is_valid
        except Subscription.DoesNotExist:
            pass

        if not has_subscription and getattr(user, "in_trial", False):
            has_subscription = True                      # free trial
        if not has_subscription and not user.free_quiz_available_today:
            return Response({
                'error': 'Today\'s free quiz already used',
                'message': 'You have used today\'s free quiz. Come back tomorrow, '
                           'or subscribe for unlimited quizzes!',
                'credits_exhausted': True,
                'free_quiz_used_today': True,
                'redirect': '/student/payments'
            }, status=402)

        questions = list(quiz.questions.all())
        working_images_raw = data.get('working_images', {})
        working_images = {}
        for idx, q in enumerate(questions):
            img = working_images_raw.get(str(q.id)) or working_images_raw.get(str(idx))
            if img:
                working_images[str(q.id)] = img

        parsed_started_at = None
        if raw_started_at:
            from django.utils.dateparse import parse_datetime
            parsed_started_at = parse_datetime(raw_started_at)

        # Create the attempt immediately so the student gets a fast response.
        # Grading happens in a background thread - status starts as 'grading'.
        attempt = Attempt.objects.create(
            student=user,
            quiz=quiz,
            status='grading',
            total_questions=len(questions),
            answers=answers,
        )
        if parsed_started_at:
            Attempt.objects.filter(pk=attempt.pk).update(started_at=parsed_started_at)
        # Submitted: the unfinished-quiz draft is no longer needed on any device.
        from .models import QuizDraft
        QuizDraft.objects.filter(user=user, quiz=quiz).delete()

        _GRADING_EXECUTOR.submit(
            _run_grading_task,
            attempt.pk, quiz.id, questions, answers, working_images,
            user.pk, has_subscription, parsed_started_at,
        )

        return Response({
            'id': attempt.id,
            'status': 'grading',
            'message': 'Quiz submitted! Grading in progress…',
            'is_guest': False,
        }, status=202)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def credits_status(request):
    user = request.user

    # Check subscription first
    expired_plan = None
    try:
        subscription = Subscription.objects.get(user=user)
        if subscription.is_valid:
            days_left = subscription.days_remaining
            expiry_warning = None
            if days_left <= 3:
                expiry_warning = f'⚠️ Your {subscription.plan.name} plan expires in {days_left} day{"s" if days_left != 1 else ""}! Renew now to keep learning.'
            elif days_left <= 7:
                expiry_warning = f'Your {subscription.plan.name} plan expires in {days_left} days.'
            return Response({
                'has_access': True,
                'quiz_credits': 'unlimited',
                'has_subscription': True,
                'subscription_status': 'active',
                'subscription_plan': subscription.plan.name,
                'subscription_expires': subscription.end_date,
                'days_remaining': days_left,
                'expiry_warning': expiry_warning,
                'message': f'{subscription.plan.name} - Unlimited access'
            })
        else:
            expired_plan = subscription.plan.name
    except Subscription.DoesNotExist:
        pass

    # Free tier: one quiz per day. `credits` is 1 or 0 for today, so the
    # existing `quiz_credits` response key keeps working for the frontend.
    available = user.free_quiz_available_today
    credits = 1 if available else 0

    # A former subscriber still gets the daily free quiz - say so rather than
    # letting them think access ended entirely.
    expiry_warning = None
    if expired_plan:
        if available:
            expiry_warning = (
                f'⚠️ Your {expired_plan} plan has ended - you still get one free '
                f'quiz a day. Subscribe to keep unlimited quizzes plus the AI '
                f'Tutor & Flash Cards.'
            )
        else:
            expiry_warning = f'⚠️ Your {expired_plan} plan has ended. Subscribe to keep learning.'

    return Response({
        'has_access': available,
        'quiz_credits': credits,
        'free_quiz_available_today': available,
        'has_subscription': False,
        'subscription_status': 'expired' if expired_plan else 'free_trial',
        'subscription_plan': None,
        'subscription_expires': None,
        'expiry_warning': expiry_warning,
        'message': (
            'Your free quiz for today is ready'
            if available
            else 'You have used today\'s free quiz - come back tomorrow, or subscribe'
        )
    })

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def get_attempt_results(request, attempt_id):
    """
    Get detailed results for an attempt
    
    GET /api/attempts/{attempt_id}/
    """
    
    try:
        attempt = Attempt.objects.get(id=attempt_id, student=request.user)
    except Attempt.DoesNotExist:
        return Response({'error': 'Attempt not found'}, status=status.HTTP_404_NOT_FOUND)
    
    return Response({
    'id': attempt.id,
    'quiz_title': attempt.quiz.title,
    'score': attempt.score,
    'total_questions': attempt.total_questions,
    'correct_answers': attempt.correct_answers,
    'total_marks_awarded': attempt.total_marks_awarded,  # ADD
    'total_max_marks': attempt.total_max_marks,  # ADD
    'passed': attempt.score >= attempt.quiz.passing_score,
    'passing_score': attempt.quiz.passing_score,
    'completed_at': attempt.completed_at,
    'detailed_feedback': attempt.detailed_feedback or {},
    'quiz_id': attempt.quiz.id  # ADD - for "Try Again" button
})

# ─── Student Views ────────────────────────────────────────────

class SubscriptionPlanListView(generics.ListAPIView):
    """GET /api/plans/ - list active plans (public)"""
    permission_classes = [AllowAny]
    queryset = SubscriptionPlan.objects.filter(is_active=True)
    serializer_class = SubscriptionPlanSerializer


class SubmitPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        plan_id    = request.data.get('plan_id')
        mpesa_code = request.data.get('mpesa_code', '').strip().upper()
        phone      = request.data.get('phone_number', '').strip()
        amount     = request.data.get('amount_paid')

        if not all([plan_id, mpesa_code, phone, amount]):
            return Response({'error': 'All fields required'}, status=400)

        try:
            plan = SubscriptionPlan.objects.get(id=plan_id, is_active=True)
        except SubscriptionPlan.DoesNotExist:
            return Response({'error': 'Plan not found'}, status=404)

        if PaymentRequest.objects.filter(mpesa_code=mpesa_code).exists():
            return Response({'error': 'This M-Pesa code has already been submitted'}, status=400)

        PaymentRequest.objects.create(
            user=request.user,
            plan=plan,
            mpesa_code=mpesa_code,
            phone_number=phone,
            amount_paid=amount,
        )

        return Response({
            'message': 'Payment submitted! We will verify within 30 minutes.',
            'mpesa_code': mpesa_code,
            'status': 'pending',
        }, status=201)
class MyPaymentsView(generics.ListAPIView):
    """GET /api/payments/my/ - student's own payment history"""
    permission_classes = [IsAuthenticated]
    serializer_class = PaymentRequestSerializer

    def get_queryset(self):
        return PaymentRequest.objects.filter(user=self.request.user)


class SubscriptionStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        # Check active subscription first
        try:
            sub = Subscription.objects.get(user=user)
            if sub.is_valid:
                return Response({
                    'status': 'subscribed',
                    'has_access': True,
                    'plan': sub.plan.name,
                    'end_date': sub.end_date,
                    'days_remaining': sub.days_remaining,
                    'trial': False,
                })
        except Exception:
            pass

        if user.in_trial:
            from users.signals import TRIAL_QUIZZES
            return Response({
                'status': 'trial',
                'has_access': True,
                'plan': 'Free trial (full access)',
                'end_date': user.trial_end,
                'days_remaining': max(0, (user.trial_end - timezone.now()).days),
                'trial': True,
                'quizzes_used': user.trial_quizzes_used,
                'quizzes_total': TRIAL_QUIZZES,
            })

        # Free tier: one quiz per day
        if user.free_quiz_available_today:
            return Response({
                'status': 'free_trial',
                'has_access': True,
                'plan': 'Free daily quiz',
                'quiz_credits': 1,
                'free_quiz_available_today': True,
                'trial': True,
            })

        # Today's free quiz used, no subscription
        return Response({
            'status': 'expired',
            'has_access': False,
            'plan': None,
            'quiz_credits': 0,
            'free_quiz_available_today': False,
            'trial': False,
        })

# ─── Admin Views ──────────────────────────────────────────────

# ─── Admin: grading model health + cost measurement ──────────────────────────
_GRADING_PRICES = {  # USD per token (input, output); cache write 1.25x in, read 0.10x
    'claude-sonnet-4-6': (3 / 1e6, 15 / 1e6),
    'claude-opus-4-8':   (5 / 1e6, 25 / 1e6),
    'claude-opus-4-7':   (5 / 1e6, 25 / 1e6),
    'claude-haiku-4-5':  (1 / 1e6, 5 / 1e6),
    'claude-fable-5':    (10 / 1e6, 50 / 1e6),
}


@api_view(['GET'])
@permission_classes([IsAdminUser])
def admin_marker_status(request):
    """Backup balance and any marker that has run out or is refusing."""
    from .marker_alerts import status as marker_status
    return Response(marker_status())


@api_view(['GET'])
@permission_classes([IsAdminUser])
def admin_grading_health(request):
    """Grading model-health status for the custom admin dashboard."""
    from .ai_grading import grade_cache, marking_models, _prematch_mode
    models = marking_models()
    dead = None
    agree = disagree = 0
    try:
        dead = grade_cache.get('ai_grading:dead_model')
        agree = grade_cache.get('prematch:agree') or 0
        disagree = grade_cache.get('prematch:disagree') or 0
    except Exception:
        pass
    return Response({
        'healthy':        not dead,
        'dead_model':     dead,
        'grading_model':  models['marking'],
        'kiswahili_model': models['marking_kiswahili'],
        'prematch_mode':     _prematch_mode(),
        'prematch_agree':    agree,
        'prematch_disagree': disagree,
    })


@api_view(['POST'])
@permission_classes([IsAdminUser])
def admin_prematch_mode(request):
    """Toggle the scheme pre-match mode from the dashboard: off | shadow | live."""
    from .ai_grading import set_prematch_mode
    mode = set_prematch_mode(request.data.get('mode', 'off'))
    return Response({'prematch_mode': mode})


@api_view(['POST'])
@permission_classes([IsAdminUser])
def admin_grading_health_clear(request):
    """Clear the model-unavailable alert after updating the model."""
    from .ai_grading import grade_cache
    try:
        grade_cache.delete('ai_grading:dead_model')
    except Exception:
        pass
    return Response({'cleared': True})


@api_view(['POST'])
@permission_classes([IsAdminUser])
def admin_grading_cost(request):
    """Estimate grading cost for the marking route actually in use, at its
    provider's price. Spends NO credits: Anthropic's free token-counting
    endpoint when Claude marks, otherwise a character-count estimate."""
    from . import ai_grading as g
    from .generation import PRICES

    quiz_id     = request.data.get('quiz_id')
    sample_size = int(request.data.get('sample_size', 6) or 6)
    per_month   = int(request.data.get('quizzes_per_month', 20) or 20)
    kes         = float(request.data.get('kes_per_usd', 130) or 130)
    sub         = float(request.data.get('sub_price', 999) or 999)
    ASSUMED_OUTPUT = 350  # typical grading-feedback output size (tokens)

    quiz = (Quiz.objects.filter(pk=quiz_id).first() if quiz_id
            else Quiz.objects.filter(is_active=True).order_by('id').first())
    if not quiz:
        return Response({'error': 'No quiz found'}, status=404)

    all_qs = list(quiz.questions.all())
    ai_qs  = [q for q in all_qs if q.question_type != 'mcq']  # MCQs graded free
    sample = ai_qs[:max(1, sample_size)]

    route = g._marking_route('marking')
    model = route.model
    pin, pout = PRICES.get(model) or _GRADING_PRICES.get(model) or PRICES['gpt-6.1-terra']

    def input_tokens_for(q):
        """Free: count the real grading prompt's tokens (Anthropic's counter
        when Claude marks, else ~4 characters a token). Falls back to a rough
        estimate if the prompt cannot be built."""
        try:
            sw = g._is_kiswahili(q)
        except Exception:
            sw = False
        try:
            prompt = g._build_marking_prompt(q, (q.correct_answer or 'sample answer'), sw, False)
            prompt = prompt.replace(g._CACHE_BREAK, '')
            if route.provider == 'anthropic':
                try:
                    resp = g._get_claude().messages.count_tokens(
                        model=model, messages=[{'role': 'user', 'content': prompt}])
                    return int(resp.input_tokens)
                except Exception:
                    pass
            return max(1, len(prompt) // 4)
        except Exception:
            base = 1300  # the static instruction preamble (~1.24k tokens)
            txt = (getattr(q, 'question_text', '') or '') + str(getattr(q, 'correct_answer', '') or '')
            return base + len(txt) // 4

    counted, total_in = 0, 0
    for q in sample:
        try:
            total_in += input_tokens_for(q)
            counted += 1
        except Exception:
            pass
    if not counted:
        return Response({'error': 'Could not estimate cost.'}, status=500)

    avg_in       = total_in / counted
    per_q_kes    = (avg_in * pin + ASSUMED_OUTPUT * pout) * kes
    est_quiz_kes = per_q_kes * len(ai_qs)
    monthly      = est_quiz_kes * per_month
    return Response({
        'quiz_id': quiz.id, 'quiz_title': quiz.title,
        'total_questions': len(all_qs), 'ai_graded_questions': len(ai_qs),
        'sample_size': counted, 'model': str(route), 'free_estimate': True,
        'avg_input_tokens': round(avg_in), 'assumed_output_tokens': ASSUMED_OUTPUT,
        'est_cost_per_quiz_kes': round(est_quiz_kes, 2),
        'quizzes_per_month': per_month,
        'est_monthly_kes': round(monthly),
        'sub_price': round(sub),
        'pct_of_revenue': round(monthly / sub * 100, 1) if sub else 0,
        'margin_kes': round(sub - monthly),
    })


class AdminPaymentListView(generics.ListAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = PaymentRequestSerializer

    def get_queryset(self):
        qs = PaymentRequest.objects.all().select_related('user', 'plan')
        status_filter = self.request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)
        return qs
class AdminVerifyPaymentView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        try:
            payment = PaymentRequest.objects.get(pk=pk)
        except PaymentRequest.DoesNotExist:
            return Response({'error': 'Payment not found'}, status=404)

        if payment.status != 'pending':
            return Response({'error': f'Payment is already {payment.status}'}, status=400)

        subscription = payment.approve(admin_user=request.user)
        try:
            from .sms import send_payment_confirmation
            send_payment_confirmation(
                phone_number=payment.phone_number,
                username=payment.user.username,
                plan_name=payment.plan.name,
                days=payment.plan.duration_days,
    )
        except Exception as e:
            _log.warning(f"SMS error: {e}")
        return Response({
            'message': 'Payment verified. Subscription activated.',
            'subscription_expires': subscription.end_date,
        })


class AdminRejectPaymentView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        reason = request.data.get('reason', '')
        try:
            payment = PaymentRequest.objects.get(pk=pk)
        except PaymentRequest.DoesNotExist:
            return Response({'error': 'Payment not found'}, status=404)
        payment.reject(admin_user=request.user, reason=reason)
        return Response({'message': 'Payment rejected.'})

from django.db.models import Avg, Count, Sum

from rest_framework import generics
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated


# ─────────────────────────────────────────────────────────────
#  HELPERS
# ─────────────────────────────────────────────────────────────

def make_join_code(length=6):
    chars = string.ascii_uppercase + string.digits
    while True:
        code = "".join(random.choices(chars, k=length))
        if not LiveSession.objects.filter(join_code=code).exists():
            return code


# ─────────────────────────────────────────────────────────────
#  CLASSROOMS
# ─────────────────────────────────────────────────────────────











# ─────────────────────────────────────────────────────────────
#  STUDENT JOIN & ANSWER (no auth required)
# ─────────────────────────────────────────────────────────────









# ─────────────────────────────────────────────────────────────
#  LEADERBOARD
# ─────────────────────────────────────────────────────────────



# ─────────────────────────────────────────────────────────────
#  REPORTS (teacher view)
# ─────────────────────────────────────────────────────────────




@api_view(['POST'])
# Legacy (ai_service.py is abandoned). Was open to the internet and spent
# API credit on every call; admin-only until it is removed.
@permission_classes([IsAdminUser])
def generate_quiz_questions(request):
    """
    POST /api/lessons/generate-questions/
    Generate quiz questions with AI for Kahoot-style classrooms
    Body: { grade, subject, topic, count }
    """
    from .ai_service import _call_ai, parse_ai_json
    
    grade = request.data.get('grade', 'Grade 7')
    subject = request.data.get('subject', 'Mathematics')
    topic = request.data.get('topic', '')
    count = int(request.data.get('count', 5))
    
    if not topic:
        return Response({'error': 'Topic is required'}, status=400)

    # Ground the questions in the knowledge bank (notes, past questions) when
    # the grade and learning area are known.
    ref = ""
    try:
        import re as _re
        from .knowledge import context_for
        g = _re.search(r"\d{1,2}", str(grade))
        subj = Subject.objects.filter(name__iexact=str(subject).strip()).first()
        if g and subj:
            ref, _ = context_for(subject=subj, grade=int(g.group()), query=str(topic),
                                 notes=3, questions=3, bank=0, max_chars=2500)
    except Exception:
        ref = ""
    ref = (f"\n{ref}\nBase the questions on this material (content and level); write every question "
           "new - never copy a past question.\n") if ref else ""

    prompt = f"""Generate {count} multiple-choice quiz questions for a {grade} {subject} quiz on: {topic}
{ref}
Return ONLY valid JSON:
{{
  "questions": [
    {{
      "text": "Question text?",
      "type": "mcq",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correct_index": 2,
      "points": 10
    }}
  ]
}}

Make questions appropriate for {grade} level."""

    try:
        result = parse_ai_json(_call_ai("", prompt, max_tokens=4096, task="ai_service-quiz"))
        return Response(result)
        
    except Exception as e:
        return Response({'error': str(e)}, status=500)


# ═══════════════════════════════════════════════════════════════
# M-PESA STK PUSH & FREE TRIAL
# ═══════════════════════════════════════════════════════════════

import logging
from django.views.decorators.csrf import csrf_exempt
from .intasend_api import INTERMEDIATE_STATES, IntaSendAPI, lookup_invoice as intasend_lookup_invoice

mpesa_logger = logging.getLogger('mpesa')

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def initiate_stk_push(request):
    """Initiate M-Pesa STK Push payment via IntaSend"""
    plan_id = request.data.get('plan_id')
    raw_phone = request.data.get('phone_number', '').strip()

    if not plan_id or not raw_phone:
        return Response({'error': 'plan_id and phone_number required'}, status=400)

    phone_number, phone_err = IntaSendAPI.normalize_phone(raw_phone)
    if phone_err:
        return Response({'error': phone_err}, status=400)

    try:
        plan = SubscriptionPlan.objects.get(id=plan_id, is_active=True)
    except SubscriptionPlan.DoesNotExist:
        return Response({'error': 'Plan not found'}, status=404)

    # Idempotency: block duplicate STK pushes for same user+plan within 3 minutes
    recent_cutoff = timezone.now() - timedelta(minutes=3)
    existing = PaymentRequest.objects.filter(
        user=request.user,
        plan=plan,
        status='pending',
        submitted_at__gte=recent_cutoff,
    ).first()
    if existing:
        return Response({
            'success': True,
            'message': 'Payment already initiated. Check your phone for the M-Pesa prompt.',
            'checkout_request_id': existing.checkout_request_id,
            'payment_request_id': existing.id,
        })

    # Refer a friend: worked out here, never taken from the browser.
    from . import referrals
    kind, referral, refused = referrals.discount_for(request.user, phone_number)
    amount = referrals.price(plan, kind)
    if kind and PaymentRequest.objects.filter(user=request.user, status='pending', discount_kes__gt=0,
                                              submitted_at__gte=recent_cutoff).exists():
        return Response({'error': 'An M-Pesa prompt is already waiting on your phone. Finish it, or try again '
                                  'in 3 minutes.'}, status=409)
    shown = request.data.get('expected_amount')
    if shown not in (None, '') and str(shown) != str(amount):
        why = ('This M-Pesa number has paid on StadiSpace before, so the new-friend discount does not apply. '
               if refused else 'The price has changed. ')
        return Response({'error': f'{why}The price is KES {amount}. Tap Pay again to continue.',
                         'amount': amount}, status=409)

    from django.core.cache import cache
    lock = f'stk:{request.user.id}'
    if not cache.add(lock, 1, 20):
        return Response({'error': 'One moment, your last request is still being sent.'}, status=409)

    api_ref = f'StadiSpace-{plan.slug}-{request.user.id}-{int(timezone.now().timestamp())}'

    intasend = IntaSendAPI()
    result = intasend.stk_push(
        phone_number=phone_number,
        amount=amount,
        api_ref=api_ref,
        name=request.user.get_full_name() or request.user.username,
        email=request.user.email or '',
    )

    if result.get('success'):
        payment_request = PaymentRequest.objects.create(
            user=request.user,
            plan=plan,
            phone_number=phone_number,
            amount_paid=amount,
            amount_due=amount,
            discount_kes=plan.price_kes - amount,
            discount_kind=kind,
            referral=referral,
            mpesa_code='',
            checkout_request_id=result['invoice_id'],
            merchant_request_id='',
            status='pending',
        )
        mpesa_logger.info(
            "IntaSend STK push initiated: user=%s plan=%s amount=%s invoice_id=%s",
            request.user.username, plan.name, amount, result['invoice_id'],
        )
        cache.delete(lock)
        return Response({
            'success': True,
            'message': 'STK Push sent. Enter your M-Pesa PIN.',
            'checkout_request_id': result['invoice_id'],
            'payment_request_id': payment_request.id,
        })
    else:
        mpesa_logger.warning("IntaSend STK push failed: %s", result)
        cache.delete(lock)
        return Response({'error': result.get('error', 'Failed to initiate payment')}, status=400)


@csrf_exempt
@api_view(['POST'])
@permission_classes([AllowAny])
def mpesa_callback(request):
    """IntaSend M-Pesa webhook - called by IntaSend after STK Push completes."""
    mpesa_logger.info("IntaSend callback received: %s", json.dumps(request.data, default=str))

    # Validate challenge secret so only IntaSend can trigger this endpoint
    challenge = os.getenv('INTASEND_CHALLENGE', '')
    if challenge and request.data.get('challenge') != challenge:
        mpesa_logger.warning("IntaSend callback: invalid challenge - rejected")
        return Response({'error': 'Invalid challenge'}, status=403)

    try:
        data = request.data

        # IntaSend may send a flat payload or nest fields under 'invoice'
        invoice_obj = data.get('invoice') or {}
        invoice_id = (
            data.get('invoice_id')
            or invoice_obj.get('invoice_id')
            or data.get('id')
            or invoice_obj.get('id')
        )
        state = (
            data.get('state')
            or invoice_obj.get('state')
            or ''
        ).upper().strip()

        payment_reference = (
            data.get('payment_reference')
            or data.get('mpesa_reference')
            or invoice_obj.get('mpesa_reference')
            or invoice_obj.get('payment_reference')
            or ''
        )
        amount_paid = (
            data.get('value')
            or data.get('amount')
            or invoice_obj.get('value')
            or invoice_obj.get('amount')
        )
        failed_reason = (
            data.get('failed_reason')
            or data.get('failed_code')
            or invoice_obj.get('failed_reason')
            or invoice_obj.get('failed_code')
            or ''
        )

        mpesa_logger.info(
            "IntaSend parsed: invoice_id=%s state=%s amount=%s ref=%s",
            invoice_id, state, amount_paid, payment_reference,
        )

        if not invoice_id:
            mpesa_logger.warning("IntaSend callback missing invoice_id in payload: %s", data)
            return Response({'message': 'ok'})

        # PENDING/PROCESSING are intermediate states - log and wait for final state
        if state in INTERMEDIATE_STATES:
            mpesa_logger.info("IntaSend intermediate state=%s for invoice=%s - waiting", state, invoice_id)
            return Response({'message': 'ok'})

        # Never act on what the request body CLAIMS. Anyone can POST to this
        # URL, so a body saying "COMPLETE" proves nothing. Ask IntaSend what
        # really happened and use ITS state, amount and reference instead.
        verified = _intasend_lookup_invoice(invoice_id)
        if verified is not None:
            state, api_amount, api_ref = verified
            amount_paid = api_amount if api_amount is not None else amount_paid
            payment_reference = api_ref or payment_reference
            if state in INTERMEDIATE_STATES or not state:
                mpesa_logger.info("IntaSend API says invoice=%s state=%s - waiting", invoice_id, state)
                return Response({'message': 'ok'})
        elif not (challenge and request.data.get('challenge') == challenge):
            # No API token to check with, and no shared secret proving the
            # sender is IntaSend: this callback could be forged. Leave the
            # payment pending - the learner's status poll, or an admin, will
            # settle it.
            mpesa_logger.error(
                "IntaSend callback for invoice=%s NOT applied: could not verify "
                "with IntaSend (set INTASEND_API_TOKEN and/or INTASEND_CHALLENGE)",
                invoice_id,
            )
            return Response({'message': 'ok'})

        with transaction.atomic():
            try:
                payment_request = (
                    PaymentRequest.objects
                    .select_for_update()
                    .select_related('plan', 'user')
                    .get(checkout_request_id=invoice_id)
                )
            except PaymentRequest.DoesNotExist:
                # Not a subscription payment - a live-lesson booking or a
                # single document bought from the library.
                from .live_views import confirm_booking_from_callback
                if confirm_booking_from_callback(invoice_id, state, payment_reference):
                    return Response({'message': 'ok'})
                from library.purchases import settle_from_callback
                if settle_from_callback(invoice_id, state, amount_paid, payment_reference):
                    return Response({'message': 'ok'})
                from .output_purchases import settle_from_callback as settle_output
                if settle_output(invoice_id, state, amount_paid, payment_reference):
                    return Response({'message': 'ok'})
                mpesa_logger.warning("No PaymentRequest for invoice_id=%s", invoice_id)
                return Response({'message': 'ok'})

            # Allow reprocessing if a previous intermediate/rejected callback arrived first
            if payment_request.status == 'verified':
                mpesa_logger.info(
                    "Already verified payment %s - skipping duplicate callback",
                    payment_request.id,
                )
                return Response({'message': 'ok'})

            if state in ('COMPLETE', 'CLEARING'):
                plan = payment_request.plan
                from . import referrals
                price = referrals.expected(payment_request)

                # Validate amount
                if amount_paid is not None:
                    try:
                        paid_int = int(float(amount_paid))
                    except (ValueError, TypeError):
                        paid_int = None
                    if paid_int is not None and paid_int < int(price):
                        mpesa_logger.error(
                            "Amount mismatch: paid=%s expected=%s invoice=%s user=%s",
                            amount_paid, price, invoice_id,
                            payment_request.user.username,
                        )
                        payment_request.status = 'rejected'
                        payment_request.rejection_reason = (
                            f'Amount paid ({amount_paid}) is less than the price ({price})'
                        )
                        payment_request.save()
                        return Response({'message': 'ok'})

                payment_request.mpesa_code = payment_reference or 'INTASEND_CONFIRMED'
                payment_request.status = 'verified'
                payment_request.verified_at = timezone.now()
                if amount_paid:
                    try:
                        payment_request.amount_paid = float(amount_paid)
                    except (ValueError, TypeError):
                        pass
                payment_request.admin_notes = 'Auto-verified via IntaSend callback'
                payment_request.save()

                user = payment_request.user
                start_date = timezone.now()
                end_date = start_date + timedelta(days=plan.duration_days)

                subscription, created = Subscription.objects.get_or_create(
                    user=user,
                    defaults={
                        'plan': plan,
                        'payment': payment_request,
                        'start_date': start_date,
                        'end_date': end_date,
                        'is_active': True,
                    }
                )

                if not created:
                    subscription.plan = plan
                    subscription.payment = payment_request
                    base_date = max(subscription.end_date, timezone.now())
                    subscription.end_date = base_date + timedelta(days=plan.duration_days)
                    subscription.is_active = True
                    subscription.save()
                referrals.on_paid(payment_request)

                mpesa_logger.info(
                    "Subscription activated: user=%s plan=%s until=%s receipt=%s",
                    user.username, plan.name, subscription.end_date, payment_reference,
                )

                # Send SMS confirmation (best effort)
                try:
                    from .sms import send_payment_confirmation, send_payment_confirmation_to_parent
                    send_payment_confirmation(
                        phone_number=payment_request.phone_number,
                        username=user.username,
                        plan_name=plan.name,
                        days=plan.duration_days,
                    )
                    if getattr(user, 'parent_phone', None):
                        send_payment_confirmation_to_parent(
                            parent_phone=user.parent_phone,
                            parent_name=getattr(user, 'parent_name', ''),
                            child_name=user.first_name or user.username,
                            plan_name=plan.name,
                            amount=amount_paid,
                            mpesa_code=payment_reference or 'N/A',
                        )
                except Exception as e:
                    mpesa_logger.warning("SMS send failed: %s", e)

                # Send payment receipt email (best effort)
                try:
                    from .emails import send_payment_receipt_email
                    send_payment_receipt_email(
                        user=user,
                        plan_name=plan.name,
                        amount=amount_paid,
                        mpesa_code=payment_reference or 'N/A',
                        days=plan.duration_days,
                    )
                except Exception as e:
                    mpesa_logger.warning("Email send failed: %s", e)

            else:
                # Terminal failure states: FAILED, CANCELLED, TIMEOUT, etc.
                payment_request.status = 'rejected'
                payment_request.rejection_reason = f'IntaSend state={state}: {failed_reason}'
                payment_request.save()
                mpesa_logger.info(
                    "Payment rejected: user=%s state=%s reason=%s",
                    payment_request.user.username, state, failed_reason,
                )

        return Response({'message': 'ok'})
    except Exception as e:
        mpesa_logger.exception("Unhandled error in intasend_callback: %s", e)
        return Response({'message': 'ok'})


def _intasend_lookup_invoice(invoice_id):
    """Kept for callers and tests that patch it; see intasend_api.lookup_invoice."""
    return intasend_lookup_invoice(invoice_id)


def _activate_payment(payment_request, amount_paid=None, payment_reference='INTASEND_POLLED'):
    """Activate subscription for a verified payment. Idempotent."""
    from datetime import timedelta
    plan = payment_request.plan
    payment_request.mpesa_code = payment_reference or 'INTASEND_POLLED'
    payment_request.status = 'verified'
    payment_request.verified_at = timezone.now()
    if amount_paid:
        try:
            payment_request.amount_paid = float(amount_paid)
        except (ValueError, TypeError):
            pass
    payment_request.admin_notes = 'Auto-verified via IntaSend status poll'
    payment_request.save()

    user = payment_request.user
    start_date = timezone.now()
    end_date = start_date + timedelta(days=plan.duration_days)

    subscription, created = Subscription.objects.get_or_create(
        user=user,
        defaults={
            'plan': plan,
            'payment': payment_request,
            'start_date': start_date,
            'end_date': end_date,
            'is_active': True,
        }
    )
    if not created:
        subscription.plan = plan
        subscription.payment = payment_request
        base_date = max(subscription.end_date, timezone.now())
        subscription.end_date = base_date + timedelta(days=plan.duration_days)
        subscription.is_active = True
        subscription.save()
    from .referrals import on_paid
    on_paid(payment_request)

    mpesa_logger.info(
        "Subscription activated via poll: user=%s plan=%s until=%s",
        user.username, plan.name, subscription.end_date,
    )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_payment_status(request, payment_request_id):
    """Check payment status - also polls IntaSend directly so webhook is not required."""
    try:
        payment_request = PaymentRequest.objects.select_related('plan', 'user').get(
            id=payment_request_id, user=request.user
        )
    except PaymentRequest.DoesNotExist:
        return Response({'error': 'Payment not found'}, status=404)

    # If still pending, ask IntaSend directly for the current invoice state
    if payment_request.status == 'pending' and payment_request.checkout_request_id:
        try:
            found = _intasend_lookup_invoice(payment_request.checkout_request_id)
            if found:
                state, amount, ref = found
                mpesa_logger.info("IntaSend poll: invoice=%s state=%s",
                                  payment_request.checkout_request_id, state)
                if state in ('COMPLETE', 'CLEARING'):
                    with transaction.atomic():
                        payment_request = PaymentRequest.objects.select_for_update().get(
                            id=payment_request_id
                        )
                        if payment_request.status == 'pending':
                            _activate_payment(payment_request, amount_paid=amount, payment_reference=ref)
                elif state in ('FAILED', 'CANCELLED', 'TIMEOUT'):
                    payment_request.status = 'rejected'
                    payment_request.rejection_reason = f'IntaSend poll state={state}'
                    payment_request.save()
        except Exception as e:
            mpesa_logger.warning("IntaSend poll error for invoice=%s: %s", payment_request.checkout_request_id, e)

    # Re-fetch after possible update
    payment_request.refresh_from_db()
    return Response({
        'status': payment_request.status,
        'plan': payment_request.plan.name,
        'amount': str(payment_request.amount_paid),
        'created_at': payment_request.submitted_at,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def check_quiz_access(request):
    """Check if user can start a quiz (credits + subscription)"""
    user = request.user
    
    has_subscription = False
    subscription_details = None
    
    try:
        subscription = Subscription.objects.get(user=user, is_active=True)
        if subscription.end_date >= timezone.now():
            has_subscription = True
            subscription_details = {
                'plan': subscription.plan.name,
                'days_remaining': (subscription.end_date - timezone.now()).days,
            }
    except Subscription.DoesNotExist:
        pass
    
    available = user.free_quiz_available_today
    has_subscription = has_subscription or getattr(user, "in_trial", False)
    can_access = has_subscription or available
    if has_subscription:
        message = 'Unlimited access (Subscribed)'
    elif available:
        message = 'Your free quiz for today is ready'
    else:
        message = 'You have used today\'s free quiz. Come back tomorrow, or subscribe!'

    return Response({
        'can_access': can_access,
        'message': message,
        'has_subscription': has_subscription,
        'subscription': subscription_details,
        'free_quizzes_remaining': 1 if available else 0,
        'free_quiz_available_today': available,
    })


@api_view(['POST'])
@permission_classes([IsAdminUser])
def test_email_sms(request):
    """Admin-only: test email and SMS sending, returns exact errors."""
    if not request.user.is_staff:
        return Response({'error': 'Admin only'}, status=403)

    results = {}

    # Test email
    try:
        from django.core.mail import send_mail
        from django.conf import settings
        send_mail(
            subject='StadiSpace Email Test',
            message='This is a test email from StadiSpace.',
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[request.user.email],
            fail_silently=False,
        )
        results['email'] = 'OK - sent to ' + request.user.email
    except Exception as e:
        results['email'] = f'FAILED: {e}'

    # Test SMS
    phone = request.data.get('phone') or getattr(request.user, 'parent_phone', None)
    if phone:
        try:
            from .sms import send_sms
            ok = send_sms(phone, 'StadiSpace SMS test message.')
            results['sms'] = 'OK' if ok else 'FAILED (check AT balance/credentials)'
        except Exception as e:
            results['sms'] = f'FAILED: {e}'
    else:
        results['sms'] = 'SKIPPED - pass phone in request body'

    return Response(results)
# ── Motivational Content ──────────────────────────────────────
from .models import MotivationalContent
from .serializers import MotivationalContentSerializer

class MotivationalContentListView(generics.ListAPIView):
    """Public endpoint - returns active motivational content, optionally filtered."""
    serializer_class = MotivationalContentSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        qs = MotivationalContent.objects.filter(is_active=True)
        content_type = self.request.query_params.get('type')
        category = self.request.query_params.get('category')
        grade = self.request.query_params.get('grade')

        if content_type:
            qs = qs.filter(content_type=content_type)
        if category:
            qs = qs.filter(category=category)
        if grade:
            try:
                g = int(grade)
                qs = qs.filter(grade_min__lte=g, grade_max__gte=g)
            except ValueError:
                pass
        return qs


from .serializers import MotivationalContentAdminSerializer

class MotivationalContentAdminListCreateView(generics.ListCreateAPIView):
    """Admin endpoint - list all (incl. inactive) & create motivational content."""
    serializer_class = MotivationalContentAdminSerializer
    permission_classes = [IsContentStaff]

    def get_queryset(self):
        return MotivationalContent.objects.all()

    def perform_create(self, serializer):
        serializer.save()


class MotivationalContentAdminDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Admin endpoint - retrieve / update / delete a single motivational item."""
    serializer_class = MotivationalContentAdminSerializer
    permission_classes = [IsContentStaff]

    def get_queryset(self):
        return MotivationalContent.objects.all()