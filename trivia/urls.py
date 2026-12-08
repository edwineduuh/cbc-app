from django.urls import path

from . import admin_views, board, views

urlpatterns = [
    # Players
    path("trivia/home/", views.home, name="trivia-home"),
    path("trivia/games/", views.history, name="trivia-history"),
    path("trivia/games/start/", views.start, name="trivia-start"),
    path("trivia/games/<int:pk>/", views.game_detail, name="trivia-game"),
    path("trivia/games/<int:pk>/question/", views.question, name="trivia-question"),
    path("trivia/games/<int:pk>/answer/", views.answer, name="trivia-answer"),
    path("trivia/games/<int:pk>/finish/", views.finish, name="trivia-finish"),
    path("trivia/games/<int:pk>/powerup/", views.powerup, name="trivia-powerup"),
    path("trivia/achievements/", views.achievements, name="trivia-achievements"),
    path("trivia/leaderboard/", views.leaderboard, name="trivia-leaderboard"),
    path("trivia/profile/", views.profile, name="trivia-profile"),
    path("trivia/board/<str:game>/", board.stats, name="board-stats"),
    path("trivia/board/<str:game>/result/", board.result, name="board-result"),
    path("trivia/board/<str:game>/tutorial/", board.tutorial, name="board-tutorial"),
    path("trivia/arcade/", views.arcade_hub, name="arcade-hub"),
    path("trivia/arcade/start/", views.arcade_start, name="arcade-start"),
    path("trivia/arcade/finish/", views.arcade_finish, name="arcade-finish"),
    path("trivia/arcade/board/", views.arcade_board, name="arcade-board"),
    # Admin
    path("admin/trivia/categories/", admin_views.categories, name="trivia-admin-categories"),
    path("admin/trivia/categories/<int:pk>/", admin_views.category_detail, name="trivia-admin-category"),
    path("admin/trivia/questions/", admin_views.questions, name="trivia-admin-questions"),
    path("admin/trivia/questions/bulk/", admin_views.questions_bulk, name="trivia-admin-questions-bulk"),
    path("admin/trivia/questions/import/", admin_views.import_csv, name="trivia-admin-import"),
    path("admin/trivia/questions/<int:pk>/", admin_views.question_detail, name="trivia-admin-question"),
    path("admin/trivia/achievements/", admin_views.achievements, name="trivia-admin-achievements"),
    path("admin/trivia/achievements/<int:pk>/", admin_views.achievement_detail, name="trivia-admin-achievement"),
    path("admin/trivia/settings/", admin_views.settings_view, name="trivia-admin-settings"),
    path("admin/trivia/daily/reset/", admin_views.daily_reset, name="trivia-admin-daily-reset"),
    path("admin/trivia/analytics/", admin_views.analytics, name="trivia-admin-analytics"),
    path("admin/trivia/arcade/items/", admin_views.arcade_items, name="arcade-admin-items"),
    path("admin/trivia/arcade/items/bulk/", admin_views.arcade_items_bulk, name="arcade-admin-items-bulk"),
    path("admin/trivia/arcade/items/import/", admin_views.arcade_items_import, name="arcade-admin-items-import"),
    path("admin/trivia/arcade/items/draft/", admin_views.arcade_items_draft, name="arcade-admin-items-draft"),
    path("admin/trivia/arcade/items/<int:pk>/", admin_views.arcade_item_detail, name="arcade-admin-item"),
    path("admin/trivia/arcade/insights/", admin_views.arcade_insights, name="arcade-admin-insights"),
    path("admin/trivia/arcade/autotune/", admin_views.arcade_autotune, name="arcade-admin-autotune"),
]
