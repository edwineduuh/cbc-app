import os
import sys
import threading

from django.apps import AppConfig

class UsersConfig(AppConfig):
    name = 'users'
    default_auto_field = 'django.db.models.BigAutoField'
    def ready(self):
        import users.signals  # Import signals
        # Parent messages go out from the web server only - never from
        # migrate, tests or shell.
        if "gunicorn" in os.path.basename(sys.argv[0] or ""):
            from users.parent_reports import loop
            threading.Thread(target=loop, daemon=True, name="parent-reports").start()
    
