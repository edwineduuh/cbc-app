"""Per-service AI routing: defaults, profile switch, overrides, fallbacks,
Kiswahili and papers on OpenAI, nothing dies without an Anthropic key, tutor
pilot, PDFs on OpenAI, usage logged."""
from types import SimpleNamespace
from unittest import mock

from django.test import TestCase, override_settings

from questions import ai_routing, generation, studio, tutor
from questions.ai_routing import Route
from questions.models import ApiCall, Subject, Substrand, Topic

TERRA = Route("openai", "gpt-6.1-terra")


@override_settings(ANTHROPIC_API_KEY="")
class Routes(TestCase):
    def test_defaults(self):
        self.assertIsNone(ai_routing.route_for("scheme"))                      # GEN_PROVIDER as before
        self.assertEqual(ai_routing.route_for("assessment"), TERRA)
        self.assertEqual(ai_routing.route_for("marking_kiswahili"), TERRA)
        # The tutor moved to DeepSeek (Nov 2026): chat fast, lessons with thinking.
        self.assertEqual(ai_routing.route_for("tutor"), Route("deepseek", "deepseek-flash"))
        self.assertEqual(ai_routing.route_for("tutor_lessons"), Route("deepseek", "deepseek-flash", True))

    def test_claude_marking_needs_a_key(self):
        self.assertEqual(ai_routing.route_for("marking"), TERRA)
        with override_settings(ANTHROPIC_API_KEY="set"):
            self.assertEqual(ai_routing.route_for("marking"), Route("anthropic", "claude-sonnet-4-6"))

    @override_settings(AI_PROFILE="deepseek")
    def test_deepseek_profile_is_the_benchmarked_one(self):
        self.assertEqual(ai_routing.route_for("scheme"), Route("deepseek", "deepseek-flash"))
        self.assertEqual(ai_routing.route_for("lesson_plan"), Route("deepseek", "deepseek-flash"))
        for s in ("pdf", "marking"):
            self.assertEqual(ai_routing.route_for(s), Route("deepseek", "deepseek-flash", True), s)
        self.assertEqual(ai_routing.route_for("assessment"), TERRA)
        self.assertEqual(ai_routing.route_for("marking_kiswahili"), TERRA)
        self.assertEqual(ai_routing.route_for("tutor").provider, "deepseek")

    @override_settings(AI_PROFILE="deepseek", AI_TUTOR_PILOT=True)
    def test_tutor_pilot_switch(self):
        self.assertEqual(ai_routing.route_for("tutor"), Route("deepseek", "deepseek-flash", True))

    @override_settings(AI_PROFILE="deepseek", AI_ROUTE_OVERRIDES={"marking": "openai:gpt-6.1-sol"})
    def test_one_service_can_be_overridden(self):
        self.assertEqual(ai_routing.route_for("marking"), Route("openai", "gpt-6.1-sol"))
        self.assertEqual(ai_routing.route_for("scheme"), Route("deepseek", "deepseek-flash"))

    @override_settings(AI_PROFILE="deepseek", AI_ROUTE_OVERRIDES={"marking": "anthropic:claude-sonnet-4-6"})
    def test_an_anthropic_override_without_a_key_runs_on_openai(self):
        self.assertEqual(ai_routing.route_for("marking"), TERRA)
        with override_settings(ANTHROPIC_API_KEY="set"):
            self.assertEqual(ai_routing.route_for("marking"), Route("anthropic", "claude-sonnet-4-6"))

    @override_settings(AI_PROFILE="deepseek")
    def test_no_fallback_is_anthropic(self):
        for service in ai_routing.SERVICES:
            route = ai_routing.route_for(service)
            fb = ai_routing.fallback_for(service, route)
            self.assertIsNotNone(fb, service)
            self.assertNotEqual(fb.provider, "anthropic", service)
            self.assertNotEqual(fb, route, service)
        # A route already on OpenAI falls back to DeepSeek.
        self.assertEqual(ai_routing.fallback_for("marking_kiswahili", TERRA).provider, "deepseek")
        self.assertEqual(ai_routing.fallback_for("marking", TERRA).provider, "deepseek")

    def test_task_names_map_to_services(self):
        m = ai_routing.service_for_task
        self.assertEqual([m("studio-scheme"), m("studio-lesson-plan"), m("assessment-mcq"),
                          m("assessment-review"), m("assessment-repair"), m("library_extract_read"),
                          m("library_extract_map"), m("diagram")],
                         ["scheme", "lesson_plan", "assessment", "assessment", "assessment", "pdf", "pdf", None])


@override_settings(ANTHROPIC_API_KEY="")
class Generation(TestCase):
    @override_settings(AI_PROFILE="deepseek")
    def test_papers_are_written_by_openai_and_logged(self):
        seen = {}

        def terra(system, prompt, model, max_tokens, want_json, images=None):
            seen.update(model=model)
            return "ok", 10, 5

        def no_claude(*a, **k):
            raise AssertionError("Anthropic called")
        with mock.patch.dict(generation._PROVIDERS, {"openai": terra, "anthropic": no_claude}):
            self.assertEqual(generation.generate("p", task="assessment-mcq"), "ok")
        self.assertEqual(seen, {"model": "gpt-6.1-terra"})
        call = ApiCall.objects.get(task="assessment-mcq")
        self.assertEqual((call.provider, call.tokens_in, call.tokens_out), ("openai", 10, 5))

    @override_settings(AI_PROFILE="deepseek")
    def test_failed_paper_falls_back_to_deepseek(self):
        def down(*a, **k):
            raise RuntimeError("openai down")

        def ds(system, prompt, model, max_tokens, want_json, images=None, thinking=False):
            return "from deepseek", 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"openai": down, "deepseek": ds}):
            self.assertEqual(generation.generate("p", task="assessment-mcq"), "from deepseek")

    @override_settings(AI_PROFILE="deepseek")
    def test_deepseek_failure_falls_back_to_terra(self):
        def down(*a, **k):
            raise RuntimeError("deepseek down")

        def terra(system, prompt, model, max_tokens, want_json, images=None):
            return "from terra", 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"deepseek": down, "openai": terra}):
            self.assertEqual(generation.generate("p", task="studio-scheme"), "from terra")
        self.assertEqual(list(ApiCall.objects.filter(task="studio-scheme").order_by("id")
                              .values_list("provider", flat=True)), ["deepseek", "openai"])

    def test_default_still_uses_gen_provider(self):
        def terra(system, prompt, model, max_tokens, want_json, images=None):
            return "t", 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"openai": terra}):
            self.assertEqual(generation.generate("p", task="studio-scheme"), "t")

    def test_explicit_anthropic_without_a_key_runs_on_openai(self):
        def terra(system, prompt, model, max_tokens, want_json, images=None):
            return model, 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"openai": terra}):
            self.assertEqual(generation.generate("p", provider="anthropic", model="claude-opus-4-8"),
                             "gpt-6.1-terra")

    def test_papers_on_openai_get_headroom_and_the_default_effort(self):
        sent = {}

        class Client:
            class chat:
                class completions:
                    @staticmethod
                    def create(**kw):
                        sent.update(kw)
                        return SimpleNamespace(usage=SimpleNamespace(prompt_tokens=3, completion_tokens=2),
                                               choices=[SimpleNamespace(message=SimpleNamespace(content="paper"))])
        with mock.patch("openai.OpenAI", return_value=Client()):
            self.assertEqual(generation.generate("p", max_tokens=6000, task="assessment-mcq"), "paper")
        self.assertEqual(sent["max_completion_tokens"], 6000 + generation.THINKING_HEADROOM)
        self.assertNotIn("reasoning_effort", sent)

    @override_settings(AI_PROFILE="deepseek")
    def test_routed_images_go_to_openai_not_deepseek(self):
        seen = []

        def openai(system, prompt, model, max_tokens, want_json, images=None):
            seen.append(model)
            raise RuntimeError("openai down")
        no_ds = mock.Mock(side_effect=AssertionError("DeepSeek got an image"))
        with mock.patch.dict(generation._PROVIDERS, {"openai": openai, "deepseek": no_ds}):
            with self.assertRaises(RuntimeError):         # and no DeepSeek retry
                generation.generate("read", task="library_extract_read", images=[b"\x89PNG\r\n\x1a\n"])
        self.assertEqual(seen, ["gpt-6.1-terra"])
        # Text-only pdf-route calls stay on DeepSeek.
        ds = mock.Mock(return_value=("ds", 1, 1))
        with mock.patch.dict(generation._PROVIDERS, {"deepseek": ds}):
            self.assertEqual(generation.generate("map", task="library_extract_map"), "ds")

    def test_a_pdf_goes_to_openai_as_a_file(self):
        parts = generation._openai_content("read", [b"%PDF-1.4 x", b"\x89PNG\r\n\x1a\n"])
        self.assertEqual(parts[1]["type"], "file")
        self.assertTrue(parts[1]["file"]["file_data"].startswith("data:application/pdf;base64,"))
        self.assertEqual(parts[2]["type"], "image_url")


@override_settings(ANTHROPIC_API_KEY="")
class Marking(TestCase):
    def setUp(self):
        # Marking runs in worker threads; keep their usage logging off the test DB.
        p = mock.patch.object(generation, "_log_call")
        p.start()
        self.addCleanup(p.stop)

    def test_no_anthropic_key_kiswahili_marking_calls_openai(self):
        from questions import ai_grading

        def openai(system, prompt, model, max_tokens, want_json, images=None, **kw):
            return f"marked by {model}", 1, 1

        def no_claude(*a, **k):
            raise AssertionError("Anthropic called")
        for profile in ("", "deepseek"):
            with override_settings(AI_PROFILE=profile), \
                    mock.patch.dict(generation._PROVIDERS, {"openai": openai, "anthropic": no_claude}), \
                    mock.patch.object(ai_grading, "_call_claude", no_claude):
                self.assertEqual(ai_grading._call_ai("prompt", kiswahili=True), "marked by gpt-6.1-terra")

    def test_english_marking_without_a_key_never_touches_claude(self):
        from questions import ai_grading
        with mock.patch.object(ai_grading, "_call_claude", side_effect=AssertionError("Claude")), \
                mock.patch.object(ai_grading, "_call_generation_marking", return_value="t") as gen:
            self.assertEqual(ai_grading._call_ai("prompt"), "t")
        self.assertEqual(gen.call_args.args[3], TERRA)

    def test_deepseek_marking_failure_falls_back_to_openai(self):
        from questions import ai_grading
        seen = []

        def gen(prompt, working_image, max_tokens, route, service):
            seen.append(route)
            if route.provider == "deepseek":
                raise RuntimeError("down")
            return "terra"
        with override_settings(AI_PROFILE="deepseek"), \
                mock.patch.object(ai_grading, "_call_generation_marking", gen), \
                mock.patch.object(ai_grading, "_call_claude", side_effect=AssertionError("Claude")):
            self.assertEqual(ai_grading._call_ai("prompt"), "terra")
        self.assertEqual(seen, [Route("deepseek", "deepseek-flash", True), TERRA])

    def test_photo_of_working_goes_to_openai_as_an_image(self):
        from questions import ai_grading
        seen = {}

        def openai(system, prompt, model, max_tokens, want_json, images=None, **kw):
            seen["images"] = images
            return "ok", 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"openai": openai}):
            self.assertEqual(ai_grading._call_ai("prompt", working_image="data:image/png;base64,iVBORw0KGgo=",
                                                 kiswahili=True), "ok")
        self.assertEqual(seen["images"][0][:4], b"\x89PNG")

    @override_settings(AI_FALLBACK="deepseek:deepseek-flash",
                       AI_ROUTE_OVERRIDES={"marking": "gemini:gemini-2.5-flash"})
    def test_deepseek_backs_up_gemini_when_set(self):
        from questions import ai_grading
        seen = []

        def gemini(*a, **k):
            seen.append("gemini")
            raise RuntimeError("daily limit")

        def ds(system, prompt, model, max_tokens, want_json, images=None, **kw):
            seen.append("deepseek")
            return "marked by deepseek", 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"gemini": gemini, "deepseek": ds}):
            self.assertEqual(ai_grading._call_with_fallback("p", None, 400, ai_routing.route_for("marking"),
                                                            "marking"), "marked by deepseek")
        self.assertEqual(seen, ["gemini", "deepseek"])

    @override_settings(AI_ROUTE_OVERRIDES={"marking": "deepseek:deepseek-flash",
                                           "vision": "gemini:gemini-2.5-flash"})
    def test_photo_goes_to_gemini(self):
        from questions import ai_grading
        seen = []

        def gemini(system, prompt, model, max_tokens, want_json, images=None, **kw):
            seen.append(("gemini", bool(images)))
            return "read by gemini", 1, 1
        img = "data:image/png;base64,iVBORw0KGgo="
        with mock.patch.dict(generation._PROVIDERS, {"gemini": gemini}):
            self.assertEqual(ai_grading._call_with_fallback("p", img, 400, ai_routing.route_for("marking"),
                                                            "marking"), "read by gemini")
        self.assertEqual(seen, [("gemini", True)])

    @override_settings(AI_PROFILE="deepseek")
    def test_english_photo_of_working_skips_deepseek(self):
        from questions import ai_grading
        seen = []

        def openai(system, prompt, model, max_tokens, want_json, images=None, **kw):
            seen.append((model, bool(images)))
            return "ok", 1, 1
        no_ds = mock.Mock(side_effect=AssertionError("DeepSeek got an image"))
        with mock.patch.dict(generation._PROVIDERS, {"openai": openai, "deepseek": no_ds}):
            self.assertEqual(ai_grading._call_ai("prompt", working_image="data:image/png;base64,iVBORw0KGgo="),
                             "ok")
            # The raced backup marker is OpenAI too.
            self.assertEqual(ai_grading._call_marker("p", "data:image/png;base64,iVBORw0KGgo=", 400,
                                                     ai_routing.route_for("marking"), "marking"), "ok")
        self.assertEqual(seen, [("gpt-6.1-terra", True)] * 2)
        # Without a photo, English marking stays on DeepSeek.
        with mock.patch.object(ai_grading, "_call_generation_marking", return_value="ds") as gen:
            ai_grading._call_ai("prompt")
        self.assertEqual(gen.call_args.args[3].provider, "deepseek")

    @override_settings(AI_PROFILE="deepseek")
    def test_failed_photo_marking_does_not_retry_on_deepseek(self):
        from questions import ai_grading
        with mock.patch.object(ai_grading, "_call_generation_marking",
                               side_effect=RuntimeError("down")) as gen:
            with self.assertRaises(RuntimeError):
                ai_grading._call_with_fallback("p", "data:image/png;base64,iVBORw0KGgo=", 400,
                                               ai_routing.route_for("marking"), "marking")
        self.assertEqual([c.args[3] for c in gen.call_args_list], [TERRA])

    def test_marking_on_openai_gets_headroom_and_low_effort(self):
        from questions import ai_grading
        sent = {}

        class Client:
            class chat:
                class completions:
                    @staticmethod
                    def create(**kw):
                        sent.update(kw)
                        return SimpleNamespace(usage=SimpleNamespace(prompt_tokens=3, completion_tokens=2),
                                               choices=[SimpleNamespace(message=SimpleNamespace(content="mark"))])
        with mock.patch("openai.OpenAI", return_value=Client()):
            self.assertEqual(ai_grading._call_marker("p", None, 400, TERRA, "marking_kiswahili"), "mark")
        self.assertEqual(sent["max_completion_tokens"], 400 + generation.THINKING_HEADROOM)
        self.assertEqual(sent["reasoning_effort"], "low")

    def test_backup_marker_is_the_routing_fallback(self):
        from questions import ai_grading
        with override_settings(AI_PROFILE="deepseek"):
            self.assertEqual(ai_grading._backup_marker(False), (TERRA, "marking"))
            self.assertEqual(ai_grading._backup_marker(True)[0].provider, "deepseek")
        with override_settings(ANTHROPIC_API_KEY="set"):        # Claude marking: a sibling Claude model
            self.assertEqual(ai_grading._backup_marker(False)[0], Route("anthropic", "claude-opus-4-8"))

    def test_with_a_key_claude_routes_still_use_claude(self):
        from questions import ai_grading
        with override_settings(ANTHROPIC_API_KEY="set"), \
                mock.patch.object(ai_grading, "_call_claude", return_value="claude") as claude:
            self.assertEqual(ai_grading._call_ai("prompt"), "claude")
        self.assertEqual(claude.call_args.kwargs["model"], "claude-sonnet-4-6")


@override_settings(ANTHROPIC_API_KEY="")
class Explanations(TestCase):
    def _question(self, expl):
        subject = Subject.objects.create(name="Science", slug="science")
        topic = Topic.objects.create(subject=subject, grade=6, name="Plants", slug="plants")
        from questions.models import Question
        return Question.objects.create(topic=topic, question_type="structured", question_text="Name it.",
                                       correct_answer="leaf", explanation=expl, max_marks=4)

    MACHINERY = "Category 1: Acceptable concepts. Award 1 mark each, max 4 marks."

    def test_failed_studentize_does_not_cache_empty(self):
        from questions import ai_grading
        q = self._question(self.MACHINERY)
        with mock.patch.object(ai_grading, "_call_marker", side_effect=RuntimeError("down")):
            self.assertEqual(ai_grading._studentize_explanation(q, self.MACHINERY, False), "")
        q.refresh_from_db()
        self.assertFalse(q.cached_ai_explanation)
        # An empty answer is a failure too.
        with mock.patch.object(ai_grading, "_call_marker", return_value="   "):
            self.assertEqual(ai_grading._studentize_explanation(q, self.MACHINERY, False), "")
        q.refresh_from_db()
        self.assertFalse(q.cached_ai_explanation)

    def test_studentize_runs_on_openai_and_caches_real_output(self):
        from questions import ai_grading
        q = self._question(self.MACHINERY)
        with mock.patch.object(ai_grading, "_call_generation_marking",
                               return_value="Leaves make food for the plant.") as gen, \
                mock.patch.object(ai_grading, "_call_claude", side_effect=AssertionError("Claude")):
            self.assertEqual(ai_grading._studentize_explanation(q, self.MACHINERY, False),
                             "Leaves make food for the plant.")
        self.assertEqual(gen.call_args.args[3], TERRA)
        q.refresh_from_db()
        self.assertEqual(q.cached_ai_explanation["shown"], "Leaves make food for the plant.")

    def test_failed_rephrase_shows_the_teacher_text_and_caches_nothing(self):
        from questions import ai_grading
        q = self._question("Leaves make food.")
        with mock.patch.object(ai_grading, "_call_marker", side_effect=RuntimeError("down")):
            self.assertEqual(ai_grading._present_explanation(q, "Leaves make food.", False), "Leaves make food.")
        q.refresh_from_db()
        self.assertFalse(q.cached_ai_explanation)


@override_settings(ANTHROPIC_API_KEY="")
class Tutor(TestCase):
    topic = SimpleNamespace(subject=SimpleNamespace(name="Mathematics"), grade=7, name="Fractions")

    def setUp(self):
        # The topic here is a stand-in, so there is no question bank to look in.
        p = mock.patch("questions.bank_pictures.pictures", return_value=[])
        p.start()
        self.addCleanup(p.stop)
    pdf = {"name": "x.pdf", "media_type": "application/pdf", "data": "JVBERi0="}

    @override_settings(AI_TUTOR_PILOT=True)
    def test_pilot_uses_deepseek_and_pdfs_go_to_openai(self):
        with mock.patch.object(tutor, "_deepseek_chat", return_value="ds") as ds, \
                mock.patch.object(tutor, "_openai_chat", return_value="openai") as oa, \
                mock.patch.object(tutor, "_call_claude", side_effect=AssertionError("Claude")):
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "hi"}]), "ds")
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "see"}],
                                              attachment=self.pdf), "openai")
            ds.assert_called_once()
        self.assertEqual(oa.call_args.args[3], TERRA)

    def test_pdf_is_sent_to_openai_as_a_base64_file(self):
        sent = {}

        class Client:
            class chat:
                class completions:
                    @staticmethod
                    def create(**kw):
                        sent.update(kw)
                        return SimpleNamespace(usage=SimpleNamespace(prompt_tokens=3, completion_tokens=2),
                                               choices=[SimpleNamespace(message=SimpleNamespace(content="read it"))])
        with mock.patch("openai.OpenAI", return_value=Client()):
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "see"}],
                                              attachment=self.pdf), "read it")
        self.assertEqual(sent["model"], "gpt-6.1-terra")
        parts = sent["messages"][-1]["content"]
        self.assertEqual(parts[0], {"type": "file", "file": {
            "filename": "attachment.pdf", "file_data": "data:application/pdf;base64,JVBERi0="}})
        self.assertEqual(parts[1], {"type": "text", "text": "see"})
        self.assertEqual(ApiCall.objects.get(task="tutor").provider, "openai")
        self.assertEqual(sent["max_completion_tokens"], 1200 + generation.THINKING_HEADROOM)
        self.assertEqual(sent["reasoning_effort"], "low")

    def test_an_image_attachment_goes_to_openai_with_no_deepseek_fallback(self):
        image = {"name": "x.png", "media_type": "image/png", "data": "iVBORw0KGgo="}
        with mock.patch.object(tutor, "_deepseek_chat", side_effect=AssertionError("DeepSeek")), \
                mock.patch.object(tutor, "_openai_chat", return_value="openai") as oa:
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "see"}],
                                              attachment=image), "openai")
        self.assertEqual(oa.call_args.args[3], TERRA)
        with mock.patch.object(tutor, "_deepseek_chat", side_effect=AssertionError("DeepSeek")), \
                mock.patch.object(tutor, "_openai_chat", side_effect=RuntimeError("down")):
            with self.assertRaises(RuntimeError):
                tutor.tutor_chat(self.topic, [{"role": "user", "content": "see"}], attachment=image)

    @override_settings(AI_TUTOR_PILOT=True)
    def test_pilot_failure_falls_back_to_openai(self):
        with mock.patch.object(tutor, "_deepseek_chat", side_effect=RuntimeError("down")), \
                mock.patch.object(tutor, "_openai_chat", return_value="openai"), \
                mock.patch.object(tutor, "_call_claude", side_effect=AssertionError("Claude")):
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "hi"}]), "openai")

    def test_default_tutor_is_deepseek(self):
        with mock.patch.object(tutor, "_deepseek_chat", return_value="ds") as ds, \
                mock.patch.object(tutor, "_call_claude", return_value="claude") as claude:
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "hi"}]), "ds")
            claude.assert_not_called()

    @override_settings(AI_ROUTE_OVERRIDES={"tutor": "anthropic:claude-sonnet-4-6"}, ANTHROPIC_API_KEY="set")
    def test_tutor_can_be_switched_back_to_claude_by_setting(self):
        with mock.patch.object(tutor, "_deepseek_chat") as ds, \
                mock.patch.object(tutor, "_call_claude", return_value="claude"):
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "hi"}]), "claude")
            ds.assert_not_called()

    @override_settings(AI_ROUTE_OVERRIDES={"tutor": "anthropic:claude-sonnet-4-6"})
    def test_a_claude_tutor_without_a_key_runs_on_openai(self):
        with mock.patch.object(tutor, "_openai_chat", return_value="openai"), \
                mock.patch.object(tutor, "_call_claude", side_effect=AssertionError("Claude")):
            self.assertEqual(tutor.tutor_chat(self.topic, [{"role": "user", "content": "hi"}]), "openai")


@override_settings(ANTHROPIC_API_KEY="")
class TutorLessonsOnDeepSeek(TestCase):
    def test_lessons_are_written_by_deepseek_with_thinking(self):
        with mock.patch("questions.generation.generate", return_value='{"heading": "x"}') as gen, \
                mock.patch.object(tutor, "_call_claude") as claude:
            self.assertEqual(tutor._write_content("sys", "prompt", 5000, task="tutor-lesson"), '{"heading": "x"}')
        self.assertEqual(gen.call_args.kwargs["provider"], "deepseek")
        self.assertTrue(gen.call_args.kwargs["thinking"])
        self.assertTrue(gen.call_args.kwargs["want_json"])
        claude.assert_not_called()

    def test_failure_or_bad_json_falls_back_to_openai(self):
        for bad in (RuntimeError("down"), "not json at all"):
            def gen(prompt, system="", **kw):
                if kw["provider"] == "openai":
                    return '{"heading": "c"}'
                if isinstance(bad, Exception):
                    raise bad
                return bad
            with mock.patch("questions.generation.generate", side_effect=gen) as g, \
                    mock.patch.object(tutor, "_call_claude", side_effect=AssertionError("Claude")):
                self.assertEqual(tutor._write_content("sys", "p", 5000, task="tutor-lesson"), '{"heading": "c"}')
            self.assertEqual(g.call_args.kwargs["model"], "gpt-6.1-terra")


@override_settings(ANTHROPIC_API_KEY="")
class BulkUploadAndLegacy(TestCase):
    def test_scans_are_read_and_parsed_by_openai(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from questions import bulk_upload
        seen = []

        def openai(system, prompt, model, max_tokens, want_json, images=None):
            seen.append((model, [im[:4] for im in images or []], want_json))
            return ('Q1. What is 2 + 2?' if images else
                    '{"questions": [{"question_text": "What is 2 + 2?", "correct_answer": "4"}]}'), 1, 1
        up = bulk_upload.BulkExamUploader()
        with mock.patch.dict(generation._PROVIDERS, {"openai": openai}):
            text = up._extract_with_gemini_vision(SimpleUploadedFile("scan.pdf", b"%PDF-1.4 scan"))
            parsed = up._parse_questions_with_ai(text, 999, 7)
        self.assertEqual(text, "Q1. What is 2 + 2?")
        self.assertEqual(parsed[0]["correct_answer"], "4")
        self.assertEqual(seen, [("gpt-6.1-terra", [b"%PDF"], False), ("gpt-6.1-terra", [], True)])

    def test_ai_service_runs_on_openai(self):
        from questions import ai_service

        def openai(system, prompt, model, max_tokens, want_json, images=None):
            return '{"score": 1, "is_correct": true, "feedback": "Good", "model_answer": "x"}', 1, 1
        with mock.patch.dict(generation._PROVIDERS, {"openai": openai}):
            self.assertEqual(ai_service.mark_open_answer("q", "a", "Science", "7", 1, "Amina")["score"], 1)
        self.assertEqual(ApiCall.objects.get().model, "gpt-6.1-terra")


class InquiryQuestion(TestCase):
    def test_kicd_wording_is_used(self):
        s = Substrand(name="Integers", inquiry_questions=["How do we carry out operations of integers in real-life situations?",
                                                          "How do we apply integers in daily activities?"])
        self.assertEqual(studio.kicd_inquiry_question("How can we use integers in our daily lives?", s, 0),
                         "How do we apply integers in daily activities?")
        self.assertEqual(studio.kicd_inquiry_question("", s, 1), "How do we apply integers in daily activities?")
        self.assertEqual(studio.kicd_inquiry_question("anything", Substrand(name="x", inquiry_questions=[]), 0), "anything")
        numbered = Substrand(name="y", inquiry_questions=["1. How do we work out the cubes of numbers?"])
        self.assertEqual(studio.kicd_inquiry_question("", numbered, 0), "How do we work out the cubes of numbers?")
