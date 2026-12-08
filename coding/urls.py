from django.urls import path

from . import admin_views, views

urlpatterns = [
    path("coding/", views.home, name="coding-home"),
    path("coding/lessons/<int:pk>/", views.lesson, name="coding-lesson"),
    path("coding/lessons/<int:pk>/submit/", views.submit, name="coding-submit"),
    path("coding/lessons/<int:pk>/hint/", views.hint, name="coding-hint"),
    path("coding/board/", views.board, name="coding-board"),
    path("coding/certificates/<str:code>/", views.certificate, name="coding-certificate"),
    path("coding/showcase/<str:slug>/", views.showcase, name="coding-showcase"),

    path("admin/coding/tracks/", admin_views.tracks, name="coding-admin-tracks"),
    path("admin/coding/tracks/<int:pk>/", admin_views.track_detail, name="coding-admin-track"),
    path("admin/coding/lessons/", admin_views.lessons, name="coding-admin-lessons"),
    path("admin/coding/lessons/reorder/", admin_views.reorder, name="coding-admin-reorder"),
    path("admin/coding/lessons/<int:pk>/", admin_views.lesson_detail, name="coding-admin-lesson"),
    path("admin/coding/showcases/", admin_views.showcases, name="coding-admin-showcases"),
    path("admin/coding/showcases/<int:pk>/", admin_views.showcase_detail, name="coding-admin-showcase"),
]
