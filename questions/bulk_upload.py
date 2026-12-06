"""
BULK UPLOAD WITH IMAGE EXTRACTION
Automatically extracts images from PDFs/Word docs and links them to questions

SETUP:
pip install PyPDF2 python-docx Pillow PyMuPDF --break-system-packages
(No tesseract needed - OpenAI vision is used as fallback)
"""

import re
import json
from django.core.files.base import ContentFile
from django.db import transaction
from .models import Question, QuestionPart, Topic, Subject
import logging

_log = logging.getLogger(__name__)

# Reading scans and parsing questions (was Claude Sonnet 4; Anthropic is no
# longer paid for). OpenAI Terra reads images and whole PDFs.
AI_PROVIDER = "openai"
AI_MODEL = "gpt-6.1-terra"

# Image types the vision model takes as they are; others are converted to PNG.
_VISION_IMAGE_TYPES = ("png", "jpg", "jpeg", "webp", "gif")


def _vision_bytes(file_bytes, ext):
    """A PDF or a readable image as-is; BMP/TIFF and the like as PNG."""
    if ext == "pdf" or ext in _VISION_IMAGE_TYPES:
        return file_bytes
    import io
    from PIL import Image
    out = io.BytesIO()
    Image.open(io.BytesIO(file_bytes)).convert("RGB").save(out, format="PNG")
    return out.getvalue()


class BulkExamUploader:
    """
    Extracts questions AND images from uploaded files.
    Uses OpenAI vision as fallback when PDF/image extraction fails.
    """
    
    def __init__(self):
        self.extracted_images = []
    
    def process_upload(self, file, subject_id, grade, topic_id=None, created_by=None):
        """Main entry point - processes any file type"""
        
        self.extracted_images = []
        
        text = self._extract_text_from_file(file)
        _log.debug(f"=== EXTRACTED TEXT (first 500 chars): {text[:500] if text else 'EMPTY'}")
        _log.debug(f"=== EXTRACTED {len(self.extracted_images)} IMAGES")
        
        if not text:
            return {
                'success': False,
                'error': 'Could not extract text from file',
                'questions_created': 0
            }
        
        parsed_questions = self._parse_questions_with_ai(text, subject_id, grade)
        
        if not parsed_questions:
            return {
                'success': False,
                'error': 'Could not parse any questions from text',
                'questions_created': 0,
                'raw_text_preview': text[:500]
            }
        
        result = self._create_questions_in_db(
            parsed_questions, 
            subject_id, 
            grade, 
            topic_id, 
            created_by
        )
        
        return result
    
    def _extract_text_from_file(self, file):
        """Extract text AND images from PDF, Word, or Image"""
        
        filename = file.name.lower()
        
        if filename.endswith('.pdf'):
            return self._extract_from_pdf(file)
        
        elif filename.endswith(('.doc', '.docx')):
            return self._extract_from_word(file)
        
        elif filename.endswith(('.png', '.jpg', '.jpeg', '.bmp', '.tiff')):
            return self._extract_from_image(file)
        
        elif filename.endswith('.txt'):
            return file.read().decode('utf-8', errors='ignore')
        
        else:
            return None
    
    def _extract_from_pdf(self, file):
        """Extract text AND images from PDF using PyMuPDF, fallback to OpenAI vision"""
        try:
            import fitz  # PyMuPDF
            
            pdf_bytes = file.read()
            doc = fitz.open(stream=pdf_bytes, filetype="pdf")
            
            text = ""
            
            for page_num in range(len(doc)):
                page = doc[page_num]
                page_text = page.get_text()
                text += page_text + f"\n[PAGE {page_num + 1}]\n"

                image_list = page.get_images()
                for img_index, img in enumerate(image_list):
                    try:
                        xref = img[0]
                        base_image = doc.extract_image(xref)
                        image_bytes = base_image["image"]
                        self.extracted_images.append({
                            'bytes': image_bytes,
                            'page': page_num + 1,
                            'index': img_index,
                            'ext': base_image["ext"]
                        })
                        text += f"\n[IMAGE_{len(self.extracted_images)-1}]\n"
                    except Exception as e:
                        _log.warning(f"Failed to extract image {img_index} from page {page_num}: {e}")
            
            doc.close()
            
            clean_text = text.replace('CamScanner', '').replace('[PAGE', '').replace('[IMAGE_', '').strip()
            
            if len(clean_text) < 50:
                _log.info("PDF has no text, trying OpenAI vision...")
                file.seek(0)
                return self._extract_with_gemini_vision(file)
            
            return text
        
        except Exception as e:
            _log.warning(f"PDF extraction error: {e}")
            file.seek(0)
            return self._extract_with_gemini_vision(file)
    
    def _extract_from_word(self, file):
        """Extract text AND images from Word document"""
        try:
            import docx
            
            doc = docx.Document(file)
            text = ""
            
            for paragraph in doc.paragraphs:
                text += paragraph.text + "\n"

            for rel in doc.part.rels.values():
                if "image" in rel.target_ref:
                    try:
                        image_bytes = rel.target_part.blob
                        self.extracted_images.append({
                            'bytes': image_bytes,
                            'index': len(self.extracted_images),
                            'ext': rel.target_ref.split('.')[-1]
                        })
                        text += f"\n[IMAGE_{len(self.extracted_images)-1}]\n"
                    except Exception as e:
                        _log.warning(f"Failed to extract image from Word: {e}")

            return text
        
        except Exception as e:
            _log.warning(f"Word extraction error: {e}")
            return None
    
    def _extract_from_image(self, file):
        """Extract text from image using OpenAI vision."""
        try:
            text = self._extract_with_gemini_vision(file)
            if text:
                text += "\n[IMAGE_0]\n"
            return text
        except Exception as e:
            _log.warning(f"Image extraction error: {e}")
            file.seek(0)
            return self._extract_with_gemini_vision(file)
    
    def _extract_with_gemini_vision(self, file):
        """
        Use OpenAI vision to extract text from any image or PDF (scans
        included). Was Claude Vision; before that Gemini Vision.
        """
        try:
            _log.info("Extracting text via OpenAI vision...")
            from .generation import generate

            ext = file.name.split('.')[-1].lower()
            data = _vision_bytes(file.read(), ext)
            extracted = generate(
                "Extract ALL text from this exam paper exactly as it appears. "
                "Preserve question numbers, options (A, B, C, D), and all content. "
                "If there are diagrams or images, write [IMAGE] where they appear.",
                max_tokens=4096, provider=AI_PROVIDER, model=AI_MODEL,
                task="bulk_upload_read", images=[data])
            _log.info(f"OpenAI vision extracted {len(extracted)} characters")
            return extracted

        except Exception as e:
            _log.warning(f"OpenAI vision extraction error: {e}")
            return None
    
    def _parse_questions_with_ai(self, text, subject_id, grade):
        """Use OpenAI (AI_MODEL) to parse questions from raw text"""
        
        try:
            subject = Subject.objects.get(id=subject_id)
            subject_name = subject.name
        except Subject.DoesNotExist:
            subject_name = "General"
        
        prompt = f"""You are parsing questions from an exam paper for Kenyan CBC curriculum.

Subject: {subject_name}
Grade: {grade}

EXTRACTED TEXT:
{text}

🚨 RULE #1 - MCQ OPTIONS MUST BE COPIED WORD-FOR-WORD:
Copy each option EXACTLY as it appears in the text. Do NOT rephrase, correct, improve, or change a single word.
If the text says "B. Disobedience" then option_b MUST be "Disobedience" - not "Obedience", not "Defiance", not anything else.
This is the most important rule. Changing option text breaks the correct answer and explanation.

🚨 RULE #2 - EXPLANATION IS REQUIRED FOR EVERY QUESTION:
Every question MUST have a non-empty "explanation" field explaining why the correct answer is correct.
For MCQ: explain why the correct option is right AND briefly why the others are wrong.
Never leave explanation blank or null.

🚨 CRITICAL EXPONENT RULES:
- 32^1/5 means $32^{{\\frac{{1}}{{5}}}}$ NOT "32 and 1/5"
- 2^4 means $2^4$ NOT "2 to the 4"
- x^2/3 means $x^{{\\frac{{2}}{{3}}}}$ NOT "x squared divided by 3"

🔴 MATH FORMATTING RULES:
1. Fractions: $\\frac{{1}}{{3}}$ NOT 1/3
2. Exponents: $x^{{2}}$ or $32^{{\\frac{{1}}{{5}}}}$
3. Square roots: $\\sqrt{{x}}$
4. Greek: $\\theta$, $\\pi$

INSTRUCTIONS:
1. Identify ALL questions in the text
2. If a question has an [IMAGE_X] or [IMAGE] marker near it, note the image index (use 0 if just [IMAGE])
3. Determine question type:
   - mcq: ONLY if has clear A, B, C, D options
   - math: Calculations, equations, solving for x
   - structured: Single open-ended question requiring explanation
   - fill_blank: Fill in the blank
   - essay: Long-form written responses
   - multipart: Question that has sub-parts labeled (a), (b), (c) OR (i), (ii), (iii) OR a., b., c. etc.
     Use multipart ANY TIME a question number has lettered/roman-numeral sub-questions under it.
     Example triggers: "21 (a) ... (b) ... (c)", "3. a) ... b) ... c)", "Q5 i) ... ii) ... iii)"

4. FOR MCQ QUESTIONS:
   - Copy each option text EXACTLY as written - do not change any words
   - Set correct_answer to the LETTER only (A, B, C, or D)
   - explanation must explain why the correct letter is right

5. FOR MULTIPART QUESTIONS:
   - Set question_type to "multipart"
   - question_text = the stem/intro text shared by all parts (before part a)
   - Include a "parts" array, one object per sub-part
   - Each part has: part_label ("a", "b", "c" etc.), question_text, question_type (mcq/structured/math/fill_blank/essay), max_marks, correct_answer, explanation
   - For MCQ parts also include option_a, option_b, option_c, option_d
   - max_marks on the parent = sum of all parts' max_marks

6. FOR QUESTIONS WITH IMAGES:
   - Set "image_index" to the number in [IMAGE_X], or 0 for [IMAGE]

CRITICAL: Return ONLY valid JSON. No text before or after.

FORMAT:
{{
  "questions": [
    {{
      "question_number": "1",
      "question_type": "mcq",
      "question_text": "Question here",
      "option_a": "Exact option A text from the paper",
      "option_b": "Exact option B text from the paper",
      "option_c": "Exact option C text from the paper",
      "option_d": "Exact option D text from the paper",
      "correct_answer": "B",
      "explanation": "B is correct because... A is wrong because... C is wrong because...",
      "difficulty": "medium",
      "max_marks": 1
    }},
    {{
      "question_number": "2",
      "question_type": "math",
      "question_text": "Solve: 2x + 5 = 13",
      "correct_answer": "x = 4",
      "explanation": "Subtract 5 from both sides to get 2x = 8, then divide by 2 to get x = 4.",
      "difficulty": "medium",
      "max_marks": 2
    }},
    {{
      "question_number": "3",
      "question_type": "multipart",
      "question_text": "Study the diagram below and answer the questions that follow.",
      "difficulty": "medium",
      "max_marks": 6,
      "parts": [
        {{
          "part_label": "a",
          "question_type": "structured",
          "question_text": "Name the part labeled X.",
          "correct_answer": "The nucleus",
          "explanation": "The central part of the cell is the nucleus.",
          "max_marks": 2
        }},
        {{
          "part_label": "b",
          "question_type": "structured",
          "question_text": "State TWO functions of the part labeled Y.",
          "correct_answer": "1. Controls cell activities 2. Contains genetic material",
          "explanation": "The cell membrane controls what enters and leaves the cell.",
          "max_marks": 4
        }}
      ]
    }}
  ]
}}

REMEMBER:
- MCQs MUST have option_a through option_d copied VERBATIM from the source
- explanation is REQUIRED on every question and every part - never empty
- Use multipart for ANY question that has (a), (b), (c) or i), ii), iii) sub-questions
- Only include image_index if the question actually refers to an image
"""
        
        try:
            from .generation import generate

            raw_text = generate(prompt, max_tokens=8192, want_json=True, provider=AI_PROVIDER,
                                model=AI_MODEL, task="bulk_upload_parse")
            _log.debug(f"=== AI Response (first 500 chars): {raw_text[:500]}")

            cleaned = re.sub(r'```json\s*', '', raw_text)
            cleaned = re.sub(r'```\s*', '', cleaned)

            start = cleaned.find('{')
            if start == -1:
                _log.info("No JSON found in response")
                return []

            brace_count = 0
            end = start
            for i in range(start, len(cleaned)):
                if cleaned[i] == '{':
                    brace_count += 1
                elif cleaned[i] == '}':
                    brace_count -= 1
                    if brace_count == 0:
                        end = i + 1
                        break

            json_str = cleaned[start:end]
            result = json.loads(json_str)
            questions = result.get('questions', [])

            _log.debug(f"=== Parsed {len(questions)} questions")
            return questions
        
        except json.JSONDecodeError as e:
            _log.warning(f"JSON error: {e}")
            return []
        except Exception as e:
            _log.warning(f"AI error: {e}")
            import traceback
            traceback.print_exc()
            return []
    
    @transaction.atomic
    def _create_questions_in_db(self, questions_data, subject_id, grade, topic_id, created_by):
        """Create questions in database with images"""
        
        created_questions = []
        errors = []
        
        if not topic_id:
            subject = Subject.objects.get(id=subject_id)
            topic, _ = Topic.objects.get_or_create(
                subject=subject,
                grade=grade,
                name=f"Imported Questions - Grade {grade}",
                defaults={'slug': f'imported-grade-{grade}'}
            )
        else:
            topic = Topic.objects.get(id=topic_id)
        
        for q_data in questions_data:
            try:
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
                    marking_scheme=q_data.get('marking_scheme'),
                    created_by=created_by
                )

                # Create QuestionPart records for multipart questions
                if q_data.get('question_type') == 'multipart' and q_data.get('parts'):
                    for order, part in enumerate(q_data['parts']):
                        QuestionPart.objects.create(
                            parent_question=question,
                            part_label=part.get('part_label', str(order + 1)),
                            question_text=part.get('question_text', ''),
                            question_type=part.get('question_type', 'structured'),
                            option_a=part.get('option_a', ''),
                            option_b=part.get('option_b', ''),
                            option_c=part.get('option_c', ''),
                            option_d=part.get('option_d', ''),
                            correct_answer=part.get('correct_answer', ''),
                            explanation=part.get('explanation', ''),
                            max_marks=part.get('max_marks', 1),
                            marking_scheme=part.get('marking_scheme'),
                            order=order,
                        )

                # Attach image if question references one
                image_index = q_data.get('image_index')
                if image_index is not None and image_index < len(self.extracted_images):
                    img_data = self.extracted_images[image_index]
                    question.question_image.save(
                        f'question_{question.id}.{img_data["ext"]}',
                        ContentFile(img_data['bytes']),
                        save=True
                    )
                    _log.info(f"Attached image to question {question.id}")

                created_questions.append(question)
                _log.info(f"Created Q{question.id}: {question.question_text[:60]}")
            
            except Exception as e:
                _log.warning(f"Failed to create question: {e}")
                errors.append({
                    'question_number': q_data.get('question_number'),
                    'question_text': q_data.get('question_text', '')[:100],
                    'error': str(e)
                })
        
        return {
            'success': True,
            'questions_created': len(created_questions),
            'images_extracted': len(self.extracted_images),
            'questions': [
                {
                    'id': q.id,
                    'question_text': q.question_text[:100] + ('...' if len(q.question_text) > 100 else ''),
                    'type': q.question_type,
                    'has_options': bool(q.option_a and q.option_b),
                    'has_image': bool(q.question_image)
                }
                for q in created_questions
            ],
            'errors': errors
        }


# Django View
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status
from .permissions import IsContentStaff


class BulkUploadView(APIView):
    permission_classes = [IsContentStaff]
    
    def post(self, request):
        file = request.FILES.get('file')
        subject_id = request.data.get('subject')
        grade = request.data.get('grade')
        topic_id = request.data.get('topic')
        
        if not file or not subject_id or not grade:
            return Response(
                {'error': 'Missing required fields: file, subject, grade'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        uploader = BulkExamUploader()
        result = uploader.process_upload(
            file, 
            subject_id, 
            grade, 
            topic_id, 
            request.user
        )
        
        if result['success']:
            return Response(result, status=status.HTTP_201_CREATED)
        else:
            return Response(result, status=status.HTTP_400_BAD_REQUEST)