"""Learn how real Kenyan papers are SET from sample papers - by rules only.

No AI and no paid API anywhere in this module. Text comes from PyMuPDF (PDF)
or python-docx (Word); scanned pages are read with Tesseract OCR only when
the tesseract binary is installed, and are otherwise marked "needs a typed
copy" and skipped.

Each paper (tracked by file hash, so a re-run only reads new files) becomes a
PaperExemplar holding a PROFILE: sections and their order, instruction rules,
total marks and time, numbering, how marks are shown and spread, item types
(MCQ, matching, fill-in, true/false, tables, diagram-based, comprehension,
composition, practical...), diagrams and how questions refer to them,
command verbs and Bloom spread (the KICD verb table in tag_questions_kicd)
and the marking-scheme conventions when a scheme is present - plus abstract
item TEMPLATES built only from structure (type, marks, verbs), never text.

A KNEC paper (KNEC / KJSEA / KPSEA / KCSE / KILEA in its header) keeps only
that. An OWN (school or partner) paper also has its questions split out as
PaperCandidates for an admin to review; nothing is published automatically.

`guidance_for` puts up to two profiles in the generation prompt.
"""
from __future__ import annotations

import hashlib
import logging
import re
import shutil
import tempfile
from collections import Counter
from pathlib import Path

logger = logging.getLogger("generation")

PAPER_SUFFIXES = {".pdf", ".docx"}
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff"}
SUFFIXES = PAPER_SUFFIXES | IMAGE_SUFFIXES

# A page with less real text than this is a scan (a CamScanner page carries
# only the app's own name).
_SCAN_CHARS = 80

_KNEC = re.compile(
    r"kenya\s+national\s+examinations?\s+council|\bKNEC\b|\bKJSEA\b|\bKPSEA\b|"
    r"\bKCSE\b|\bKCPE\b|\bKILEA\b|\bKEPSEA\b", re.I)
_PUBLISHER = re.compile(r"\b(?:www\.)?([a-z0-9-]{3,}\.(?:co\.ke|com|org|net|ke))\b", re.I)
_SCHEME_NAME = re.compile(r"scheme|marking|\bms\b|answers?|\bkey\b", re.I)

ITEM_TYPES = ("mcq", "structured", "matching", "fill_in", "true_false", "table_data",
              "diagram_based", "map", "drawing", "practical", "comprehension", "composition",
              "other")
TYPE_LABEL = {"mcq": "multiple choice", "structured": "structured", "matching": "matching",
              "fill_in": "fill-in", "true_false": "true/false", "table_data": "table",
              "diagram_based": "diagram-based", "map": "map", "drawing": "drawing/plotting",
              "practical": "practical", "comprehension": "comprehension",
              "composition": "composition", "other": "other"}
# Which tag names an item when it has several.
_PRIMARY = ("composition", "comprehension", "mcq", "matching", "true_false", "fill_in",
            "practical", "map", "diagram_based", "drawing", "table_data", "structured", "other")


# ── files ────────────────────────────────────────────────────────────────────

def hash_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_hash(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def find_files(root) -> list[Path]:
    root = Path(root)
    if root.is_file():
        return [root]
    return sorted(p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in SUFFIXES
                  and not p.name.startswith("~$"))


def is_scheme_file(path) -> bool:
    return bool(_SCHEME_NAME.search(Path(path).stem.replace("_", " ")))


def parse_location(path, root) -> tuple[int | None, str]:
    """(grade, learning area) from sample-papers/<Grade N>/<Learning area>/file."""
    try:
        parts = Path(path).resolve().relative_to(Path(root).resolve()).parts[:-1]
    except ValueError:
        parts = Path(path).parts[:-1]
    grade, area = None, ""
    for i, part in enumerate(parts):
        m = re.fullmatch(r"\s*(?:grade|gr\.?|g)\s*(\d{1,2})\s*", part, re.I)
        if m:
            grade = int(m.group(1))
            area = parts[i + 1] if i + 1 < len(parts) else ""
    return grade, area


# ── learning area -> Subject ────────────────────────────────────────────────

def norm_area(name: str) -> str:
    t = re.sub(r"\([^)]*\)", " ", str(name or "").lower()).replace("&", " and ")
    t = re.sub(r"[^a-z0-9]+", " ", t)
    t = re.sub(r"\bpre ?technical\b", "pre technical", t)
    return re.sub(r"\s+", " ", t).strip()


_ALIASES = {
    "cre": "christian religious education",
    "ire": "islamic religious education",
    "hre": "hindu religious education",
    "maths": "mathematics", "math": "mathematics",
    "core maths": "core mathematics", "essential maths": "essential mathematics",
    "creative arts": "creative arts and sports",
    "pre technical": "pre technical studies", "pts": "pre technical studies",
    "science": "integrated science",
    "social studies and citizenship": "social studies",
    "ict": "information and communication technology",
    "computer science": "computer studies",
    "csl": "community service learning",
    "pe": "physical education", "physical education and sports": "physical education",
}


def _canonical(area: str, grade: int | None) -> str:
    key = norm_area(area)
    key = _ALIASES.get(key, key)
    # The junior-school design calls it Agriculture and Nutrition.
    if key == "agriculture" and grade and grade <= 9:
        key = "agriculture and nutrition"
    return key


def match_subject(grade: int | None, area: str):
    """The Subject this learning area means, or None when unknown or ambiguous.

    Subjects taught at this grade (they have topics there) win; with none, any
    Subject of that name. Plain "Mathematics" at senior school is ambiguous
    (Core or Essential) and is not guessed."""
    from questions.models import Subject

    key = _canonical(area, grade)
    if not key:
        return None
    if key == "mathematics" and grade and grade >= 10:
        return None
    subjects = list(Subject.objects.all())
    at_grade = set()
    if grade:
        at_grade = set(Subject.objects.filter(topics__grade=grade).values_list("pk", flat=True))

    def rank(s):
        return (0 if s.pk in at_grade else 1, s.pk)

    exact = [s for s in subjects if _canonical(s.name, grade) == key]
    if exact:
        return sorted(exact, key=rank)[0]
    loose = [s for s in subjects if key in _canonical(s.name, grade).split(" and ")
             or _canonical(s.name, grade) in key.split(" and ")]
    loose = [s for s in loose if s.pk in at_grade] or loose
    return loose[0] if len(loose) == 1 else None


# ── text extraction (free, local) ───────────────────────────────────────────

_TESS = None


def tesseract_available() -> bool:
    """True when pytesseract AND the tesseract binary are installed."""
    global _TESS
    if _TESS is None:
        try:
            import pytesseract
            pytesseract.get_tesseract_version()
            _TESS = True
        except Exception:
            _TESS = False
    return _TESS


def _ocr_langs() -> str:
    try:
        import pytesseract
        have = set(pytesseract.get_languages(config=""))
    except Exception:
        return "eng"
    return "+".join(l for l in ("eng", "swa") if l in have) or "eng"


def _ocr_image(img, psm=None) -> str:
    import pytesseract
    try:
        return pytesseract.image_to_string(img, lang=_ocr_langs(),
                                           config=f"--psm {psm}" if psm else "") or ""
    except Exception as e:
        logger.warning("paper_style OCR failed: %s", e)
        return ""


def _gutter(img):
    """x of the blank strip between two printed columns, or None for one column.
    Looks in the middle of the page for the widest strip with (almost) no ink
    and cuts down its centre, so no question number on either side is cut."""
    w, h = img.size
    px = img.load()
    y0, y1 = int(h * 0.18), int(h * 0.95)
    ys = range(y0, y1, 4)
    xs = range(int(w * 0.33), int(w * 0.67))
    ink = [sum(1 for y in ys if px[x, y] < 110) for x in xs]
    # Scan grain leaves a little ink everywhere; a gap has far less than text.
    limit = max(2, 0.3 * sorted(ink)[len(ink) // 2])
    band, best = None, None
    for x, dark in zip(xs, ink):
        clear = dark <= limit
        if clear:
            band = (band[0], x) if band else (x, x)
            if best is None or band[1] - band[0] > best[1] - best[0]:
                best = band
        else:
            band = None
    if best and best[1] - best[0] >= w * 0.006:
        return (best[0] + best[1]) // 2
    return None


def _ocr_page(page) -> str:
    """OCR one scanned page. Two-column papers are read one column at a time;
    read whole, tesseract mixes the columns' lines and drops question numbers."""
    import fitz
    from PIL import Image
    pix = page.get_pixmap(dpi=300, colorspace=fitz.csGRAY)
    img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
    del pix
    return _ocr_columns(img)


def _ocr_columns(img) -> str:
    x = _gutter(img)
    if x is None:
        return _ocr_image(img)
    return _ocr_image(img.crop((0, 0, x, img.height)), psm=4) + "\n" + \
        _ocr_image(img.crop((x, 0, img.width, img.height)), psm=4)


_OCR_JUNK_NUM = re.compile(r"^[\s_|‘’'`~\-—–.,:;•·]+(?=\d{1,2}\s*[.,)])")
_OCR_COMMA_NUM = re.compile(r"^(\s*\d{1,2}),(\s)")


def fix_ocr_text(text: str) -> str:
    """Repair what OCR does to question numbers: '_5.' -> '5.', '19, Which' ->
    '19. Which', and a number alone on its line joined to the line after it."""
    lines = text.splitlines()
    out = []
    k = 0
    while k < len(lines):
        ln = _OCR_COMMA_NUM.sub(r"\1.\2", _OCR_JUNK_NUM.sub("", lines[k]))
        m = re.match(r"^\s*(\d{1,2})\s*[.,)]?\s*$", ln)
        if m:
            nxt = next((j for j in range(k + 1, min(k + 3, len(lines))) if lines[j].strip()), None)
            if nxt is not None and re.match(r"^\s*[A-Z]", lines[nxt]):
                out.append(f"{m.group(1)}. {lines[nxt].strip()}")
                k = nxt + 1
                continue
        out.append(ln)
        k += 1
    return "\n".join(out)


def _figure_count(page) -> int:
    """Pictures on a typed page that are diagrams, not logos or a full-page scan."""
    area = abs(page.rect) or 1
    n = 0
    for img in page.get_images(full=True):
        try:
            rects = page.get_image_rects(img[0])
        except Exception:
            rects = []
        for r in rects:
            frac = abs(r) / area
            if 0.02 <= frac <= 0.85:
                n += 1
    return n


def extract_pdf(path, *, ocr=True) -> dict:
    import fitz
    doc = fitz.open(str(path))
    texts, scanned, ocred, figures = {}, [], 0, 0
    use_ocr = ocr and tesseract_available()
    for i, page in enumerate(doc, start=1):
        raw = page.get_text() or ""
        real = re.sub(r"camscanner|scanned with \w+", "", raw, flags=re.I).strip()
        if len(real) >= _SCAN_CHARS:
            figures += _figure_count(page)
            texts[i] = raw
            continue
        scanned.append(i)
        texts[i] = ""
        if use_ocr:
            t = fix_ocr_text(_ocr_page(page))
            if len(t.strip()) >= _SCAN_CHARS:
                texts[i], ocred = t, ocred + 1
    pages = len(doc)
    doc.close()
    return {"pages_text": [texts[n] for n in sorted(texts)], "pages": pages,
            "scanned_pages": len(scanned), "ocr_pages": ocred, "figures": figures}


def extract_docx(path) -> dict:
    import docx
    d = docx.Document(str(path))
    lines = [p.text for p in d.paragraphs]
    for t in d.tables:
        lines.append("[TABLE]")
        for row in t.rows:
            lines.append(" | ".join(c.text.strip() for c in row.cells))
    return {"pages_text": ["\n".join(lines)], "pages": None, "scanned_pages": 0, "ocr_pages": 0,
            "figures": len(d.inline_shapes)}


def extract_image(path, *, ocr=True) -> dict:
    text, ocred = "", 0
    if ocr and tesseract_available():
        from PIL import Image
        with Image.open(str(path)) as im:
            text = fix_ocr_text(_ocr_columns(im.convert("L")))
        ocred = 1 if text.strip() else 0
    return {"pages_text": [text], "pages": 1, "scanned_pages": 1, "ocr_pages": ocred, "figures": 0}


def extract(path, *, ocr=True) -> dict:
    suf = Path(path).suffix.lower()
    if suf == ".docx":
        return extract_docx(path)
    if suf in IMAGE_SUFFIXES:
        return extract_image(path, ocr=ocr)
    return extract_pdf(path, ocr=ocr)


_FURNITURE = re.compile(
    r"^\s*(?:page\s*\d+\s*(?:of\s*\d+)?|-?\s*\d{1,2}\s*-?|turn\s+over|geuza\s+ukurasa|"
    r"camscanner|scanned with .*|this is the last printed page.*|©.*)\s*$", re.I)


def clean_text(pages_text: list[str]) -> str:
    """Join pages, dropping running headers/footers (a line on many pages)."""
    seen = Counter()
    for t in pages_text:
        for ln in {l.strip() for l in t.splitlines() if l.strip()}:
            seen[ln] += 1
    repeat = max(3, (len(pages_text) + 1) // 2)
    out = []
    for t in pages_text:
        for ln in t.splitlines():
            s = ln.strip()
            if not s or _FURNITURE.match(s) or (len(pages_text) >= 3 and seen[s] >= repeat):
                continue
            out.append(ln.rstrip())
    return "\n".join(out)


# ── source ──────────────────────────────────────────────────────────────────

def detect_source_kind(text: str) -> str:
    """Every uploaded paper is the owner's own (set for their own learners), so
    it is always treated as 'own'. Use looks_like_knec() only as a label."""
    return "own"


def looks_like_knec(text: str) -> bool:
    """Informational only: the header names an exam body. Never changes handling."""
    return bool(_KNEC.search((text or "")[:6000]))


def detect_publisher(text: str) -> str:
    """A website printed two or more times (a running header or footer): a
    commercial publisher's paper."""
    counts: dict[str, int] = {}
    for m in _PUBLISHER.finditer(text or ""):
        d = m.group(1).lower()
        if not d.startswith(("knec", "kicd", "education.go", "gmail", "yahoo")):
            counts[d] = counts.get(d, 0) + 1
    found = sorted((n, d) for d, n in counts.items() if n >= 2)
    return found[-1][1] if found else ""


def _exam_body(text: str) -> str:
    m = re.search(r"\b(KJSEA|KPSEA|KCSE|KCPE|KILEA|KEPSEA)\b", text[:6000], re.I)
    return m.group(1).upper() if m else ("KNEC" if _KNEC.search(text[:6000]) else "")


# ── parsing ─────────────────────────────────────────────────────────────────

_SCHEME_HEAD = re.compile(
    r"^\s*(?:marking\s+(?:scheme|guide|key)|answer\s+key|answers|mwongozo(?:\s+wa\s+\w+)?|"
    r"majibu)\b.*$", re.I | re.M)
_SECTION = re.compile(
    r"^\s*(SECTION|Section|SEHEMU|Sehemu|PART|Part)\s+([A-H]|[IVX]{1,4}|\d{1,2})\b[\s:.\-–]*(.{0,70})$")
_QNUM = re.compile(r"^\s*(?:Q(?:uestion)?\.?\s*|Swali\s+)?(\d{1,3})\s*[.)](?!\d)\s*(.*)$", re.I)
_MARKS = re.compile(
    r"\(\s*(\d{1,2}(?:\.\d)?|½)\s*(?:marks?|mks?|mk|alama|maks)\s*\)|"
    r"\[\s*(\d{1,2})\s*(?:marks?|mks?|alama)?\s*\]|"
    r"\balama\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:marks|mks)\b", re.I)
_INSTR_HEAD = re.compile(r"instructions?\s+to\s+(?:the\s+)?candidates|^\s*instructions\b|maagizo", re.I)
_INSTR_LINE = re.compile(
    r"candidate|spaces?\s+provided|write\s+your|answer\s+sheet|this\s+(?:paper|booklet)|booklet|"
    r"index\s+number|assessment\s+n|school\s+name|calculators?|mobile\s+phone|printed\s+pages|"
    r"karatasi\s+ya\s+majibu|kijitabu|penseli|kiduara|viduara|watahiniwa|mtahiniwa|"
    r"jibu\s+maswali\s+yote|fill\s+in\s+your|sign\b", re.I)
_OPTION_LINE = re.compile(r"^\s*\(?([A-D])\s*[.):]\s*\S")
_PART = re.compile(r"(?:^|\n)[ \t]*(?:\d{1,3}\s*[.)]\s*)?\(([a-h])\)|(?:^|\n)[ \t]*([a-h])\)\s", re.I)
_SUBPART = re.compile(r"\((i{1,3}|iv|vi{0,3}|ix|x)\)")
_FIG_WORD = r"(diagram|figure|fig\.|map|chart|graph|picture|photograph|illustration|drawing|sketch|mchoro|ramani|picha)"
_FIG_REF = re.compile(
    r"\b(study|use|look\s+at|observe|refer\s+to|examine|in|on|from|the)\s+(?:the\s+)?" + _FIG_WORD
    + r"(?:\s+(\d+|(?-i:[A-Z]))\b)?\s*(below|above|provided|shown|given)?", re.I)
_FIG_ANY = re.compile(r"\b" + _FIG_WORD + r"\b", re.I)


def split_scheme(text: str) -> tuple[str, str]:
    """(question paper, marking scheme) - the scheme starts at its heading,
    past the paper's own front matter."""
    floor = int(len(text) * 0.2)
    for m in _SCHEME_HEAD.finditer(text):
        if m.start() >= floor and len(m.group(0).strip()) < 90:
            return text[:m.start()], text[m.start():]
    return text, ""


_LOST_NUM = re.compile(r"^\s*[.,•·\-–_|]\s*([A-Z][a-z].*)$")
_LAST_OPTION = re.compile(r"(?:^|\s)\(?[CD]\s*[.):]\s*\S")


def _numbered_runs(lines: list[str]) -> list[list[tuple[int, int, str]]]:
    """Runs of sequentially numbered lines: [(line index, number, rest)].
    Scans lose a number now and then, so a run may skip up to 3 numbers, and
    a line like '. The following...' straight after a question's last option
    is taken as the question whose number was lost."""
    runs: list[list] = []
    guessed: set[int] = set()                         # line indexes whose number was inferred
    prev = ""
    for i, ln in enumerate(lines):
        m = _QNUM.match(ln)
        if not m:
            lost = _LOST_NUM.match(ln)
            if lost and runs and len(runs[-1]) >= 2 and _LAST_OPTION.search(prev):
                r = runs[-1]
                r.append((i, r[-1][1] + 1, lost.group(1)))
                guessed.add(i)
            if ln.strip():
                prev = ln
            continue
        prev = ln
        n, rest = int(m.group(1)), m.group(2)
        hit = None
        # The most recently started run wins: questions 1-3 after
        # instructions 1-3 own question 4.
        for r in reversed(runs):
            if r[-1][1] == n - 1:
                hit = r
                break
            if r[-1][0] in guessed and r[-1][1] == n:  # the guess was wrong: the real one is here
                r.pop()
                hit = r
                break
        if hit is None:
            for r in reversed(runs):
                if len(r) >= 3 and r[-1][1] < n <= r[-1][1] + 4:
                    hit = r
                    break
        if hit is not None:
            hit.append((i, n, rest))
        elif n == 1 or (n <= 3 and not runs):
            runs.append([(i, n, rest)])
    return runs


def _first_line(lines, i, rest):
    if rest.strip():
        return rest
    for ln in lines[i + 1:i + 4]:
        if ln.strip():
            return ln
    return ""


def find_items(text: str) -> tuple[list[dict], list[str]]:
    """Top-level questions: [{number, line, text}], and the instruction lines."""
    lines = text.splitlines()
    sections = [i for i, ln in enumerate(lines) if _SECTION.match(ln)]
    runs = _numbered_runs(lines)
    instructions, keep = [], []
    for r in runs:
        firsts = [_first_line(lines, i, rest) for i, _, rest in r]
        instr = sum(1 for f in firsts if _INSTR_LINE.search(f))
        before_sections = sections and r[-1][0] < sections[0]
        if (instr / len(r) >= 0.34 and len(r) <= 12) or before_sections:
            if not instructions:
                instructions = [f.strip() for f in firsts if f.strip()]
            continue
        keep.append(r)
    # A run nested inside a longer one (steps of a procedure) is not questions.
    keep.sort(key=len, reverse=True)
    final = []
    for r in keep:
        if len(r) < 2 and final:
            continue
        if any(o[0][0] < r[0][0] < o[-1][0] for o in final):
            continue
        final.append(r)
    marks = sorted((i, n) for r in final for i, n, _ in r)
    items = []
    for k, (i, n) in enumerate(marks):
        end = marks[k + 1][0] if k + 1 < len(marks) else len(lines)
        # Stop a block at the next section heading.
        for s in sections:
            if i < s < end:
                end = s
                break
        items.append({"number": n, "line": i, "text": "\n".join(lines[i:end]).strip()})
    if not instructions:
        for i, ln in enumerate(lines[:80]):
            if _INSTR_HEAD.search(ln):
                stop = min([s for s in sections if s > i] + [items[0]["line"] if items else i + 12, i + 12])
                instructions = [re.sub(r"^\s*\d{1,2}\s*[.)]\s*", "", l).strip()
                                for l in lines[i + 1:stop] if l.strip()]
                break
    return items, instructions[:10]


def _marks_in(text: str) -> list[float]:
    out = []
    for m in _MARKS.finditer(text):
        v = next(g for g in m.groups() if g)
        out.append(0.5 if v == "½" else float(v))
    return out


def _num(v):
    return int(v) if float(v).is_integer() else round(v, 1)


def _parts(block: str) -> list[dict]:
    hits = list(_PART.finditer(block))
    labels = [(m.group(1) or m.group(2)).lower() for m in hits]
    # Only a sequence a, b, c... counts.
    seq, want = [], "a"
    for m, lab in zip(hits, labels):
        if lab == want:
            seq.append(m)
            want = chr(ord(want) + 1)
    if len(seq) < 2:
        return []
    out = []
    for k, m in enumerate(seq):
        end = seq[k + 1].start() if k + 1 < len(seq) else len(block)
        t = block[m.end():end].strip()
        out.append({"label": (m.group(1) or m.group(2)).lower(), "text": t,
                    "marks": sum(_marks_in(t)), "subparts": len(set(_SUBPART.findall(t)))})
    return out


# Where the options start: a line opening with "A." / "(A)" / "A," (scans turn
# dots into commas), maybe after OCR crumbs like "_" or "|".
_OPTIONS_START = re.compile(r"(?m)^[\s_|\-–—.]*\(?A\s*[.,):]")
# One option marker anywhere on a line: "A. Gas B. Solid", "A.Cow", "(C) 16".
_OPT_MARK = re.compile(r"(?:^|(?<=\s))[_|\-–—]?\s*\(?([A-D])\s*[.,):](?=\s*\S)")


def _options(block: str) -> dict:
    """The A-D choices, however a scan laid them out: one per line, two per
    line ('A. Gas B. Solid'), or all four on one line."""
    start = _OPTIONS_START.search(block)
    if not start:
        return {}
    tail = block[start.start():]
    marks = [m for m in _OPT_MARK.finditer(tail)]
    seq, want = [], "ABCD"
    for m in marks:                         # keep markers in A, B, C, D order only
        if len(seq) < 4 and m.group(1) == want[len(seq)]:
            seq.append(m)
    if len(seq) < 2:
        return {}
    opts = {}
    for k, m in enumerate(seq):
        end = seq[k + 1].start() if k + 1 < len(seq) else len(tail)
        text = tail[m.end():end]
        if k + 1 == len(seq):               # the last option ends with its line (page footers follow)
            text = text.strip().split("\n", 1)[0]
        text = re.sub(r"\s+", " ", text).strip(" .,;:|_~'’-")
        if text:
            opts[m.group(1)] = text
    return opts


def _stem(block: str) -> str:
    """The question without its parts, options or marks."""
    t = re.sub(r"^\s*(?:Q(?:uestion)?\.?\s*|Swali\s+)?\d{1,3}\s*[.)]\s*", "", block, flags=re.I)
    cut = len(t)
    m = _PART.search(t)
    if m:
        cut = min(cut, m.start())
    ln = _OPTIONS_START.search(t)
    if ln:
        cut = min(cut, ln.start())
    return t[:cut].strip()


def _words(t: str) -> list[str]:
    return re.findall(r"[A-Za-z']+", t or "")


_BLOOM_ORDER = ("remember", "understand", "apply", "analyze", "evaluate", "create")


def _verb_rank():
    """Verb -> position in the KICD verb table (Bloom order)."""
    from questions.management.commands.tag_questions_kicd import VERBS
    return {v: (_BLOOM_ORDER.index(b), i) for i, (v, b, _) in enumerate(VERBS)}


def _verb(text, qtype=None):
    from questions.management.commands.tag_questions_kicd import classify
    flat = re.sub(r"\s+", " ", _MARKS.sub(" ", text or "")).strip()
    flat = re.sub(r"\bgiven\s+that\b", "If", flat, flags=re.I)   # not the verb "Give"
    return classify(flat, qtype)


def classify_item(block: str, *, mcq_paper=False, comprehension=False) -> dict:
    """Rule-based description of one top-level item. Structure only."""
    flat = re.sub(r"\s+", " ", block)
    low = flat.lower()
    opts = _options(block)
    parts = _parts(block)
    marks = sum(_marks_in(block))
    tags = set()
    if len(opts) >= 3 or (mcq_paper and (len(opts) >= 2 or not (parts or marks))):
        tags.add("mcq")
    if re.search(r"\bmatch\b|\boanisha\b|column\s+[ab12]\b|\blist\s+[ab]\b", low):
        tags.add("matching")
    if re.search(r"\w[ ,]*(?:_{3,}|\.{5,}|…{2,})[ ,]*\w|\bfill\s+in\b|\bjaza\s+(?:pengo|nafasi|mapengo)|"
                 r"complete\s+the\s+(?:sentence|statement|passage)", flat, re.I):
        tags.add("fill_in")
    if re.search(r"\btrue\s+or\s+false\b|\(\s*t\s*/\s*f\s*\)|\bkweli\s+au\s+si\s+kweli\b|"
                 r"\bkweli\s+au\s+uongo\b", low):
        tags.add("true_false")
    if re.search(r"\btable\s+(?:of|below|above|shows|showing|provided|given|\d)|\b(?:following|this|the\s+given)\s+table|"
                 r"\b(?:in|from|use|study|complete|copy)\s+the\s+table|\bjedwali\b|\[table\]", low) \
            or block.count(" | ") >= 3:
        tags.add("table_data")
    if _FIG_REF.search(flat) or re.search(r"\bdiagram\s+\d|\bfigure\s+\d|\bfig\.\s*\d", low):
        tags.add("diagram_based")
    if re.search(r"\bmap\b|\bramani\b|\bgrid\s+reference\b", low):
        tags.add("map")
    if re.search(r"\b(draw|sketch|plot|construct|chora)\b", low):
        tags.add("drawing")
    if re.search(r"\b(experiment|apparatus|practical|procedure|set[- ]up|investigation|"
                 r"tajriba|jaribio)\b", low):
        tags.add("practical")
    if comprehension:
        tags.add("comprehension")
    if re.search(r"\b(composition|essay|insha)\b|\bwrite\s+an?\s+(?:story|letter|speech|report|article|"
                 r"essay|composition)\b|\bandika\s+(?:insha|barua|hotuba|kumbukumbu|tawasifu)\b", low):
        tags.add("composition")
    if not tags & {"mcq", "composition"} and (parts or marks >= 2):
        tags.add("structured")
    if not tags:
        tags.add("other")
    primary = next(t for t in _PRIMARY if t in tags)

    stem = _stem(block)
    verbs = []
    if parts:
        for p in parts:
            verbs.append(_verb(p["text"]))
        # "Evaluate: (a) log 64 (b) log 625" - the verb sits in the stem.
        sv = _verb(stem) if stem else ("", "")
        verbs = [v if v[0] else sv for v in verbs]
    else:
        verbs.append(_verb(stem or flat, "mcq" if primary == "mcq" else None))
    stimulus = []
    first = re.split(r"(?<=[.!?:])\s+", re.sub(r"\s+", " ", stem))[0] if stem else ""
    if len(_words(stem)) >= 18 and not _verb(first)[0]:
        stimulus.append("scenario")
    if "table_data" in tags:
        stimulus.append("table")
    if "diagram_based" in tags or "map" in tags:
        stimulus.append("map" if "map" in tags else "diagram")
    if comprehension:
        stimulus.append("passage")
    if not marks:
        marks = 1 if tags & {"mcq", "true_false", "fill_in"} else 0
    return {"tags": sorted(tags), "primary": primary, "marks": marks, "parts": parts,
            "options": opts, "verbs": verbs, "stimulus": stimulus, "stem": stem}


_RANGE = re.compile(
    r"(?:questions?|maswali|swali\s+la)\s*(\d{1,3})\s*(?:to|-|–|hadi(?:\s+la)?|mpaka(?:\s+la)?)\s*(\d{1,3})",
    re.I)
_PASSAGE_CUE = re.compile(r"\b(read|soma|passage|extract|story|poem|dialogue|kifungu|shairi|taarifa|"
                          r"makala|hadithi|mazungumzo|comprehension|ufahamu)\b", re.I)


def comprehension_numbers(text: str) -> set[int]:
    out = set()
    for m in _RANGE.finditer(text):
        before = text[max(0, m.start() - 160):m.start()]
        a, b = int(m.group(1)), int(m.group(2))
        if _PASSAGE_CUE.search(before + m.group(0)) and 0 < b - a < 25:
            out.update(range(a, b + 1))
    return out


def _language(text: str) -> str:
    w = [x.lower() for x in _words(text[:20000])]
    sw = sum(w.count(x) for x in ("na", "ya", "kwa", "wa", "katika", "ni", "la", "za", "cha"))
    en = sum(w.count(x) for x in ("the", "of", "and", "to", "is", "in", "a", "for"))
    return "Kiswahili" if sw > en else "English"


def _time_allowed(text: str) -> str:
    head = text[:5000]
    m = re.search(r"\b(?:time|muda)\b\s*(?:allowed)?\s*[:\-–]?\s*"
                  r"((?:\d+\s*(?:hours?|hrs?|h\b|saa)\s*(?:\d+\s*(?:min\w*|dakika))?)|"
                  r"(?:saa\s*\d+(?:\s*(?:na\s*)?dakika\s*\d+)?)|(?:\d+\s*(?:min\w*|dakika)))",
                  head, re.I)
    return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""


def _total_marks(text: str) -> int | None:
    for ln in text[:5000].splitlines():
        if _SECTION.match(ln):
            continue
        m = re.search(r"(?:total|jumla|maximum)\D{0,25}?(\d{2,3})\s*(?:marks|mks|alama)|"
                      r"\balama\s*(?:zote|jumla)?\s*[:\-]?\s*(\d{2,3})\b|"
                      r"^\s*\(\s*(\d{2,3})\s*marks\s*\)\s*$", ln, re.I)
        if m:
            return int(next(g for g in m.groups() if g))
    return None


def _numbering(items, text) -> str:
    top = Counter()
    for it in items:
        first = it["text"].splitlines()[0]
        top["1)" if re.match(r"^\s*\d{1,3}\)", first) else "1."] += 1
    s = top.most_common(1)[0][0] if top else ""
    if re.search(r"(?m)^\s*(?:\d{1,3}\s*[.)]\s*)?\([a-h]\)", text):
        s += " (a)"
    elif re.search(r"(?m)^\s*[a-h]\)\s", text):
        s += " a)"
    if _SUBPART.search(text):
        s += " (i)"
    return s.strip()


def _marks_display(text) -> str:
    c = Counter()
    for m in _MARKS.finditer(text):
        g = m.group(0).lower()
        if g.startswith("[") :
            c["[n] after the item"] += 1
        elif "alama" in g:
            c["(alama n)" if g.startswith("(") else "alama n"] += 1
        elif "mk" in g:
            c["(n mks)"] += 1
        elif g.startswith("("):
            c["(n marks) at the end of each part"] += 1
        else:
            c["n marks"] += 1
    return c.most_common(1)[0][0] if c else ""


def scheme_conventions(scheme: str) -> list[str]:
    if not scheme.strip():
        return []
    s = scheme
    out = []
    if re.search(r"\bM\s?1\b", s) and re.search(r"\bA\s?1\b", s):
        out.append("method and accuracy marks (M1 A1)")
    if re.search(r"\bB\s?1\b", s):
        out.append("B1 marks for independent answers")
    if re.search(r"\bOWTTE\b|words\s+to\s+that\s+effect", s, re.I):
        out.append("accept answers in other words (OWTTE)")
    m = re.search(r"\bany\s+(two|three|four|five|2|3|4|5)\b", s, re.I)
    if m:
        out.append(f"'any {m.group(1).lower()}' points lists")
    if re.search(r"\b1\s*mark\s+(?:each|per)|\(1\s*mark\s+each\)|@\s*1|½\s*mark", s, re.I):
        out.append("a mark per correct point")
    if re.search(r"\b(accept|reject|award|do not award|ignore)\b", s, re.I):
        out.append("accept/reject notes for the marker")
    lines = [l for l in s.splitlines() if l.strip()]
    if sum(1 for l in lines if "=" in l or "→" in l) >= 8:
        out.append("full worked solutions, step by step, with the final answer and its marks")
    if len(re.findall(r"(?m)^\s*\d{1,3}\s*[.)]?\s*[A-D]\s*$", s)) >= 5:
        out.append("an answer key of option letters")
    if re.search(r"\b(excellent|very\s+good|fair|poor|level\s+[1-4]|kiwango|exceeds|meets|approaches)\b", s, re.I):
        out.append("level descriptors (rubric) for extended answers")
    if _marks_in(s):
        out.append("marks shown against each answer")
    return out


def _scheme_by_number(scheme: str) -> dict[int, str]:
    if not scheme.strip():
        return {}
    lines = scheme.splitlines()
    runs = _numbered_runs(lines)
    if not runs:
        return {}
    run = max(runs, key=len)
    out = {}
    for k, (i, n, _) in enumerate(run):
        end = run[k + 1][0] if k + 1 < len(run) else len(lines)
        out[n] = "\n".join(lines[i:end]).strip()
    return out


def _mcq_key(answer: str) -> str:
    m = re.match(r"^\s*\d{1,3}\s*[.)]?\s*\(?([A-D])\)?\b", answer or "")
    return m.group(1) if m else ""


def _diag_phrases(text) -> list[str]:
    c = Counter()
    for m in _FIG_REF.finditer(re.sub(r"\s+", " ", text)):
        lead, noun, num, where = m.group(1).lower(), m.group(2).lower(), m.group(3), (m.group(4) or "").lower()
        if lead in ("the", "in", "on", "from") and not (where or num):
            continue
        noun = {"fig.": "figure"}.get(noun, noun)
        if num:
            phrase = (f"{lead.capitalize()} {noun.capitalize()} N" if lead in ("study", "use", "refer to", "examine", "observe", "look at")
                      else f"{noun.capitalize()} N")
        else:
            phrase = ("" if lead in ("the", "in", "on", "from") else lead.capitalize() + " ") + f"the {noun} {where}"
        c[phrase.strip()] += 1
    return [p for p, _ in c.most_common(4)]


def _labelling(text) -> str:
    if re.search(r"label(?:l)?ed\s+[A-Z](?:\s*,\s*[A-Z])*\s*(?:,|and|to)\s*[A-Z]\b", text):
        return "parts labelled with letters (A, B, C)"
    if re.search(r"label(?:l)?ed\s+\d", text):
        return "parts labelled with numbers"
    if re.search(r"\blabel\b", text, re.I):
        return "learners label the parts"
    return ""


def _range(vals) -> str:
    vals = [v for v in vals if v]
    if not vals:
        return ""
    lo, hi = min(vals), max(vals)
    return f"{_num(lo)}" if lo == hi else f"{_num(lo)}-{_num(hi)}"


def _template(it: dict) -> str:
    c = it["c"]
    bits = [f"{TYPE_LABEL[c['primary']].capitalize()} item, {_num(c['marks']) or '?'} marks"]
    extra = [TYPE_LABEL[t] for t in c["tags"] if t not in (c["primary"], "structured", "other")]
    if extra:
        bits[0] += f" ({', '.join(extra)})"
    if c["stimulus"]:
        bits.append("built on a " + " and a ".join(c["stimulus"]))
    if c["parts"]:
        ps = []
        for p, (v, _) in zip(c["parts"], c["verbs"]):
            ps.append(f"({p['label']}) {v or 'answer'}" + (f" [{_num(p['marks'])}]" if p["marks"] else ""))
        bits.append("parts " + "; ".join(ps))
    elif c["verbs"] and c["verbs"][0][0]:
        bits.append(f"asks learners to {c['verbs'][0][0].lower()}")
    if c["primary"] == "mcq":
        bits.append(f"{len(c['options'])} options {'-'.join(sorted(c['options']))}")
    return "; ".join(bits)


def analyse_text(text: str, *, figures: int = 0, source_kind: str | None = None,
                 scheme_text: str = "") -> dict:
    """The PROFILE, item templates and (for own papers) candidate items."""
    paper, scheme = split_scheme(text)
    if scheme_text:
        scheme = (scheme + "\n" + scheme_text).strip()
    kind = source_kind or detect_source_kind(text)
    items, instructions = find_items(paper)
    comp = comprehension_numbers(paper)
    mcq_paper = bool(re.search(r"\bA\s*,\s*B\s*,\s*C\s*(?:and|na|or|au)\s*D\b|choose\s+the\s+correct|"
                               r"chagua\s+jibu|herufi\s+A", paper[:6000], re.I))
    for it in items:
        it["c"] = classify_item(it["text"], mcq_paper=mcq_paper, comprehension=it["number"] in comp)

    # sections
    lines = paper.splitlines()
    heads = [(i, _SECTION.match(ln)) for i, ln in enumerate(lines) if _SECTION.match(ln)]
    sections = []
    bounds = [h[0] for h in heads] + [len(lines)]
    for k, (i, m) in enumerate(heads):
        inside = [it for it in items if bounds[k] <= it["line"] < bounds[k + 1]]
        name = f"{m.group(1).capitalize()} {m.group(2)}"
        head_marks = _marks_in(m.group(3) or "") or _marks_in(" ".join(lines[i:i + 2])[:120])
        instr = ""
        for ln in lines[i + 1:i + 4]:
            if re.search(r"\b(answer|attempt|choose|jibu|chagua)\b", ln, re.I) and not _QNUM.match(ln):
                instr = ln.strip()
                break
        sections.append(_section_row(len(sections) + 1, name, inside, head_marks, instr, kind))
    if not sections and items:
        sections.append(_section_row(1, "Whole paper", items, [], "", kind))
    sections = [s for s in sections if s["count"]] or sections

    types = Counter()
    for it in items:
        types.update(it["c"]["tags"])
    blooms, verbs = Counter(), Counter()
    for it in items:
        for v, b in it["c"]["verbs"]:
            if v:
                verbs[v] += 1
            if b:
                blooms[b] += 1
    nb = sum(blooms.values()) or 1
    item_marks = [it["c"]["marks"] for it in items]
    part_marks = [p["marks"] for it in items for p in it["c"]["parts"]]
    total = _total_marks(paper)
    if total is None:
        sec_total = sum(s["marks_total"] or 0 for s in sections)
        total = _num(sec_total) if sec_total else (_num(sum(item_marks)) if any(item_marks) else None)
    diag_items = [it for it in items if {"diagram_based", "map"} & set(it["c"]["tags"])]
    kinds = Counter(m.group(1).lower().replace("fig.", "figure") for m in _FIG_ANY.finditer(paper))
    diag_tasks = Counter(v for it in diag_items for v, _ in it["c"]["verbs"] if v)
    stimuli = Counter(s for it in items for s in it["c"]["stimulus"])

    profile = {
        "title": "",
        "document_kind": "paper with marking scheme" if scheme.strip() and items else
                         ("marking scheme" if scheme.strip() else "question paper"),
        "language": _language(paper),
        "total_marks": total,
        "time_allowed": _time_allowed(paper),
        "item_count": len(items),
        "sections": sections,
        "item_types": {k: types.get(k, 0) for k in ITEM_TYPES},
        "marks_distribution": _marks_sentence(item_marks, part_marks),
        "stimulus_types": [s for s, _ in stimuli.most_common()],
        "diagrams": {"embedded": figures, "items": len(diag_items),
                     "kinds": [k for k, _ in kinds.most_common(5)],
                     "referencing": _diag_phrases(paper), "labelling": _labelling(paper),
                     "tasks": [v for v, _ in diag_tasks.most_common(5)]},
        "command_verbs": sorted((v for v, _ in verbs.most_common(10)),
                                key=lambda v: _verb_rank().get(v, (9, 0))),
        "bloom_spread": {b: round(100 * n / nb) for b, n in blooms.most_common()},
        "numbering": _numbering(items, paper),
        "marks_display": _marks_display(paper),
        "scheme_conventions": scheme_conventions(scheme),
        "instructions": _instruction_rules(instructions, paper) if kind == "knec" else instructions,
    }
    profile["setting_notes"] = _notes(profile, items)

    # Templates: one per primary type, then the biggest items.
    picked, seen = [], set()
    for it in sorted(items, key=lambda x: -x["c"]["marks"]):
        if it["c"]["primary"] not in seen:
            seen.add(it["c"]["primary"])
            picked.append(it)
    templates = [{"item_type": it["c"]["primary"], "marks": _num(it["c"]["marks"]),
                  "template": _template(it), "stimulus": ", ".join(it["c"]["stimulus"]),
                  "diagram": "yes" if {"diagram_based", "map"} & set(it["c"]["tags"]) else ""}
                 for it in sorted(picked[:6], key=lambda x: x["number"])]
    if kind == "knec":
        templates = knec_safe(templates, text)

    candidates = []
    if kind == "own":
        answers = _scheme_by_number(scheme)
        for it in items:
            c = it["c"]
            ans = answers.get(it["number"], "")
            data = {"tags": c["tags"], "parts": [{"label": p["label"], "marks": _num(p["marks"])}
                                                 for p in c["parts"]],
                    "scheme": ans[:4000], "needs_figure": bool({"diagram_based", "map"} & set(c["tags"]))}
            qtype = "mcq" if c["primary"] == "mcq" else "structured"
            if qtype == "mcq":
                data["options"] = {k: v[:500] for k, v in c["options"].items()}
                data["correct_answer"] = _mcq_key(ans)
            body = re.sub(r"^\s*(?:Q(?:uestion)?\.?\s*|Swali\s+)?\d{1,3}\s*[.)]\s*", "", it["text"], flags=re.I)
            if qtype == "mcq":
                body = c["stem"]
            candidates.append({"number": it["number"], "qtype": qtype, "question_text": body.strip()[:6000],
                               "marks": max(1, int(round(c["marks"] or 1))), "data": data})
    return {"source_kind": kind, "profile": profile, "sample_items": templates,
            "candidates": candidates, "scheme_found": bool(scheme.strip())}


_BASE = ("mcq", "composition", "comprehension", "matching", "true_false", "fill_in")


def _section_row(order, name, inside, head_marks, instr, kind):
    marks = [it["c"]["marks"] for it in inside]
    prim = Counter(it["c"]["primary"] for it in inside)
    base = Counter(it["c"]["primary"] if it["c"]["primary"] in _BASE else "structured" for it in inside)
    each = Counter(_num(m) for m in marks if m)
    return {"order": order, "name": name, "count": len(inside),
            "item_type": base.most_common(1)[0][0] if base else "",
            "item_mix": {k: v for k, v in prim.most_common()},
            "marks_each": each.most_common(1)[0][0] if each else None,
            "marks_range": _range(marks),
            "marks_total": _num(head_marks[0]) if head_marks else (_num(sum(marks)) if any(marks) else None),
            # KNEC wording is never kept, only that the section has an instruction.
            "instructions": (instr[:160] if kind != "knec" else
                             ", ".join(_instruction_rules([instr], instr)) if instr else "")}


_RULES = [
    (r"answer\s+all|jibu\s+maswali\s+yote|attempt\s+all", "answer all questions"),
    (r"answer\s+any\s+\w+|choose\s+any\s+\w+|jibu\s+maswali\s+\w+\s+tu", "choice of questions (answer any N)"),
    (r"spaces?\s+provided|nafasi\s+(?:uliyoachiwa|zilizoachwa)", "answers written in the spaces provided"),
    (r"answer\s+sheet|karatasi\s+ya\s+majibu|shade|kiduara|viduara", "answers shaded on a separate answer sheet"),
    (r"calculators?", "calculator rule stated"),
    (r"show\s+(?:all\s+)?(?:your\s+)?working|onyesha\s+hatua", "working must be shown"),
    (r"name|index|assessment\s+n|jina", "candidate details at the top"),
    (r"pages?|kurasa", "candidates check the printed pages"),
]


def _instruction_rules(instructions, paper) -> list[str]:
    blob = " ".join(instructions) or paper[:3000]
    return [label for pat, label in _RULES if re.search(pat, blob, re.I)]


def _marks_sentence(item_marks, part_marks) -> str:
    if not any(item_marks):
        return ""
    s = f"items carry {_range(item_marks)} marks"
    if any(part_marks):
        s += f"; parts carry {_range(part_marks)} marks"
    return s


def _notes(p, items) -> list[str]:
    notes = []
    secs = [s for s in p["sections"] if s["count"]]
    if len(secs) > 1:
        notes.append("Sections in order: " + "; ".join(
            f"{s['name']} - {s['count']} {TYPE_LABEL.get(s['item_type'], s['item_type'])} items"
            + (f" of {s['marks_range']} marks" if s["marks_range"] else "")
            + (f" ({s['marks_total']} marks)" if s["marks_total"] else "") for s in secs))
    n = len(items) or 1
    scen = sum(1 for it in items if "scenario" in it["c"]["stimulus"])
    if scen / n >= 0.3:
        notes.append(f"{round(100 * scen / n)}% of items open with a real-life scenario before the task")
    multi = [it for it in items if it["c"]["parts"]]
    if multi:
        notes.append(f"{len(multi)} items are split into parts (a), (b)... that build from recall to application")
    if p["diagrams"]["items"]:
        notes.append(f"{p['diagrams']['items']} items depend on a diagram, map or graph the paper prints")
    if p["item_types"].get("drawing"):
        notes.append(f"{p['item_types']['drawing']} items ask learners to draw, sketch or plot")
    if p["item_types"].get("comprehension"):
        notes.append(f"{p['item_types']['comprehension']} items are answered from a printed passage")
    if p["scheme_conventions"]:
        notes.append("Marking scheme: " + ", ".join(p["scheme_conventions"][:3]))
    return notes[:6]


def _shingles(text: str, n=8) -> set:
    w = re.findall(r"[a-z0-9]+", (text or "").lower())
    return {" ".join(w[i:i + n]) for i in range(len(w) - n + 1)}


def knec_safe(items, source_text) -> list:
    """Templates only, and none that repeats eight words of the paper in a row."""
    src = _shingles(source_text)
    out = []
    for it in items or []:
        if not isinstance(it, dict):
            continue
        it = {k: v for k, v in it.items() if k in ("item_type", "marks", "template", "stimulus",
                                                    "diagram", "scheme_style")}
        blob = " ".join(str(v) for v in it.values())
        if not it.get("template") or (_shingles(blob) & src):
            continue
        out.append(it)
    return out


# ── sub-strand matching for own-paper candidates ────────────────────────────

_STOP = set("""a an the and or of to in on for with by at from is are be was were this that these
those it its as into how what which why when who whom state name give list explain describe identify
two three four five one marks mark following below above using use your their his her they them you
learners learner should able shown show answer question questions diagram figure table write find
calculate determine each any all not can will would also other""".split())


def _tokens(t: str) -> set:
    out = set()
    for w in re.findall(r"[a-z]{3,}", (t or "").lower()):
        if w in _STOP:
            continue
        for suf in ("ing", "ies", "es", "ed", "s"):
            if w.endswith(suf) and len(w) - len(suf) >= 4:
                w = w[:-len(suf)]
                break
        out.add(w)
    return out


def substrand_index(subject, grade):
    from questions.models import Substrand
    if subject is None or not grade:
        return []
    out = []
    for s in Substrand.objects.filter(topic__subject=subject, topic__grade=grade).select_related("topic"):
        name = _tokens(s.name) | _tokens(s.topic.name)
        outs = _tokens(" ".join(str(o) for o in (s.learning_outcomes or [])))
        out.append((s, name, outs))
    return out


def match_substrand(text: str, index) -> tuple[object, float]:
    toks = _tokens(text)
    best, score = None, 0.0
    for s, name, outs in index:
        sc = 2 * len(toks & name) + len(toks & outs)
        if sc > score:
            best, score = s, float(sc)
    return (best, score) if score >= 2 else (None, score)


# ── one paper, end to end ───────────────────────────────────────────────────

NEEDS_TEXT_REASON = ("Scanned pages and no OCR engine (Tesseract) on this server - "
                     "upload a typed PDF or Word copy.")


def _looks_like_notes(text) -> bool:
    from questions.knowledge import looks_like_notes
    return looks_like_notes(text)


def _notes_title(text, grade, area) -> str:
    head = [l.strip() for l in text.splitlines()[:15] if 4 <= len(l.strip()) <= 90]
    return (head[0] if head else f"Grade {grade or '?'} {area} notes")[:255]


_PLAN_MARKS = re.compile(
    r"lesson\s+plan|scheme\s+of\s+work|key\s+inquiry\s+question|learning\s+experiences?|"
    r"lesson\s+development|specific\s+learning\s+outcomes?|learning\s+resources|"
    r"reflection\s+on\s+the\s+lesson|self[- ]evaluation|introduction\s*\(\s*\d+\s*min", re.I)


def looks_like_plans(text) -> bool:
    """A lesson plan or scheme of work: its tell-tale headings, repeatedly."""
    t = text or ""
    return len(_PLAN_MARKS.findall(t)) >= 4 and bool(re.search(r"lesson\s+plan|scheme\s+of\s+work", t, re.I))


def learn_file(path, *, grade, subject, area="", source_kind=None, scheme_text="", ocr=True,
               doc_kind="paper") -> dict:
    """Read and analyse one file. No DB writes. Returns
    {status, error, source_kind, publisher, title, profile, sample_items, candidates,
     doc_kind, text}. doc_kind: paper | notes | auto."""
    ex = extract(path, ocr=ocr)
    text = clean_text(ex["pages_text"])
    meta = {"pages": ex["pages"], "scanned_pages": ex["scanned_pages"], "ocr_pages": ex["ocr_pages"],
            "figures": ex["figures"], "ocr_available": tesseract_available()}
    pages = ex["pages"] or 1
    unread = ex["scanned_pages"] - ex["ocr_pages"]
    if len(text.strip()) < 200 or unread >= max(1, pages / 2):
        why = NEEDS_TEXT_REASON if unread else "No readable text in this file."
        return {"status": "needs_text", "error": why, "meta": meta,
                "source_kind": source_kind or (detect_source_kind(text) if text.strip() else "own")}
    if doc_kind == "plans" or (doc_kind == "auto" and looks_like_plans(text)):
        # Lesson plans and schemes of work teach the facilitator tools how
        # Kenyan teachers plan (knowledge.py, kind "plan").
        meta.update(publisher=detect_publisher("\n".join(ex["pages_text"])), partly_scanned=unread > 0)
        title = _notes_title(text, grade, subject.name if subject else area)
        return {"status": "learned", "error": "", "meta": meta, "publisher": meta["publisher"],
                "title": title, "doc_kind": "plans", "source_kind": source_kind or "own",
                "profile": {"title": title, "document_kind": "plans", "_meta": meta},
                "sample_items": [], "candidates": [], "scheme_found": False, "text": text}
    if doc_kind == "notes" or (doc_kind == "auto" and _looks_like_notes(text)):
        # Notes teach the knowledge bank (knowledge.py); there is no paper
        # layout to learn and no questions to review.
        meta.update(publisher=detect_publisher("\n".join(ex["pages_text"])), partly_scanned=unread > 0)
        title = _notes_title(text, grade, subject.name if subject else area)
        return {"status": "learned", "error": "", "meta": meta, "publisher": meta["publisher"],
                "title": title, "doc_kind": "notes", "source_kind": source_kind or "own",
                "profile": {"title": title, "document_kind": "notes", "_meta": meta},
                "sample_items": [], "candidates": [], "scheme_found": False, "text": text}
    res = analyse_text(text, figures=ex["figures"], source_kind=source_kind, scheme_text=scheme_text)
    res["doc_kind"] = "paper"
    res["text"] = text
    res["scheme_text"] = scheme_text
    kind = res["source_kind"]
    publisher = "" if kind == "knec" else detect_publisher("\n".join(ex["pages_text"]))
    meta.update(publisher=publisher, partly_scanned=unread > 0, scheme_found=res["scheme_found"])
    res["profile"]["title"] = _title(text, kind, grade, subject.name if subject else area)
    res["profile"]["_meta"] = meta
    index = substrand_index(subject, grade) if res["candidates"] else []
    for c in res["candidates"]:
        s, sc = match_substrand(c["question_text"] + " " + c["data"].get("scheme", "")[:400], index)
        c["substrand"], c["match_score"] = s, sc
    return {"status": "learned", "error": "", "meta": meta, "publisher": publisher,
            "title": res["profile"]["title"], **res}


def _title(text, kind, grade, area) -> str:
    if kind == "knec":
        body = _exam_body(text) or "KNEC"
        return f"{body} - Grade {grade or '?'} {area}".strip()
    head = [l.strip() for l in text.splitlines()[:25] if l.strip()]
    keep = [l for l in head if re.search(r"grade|term|exam|assessment|test|series|mid|end|opener|"
                                         r"mathematics|english|kiswahili|science|studies", l, re.I)
            and not re.search(r"name|sign|date|index|assessment\s+no", l, re.I)]
    return (" ".join(keep[:3]) or f"Grade {grade or '?'} {area}")[:255]


def save_learned(ex, res) -> None:
    """Store a learn_file result on a PaperExemplar (replacing its pending
    candidates; reviewed ones are kept)."""
    from questions.models import PaperCandidate, PaperExemplar
    ex.status = res["status"]
    ex.error = (res.get("error") or "")[:500]
    if not ex.kind_override and res.get("source_kind"):
        ex.source_kind = res["source_kind"]
    if res.get("doc_kind") in (PaperExemplar.PAPER, PaperExemplar.NOTES, PaperExemplar.PLANS):
        ex.doc_kind = res["doc_kind"]
    if res["status"] != PaperExemplar.LEARNED:
        ex.profile = {"_meta": res.get("meta") or {}}
        ex.sample_items = []
        ex.save()
        ex.chunks.all().delete()
        return
    ex.title = (res.get("title") or ex.title or "")[:255]
    ex.profile = res["profile"]
    ex.sample_items = res["sample_items"]
    ex.save()
    # Feed the knowledge bank (notes passages / questions with marking points).
    # The counts are always stored, so revive_stale knows this file was indexed.
    counts = {"notes": 0, "questions": 0, "unmatched": 0, "garbled": 0}
    try:
        from questions.knowledge import index_exemplar
        text = (res.get("text") or "") + (("\n\nMARKING SCHEME\n" + res["scheme_text"]) if res.get("scheme_text") else "")
        counts = index_exemplar(ex, text)
    except Exception as e:                  # a paper still teaches the generator without it
        logger.exception("knowledge indexing failed for exemplar %s: %s", ex.pk, e)
        counts["error"] = True
    ex.profile.setdefault("_meta", {})["knowledge"] = counts
    ex.save(update_fields=["profile"])
    ex.candidates.filter(status=PaperCandidate.PENDING).delete()
    if ex.doc_kind in (PaperExemplar.NOTES, PaperExemplar.PLANS):
        return
    if ex.source_kind == PaperExemplar.OWN and not res.get("skip_candidates"):
        done = set(ex.candidates.values_list("number", flat=True))
        PaperCandidate.objects.bulk_create([
            PaperCandidate(exemplar=ex, number=c["number"], qtype=c["qtype"],
                           question_text=c["question_text"], marks=c["marks"], data=c["data"],
                           substrand=c.get("substrand"), match_score=c.get("match_score") or 0)
            for c in res["candidates"] if c["number"] not in done and c["question_text"]])


def _scheme_sibling_text(path) -> str:
    if is_scheme_file(path):
        return ""
    out = ""
    for sib in find_files(path.parent):
        if sib != path and is_scheme_file(sib) and sib.suffix.lower() in PAPER_SUFFIXES:
            out += "\n" + clean_text(extract(sib, ocr=False)["pages_text"])
    return out


def ingest_file(path, root, *, force=False, dry_run=False, bank_publishers=False, ocr=True) -> dict:
    """Learn one file from the sample-papers folder. Returns a report row."""
    from questions.models import PaperExemplar

    path = Path(path)
    h = file_hash(path)
    grade, area = parse_location(path, root)
    subject = match_subject(grade, area)
    row = {"file": str(path), "hash": h[:12], "grade": grade, "area": area,
           "subject": subject.name if subject else None, "status": ""}
    existing = PaperExemplar.objects.filter(file_hash=h).first()
    retry = existing and existing.status == PaperExemplar.NEEDS_TEXT and tesseract_available()
    if existing and not force and not retry:
        row.update(status="unchanged", **_report(existing.profile, existing.source_kind,
                                                 existing.status, existing.error))
        return row
    if is_scheme_file(path) and any(not is_scheme_file(s) for s in find_files(path.parent) if s != path):
        row["status"] = "scheme (read with its paper)"
        return row
    res = learn_file(path, grade=grade, subject=subject, area=area,
                     source_kind=existing.source_kind if existing and existing.kind_override else None,
                     scheme_text=_scheme_sibling_text(path), ocr=ocr,
                     doc_kind="auto" if not existing or existing.doc_kind_auto else existing.doc_kind)
    row.update(_report(res.get("profile") or {"_meta": res.get("meta")}, res["source_kind"],
                       res["status"], res.get("error")))
    row["candidates"] = 0 if res.get("skip_candidates") else len(res.get("candidates") or [])
    row["matched"] = sum(1 for c in res.get("candidates") or [] if c.get("substrand"))
    if dry_run:
        row["status"] = f"would save ({res['status']})"
        return row
    ex = existing or PaperExemplar(file_hash=h, origin="folder")
    ex.grade, ex.subject, ex.subject_name = grade, subject, area[:120]
    ex.original_name = path.name[:255]
    if not ex.title:
        ex.title = path.stem[:255]
    save_learned(ex, res)
    row["status"] = ("re-learned" if existing else "learned") if res["status"] == "learned" else res["status"]
    return row


def _report(profile, kind, status, error="") -> dict:
    p = profile or {}
    meta = p.get("_meta") or {}
    d = p.get("diagrams") or {}
    return {"source_kind": kind, "learn_status": status, "error": error or "",
            "publisher": meta.get("publisher", ""),
            "pages": meta.get("pages"), "scanned_pages": meta.get("scanned_pages"),
            "sections": [f"{s.get('name')} ({s.get('count')})" for s in p.get("sections") or []],
            "item_types": {k: v for k, v in (p.get("item_types") or {}).items() if v},
            "diagrams": {"embedded": d.get("embedded", meta.get("figures", 0)), "items": d.get("items", 0),
                         "referencing": d.get("referencing") or []},
            "total_marks": p.get("total_marks"), "time": p.get("time_allowed"),
            "items": p.get("item_count")}


# ── background processing for uploads ───────────────────────────────────────

STALE_MINUTES = 15


MAX_FIGURES = 60
_MIN_FIG_PX = 120
_CAPTION = re.compile(r"^(fig(ure)?\.?|diagram|map|chart|graph|picture|mchoro|ramani|picha)\b", re.I)


def _pdf_figures(path, scans=False) -> list[tuple[int, bytes, str, int, int]]:
    """(page, bytes, ext, w, h) for every diagram printed on a typed page, read
    straight out of the PDF - no AI. Scanned pages (scans=True only): the area
    above each "Figure / Diagram" caption is cropped, which needs a second OCR
    pass - too heavy for the web server, so it is off there."""
    import fitz
    out, seen = [], set()
    doc = fitz.open(str(path))
    try:
        for pno, page in enumerate(doc, start=1):
            area = abs(page.rect) or 1
            raw = re.sub(r"camscanner|scanned with \w+", "", page.get_text() or "", flags=re.I).strip()
            if len(raw) >= _SCAN_CHARS:
                for img in page.get_images(full=True):
                    xref = img[0]
                    try:
                        rects = page.get_image_rects(xref)
                    except Exception:
                        rects = []
                    if not any(0.02 <= abs(r) / area <= 0.85 for r in rects):
                        continue
                    try:
                        info = doc.extract_image(xref)
                    except Exception:
                        continue
                    data = info.get("image") or b""
                    w, h = info.get("width", 0), info.get("height", 0)
                    hsh = hashlib.sha1(data).hexdigest()
                    if not data or w < _MIN_FIG_PX or h < _MIN_FIG_PX or hsh in seen:
                        continue
                    seen.add(hsh)
                    out.append((pno, data, info.get("ext") or "png", w, h))
            elif scans and tesseract_available():
                out += _scan_figures(page, pno, seen)
            if len(out) >= MAX_FIGURES:
                break
    finally:
        doc.close()
    return out[:MAX_FIGURES]


def _scan_figures(page, pno, seen) -> list:
    """Crop the picture above each caption line on a scanned page."""
    import io

    import fitz
    import pytesseract
    from PIL import Image
    pix = page.get_pixmap(dpi=150, colorspace=fitz.csGRAY)
    img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
    try:
        d = pytesseract.image_to_data(img, lang=_ocr_langs(), output_type=pytesseract.Output.DICT)
    except Exception:
        return []
    lines: dict = {}
    for i, word in enumerate(d.get("text") or []):
        if not str(word).strip():
            continue
        key = (d["block_num"][i], d["par_num"][i], d["line_num"][i])
        top, bottom = d["top"][i], d["top"][i] + d["height"][i]
        t0, b0, words = lines.get(key, (top, bottom, []))
        lines[key] = (min(t0, top), max(b0, bottom), words + [str(word)])
    rows = sorted((t, b, " ".join(w)) for t, b, w in lines.values())
    out = []
    for k, (top, bottom, text) in enumerate(rows):
        if not _CAPTION.match(text.strip()):
            continue
        above = [b for t, b, _ in rows[:k] if b < top - 10]
        start = max(above) + 6 if above else 0
        if top - start < 140:                     # no room for a picture
            continue
        crop = img.crop((0, start, img.width, top - 4))
        buf = io.BytesIO()
        crop.save(buf, format="PNG")
        data = buf.getvalue()
        hsh = hashlib.sha1(data).hexdigest()
        if hsh not in seen:
            seen.add(hsh)
            out.append((pno, data, "png", crop.width, crop.height))
    return out


def _docx_figures(path) -> list:
    import docx
    d = docx.Document(str(path))
    out, seen = [], set()
    for rel in d.part.rels.values():
        if "image" not in rel.reltype:
            continue
        try:
            part = rel.target_part
            data = part.blob
        except Exception:
            continue
        hsh = hashlib.sha1(data).hexdigest()
        if hsh in seen or len(data) < 2000:
            continue
        seen.add(hsh)
        ext = (part.partname.ext or "png").lower()
        w = h = 0
        try:
            import io

            from PIL import Image
            with Image.open(io.BytesIO(data)) as im:
                w, h = im.size
        except Exception:
            pass
        if w and (w < _MIN_FIG_PX or h < _MIN_FIG_PX):
            continue
        out.append((0, data, ext, w, h))
    return out[:MAX_FIGURES]


def extract_figures(ex, path, scans=False) -> int:
    """Store the diagrams in an uploaded file as KnowledgeFigures (replacing
    earlier ones). Never raises."""
    from django.core.files.base import ContentFile

    from questions.models import KnowledgeFigure
    try:
        suf = Path(path).suffix.lower()
        figs = _pdf_figures(path, scans) if suf == ".pdf" else _docx_figures(path) if suf == ".docx" else []
        for f in ex.figures.all():
            try:
                f.image.delete(save=False)
            except Exception:
                pass
        ex.figures.all().delete()
        for n, (pno, data, ext, w, h) in enumerate(figs, start=1):
            kf = KnowledgeFigure(exemplar=ex, page=pno, width=w, height=h)
            kf.image.save(f"{ex.file_hash[:16]}-{n}.{ext}", ContentFile(data), save=False)
            kf.save()
        return len(figs)
    except Exception as e:
        logger.warning("figure extraction failed for exemplar %s: %s", ex.pk, e)
        return 0


def process_exemplar(exemplar_id) -> None:
    """Read an uploaded paper (status Queued) and learn it. Never raises."""
    from library.models import read_file
    from questions.models import PaperExemplar

    ex = PaperExemplar.objects.filter(pk=exemplar_id).first()
    if ex is None:
        return
    ex.status, ex.error = PaperExemplar.READING, ""
    ex.save(update_fields=["status", "error", "updated_at"])
    tmp = None
    try:
        if not ex.file:
            raise ValueError("The uploaded file is missing.")
        suffix = Path(ex.original_name or ex.file.name).suffix.lower() or ".pdf"
        tmp = Path(tempfile.mkdtemp(prefix="paper-"))
        path = tmp / f"paper{suffix}"
        path.write_bytes(read_file(ex.file))
        res = learn_file(path, grade=ex.grade, subject=ex.subject, area=ex.subject_name,
                         source_kind=ex.source_kind if ex.kind_override else None,
                         doc_kind="auto" if ex.doc_kind_auto else ex.doc_kind)
        save_learned(ex, res)
        if res["status"] == PaperExemplar.LEARNED:
            extract_figures(ex, path)
    except Exception as e:
        logger.exception("paper_style: learning paper %s failed", exemplar_id)
        ex.status, ex.error = PaperExemplar.FAILED, f"{type(e).__name__}: {e}"[:500]
        ex.save(update_fields=["status", "error", "updated_at"])
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)


def start_processing(exemplar_id) -> None:
    import threading

    from django.conf import settings
    from django.db import connection

    if getattr(settings, "PAPER_STYLE_SYNC", False):
        process_exemplar(exemplar_id)
        return

    def _go():
        try:
            process_exemplar(exemplar_id)
        finally:
            connection.close()

    threading.Thread(target=_go, daemon=True, name=f"paper-style-{exemplar_id}").start()


def revive_stale() -> int:
    """Restart uploads left Queued/Reading by a restart. Called when the
    admin list loads, so no paper is stuck forever."""
    from datetime import timedelta

    from django.utils import timezone

    from questions.models import PaperExemplar
    cutoff = timezone.now() - timedelta(minutes=STALE_MINUTES)
    stale = list(PaperExemplar.objects.filter(
        status__in=[PaperExemplar.QUEUED, PaperExemplar.READING], updated_at__lt=cutoff,
        file__isnull=False).exclude(file="").values_list("pk", flat=True)[:5])
    for pk in stale:
        PaperExemplar.objects.filter(pk=pk).update(status=PaperExemplar.QUEUED, updated_at=timezone.now())
        start_processing(pk)
    if not stale:                            # one heavy read at a time
        backfill_knowledge(limit=1)
    return len(stale)


def backfill_knowledge(limit=1) -> int:
    """Files learned before the knowledge bank existed: add their passages and
    questions to the bank, a few per admin page load. Index only - the file's
    status, profile and review queue are left exactly as they are."""
    from datetime import timedelta

    from django.db import transaction
    from django.utils import timezone

    from questions.models import PaperExemplar
    todo, waiting = [], []
    recent = (timezone.now() - timedelta(minutes=30)).isoformat()
    def tries_left(kb):
        """None = never tried. A read cut off by a restart is tried once more after 30 min."""
        if kb is None:
            return 2
        if isinstance(kb, dict) and "adding_since" in kb and kb["adding_since"] <= recent:
            return 2 - kb.get("tries", 1)
        return 0

    for pk, profile in (PaperExemplar.objects.filter(status=PaperExemplar.LEARNED, retired=False)
                        .exclude(file="").exclude(file__isnull=True).values_list("pk", "profile")):
        kb = ((profile or {}).get("_meta") or {}).get("knowledge")
        if isinstance(kb, dict) and "adding_since" in kb and kb["adding_since"] > recent:
            return 0                        # one is being read right now: wait for it
        if tries_left(kb) > 0:
            waiting.append(pk)
    for pk in waiting:
        # Claim it in the database first, so the other server processes (and
        # later page loads) never read the same file again - a scan is slow.
        with transaction.atomic():
            ex = PaperExemplar.objects.select_for_update().filter(pk=pk).first()
            kb = (((ex.profile or {}).get("_meta") or {}).get("knowledge")) if ex else 0
            if not ex or tries_left(kb) <= 0:
                continue
            profile = ex.profile or {}
            profile.setdefault("_meta", {})["knowledge"] = {
                "adding_since": timezone.now().isoformat(),
                "tries": (kb.get("tries", 1) + 1) if isinstance(kb, dict) else 1}
            PaperExemplar.objects.filter(pk=pk).update(profile=profile)
        todo.append(pk)
        if len(todo) >= limit:
            break
    for pk in todo:
        _run_background(index_only, pk)
    return len(todo)


def index_only(exemplar_id) -> None:
    """Read the file and (re)build its knowledge-bank chunks and figures. Never raises."""
    from library.models import read_file
    from questions.knowledge import index_exemplar
    from questions.models import PaperExemplar

    tmp = None
    try:
        ex = PaperExemplar.objects.filter(pk=exemplar_id).first()
        if ex is None or not ex.file:
            return
        suffix = Path(ex.original_name or ex.file.name).suffix.lower() or ".pdf"
        tmp = Path(tempfile.mkdtemp(prefix="paper-"))
        path = tmp / f"paper{suffix}"
        path.write_bytes(read_file(ex.file))
        # Typed text only: a scan was already OCR'd once at upload, and OCR is
        # too heavy to repeat on the web server in the background.
        res = learn_file(path, grade=ex.grade, subject=ex.subject, area=ex.subject_name,
                         source_kind=ex.source_kind if ex.kind_override else None, doc_kind=ex.doc_kind,
                         ocr=False)
        counts = {"notes": 0, "questions": 0, "unmatched": 0, "garbled": 0}
        if res.get("status") == PaperExemplar.LEARNED:
            text = (res.get("text") or "") + (("\n\nMARKING SCHEME\n" + res["scheme_text"]) if res.get("scheme_text") else "")
            counts = index_exemplar(ex, text)
            if not ex.figures.exists():
                extract_figures(ex, path)
        ex.refresh_from_db(fields=["profile"])
        profile = ex.profile or {}
        profile.setdefault("_meta", {})["knowledge"] = counts
        PaperExemplar.objects.filter(pk=ex.pk).update(profile=profile)
    except Exception:
        logger.exception("knowledge backfill failed for exemplar %s", exemplar_id)
        try:                                 # recorded, so it isn't retried on every page load
            ex = PaperExemplar.objects.filter(pk=exemplar_id).first()
            if ex is not None:
                profile = ex.profile or {}
                profile.setdefault("_meta", {})["knowledge"] = {"notes": 0, "questions": 0, "unmatched": 0,
                                                                "garbled": 0, "error": True}
                PaperExemplar.objects.filter(pk=ex.pk).update(profile=profile)
        except Exception:
            pass
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)


def _run_background(fn, *args) -> None:
    import threading

    from django.conf import settings
    from django.db import connection

    if getattr(settings, "PAPER_STYLE_SYNC", False):
        fn(*args)
        return

    def _go():
        try:
            fn(*args)
        finally:
            connection.close()

    threading.Thread(target=_go, daemon=True).start()


# ── generation hook ─────────────────────────────────────────────────────────

def exemplars_for(grade, subject, limit=2) -> list:
    """Up to `limit` learned exemplars: same grade and subject first, then the
    same subject at the nearest grade. Question papers before bare schemes."""
    from questions.models import PaperExemplar

    if subject is None or not getattr(subject, "pk", None):
        return []
    rows = list(PaperExemplar.objects.filter(subject=subject, status=PaperExemplar.LEARNED,
                                             retired=False, doc_kind=PaperExemplar.PAPER))
    if not rows:
        return []

    def rank(e):
        kind = str((e.profile or {}).get("document_kind") or "").lower()
        scheme_only = kind == "marking scheme"
        gap = abs((e.grade or 0) - (grade or 0)) if grade and e.grade else 99
        return (gap, scheme_only, 0 if e.source_kind == "knec" else 1, -e.pk)

    return sorted(rows, key=rank)[:limit]


def _j(v):
    return ", ".join(str(x) for x in v) if isinstance(v, (list, tuple)) else str(v or "")


def render(e, grade=None) -> str:
    p = e.profile or {}
    who = "a KNEC paper" if e.source_kind == "knec" else "a school paper"
    head = f"From {who}, Grade {e.grade}" + (f" (nearest to Grade {grade})" if grade and e.grade != grade else "")
    lines = [head + ":"]
    if p.get("total_marks") or p.get("time_allowed"):
        lines.append(f"  Total: {p.get('total_marks') or '?'} marks, {p.get('time_allowed') or 'time not stated'}"
                     + (f", {p['item_count']} questions" if p.get("item_count") else "") + ".")
    for s in (p.get("sections") or [])[:6]:
        if isinstance(s, dict) and s.get("count"):
            mix = s.get("item_mix") or {}
            mix_s = ", ".join(f"{v} {TYPE_LABEL.get(k, k)}" for k, v in mix.items()) if mix else s.get("item_type")
            lines.append(f"  {s.get('name') or 'Section'}: {s.get('count')} items ({mix_s})"
                         + (f", {s['marks_range']} marks each" if s.get("marks_range") else "")
                         + (f", {s['marks_total']} marks" if s.get("marks_total") else "")
                         + (f" - instruction: {s['instructions']}" if s.get("instructions") else ""))
    types = {k: v for k, v in (p.get("item_types") or {}).items() if v}
    if types:
        lines.append("  Item types: " + ", ".join(f"{TYPE_LABEL.get(k, k)} {v}" for k, v in types.items()))
    if p.get("marks_distribution"):
        lines.append(f"  Marks: {p['marks_distribution']}")
    if p.get("stimulus_types"):
        lines.append(f"  Stimuli: {_j(p['stimulus_types'])}")
    d = p.get("diagrams") if isinstance(p.get("diagrams"), dict) else {}
    if d.get("items") or d.get("embedded"):
        lines.append(f"  Diagrams: {d.get('items') or 0} items use one ({d.get('embedded') or 0} printed pictures)"
                     + (f"; kinds: {_j(d.get('kinds'))}" if d.get("kinds") else "")
                     + (f"; referred to as: {_j(d.get('referencing'))}" if d.get("referencing") else "")
                     + (f"; {d['labelling']}" if d.get("labelling") else "")
                     + (f"; tasks: {_j(d.get('tasks'))}" if d.get("tasks") else ""))
    for k, label in (("command_verbs", "Command verbs"), ("numbering", "Numbering"),
                     ("marks_display", "Marks shown"), ("scheme_conventions", "Marking scheme"),
                     ("instructions", "Candidate instructions")):
        if p.get(k):
            lines.append(f"  {label}: {_j(p[k][:6] if isinstance(p[k], list) else p[k])}")
    if p.get("bloom_spread"):
        lines.append("  Bloom spread: " + ", ".join(f"{k} {v}%" for k, v in p["bloom_spread"].items()))
    for n in (p.get("setting_notes") or [])[:5]:
        lines.append(f"  - {n}")
    for it in (e.sample_items or [])[:4]:
        if isinstance(it, dict) and it.get("template"):
            lines.append(f"  Item shape: {it['template']}")
    return "\n".join(lines)


def guidance_for(grade, subject) -> str:
    """The prompt block, or "" when no sample paper of this learning area exists."""
    try:
        picked = exemplars_for(grade, subject)
    except Exception as e:                    # never cost a teacher their paper
        logger.warning("paper_style guidance skipped: %s", e)
        return ""
    if not picked:
        return ""
    body = "\n\n".join(render(e, grade) for e in picked)
    return ("HOW REAL PAPERS AT THIS LEVEL ARE SET (read off real Kenyan papers in this "
            "learning area). Copy their SETTING - section order, item types and their "
            "mix, how stimuli and diagrams are used and referred to, numbering, how marks "
            "are shown and how the marking scheme awards them. Never copy their wording; "
            "write every question new and on the design below. Where the teacher's "
            "request or the section instructions say otherwise, they win.\n\n" + body)[:5000]
