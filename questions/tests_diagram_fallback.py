from unittest.mock import patch

from django.test import TestCase, override_settings

from questions import diagrams
from questions.models import Diagram

SVG = ('<svg viewBox="0 0 800 600" onload="alert(1)"><script>alert(2)</script>'
       '<rect width="800" height="600" fill="white"/><circle cx="1" cy="1" r="1" fill="url(https://x.io/a)"/>'
       '<a href="https://x.io"><text>bad</text></a><path d="M0 0L9 9"/><line x1="0" y1="0" x2="1" y2="1"/>'
       '<text x="10" y="20">nucleus</text></svg>')


@override_settings(DRAW_DIAGRAMS=True)
class DiagramFallback(TestCase):
    def test_clean_svg_strips_anything_that_runs(self):
        out = diagrams._clean_svg("Here you go:\n```svg\n" + SVG + "\n```").decode()
        for bad in ("script", "onload", "https://", "<a ", "alert"):
            self.assertNotIn(bad, out)
        self.assertIn('xmlns="http://www.w3.org/2000/svg"', out)
        self.assertIn("nucleus", out)
        self.assertIsNone(diagrams._clean_svg("Sorry, I can't draw that."))

    @override_settings(OPENAI_API_KEY="")
    def test_free_key_draws_as_svg(self):
        """No image quota and no OpenAI: the picture still comes, as SVG, and is served safely."""
        spec = {"subject": "a plant cell", "labels": ["nucleus"]}
        with patch.object(diagrams, "_draw_gemini_image", return_value=None), \
                patch.object(diagrams, "_gemini_client", return_value=object()), \
                patch.object(diagrams, "_svg_on", side_effect=lambda c, m, s, k, u: diagrams._store(
                    diagrams._clean_svg(SVG), k, s, model=m, content_type="image/svg+xml", cost=0)):
            url = diagrams.generate_diagram(spec)
        d = Diagram.objects.get()
        self.assertEqual((url, d.content_type, d.cost_usd), (d.url, "image/svg+xml", 0))
        r = self.client.get(url)
        self.assertEqual(r["Content-Type"], "image/svg+xml")
        self.assertIn("sandbox", r["Content-Security-Policy"])
        # drawn once: the same picture again costs nothing
        with patch.object(diagrams, "_draw_gemini_image") as img:
            self.assertEqual(diagrams.generate_diagram(spec), url)
            img.assert_not_called()

    def test_order_image_then_openai_then_svg(self):
        calls = []
        def fake(name, result):
            return lambda s, k, u: calls.append(name) or result
        with patch.object(diagrams, "_draw_gemini_image", fake("image", None)), \
                patch.object(diagrams, "_draw_openai", fake("openai", None)), \
                patch.object(diagrams, "_draw_gemini_svg", fake("svg", "/api/diagrams/x.png")):
            self.assertEqual(diagrams.generate_diagram({"subject": "a leaf"}), "/api/diagrams/x.png")
        self.assertEqual(calls, ["image", "openai", "svg"])
