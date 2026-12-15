"""Serve a generated diagram.

A plain Django view, not a DRF one: an <img> tag cannot send an
Authorization header, so this has to be reachable without a token. That is
safe here - the key is a sha256 of the drawing prompt, so it cannot be
guessed, and the picture is a black-and-white textbook diagram with nothing
personal in it.

The bytes come from the database rather than disk because Railway wipes the
filesystem on every deploy.
"""
import logging
import re

from django.http import Http404, HttpResponse, HttpResponseRedirect
from django.views.decorators.cache import cache_control
from django.views.decorators.http import require_safe

from .models import Diagram

logger = logging.getLogger("generation")

# The key is the content hash, so a given URL's bytes can never change.
ONE_YEAR = 60 * 60 * 24 * 365


def _bank_picture(question_id):
    """A question's own picture (questions/bank_pictures.py), on our address."""
    from .models import Question
    q = Question.objects.only("question_image").filter(pk=question_id).first() if question_id.isdigit() else None
    if not q or not q.question_image:
        raise Http404("No such picture")
    return HttpResponseRedirect(q.question_image.url)


@require_safe
@cache_control(public=True, max_age=ONE_YEAR, immutable=True)
def diagram_file(request, name):
    # ".png" or ".svg" is only there so the URL looks like a picture. What it
    # actually is comes from the stored content type.
    key = re.sub(r"\.(png|svg)$", "", name, flags=re.I)
    if key.startswith("bank-"):
        return _bank_picture(key[5:])
    try:
        d = Diagram.objects.only("data", "content_type", "key").get(key=key)
    except Diagram.DoesNotExist:
        raise Http404("No such diagram")

    body = bytes(d.data or b"")
    if not body:
        raise Http404("Empty diagram")

    r = HttpResponse(body, content_type=d.content_type or "image/png")
    r["Content-Length"] = str(len(body))
    r["ETag"] = f'"{d.key}"'
    # Printed papers and the Next.js frontend are served from another origin.
    r["Access-Control-Allow-Origin"] = "*"
    # An AI-written SVG opened on its own must not be able to run or fetch anything.
    r["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    r["X-Content-Type-Options"] = "nosniff"
    return r
