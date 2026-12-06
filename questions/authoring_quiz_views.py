from rest_framework import generics
from rest_framework.response import Response
from .models import Quiz  # ← ADD ClassQuizAssignment
from .serializers import AdminQuizDetailSerializer, QuizListSerializer, QuizCreateUpdateSerializer
from .permissions import IsContentStaff

class QuizListCreateView(generics.ListCreateAPIView):
    """
    GET  /api/admin/quizzes/ - List all quizzes (with filters)
    POST /api/admin/quizzes/ - Create new quiz
    """
    permission_classes = [IsContentStaff]
    
    def get_serializer_class(self):
        if self.request.method == 'POST':
            return QuizCreateUpdateSerializer
        return QuizListSerializer
    
    def get_queryset(self):
        queryset = Quiz.objects.all()
        
        # Filters
        subject_id = self.request.query_params.get('subject')
        if subject_id:
            queryset = queryset.filter(subject_id=subject_id)
        
        topic_id = self.request.query_params.get('topic')
        if topic_id:
            queryset = queryset.filter(topic_id=topic_id)
        
        grade = self.request.query_params.get('grade')
        if grade:
            queryset = queryset.filter(grade=grade)
        
        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(title__icontains=search)
        
        return queryset.order_by('-created_at')
    
    def perform_create(self, serializer):
        # The serializer attaches question_ids in the order they were picked.
        serializer.save(created_by=self.request.user)

class QuizDetailView(generics.RetrieveUpdateDestroyAPIView):
    """
    GET    /api/admin/quizzes/<id>/
    PUT    /api/admin/quizzes/<id>/
    DELETE /api/admin/quizzes/<id>/
    """
    permission_classes = [IsContentStaff]
    queryset = Quiz.objects.all()

    def get_serializer_class(self):
        if self.request.method in ('PUT', 'PATCH'):
            return QuizCreateUpdateSerializer
        return AdminQuizDetailSerializer

    def perform_update(self, serializer):
        serializer.save()          # the serializer stores question_ids in the given order


class QuizPublishView(generics.GenericAPIView):
    """
    POST /api/admin/quizzes/<id>/publish/
    Toggle quiz active status
    """
    permission_classes = [IsContentStaff]
    queryset = Quiz.objects.all()
    
    def post(self, request, pk):
        quiz = self.get_object()
        quiz.is_active = not quiz.is_active
        quiz.save()
        
        return Response({
            'id': quiz.id,
            'is_active': quiz.is_active,
            'message': f'Quiz {"published" if quiz.is_active else "unpublished"} successfully'
        })
    
    
