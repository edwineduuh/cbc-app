from unittest import mock

from django.test import SimpleTestCase

from questions.management.commands import ingest_kicd as k


class _Models:
    def __init__(self, errors):
        self.errors, self.calls = list(errors), 0

    def generate_content(self, **kw):
        self.calls += 1
        if self.errors:
            raise Exception(self.errors.pop(0))
        return "ok"


def _client(errors):
    m = _Models(errors)
    return mock.Mock(models=m), m


class GeminiRetry(SimpleTestCase):
    def run_with(self, errors):
        client, models = _client(errors)
        with mock.patch.object(k, "gemini", return_value=client), \
                mock.patch.object(k.time, "sleep") as sleep:
            try:
                out = k._generate(model="m", contents="c")
            except Exception as e:
                out = e
        return out, models.calls, sleep

    def test_waits_the_time_google_asks_for_then_succeeds(self):
        out, calls, sleep = self.run_with(["429 RESOURCE_EXHAUSTED. Please retry in 37.04s."])
        self.assertEqual((out, calls), ("ok", 2))
        self.assertAlmostEqual(sleep.call_args[0][0], 38.04, places=1)

    def test_retries_when_service_is_busy(self):
        out, calls, _ = self.run_with(["503 UNAVAILABLE", "503 UNAVAILABLE"])
        self.assertEqual((out, calls), ("ok", 3))

    def test_gives_up_after_four_tries(self):
        out, calls, _ = self.run_with(["503 UNAVAILABLE"] * 9)
        self.assertIsInstance(out, Exception)
        self.assertEqual(calls, 4)

    def test_other_errors_are_not_retried(self):
        out, calls, sleep = self.run_with(["404 NOT_FOUND model is gone"])
        self.assertIsInstance(out, Exception)
        self.assertEqual(calls, 1)
        sleep.assert_not_called()
