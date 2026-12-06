"""Put KICD's end-of-sub-strand sections back where they belong.

The design PDFs end each sub-strand with four headed blocks: Core
Competencies, Values, Pertinent and Contemporary Issues (PCIs), and Links to
other learning areas. The PDF parser often missed the headings, so later
blocks were glued onto earlier lists, e.g. a values item reading

    "Respect: ... Pertinent and Contemporary Issues (PCIs): Social cohesion ...
     Link to other subjects: Social Studies ..."

split_sections() walks the four lists in order, cuts each item at any heading
it contains, and files every piece under the heading it follows. Headings
themselves are dropped. Running it again changes nothing.
"""
import re

CORE, VALUES, PCIS, LINKS = "core_competencies", "values", "pertinent_issues", "links_to_other_areas"
FIELDS = (CORE, VALUES, PCIS, LINKS)

# KICD's named values and core competencies (English and Kiswahili designs).
VALUE_NAMES = (r"Unity|Respect|Love|Responsibility|Integrity|Patriotism|Peace|Social\s+justice"
               r"|Umoja|Heshima|Upendo|Uwajibikaji|Uadilifu|Uzalendo|Amani|Haki")
COMPETENCY_NAMES = (r"Communication(?:\s+and\s+collaboration)?|Collaboration"
                    r"|Critical\s+thinking(?:\s+and\s+problem[\s-]solving)?"
                    r"|Creativity(?:\s+and\s+imagination)?|Imagination\s+and\s+creativity"
                    r"|Citizenship|Digital\s+literacy|Learning\s+to\s+learn|Self[\s-]efficacy"
                    r"|Mawasiliano(?:\s+na\s+ushirikiano)?|Uwazaji\s+kina(?:\s+na\s+utatuzi\s+wa\s+matatizo)?"
                    r"|Ubunifu(?:\s+na\s+mawazo)?|Kujiamini|Uraia|Ujuzi\s+wa\s+kidijitali|Kujifunza\s+kujifunza")

_HEADINGS = [
    (CORE, re.compile(r"\bcore\s+competen(?:cies|ces|cy)(?:\s+to\s+(?:be\s+)?develop(?:ed)?)?\s*:?", re.I)),
    # Capital V only, and only as a heading: "Values:", "Values Unity: ...",
    # "Values Unity as ...", or a line that is just "Values".
    (VALUES, re.compile(rf"\bValues\s*$|\bValues\b(?:\s*:|(?=\s+[A-Z][a-z]+\s*:)|(?=\s+(?:{VALUE_NAMES})\b))")),
    (PCIS, re.compile(r"\bpertinent\s+and\s+contemporary\s+issues\s*(?:\(\s*PCIs?\s*\)|PCIs?\b)?\s*:?"
                      r"|\bPCIs\s*:?\s*$", re.I)),
    (LINKS, re.compile(r"\blinks?\s+to\s+(?:the\s+)?other\s+(?:learning\s+(?:activity\s+)?areas?"
                       r"|subject\s+areas?|subjects?)\s*:?", re.I)),
]

# Where one item holds several entries: "...digestive system. Respect: The ..."
_ENTRY_START = {
    VALUES: re.compile(rf"(?<=[.;])\s+(?=(?:{VALUE_NAMES})\s*:)", re.I),
    CORE: re.compile(rf"(?<=[.;])\s+(?=(?:{COMPETENCY_NAMES})\s*:)", re.I),
}

_EDGE = " \t\n:;,-–"


def _text(x):
    if isinstance(x, str):
        return x
    if isinstance(x, dict):
        return x.get("text") or x.get("outcome") or ""
    return str(x or "")


def _cuts(text):
    """[(start, end, field)] for every heading in text, left to right."""
    found = []
    for field, rx in _HEADINGS:
        found += [(m.start(), m.end(), field) for m in rx.finditer(text)]
    found.sort()
    out, last_end = [], -1
    for s, e, f in found:
        if s >= last_end:            # overlapping matches: keep the first
            out.append((s, e, f))
            last_end = e
    return out


def split_sections(core=None, values=None, pcis=None, links=None):
    """Return the four lists with every piece under its real heading."""
    result = {f: [] for f in FIELDS}
    for origin, items in zip(FIELDS, (core, values, pcis, links)):
        current = origin
        for item in items or []:
            text = _text(item)
            pos = 0
            for s, e, field in _cuts(text):
                result[current].append(text[pos:s])
                current, pos = field, e
            result[current].append(text[pos:])
    for f in FIELDS:
        if f in _ENTRY_START:
            result[f] = [p for piece in result[f] for p in _ENTRY_START[f].split(piece)]
        seen, clean = set(), []
        for piece in result[f]:
            piece = re.sub(r"\s+", " ", piece).strip(_EDGE)
            if len(piece) > 2 and piece.lower() not in seen:
                seen.add(piece.lower())
                clean.append(piece)
        result[f] = clean
    # No Values at all, but "Respect: ...", "Umoja: ..." entries sitting under
    # another heading: the parser filed the whole Values block in the wrong
    # list. (Only then - "Patriotism" can also be a genuine PCI, so when the
    # sub-strand already has values, nothing moves.)
    if not result[VALUES]:
        starts = re.compile(rf"^(?:{VALUE_NAMES})\s*:", re.I)
        for f in (CORE, PCIS, LINKS):
            moved = [p for p in result[f] if starts.match(p)]
            result[f] = [p for p in result[f] if not starts.match(p)]
            result[VALUES] += moved
    return result


def clean_substrand(obj):
    """Apply split_sections to a Substrand (or anything with the four
    attributes). Returns True when something changed."""
    before = [getattr(obj, f) or [] for f in FIELDS]
    after = split_sections(*before)
    if [after[f] for f in FIELDS] == before:
        return False
    for f in FIELDS:
        setattr(obj, f, after[f])
    return True
