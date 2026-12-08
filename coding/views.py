"""Student endpoints: /api/coding/..."""
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from . import service


def _err(e: service.CodingError):
    return Response({"error": str(e), **e.extra}, status=e.status)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def home(request):
    return Response(service.home(request.user))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def lesson(request, pk):
    try:
        return Response(service.lesson(request.user, pk))
    except service.CodingError as e:
        return _err(e)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def submit(request, pk):
    try:
        return Response(service.submit(request.user, pk, request.data))
    except service.CodingError as e:
        return _err(e)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def hint(request, pk):
    d = request.data or {}
    try:
        return Response(service.hint(request.user, pk, str(d.get("code") or ""), str(d.get("error") or ""), d.get("step")))
    except service.CodingError as e:
        return _err(e)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def board(request):
    return Response(service.board(request.user))


@api_view(["GET"])
@permission_classes([AllowAny])
def showcase(request, slug):
    try:
        return Response(service.showcase(slug))
    except service.CodingError as e:
        return _err(e)


@api_view(["GET"])
@permission_classes([AllowAny])
def certificate(request, code):
    try:
        return Response(service.certificate(code))
    except service.CodingError as e:
        return _err(e)
