"""OpenRouter as the paid backup: used only when free Gemini can't answer,
for Kiswahili too, and never without its key."""
from unittest import mock

from django.test import TestCase, override_settings

from questions import ai_grading, ai_routing, diagrams, generation, tutor
from questions.ai_routing import Route

PAID = "openrouter:google/gemini-3.6-flash"
ROUTES = {"marking": "gemini:gemini-2.5-flash:think", "marking_kiswahili": "gemini:gemini-2.5-flash:think",
          "tutor": "gemini:gemini-2.5-flash"}


class Reply:
    status_code, text = 200, ""

    def __init__(self, body):
        self.body = body

    def json(self):
        return self.body


def says(text, **message):
    return Reply({"choices": [{"message": {"content": text, **message}}],
                  "usage": {"prompt_tokens": 5, "completion_tokens": 2}})


@override_settings(AI_FALLBACK=PAID, AI_ROUTE_OVERRIDES=ROUTES, OPENROUTER_API_KEY="k")
class OpenRouterTests(TestCase):
    def test_backs_up_gemini_for_marking_and_kiswahili(self):
        for service in ("marking", "marking_kiswahili"):
            with mock.patch.dict(generation._PROVIDERS, {"gemini": mock.Mock(side_effect=RuntimeError("429"))}), \
                    mock.patch("requests.post", return_value=says("marked")) as post:
                out = ai_grading._call_with_fallback("p", None, 400, ai_routing.route_for(service), service)
            self.assertEqual(out, "marked")
            body = post.call_args[1]["json"]
            self.assertEqual((body["model"], body["temperature"]), ("google/gemini-3.6-flash", 0))
            self.assertGreater(body["max_tokens"], 400)

    def test_not_paid_for_while_gemini_answers(self):
        with mock.patch.dict(generation._PROVIDERS, {"gemini": mock.Mock(return_value=("free", 1, 1))}), \
                mock.patch("requests.post") as post:
            self.assertEqual(ai_grading._call_ai("p", max_tokens=400), "free")
        post.assert_not_called()

    def test_no_key_means_no_backup_and_never_openai(self):
        with override_settings(OPENROUTER_API_KEY=""):
            self.assertIsNone(ai_routing.fallback_for("marking", ai_routing.route_for("marking")))
            self.assertEqual(ai_routing.usable(ai_routing.parse(PAID)), ai_routing.FREE_GEMINI)
        with override_settings(AI_FALLBACK="groq:openai/gpt-oss-120b"):
            self.assertIsNone(ai_routing.fallback_for("marking", ai_routing.route_for("marking")))

    def test_photo_of_working_is_sent(self):
        with mock.patch("requests.post", return_value=says("seen")) as post:
            ai_grading._call_marker("p", "data:image/png;base64,iVBORw0KGgo=", 400, ai_routing.parse(PAID), "marking")
        self.assertIn("image_url", str(post.call_args[1]["json"]["messages"]))

    def test_tutor(self):
        with mock.patch("requests.post", return_value=says("Hello")):
            self.assertEqual(tutor._chat_on(Route("openrouter", "m"), "sys", [{"role": "user", "content": "hi"}], 100),
                             "Hello")

    def test_error_inside_a_200_is_an_error(self):
        with mock.patch("requests.post", return_value=Reply({"error": {"message": "no credit"}})):
            with self.assertRaises(generation.GenerationError):
                generation._call_openrouter("", "p", "m", 10, False)

    def test_pictures_are_off_until_a_model_is_set(self):
        spec = {"subject": "a leaf", "labels": ["stem"]}
        with mock.patch("requests.post") as post:
            self.assertIsNone(diagrams._draw_openrouter_image(spec, "k1", None))
            post.assert_not_called()
        picture = says("", images=[{"image_url": {"url": "data:image/png;base64,iVBORw0KGgo="}}])
        with override_settings(OPENROUTER_IMAGE_MODEL="google/gemini-2.5-flash-image"), \
                mock.patch("requests.post", return_value=picture), \
                mock.patch.object(diagrams, "_store", return_value="/pic.png") as store:
            self.assertEqual(diagrams._draw_openrouter_image(spec, "k1", None), "/pic.png")
        self.assertEqual(store.call_args[0][0][:4], b"\x89PNG")
