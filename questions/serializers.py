import re

from rest_framework import serializers
from .models import (
    Subject, Topic, Substrand, Question, Quiz, Attempt, QuestionSet,
    SubscriptionPlan, PaymentRequest, LiveSession,
    LiveQuestion, StudentSession, StudentAnswer, Passage, QuestionPart,
    MotivationalContent,
)
from .permissions import is_content_staff


# ═══════════════════════════════════════════════════════════════
# ANSWER KEYS - never sent to someone who is about to sit the quiz
# ═══════════════════════════════════════════════════════════════
# The quiz endpoint is public (guests take free quizzes), so whatever
# QuestionSerializer returns is readable by anyone. The teacher-set answer
# keys are the most valuable thing StadiSpace owns; they go out only to
# content staff, or after an attempt has been submitted (the caller passes
# include_answers=True in the serializer context).

QUESTION_ANSWER_FIELDS = ("correct_answer", "worked_solution")
PART_ANSWER_FIELDS = ("correct_answer", "marking_scheme", "explanation")


def answers_allowed(context) -> bool:
    if context.get("include_answers"):
        return True
    request = context.get("request")
    return bool(request and is_content_staff(getattr(request, "user", None)))


def _cell_text(cell, key):
    v = cell.get(key) if isinstance(cell, dict) else None
    return v.strip() if isinstance(v, str) else ""


def _matching_config(rows):
    """Python twin of getMatchingConfig() in frontend quizzes/[id]/page.js:
    which column holds the answers of a two-column matching table, and how
    to read each row's answer. None when the table is not a matching table."""
    if len(rows) < 2 or len(rows[0] or []) != 2:
        return None
    data_rows = rows[1:]
    editable = {c for row in data_rows for c, cell in enumerate(row)
                if isinstance(cell, dict) and cell.get("e")}
    if len(editable) == 1:
        ec = next(iter(editable)); ic = 1 - ec
        def answer(row): return _cell_text(row[ec], "a") or _cell_text(row[ec], "v")
        if all(len(r) > ec and answer(r) for r in data_rows) and \
           all(len(r) > ic and _cell_text(r[ic], "v") for r in data_rows):
            return ec, answer
    if not editable:
        if all(_cell_text(r[0], "v") for r in data_rows) and \
           all(len(r) > 1 and _cell_text(r[1], "v") for r in data_rows):
            return 1, lambda row: _cell_text(row[1], "v")
    return None


def redact_table(table_data):
    """Strip the answers out of a table question but keep it answerable.

    Fill-in tables: blank cells lose their answer ("a"); the student types.
    Matching tables: the chips ARE the answers, so the student must see them
    - but not which row each belongs to. The answer column is blanked and the
    chips are sent as a separate shuffled `chip_pool`.
    """
    import copy, random
    if not isinstance(table_data, dict) or not isinstance(table_data.get("rows"), list):
        return table_data
    td = copy.deepcopy(table_data)
    rows = td["rows"]
    # Same rule as the quiz page: table_type "matching" OR matching-shaped.
    cfg = _matching_config(rows)
    if cfg is not None:
        ec, answer = cfg
        tokens = []
        for row in rows[1:]:
            tokens.extend(t.strip() for t in answer(row).split(",") if t.strip())
        td["chip_multi"] = len(tokens) != len(set(tokens)) or any(
            len([t for t in answer(r).split(",") if t.strip()]) > 1 for r in rows[1:])
        pool = sorted(set(tokens)) if td["chip_multi"] else tokens
        random.shuffle(pool)
        td["chip_pool"] = pool
        td["table_type"] = "matching"
        for row in rows[1:]:
            if isinstance(row[ec], dict):
                row[ec] = {**row[ec], "a": "", "v": "", "e": True}
    # A header-row cell with text is a column label, even when it was saved
    # as a fill-in cell by mistake ("Acidic Solution" / "Basic Solution"):
    # blanking it left learners with no column headings at all.
    if len(rows) > 1 and isinstance(rows[0], list):
        for cell in rows[0]:
            if isinstance(cell, dict) and cell.get("e") and str(cell.get("v") or "").strip():
                cell["e"] = False
                cell.pop("a", None)
    for row in rows:
        for cell in row:
            if isinstance(cell, dict) and cell.get("e"):
                cell.pop("a", None)
                cell["v"] = ""
    return td


def strip_answers(data):
    """Remove answer keys from one serialized question (dict), in place."""
    for f in QUESTION_ANSWER_FIELDS:
        data.pop(f, None)
    if data.get("table_data"):
        data["table_data"] = redact_table(data["table_data"])
    for part in data.get("parts") or []:
        for f in PART_ANSWER_FIELDS:
            part.pop(f, None)
        if part.get("table_data"):
            part["table_data"] = redact_table(part["table_data"])
    return data


# ═══════════════════════════════════════════════════════════════
# QUIZ SYSTEM SERIALIZERS
# ═══════════════════════════════════════════════════════════════
class QuestionPartSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuestionPart
        fields = [
            'id', 'part_label', 'question_text', 'question_type',
            'option_a', 'option_b', 'option_c', 'option_d',
            'correct_answer', 'max_marks', 'marking_scheme',
            'explanation', 'order', 'statement_subtype', 'table_data'
        ]
class SubstrandSerializer(serializers.ModelSerializer):
    """Sub-strand plus its KICD curriculum design data.

    The KICD fields are read-only here on purpose: they are quoted verbatim
    from the official design by `manage.py ingest_kicd`, and an API edit would
    silently break that provenance. Corrections go through Django admin.
    """
    topic_name = serializers.CharField(source='topic.name', read_only=True)
    grade = serializers.IntegerField(source='topic.grade', read_only=True)
    subject_name = serializers.CharField(source='topic.subject.name', read_only=True)
    question_count = serializers.SerializerMethodField()
    has_kicd_data = serializers.SerializerMethodField()

    class Meta:
        model = Substrand
        fields = [
            'id', 'name', 'slug', 'order', 'topic', 'topic_name',
            'grade', 'subject_name', 'question_count',
            # KICD curriculum design
            'kicd_code', 'learning_outcomes', 'inquiry_questions',
            'learning_experiences', 'core_competencies', 'values',
            'pertinent_issues', 'links_to_other_areas', 'suggested_duration',
            'resources', 'general_outcomes', 'rationale', 'kicd_source',
            'has_kicd_data',
        ]
        read_only_fields = [
            'kicd_code', 'learning_outcomes', 'inquiry_questions',
            'learning_experiences', 'core_competencies', 'values',
            'pertinent_issues', 'links_to_other_areas', 'suggested_duration',
            'resources', 'general_outcomes', 'rationale', 'kicd_source',
        ]

    def get_question_count(self, obj):
        return obj.questions.count()

    def get_has_kicd_data(self, obj):
        return bool(obj.learning_outcomes)


class PassageSerializer(serializers.ModelSerializer):
    class Meta:
        model = Passage
        fields = ['id', 'title', 'content', 'passage_type', 'author']
class SubjectSerializer(serializers.ModelSerializer):
    topic_count    = serializers.SerializerMethodField()
    question_count = serializers.SerializerMethodField()

    class Meta:
        model  = Subject
        fields = ['id', 'name', 'slug', 'description', 'icon', 'grades', 'topic_count', 'question_count']

    def get_topic_count(self, obj):
        grade = self.context.get('grade')
        if grade:
            return obj.topics.filter(grade=grade).count()
        return obj.topics.count()

    def get_question_count(self, obj):
        grade = self.context.get('grade')
        if grade:
            return Question.objects.filter(topic__subject=obj, topic__grade=grade).count()
        return Question.objects.filter(topic__subject=obj).count()

class TopicSerializer(serializers.ModelSerializer):
    """A Topic is a KICD strand. The assessment rubric is published per strand."""
    subject_name   = serializers.CharField(source='subject.name', read_only=True)
    question_count = serializers.SerializerMethodField()
    quiz_count     = serializers.SerializerMethodField()
    substrand_count = serializers.SerializerMethodField()
    outcome_count   = serializers.SerializerMethodField()

    class Meta:
        model  = Topic
        fields = ['id', 'name', 'slug', 'description', 'subject', 'subject_name',
                  'grade', 'order', 'question_count', 'quiz_count',
                  'kicd_code', 'assessment_rubric', 'substrand_count', 'outcome_count']
        read_only_fields = ['id', 'slug', 'subject_name', 'question_count',
                            'quiz_count', 'assessment_rubric', 'substrand_count',
                            'outcome_count']

    def get_question_count(self, obj):
        return obj.questions.count()

    def get_quiz_count(self, obj):
        return Quiz.objects.filter(
            subject=obj.subject,
            grade=obj.grade,
            quiz_type='topical',
            is_active=True
        ).count()

    def get_substrand_count(self, obj):
        return obj.substrands.count()

    def get_outcome_count(self, obj):
        return sum(len(s.learning_outcomes or []) for s in obj.substrands.all())
class QuestionSerializer(serializers.ModelSerializer):
    subject_name   = serializers.CharField(source='topic.subject.name', read_only=True)
    topic_name     = serializers.CharField(source='topic.name', read_only=True)
    grade          = serializers.IntegerField(source='topic.grade', read_only=True)
    substrand_name = serializers.CharField(source='substrand.name', read_only=True, default=None)
    question_image_url = serializers.SerializerMethodField()
    passage = PassageSerializer(read_only=True)
    parts   = QuestionPartSerializer(many=True, read_only=True)
    statement_schema_template = serializers.SerializerMethodField()

    class Meta:
        model  = Question
        fields = [
            'id', 'subject_name', 'topic_name', 'grade',
            'substrand', 'substrand_name',
            'question_text',
            'option_a', 'option_b', 'option_c', 'option_d',
            'correct_answer',
            'difficulty', 'question_type', 'max_marks', 'hint_on',
            'bloom_level', 'command_verb',
            'question_image_url',
            'passage',
            'parts',
            'worked_solution',
            'table_data',
            'statement_subtype',
            'statement_schema_template',
            'created_at',
        ]

    def get_question_image_url(self, obj):
        if not obj.question_image:
            return None
        try:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.question_image.url)
            return obj.question_image.url
        except:
            return None

    def to_representation(self, obj):
        data = super().to_representation(obj)
        if not answers_allowed(self.context):
            strip_answers(data)
        return data

    def get_statement_schema_template(self, obj):
        """Expose only headings/section-names so the blank student form uses the correct
        orientation. No row labels, no amounts - student still types everything."""
        if obj.question_type != 'financial_statement':
            return None
        schema = obj.marking_scheme
        if not schema or not isinstance(schema, dict):
            return None
        result = {'subtype': schema.get('subtype', '')}
        left = schema.get('left')
        right = schema.get('right')
        if isinstance(left, dict):
            result['leftHeading'] = left.get('heading', '')
        if isinstance(right, dict):
            result['rightHeading'] = right.get('heading', '')
        sections = schema.get('sections')
        if isinstance(sections, list):
            result['sectionNames'] = [
                s.get('name', '') for s in sections if isinstance(s, dict)
            ]
        return result


class PassageAdminSerializer(serializers.ModelSerializer):
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    class Meta:
        model = Passage
        fields = ['id', 'title', 'content', 'passage_type', 'subject', 'subject_name', 'grade', 'author', 'created_at']
        read_only_fields = ['id', 'subject_name', 'created_at']


class QuestionDetailSerializer(serializers.ModelSerializer):
    """Full detail - for admin/authoring and attempt review"""
    subject_name   = serializers.CharField(source='topic.subject.name', read_only=True)
    topic_name     = serializers.CharField(source='topic.name', read_only=True)
    grade          = serializers.IntegerField(source='topic.grade', read_only=True)
    subject        = serializers.IntegerField(source='topic.subject.id', read_only=True)
    substrand_name = serializers.CharField(source='substrand.name', read_only=True, default=None)
    question_image_url  = serializers.SerializerMethodField()
    question_image      = serializers.ImageField(required=False, allow_null=True, write_only=True)
    option_a_image_url  = serializers.SerializerMethodField()
    option_b_image_url  = serializers.SerializerMethodField()
    option_c_image_url  = serializers.SerializerMethodField()
    option_d_image_url  = serializers.SerializerMethodField()
    option_a_image      = serializers.ImageField(required=False, allow_null=True, write_only=True)
    option_b_image      = serializers.ImageField(required=False, allow_null=True, write_only=True)
    option_c_image      = serializers.ImageField(required=False, allow_null=True, write_only=True)
    option_d_image      = serializers.ImageField(required=False, allow_null=True, write_only=True)
    explanation_image_url = serializers.SerializerMethodField()
    explanation_image     = serializers.ImageField(required=False, allow_null=True, write_only=True)
    parts          = QuestionPartSerializer(many=True, read_only=True)
    passage        = PassageSerializer(read_only=True)
    passage_id     = serializers.IntegerField(write_only=True, required=False, allow_null=True)
    in_quizzes     = serializers.SerializerMethodField()
    hint           = serializers.SerializerMethodField()

    def get_hint(self, obj):
        h = getattr(obj, 'hint', None)      # no row: RelatedObjectDoesNotExist is an AttributeError
        return h.text if h else ''

    def validate(self, data):
        data = super().validate(data)
        if 'hint_on' not in self.initial_data:
            data.pop('hint_on', None)          # a form without the switch reads as False: leave it as it was
        topic = data.get('topic', getattr(self.instance, 'topic', None))
        sub = data.get('substrand', getattr(self.instance, 'substrand', None))
        if 'topic' in data and 'substrand' not in data and sub is not None and topic is not None                 and sub.topic_id != topic.pk:
            data['substrand'] = None           # strand changed: the old sub-strand no longer fits
        elif sub is not None and topic is not None and sub.topic_id != topic.pk:
            raise serializers.ValidationError({'substrand': 'That sub-strand belongs to a different strand.'})
        return data

    class Meta:
        model  = Question
        fields = [
            'id', 'topic', 'subject', 'subject_name', 'topic_name', 'grade',
            'substrand', 'substrand_name',
            'question_type',
            'question_text',
            'option_a', 'option_b', 'option_c', 'option_d',
            'option_a_image_url', 'option_b_image_url', 'option_c_image_url', 'option_d_image_url',
            'option_a_image', 'option_b_image', 'option_c_image', 'option_d_image',
            'correct_answer', 'correct_answers',
            'explanation', 'difficulty', 'marking_scheme',
            'bloom_level', 'command_verb',
            'explanation_image_url', 'explanation_image',
            'created_at', 'created_by',
            'question_image_url', 'question_image',
            'table_data', 'max_marks',
            'statement_subtype',
            'passage', 'passage_id',
            'parts',
            'in_quizzes', 'hint', 'hint_on',
        ]
        read_only_fields = [
            'id', 'subject', 'subject_name', 'topic_name', 'grade',
            'substrand_name', 'created_at', 'created_by', 'parts', 'passage',
            'in_quizzes',
        ]
        extra_kwargs = {
            'topic': {'required': True},
            'substrand': {'required': False, 'allow_null': True},
        }

    def _image_url(self, obj, field_name):
        img = getattr(obj, field_name, None)
        if not img:
            return None
        try:
            request = self.context.get('request')
            return request.build_absolute_uri(img.url) if request else img.url
        except Exception:
            return None

    def get_question_image_url(self, obj):
        return self._image_url(obj, 'question_image')

    def get_explanation_image_url(self, obj):
        return self._image_url(obj, 'explanation_image')

    def get_option_a_image_url(self, obj):
        return self._image_url(obj, 'option_a_image')

    def get_option_b_image_url(self, obj):
        return self._image_url(obj, 'option_b_image')

    def get_option_c_image_url(self, obj):
        return self._image_url(obj, 'option_c_image')

    def get_option_d_image_url(self, obj):
        return self._image_url(obj, 'option_d_image')

    def get_in_quizzes(self, obj):
        return list(obj.quizzes.values('id', 'title', 'grade')[:6])


class QuizListSerializer(serializers.ModelSerializer):
    subject_name    = serializers.CharField(source='subject.name', read_only=True)
    topic_name      = serializers.CharField(source='topic.name', read_only=True, allow_null=True)
    total_questions = serializers.IntegerField(source='questions.count', read_only=True)
    attempt_status  = serializers.SerializerMethodField()
    strands         = serializers.SerializerMethodField()
    kind            = serializers.SerializerMethodField()

    class Meta:
        model  = Quiz
        fields = [
            'id', 'title', 'description', 'subject', 'subject_name',
            'topic', 'topic_name', 'grade', 'total_questions',
            'duration_minutes', 'passing_score', 'is_active',
            'owner_type', 'available_to_teachers',
            'attempt_status', 'quiz_type',
            'term', 'set_number', 'created_at',
            'strands', 'kind',
        ]

    def get_strands(self, obj):
        """The strands this quiz covers, from its own questions (most questions
        first): [{"id", "name", "count"}]. Nobody has to tag quizzes by hand."""
        return quiz_strands(obj)

    def get_kind(self, obj):
        """'strand' (all questions from one strand) or 'exam' - an integrated
        assessment: several strands, or CAT/exam/assessment... by title or type."""
        return quiz_kind(obj, quiz_strands(obj))

    def get_attempt_status(self, obj):
        request = self.context.get('request')
        
        if not request or not request.user.is_authenticated:
            return None
    
        latest_attempt = Attempt.objects.filter(
            quiz=obj,
            student=request.user
        ).order_by('-started_at').first()
        
        if not latest_attempt:
            return None
        
        answered_count = len(latest_attempt.answers) if latest_attempt.answers else 0
        
        return {
            'id': latest_attempt.id,
            'status': latest_attempt.status,
            'score': latest_attempt.score,
            'total_marks_awarded': latest_attempt.total_marks_awarded,
            'total_max_marks': latest_attempt.total_max_marks,
            'answered_count': answered_count,
            'total_questions': obj.questions.count(),
            'completed_at': latest_attempt.completed_at,
        }


_EXAM_TITLE = re.compile(
    r"\b(cat|cats|exam|exams|examination|assessment|opener|mid[\s-]?term|end[\s-]?(?:of[\s-]?)?term|"
    r"mock|paper|kpsea|kjsea|kcse|joint|evaluation)\b", re.I)


def quiz_strands(quiz):
    cached = getattr(quiz, "_strands_cache", None)
    if cached is not None:
        return cached
    from collections import Counter
    rows = Counter(quiz.questions.exclude(topic=None).values_list("topic_id", "topic__name"))
    out = [{"id": tid, "name": name, "count": n} for (tid, name), n in rows.most_common()]
    if quiz.topic_id and all(s["id"] != quiz.topic_id for s in out):
        out.insert(0, {"id": quiz.topic_id, "name": quiz.topic.name, "count": 0})
    quiz._strands_cache = out
    return out


def quiz_kind(quiz, strands):
    if quiz.quiz_type == "exam" or _EXAM_TITLE.search(quiz.title or ""):
        return "exam"
    names = {(s["name"] or "").strip().lower() for s in strands}
    return "exam" if len(names) > 1 else "strand"     # not one strand = integrated


def set_quiz_questions(quiz, questions):
    """Store a quiz's questions in exactly this order. Order is the M2M row
    insertion order (see ordered_quiz_questions), and .set() leaves rows that
    already exist where they are - so a reorder needs the rows rewritten."""
    from django.db import transaction
    wanted = [q.pk for q in questions]
    current = list(Quiz.questions.through.objects.filter(quiz_id=quiz.pk)
                   .order_by('id').values_list('question_id', flat=True))
    if current == wanted:
        return
    with transaction.atomic():
        quiz.questions.clear()
        for q in questions:                 # one at a time: add(*many) doesn't keep order
            quiz.questions.add(q)


def ordered_quiz_questions(quiz):
    """Return a quiz's questions in the order they were ADDED (the order the
    creator selected them), not the Question model's default `-created_at`.
    Uses the M2M through table's auto-increment id = insertion order."""
    through = Quiz.questions.through
    ordered_ids = list(
        through.objects.filter(quiz_id=quiz.id)
        .order_by('id')
        .values_list('question_id', flat=True)
    )
    qmap = {
        q.id: q
        for q in quiz.questions
        .select_related('topic', 'topic__subject', 'passage')
        .prefetch_related('parts')
    }
    return [qmap[i] for i in ordered_ids if i in qmap]


class QuizDetailSerializer(serializers.ModelSerializer):
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    topic_name   = serializers.CharField(source='topic.name', read_only=True, allow_null=True)
    questions    = serializers.SerializerMethodField()

    class Meta:
        model  = Quiz
        fields = [
            'id', 'title', 'description', 'subject_name',
            'topic_name', 'grade', 'questions',
            'duration_minutes', 'passing_score'
        ]

    def get_questions(self, obj):
        return QuestionSerializer(
            ordered_quiz_questions(obj), many=True, context=self.context
        ).data


class AdminQuizDetailSerializer(serializers.ModelSerializer):
    """What the admin quiz editor loads: every setting it edits, and each
    question in full (type, difficulty, marks, strand, sub-strand)."""
    subject_name = serializers.CharField(source='subject.name', read_only=True)
    topic_name   = serializers.CharField(source='topic.name', read_only=True, allow_null=True)
    questions    = serializers.SerializerMethodField()

    class Meta:
        model  = Quiz
        fields = [
            'id', 'title', 'description', 'subject', 'subject_name', 'topic', 'topic_name',
            'grade', 'questions', 'duration_minutes', 'passing_score', 'is_active',
            'owner_type', 'available_to_teachers', 'quiz_type', 'term', 'set_number',
            'created_at', 'updated_at',
        ]

    def get_questions(self, obj):
        return QuestionDetailSerializer(
            ordered_quiz_questions(obj), many=True, context=self.context
        ).data


class QuizCreateUpdateSerializer(serializers.ModelSerializer):
    """For creating/updating quizzes - accepts question IDs"""
    questions = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=Question.objects.all(),
        required=False
    )
    question_ids = serializers.ListField(
        child=serializers.IntegerField(),
        write_only=True,
        required=False
    )

    class Meta:
        model  = Quiz
        fields = [
            'id', 'title', 'description', 'subject', 'topic',
            'grade', 'duration_minutes', 'passing_score',
            'is_active', 'questions', 'question_ids', 'owner_type', 'available_to_teachers',
            'quiz_type', 'term', 'set_number',
        ]

    def validate(self, data):
        if 'subject' not in data and not self.instance:
            raise serializers.ValidationError({"subject": "This field is required."})

        # question_ids always takes priority - the spread quiz object may include
        # a stale `questions` list from the GET response which would otherwise win.
        # Preserve the given order (filter(id__in=...) would reorder by -created_at).
        if 'question_ids' in data:
            qmap = Question.objects.in_bulk(data['question_ids'])
            data['questions'] = [qmap[i] for i in data['question_ids'] if i in qmap]

        return data

    def create(self, validated_data):
        validated_data.pop('question_ids', None)
        questions = validated_data.pop('questions', [])
        
        quiz = Quiz.objects.create(**validated_data)
        
        if questions:
            set_quiz_questions(quiz, questions)
        
        return quiz

    def update(self, instance, validated_data):
        validated_data.pop('question_ids', None)
        questions = validated_data.pop('questions', None)
        
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        
        if questions is not None:
            set_quiz_questions(instance, questions)
        
        return instance


class SubmitQuizSerializer(serializers.Serializer):
    quiz_id = serializers.IntegerField()
    answers = serializers.JSONField()


class AttemptSerializer(serializers.ModelSerializer):
    quiz_title   = serializers.CharField(source='quiz.title', read_only=True)
    subject_name = serializers.CharField(source='quiz.subject.name', read_only=True, default='')
    quiz_grade   = serializers.IntegerField(source='quiz.grade', read_only=True, default=None)
    student_name = serializers.CharField(source='student.username', read_only=True)

    class Meta:
        model  = Attempt
        fields = [
            'id', 'quiz', 'quiz_title', 'subject_name', 'quiz_grade',
            'student', 'student_name',
            'status', 'started_at', 'completed_at',
            'score', 'total_questions', 'correct_answers',
            'total_marks_awarded', 'total_max_marks'
        ]
        read_only_fields = ['student', 'started_at', 'score', 'total_questions', 'correct_answers', 'total_marks_awarded', 'total_max_marks']


class AttemptDetailSerializer(serializers.ModelSerializer):
    quiz              = serializers.SerializerMethodField()
    questions_review  = serializers.SerializerMethodField()
    detailed_feedback = serializers.SerializerMethodField()

    class Meta:
        model  = Attempt
        fields = [
            'id', 'quiz', 'student', 'status', 'started_at', 'completed_at',
            'answers', 'score', 'total_questions', 'correct_answers',
            'total_marks_awarded', 'total_max_marks', 'xp_earned',
            'questions_review', 'detailed_feedback',
        ]

    def get_quiz(self, obj):
        # The learner's own attempt: once it is submitted they may see the
        # key (the review page shows it). Never while still in progress.
        return QuizDetailSerializer(
            obj.quiz,
            context={**self.context, "include_answers": obj.status != "in_progress"},
        ).data

    def get_questions_review(self, obj):
        questions = ordered_quiz_questions(obj.quiz)  # match the quiz-taking order
        review = []
        for question in questions:
            student_answer = obj.answers.get(str(question.id))
            review.append({
                'question_id':    question.id,
                'question_text':  question.question_text,
                'option_a':       question.option_a,
                'option_b':       question.option_b,
                'option_c':       question.option_c,
                'option_d':       question.option_d,
                'student_answer': student_answer,
                'correct_answer': question.correct_answer,
                'is_correct':     student_answer == question.correct_answer,
                'explanation':    question.explanation,
            })
        return review

    def get_detailed_feedback(self, obj):
        return obj.detailed_feedback or {}


class QuestionSetSerializer(serializers.ModelSerializer):
    questions    = QuestionDetailSerializer(many=True, read_only=True)
    question_ids = serializers.ListField(child=serializers.IntegerField(), write_only=True)
    count        = serializers.IntegerField(source='questions.count', read_only=True)

    class Meta:
        model  = QuestionSet
        fields = ['id', 'name', 'description', 'questions', 'question_ids', 'count', 'created_at']

    def create(self, validated_data):
        question_ids = validated_data.pop('question_ids')
        question_set = QuestionSet.objects.create(**validated_data)
        question_set.questions.set(question_ids)
        return question_set


# ═══════════════════════════════════════════════════════════════
# SUBSCRIPTION & PAYMENTS
# ═══════════════════════════════════════════════════════════════

class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = [
            'id', 'name', 'slug', 'description', 'price_kes',
            'billing_period', 'duration_days',
            'max_quizzes_per_day', 'can_access_b2c',
            'can_access_analytics', 'can_download_pdf',
        ]


class SubmitPaymentSerializer(serializers.Serializer):
    plan_id = serializers.IntegerField()
    mpesa_code = serializers.CharField(max_length=20)
    phone_number = serializers.CharField(max_length=15)
    amount_paid = serializers.IntegerField()

    def validate_mpesa_code(self, value):
        return value.strip().upper()


class PaymentRequestSerializer(serializers.ModelSerializer):
    plan_name  = serializers.CharField(source='plan.name', read_only=True)
    plan_price = serializers.IntegerField(source='plan.price_kes', read_only=True)
    username   = serializers.CharField(source='user.username', read_only=True)
    email      = serializers.CharField(source='user.email', read_only=True)

    class Meta:
        model  = PaymentRequest
        fields = [
            'id','username','email','plan_name','plan_price',
            'mpesa_code','phone_number','amount_paid',
            'status','rejection_reason','submitted_at','verified_at','admin_notes',
        ]


# ═══════════════════════════════════════════════════════════════
# KAHOOT-STYLE CLASSROOMS (TEACHER PANEL)
# ═══════════════════════════════════════════════════════════════

class LiveQuestionSerializer(serializers.ModelSerializer):
    """For Kahoot-style live quiz questions"""
    class Meta:
        model = LiveQuestion
        fields = ['id', 'order', 'text', 'question_type', 'options', 'correct_index', 'points']



class ClassroomSerializer(serializers.ModelSerializer):
    """For Kahoot-style classrooms"""
    questions      = LiveQuestionSerializer(many=True, read_only=True)
    student_count  = serializers.SerializerMethodField()

    class Meta:
        model  = LiveSession
        fields = "__all__"
        read_only_fields = ["teacher", "join_code", "status", "created_at"]

    def get_student_count(self, obj):
        return obj.sessions.count()


class StudentAnswerSerializer(serializers.ModelSerializer):
    question_text = serializers.CharField(source="question.text", read_only=True)
    question_type = serializers.CharField(source="question.question_type", read_only=True)

    class Meta:
        model  = StudentAnswer
        fields = "__all__"
        read_only_fields = ["is_correct","points_awarded","ai_feedback","marked_at"]


class StudentSessionSerializer(serializers.ModelSerializer):
    answers        = StudentAnswerSerializer(many=True, read_only=True)
    classroom_name = serializers.CharField(source="classroom.name", read_only=True)
    subject        = serializers.CharField(source="classroom.subject", read_only=True)
    grade          = serializers.CharField(source="classroom.grade", read_only=True)

    class Meta:
        model  = StudentSession
        fields = "__all__"
        read_only_fields = ["total_score", "joined_at"]


class LeaderboardSerializer(serializers.ModelSerializer):
    class Meta:
        model  = StudentSession
        fields = ["id", "student_name", "total_score", "joined_at"]

class UserQuotaSerializer(serializers.Serializer):
    """Return user quota and subscription status"""
    quiz_credits = serializers.IntegerField()
    free_quizzes_used = serializers.IntegerField()
    has_subscription = serializers.BooleanField()
    subscription_plan = serializers.CharField(allow_null=True)
    subscription_expires = serializers.DateTimeField(allow_null=True)


class MotivationalContentSerializer(serializers.ModelSerializer):
    class Meta:
        model = MotivationalContent
        fields = ['id', 'content_type', 'category', 'title', 'preview', 'text', 'author']


class MotivationalContentAdminSerializer(serializers.ModelSerializer):
    class Meta:
        model = MotivationalContent
        fields = ['id', 'content_type', 'category', 'title', 'preview', 'text', 'author',
                  'is_active', 'grade_min', 'grade_max', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']