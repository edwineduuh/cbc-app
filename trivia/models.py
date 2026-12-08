"""StadiSpace Trivia - a game inside the student portal.

Deliberately separate from academic quizzes: its own questions, games, XP and
badges. Nothing here reads or writes quiz attempts, marks or progress.

Every number a player sees (score, XP, streaks, ranks) is computed on the
server from TriviaAnswer rows; the browser only ever sends "I chose option 2".
"""
from django.conf import settings
from django.db import models
from django.db.models import Q

from library.models import image_storage

EASY, MEDIUM, HARD, EXPERT = "easy", "medium", "hard", "expert"
DIFFICULTIES = [(EASY, "Easy"), (MEDIUM, "Medium"), (HARD, "Hard"), (EXPERT, "Expert")]


class TriviaCategory(models.Model):
    name = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=60, unique=True)
    description = models.CharField(max_length=200, blank=True, default="")
    # A short emoji shown on the card; an uploaded image wins when present.
    icon = models.CharField(max_length=8, blank=True, default="")
    image = models.ImageField(upload_to="trivia/categories/", storage=image_storage,
                              null=True, blank=True, max_length=300)
    color = models.CharField(max_length=9, default="#20B8A6", help_text="Card accent, e.g. #20B8A6")
    group = models.CharField(max_length=20, default="learn",
                             choices=[("learn", "Learn & Play"), ("fun", "Just for Fun")])
    order = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "trivia_categories"
        ordering = ["order", "name"]
        verbose_name_plural = "trivia categories"

    def __str__(self):
        return self.name


class TriviaQuestion(models.Model):
    MCQ, TRUE_FALSE, PICTURE, SHORT = "mcq", "true_false", "picture", "short"
    TYPES = [(MCQ, "Multiple choice"), (TRUE_FALSE, "True or false"),
             (PICTURE, "Picture"), (SHORT, "Type the answer")]
    DRAFT, PUBLISHED = "draft", "published"
    STATUSES = [(DRAFT, "Draft"), (PUBLISHED, "Published")]

    category = models.ForeignKey(TriviaCategory, on_delete=models.PROTECT, related_name="questions")
    qtype = models.CharField(max_length=12, choices=TYPES, default=MCQ)
    difficulty = models.CharField(max_length=8, choices=DIFFICULTIES, default=MEDIUM, db_index=True)
    # Brain teasers are any question flagged as a teaser (riddles, logic, patterns).
    is_teaser = models.BooleanField(default=False)
    text = models.TextField()
    image = models.ImageField(upload_to="trivia/questions/", storage=image_storage,
                              null=True, blank=True, max_length=300)
    image_alt = models.CharField(max_length=200, blank=True, default="")
    # MCQ / picture: 2-6 choices. True/false: ["True", "False"].
    options = models.JSONField(default=list, blank=True)
    correct_index = models.IntegerField(null=True, blank=True)
    # Short answer: every accepted spelling.
    accepted_answers = models.JSONField(default=list, blank=True)
    explanation = models.TextField(blank=True, default="")
    # A picture that explains the answer (a labelled diagram, the landmark, a map ...),
    # shown with the explanation after the player answers.
    explanation_image = models.ImageField(upload_to="trivia/explanations/", storage=image_storage,
                                          null=True, blank=True, max_length=300)
    source = models.CharField(max_length=300, blank=True, default="")
    time_limit = models.PositiveIntegerField(null=True, blank=True,
                                             help_text="Seconds; empty = the default for its difficulty")
    min_grade = models.PositiveIntegerField(null=True, blank=True)
    max_grade = models.PositiveIntegerField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=STATUSES, default=DRAFT, db_index=True)
    fingerprint = models.CharField(max_length=64, db_index=True, blank=True, default="")
    times_answered = models.PositiveIntegerField(default=0)
    times_correct = models.PositiveIntegerField(default=0)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True,
                                   on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_questions"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "category", "difficulty"])]

    def __str__(self):
        return self.text[:60]


class TriviaSettings(models.Model):
    """One row. `config` holds only what the admin changed; trivia.config
    merges it over the defaults, so new settings never need a migration."""
    config = models.JSONField(default=dict, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_settings"
        verbose_name_plural = "trivia settings"


class TriviaDailyChallenge(models.Model):
    date = models.DateField(unique=True)
    question_ids = models.JSONField(default=list)
    difficulty = models.CharField(max_length=8, default="mixed")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "trivia_daily_challenges"
        ordering = ["-date"]


class TriviaGame(models.Model):
    QUICK, DAILY, PICTURE, TRUE_FALSE, TEASERS, CATEGORY, SURVIVAL = (
        "quick", "daily", "picture", "true_false", "teasers", "category", "survival")
    MODES = [(QUICK, "Quick Play"), (DAILY, "Daily Challenge"), (PICTURE, "Picture Trivia"),
             (TRUE_FALSE, "True or False"), (TEASERS, "Brain Teasers"),
             (CATEGORY, "Category Challenge"), (SURVIVAL, "Survival")]
    ACTIVE, FINISHED, ABANDONED = "active", "finished", "abandoned"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="trivia_games")
    mode = models.CharField(max_length=12, choices=MODES, db_index=True)
    category = models.ForeignKey(TriviaCategory, null=True, blank=True, on_delete=models.SET_NULL,
                                 related_name="games")
    difficulty = models.CharField(max_length=8, default="mixed")
    status = models.CharField(max_length=10, default=ACTIVE, db_index=True)
    daily_date = models.DateField(null=True, blank=True, db_index=True)
    question_ids = models.JSONField(default=list)        # the planned order
    total = models.PositiveIntegerField(null=True, blank=True)   # null = survival (open-ended)
    # The question now on screen: its position, when it was served, and the
    # option order this player was shown (so "I chose 2" means the same thing
    # to the server as it did on screen).
    current = models.IntegerField(default=-1)
    served_at = models.DateTimeField(null=True, blank=True)
    shown_order = models.JSONField(default=list, blank=True)
    score = models.IntegerField(default=0)
    correct = models.PositiveIntegerField(default=0)
    answered = models.PositiveIntegerField(default=0)
    streak = models.PositiveIntegerField(default=0)
    best_streak = models.PositiveIntegerField(default=0)
    xp_earned = models.PositiveIntegerField(default=0)
    # Power-ups: {"used": [{"type", "position"}], "q": {state for the question on screen}}
    power_state = models.JSONField(default=dict, blank=True)
    started_at = models.DateTimeField(auto_now_add=True, db_index=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "trivia_games"
        ordering = ["-started_at"]
        constraints = [
            # One official Daily Challenge per player per day.
            models.UniqueConstraint(fields=["user", "daily_date"], condition=Q(mode="daily"),
                                    name="trivia_one_daily_per_day"),
        ]
        indexes = [models.Index(fields=["user", "status"]), models.Index(fields=["mode", "finished_at"])]


class TriviaAnswer(models.Model):
    """One question in one game. `snapshot` keeps what the player saw, so a
    later edit or deletion of the question never changes an old review."""
    game = models.ForeignKey(TriviaGame, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey(TriviaQuestion, null=True, on_delete=models.SET_NULL, related_name="answers")
    position = models.PositiveIntegerField()
    snapshot = models.JSONField(default=dict)
    given = models.CharField(max_length=300, blank=True, default="")
    is_correct = models.BooleanField(default=False)
    timed_out = models.BooleanField(default=False)
    points = models.IntegerField(default=0)
    ms = models.PositiveIntegerField(default=0)
    answered_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "trivia_answers"
        ordering = ["position"]
        constraints = [models.UniqueConstraint(fields=["game", "position"], name="trivia_one_answer_per_slot")]


class TriviaProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="trivia")
    xp = models.PositiveIntegerField(default=0, db_index=True)
    games_played = models.PositiveIntegerField(default=0)
    answered = models.PositiveIntegerField(default=0)
    correct = models.PositiveIntegerField(default=0)
    best_score = models.PositiveIntegerField(default=0)
    best_streak = models.PositiveIntegerField(default=0)
    current_streak = models.PositiveIntegerField(default=0)
    best_survival = models.PositiveIntegerField(default=0)
    hearts = models.PositiveSmallIntegerField(default=5)          # lesson hearts (free accounts)
    hearts_at = models.DateTimeField(null=True, blank=True)       # when the refill clock started
    daily_done = models.PositiveIntegerField(default=0)
    show_on_leaderboard = models.BooleanField(default=True)
    # Power-ups held, e.g. {"fifty": 2, "time": 1}. Null until first used, then
    # filled with the starting allowance from the settings.
    powerups = models.JSONField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_profiles"


class TriviaAchievement(models.Model):
    GAMES, PERFECT, FAST, CATEGORY, MODE, DAILY, SURVIVAL, STREAK, COLLECTOR, LEVEL = (
        "games", "perfect", "fast", "category", "mode", "daily", "survival", "streak", "collector", "level")
    CONDITIONS = [
        (GAMES, "Games finished ≥ N"),
        (PERFECT, "A perfect round (all correct, at least N questions)"),
        (FAST, "N correct answers in one game, each under 5 seconds"),
        (CATEGORY, "Correct answers in a category ≥ N"),
        (MODE, "Games finished in a mode ≥ N"),
        (DAILY, "Daily Challenges completed ≥ N"),
        (SURVIVAL, "Survival run of N correct"),
        (STREAK, "N correct in a row"),
        (COLLECTOR, "Badges unlocked ≥ N"),
        (LEVEL, "Reach level N"),
    ]
    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField(max_length=60)
    description = models.CharField(max_length=200)
    icon = models.CharField(max_length=8, default="🏅")
    condition = models.CharField(max_length=12, choices=CONDITIONS)
    threshold = models.PositiveIntegerField(default=1)
    category = models.ForeignKey(TriviaCategory, null=True, blank=True, on_delete=models.SET_NULL,
                                 related_name="+")
    mode = models.CharField(max_length=12, blank=True, default="", choices=TriviaGame.MODES)
    xp_reward = models.PositiveIntegerField(default=50)
    is_active = models.BooleanField(default=True)
    order = models.IntegerField(default=0)

    class Meta:
        db_table = "trivia_achievements"
        ordering = ["order", "id"]

    def __str__(self):
        return self.name


class TriviaPlayerAchievement(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="trivia_badges")
    achievement = models.ForeignKey(TriviaAchievement, on_delete=models.CASCADE, related_name="earned_by")
    game = models.ForeignKey(TriviaGame, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    earned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "trivia_player_achievements"
        constraints = [models.UniqueConstraint(fields=["user", "achievement"], name="trivia_badge_once")]


class TriviaXP(models.Model):
    """Every XP award, with a unique key so the same reward can never be paid twice."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="trivia_xp")
    amount = models.PositiveIntegerField()
    reason = models.CharField(max_length=40)
    key = models.CharField(max_length=80, unique=True)     # e.g. "game:41:answers", "badge:7:3"
    game = models.ForeignKey(TriviaGame, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "trivia_xp"
        ordering = ["-created_at"]


class ArcadePlay(models.Model):
    """One round of an Arcade mini-game (Colour Clash, Secret Word...).

    The games run in the browser, so the server keeps the clock: a play is
    opened by /arcade/start/ (which is where the free daily allowance is
    spent) and closed once by /arcade/finish/, whose score is checked against
    the game's ceiling and the time the server saw pass."""
    STARTED, FINISHED = "started", "finished"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="arcade_plays")
    game = models.CharField(max_length=24, db_index=True)
    status = models.CharField(max_length=10, default=STARTED)
    day = models.DateField(db_index=True)                 # the player's local day (Nairobi)
    score = models.PositiveIntegerField(default=0)
    level = models.PositiveIntegerField(default=0)
    stats = models.JSONField(default=dict, blank=True)
    xp = models.PositiveIntegerField(default=0)
    started_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        db_table = "trivia_arcade_plays"
        ordering = ["-started_at"]
        indexes = [models.Index(fields=["user", "day"], name="arcade_user_day"),
                   models.Index(fields=["game", "status", "finished_at"], name="arcade_board")]


class ArcadeItem(models.Model):
    """One piece of Arcade content the admin owns: an emoji riddle, a Who Am I?
    card, a Closest Wins question, a Fuse fact, a Higher or Lower set or a
    Grid Hunt theme. `data` holds the game's fields (see arcade_content.SCHEMAS)."""
    DRAFT, LIVE = "draft", "live"

    game = models.CharField(max_length=24, db_index=True)
    kind = models.CharField(max_length=24, blank=True, default="")     # e.g. animal / place / person
    data = models.JSONField(default=dict)
    min_grade = models.PositiveSmallIntegerField(null=True, blank=True)
    max_grade = models.PositiveSmallIntegerField(null=True, blank=True)
    status = models.CharField(max_length=8, default=LIVE, db_index=True)
    source = models.CharField(max_length=12, default="admin")           # builtin / admin / ai / import
    times_served = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_arcade_items"
        ordering = ["game", "-created_at"]
        indexes = [models.Index(fields=["game", "status"], name="arcade_item_game")]


class ArcadeSeen(models.Model):
    """Which items a player has already been served, so they don't repeat
    until the whole pool for that game has been used."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    item = models.ForeignKey(ArcadeItem, on_delete=models.CASCADE, related_name="+")
    game = models.CharField(max_length=24)
    seen_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "trivia_arcade_seen"
        constraints = [models.UniqueConstraint(fields=["user", "item"], name="arcade_seen_once")]
        indexes = [models.Index(fields=["user", "game"], name="arcade_seen_user_game")]


class ArcadeProgress(models.Model):
    """A player's climb through one game's levels in one season (a month).
    `stars` maps level number -> best stars (1-3) earned on it."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="arcade_progress")
    game = models.CharField(max_length=24)
    season = models.CharField(max_length=7)                             # "2026-12"
    cleared = models.PositiveSmallIntegerField(default=0)               # highest level passed
    stars = models.JSONField(default=dict, blank=True)
    mastered_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_arcade_progress"
        constraints = [models.UniqueConstraint(fields=["user", "game", "season"], name="arcade_progress_once")]
        indexes = [models.Index(fields=["game", "season"], name="arcade_progress_board")]


class BoardGameStat(models.Model):
    """Chess and draughts in StadiPlay: how far you've beaten the computer, your
    record, and which tutorial lessons you've done. One row per player per game."""
    CHESS, DRAUGHTS = "chess", "draughts"
    GAMES = [(CHESS, "Chess"), (DRAUGHTS, "Draughts")]

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="board_stats")
    game = models.CharField(max_length=10, choices=GAMES)
    level_beaten = models.PositiveSmallIntegerField(default=0)       # highest computer level beaten (0 = none)
    wins = models.PositiveIntegerField(default=0)
    losses = models.PositiveIntegerField(default=0)
    draws = models.PositiveIntegerField(default=0)
    tutorial = models.JSONField(default=list, blank=True)            # tutorial lesson keys completed
    friend_wins = models.PositiveIntegerField(default=0)             # online games against friends
    friend_losses = models.PositiveIntegerField(default=0)
    friend_draws = models.PositiveIntegerField(default=0)
    hints_used = models.PositiveIntegerField(default=0)              # hints bought with XP in games against the computer
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "board_game_stats"
        constraints = [models.UniqueConstraint(fields=["user", "game"], name="board_stat_once")]


class BoardMatch(models.Model):
    """An online chess or draughts game between two players. One player creates
    it and shares the code; the other joins from their own device. Every move is
    checked on the server. state is a FEN (chess) or a 64-character board (draughts)."""
    WAITING, ACTIVE, OVER = "waiting", "active", "over"
    STATUSES = [(WAITING, "Waiting"), (ACTIVE, "Active"), (OVER, "Over")]

    code = models.CharField(max_length=8, unique=True)
    game = models.CharField(max_length=10, choices=BoardGameStat.GAMES)
    rules = models.CharField(max_length=10, blank=True, default="")    # draughts: street | classic
    white = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="board_matches_white")
    black = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True, related_name="board_matches_black")
    state = models.TextField()
    turn = models.CharField(max_length=1, default="w")
    moves = models.JSONField(default=list, blank=True)                # chess: UCI strings; draughts: {from, path, caps}
    quiet = models.PositiveSmallIntegerField(default=0)              # draughts: moves since the last capture
    status = models.CharField(max_length=8, choices=STATUSES, default=WAITING)
    result = models.CharField(max_length=5, blank=True, default="")   # w | b | draw
    reason = models.CharField(max_length=40, blank=True, default="")
    rematch = models.CharField(max_length=8, blank=True, default="")  # code of the rematch, once made
    winner_xp = models.PositiveSmallIntegerField(default=0)          # XP the winner earned, shown on their result screen
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "board_matches"
        indexes = [models.Index(fields=["status", "updated_at"])]


class Crossword(models.Model):
    """A crossword the admin set: every answer and clue is theirs; the grid
    layout comes from crossword.arrange(). `words`: [{a, e, c, r, col, d}]."""
    title = models.CharField(max_length=80)
    pack = models.CharField(max_length=8, default="easy", db_index=True)     # easy / medium / hard
    number = models.PositiveIntegerField(default=1)                          # order inside the pack
    theme = models.CharField(max_length=60, blank=True, default="")
    setter = models.CharField(max_length=60, blank=True, default="")         # byline: "Set by ..."
    words = models.JSONField(default=list)
    width = models.PositiveSmallIntegerField(default=0)
    height = models.PositiveSmallIntegerField(default=0)
    min_grade = models.PositiveSmallIntegerField(null=True, blank=True)
    max_grade = models.PositiveSmallIntegerField(null=True, blank=True)
    status = models.CharField(max_length=8, default="draft", db_index=True)  # draft / live
    source = models.CharField(max_length=12, default="admin")                # builtin / admin
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_crosswords"
        ordering = ["pack", "number", "id"]


class CrosswordProgress(models.Model):
    """A player's letters in one crossword. letters: {"r,c": "A"}; correct: word indices."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    puzzle = models.ForeignKey(Crossword, on_delete=models.CASCADE, related_name="progress")
    letters = models.JSONField(default=dict)
    correct = models.JSONField(default=list)
    solved = models.BooleanField(default=False)
    solved_at = models.DateTimeField(null=True, blank=True)
    reveals = models.PositiveIntegerField(default=0)
    xp = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_crossword_progress"
        constraints = [models.UniqueConstraint(fields=["user", "puzzle"], name="crossword_progress_once")]


class Sudoku(models.Model):
    """One sudoku with a single solution. givens / solution: 81 digits, row by
    row, "0" for an empty square. grade: hardest technique needed (1-3, 9 = more)."""
    level = models.CharField(max_length=8, default="easy", db_index=True)     # easy / medium / hard / expert
    number = models.PositiveIntegerField(default=1)
    givens = models.CharField(max_length=81)
    solution = models.CharField(max_length=81)
    grade = models.PositiveSmallIntegerField(default=1)
    status = models.CharField(max_length=8, default="live", db_index=True)
    source = models.CharField(max_length=12, default="builtin")              # builtin / generated / admin
    setter = models.CharField(max_length=60, blank=True, default="")        # byline: "Set by ..."
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "trivia_sudoku"
        ordering = ["level", "number", "id"]


class SudokuProgress(models.Model):
    """A player's grid in one sudoku. notes: {"cell index": "128"}."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    puzzle = models.ForeignKey(Sudoku, on_delete=models.CASCADE, related_name="progress")
    grid = models.CharField(max_length=81, blank=True, default="")
    notes = models.JSONField(default=dict)
    mistakes = models.PositiveIntegerField(default=0)
    hints = models.PositiveIntegerField(default=0)
    seconds = models.PositiveIntegerField(default=0)
    revived = models.BooleanField(default=False)             # used the second chance this attempt
    solved = models.BooleanField(default=False)
    solved_at = models.DateTimeField(null=True, blank=True)
    xp = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trivia_sudoku_progress"
        constraints = [models.UniqueConstraint(fields=["user", "puzzle"], name="sudoku_progress_once")]
