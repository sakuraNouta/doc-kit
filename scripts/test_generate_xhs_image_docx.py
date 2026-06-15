"""Tests for generate_xhs_image_docx.py"""
from __future__ import annotations

import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from generate_xhs_image_docx import (
    SlideImage,
    XhsSlideParser,
    _note_id_from_url,
    fetch_images_from_url,
    infer_suffix,
    parse_html,
)


# ---------------------------------------------------------------------------
# XhsSlideParser
# ---------------------------------------------------------------------------

SIMPLE_SLIDE_HTML = """
<div class="swiper-slide" data-swiper-slide-index="0" data-index="0">
  <div class="img-container">
    <img src="https://example.com/image0.jpg" />
  </div>
</div>
<div class="swiper-slide" data-swiper-slide-index="1" data-index="1">
  <div class="img-container">
    <img src="https://example.com/image1.jpg" />
  </div>
</div>
"""

DUPLICATE_SLIDE_HTML = """
<div class="swiper-slide swiper-slide-duplicate" data-swiper-slide-index="0">
  <img src="https://example.com/image0.jpg" />
</div>
<div class="swiper-slide" data-swiper-slide-index="0">
  <img src="https://example.com/image0.jpg" />
</div>
<div class="swiper-slide" data-swiper-slide-index="1">
  <img src="https://example.com/image1.jpg" />
</div>
"""


class TestXhsSlideParser(unittest.TestCase):
    def _parse(self, html: str) -> list[SlideImage]:
        parser = XhsSlideParser()
        parser.feed(html)
        return parser.items

    def test_basic_two_slides(self):
        items = self._parse(SIMPLE_SLIDE_HTML)
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0].slide_index, 0)
        self.assertEqual(items[0].image_url, "https://example.com/image0.jpg")
        self.assertEqual(items[1].slide_index, 1)

    def test_no_slides_returns_empty(self):
        items = self._parse("<div class='other'><img src='x.jpg'/></div>")
        self.assertEqual(items, [])

    def test_img_without_src_ignored(self):
        html = '<div class="swiper-slide" data-swiper-slide-index="0"><img /></div>'
        items = self._parse(html)
        self.assertEqual(items, [])

    def test_duplicate_slides_collected(self):
        # Parser collects all; parse_html deduplicates
        items = self._parse(DUPLICATE_SLIDE_HTML)
        urls = [i.image_url for i in items]
        self.assertIn("https://example.com/image0.jpg", urls)
        self.assertIn("https://example.com/image1.jpg", urls)


# ---------------------------------------------------------------------------
# parse_html (file-based)
# ---------------------------------------------------------------------------

class TestParseHtml(unittest.TestCase):
    def _write_and_parse(self, html: str) -> list[SlideImage]:
        with tempfile.NamedTemporaryFile(mode="w", suffix=".html", delete=False, encoding="utf-8") as f:
            f.write(html)
            path = Path(f.name)
        try:
            return parse_html(path)
        finally:
            path.unlink(missing_ok=True)

    def test_deduplication_and_ordering(self):
        items = self._write_and_parse(DUPLICATE_SLIDE_HTML)
        # After dedup: index 0 + index 1
        self.assertEqual(len(items), 2)
        self.assertEqual([i.slide_index for i in items], [0, 1])

    def test_no_images_raises(self):
        with self.assertRaises(RuntimeError):
            self._write_and_parse("<html><body>no images</body></html>")

    def test_real_xhs_html(self):
        html_path = Path(__file__).parent.parent / "tmp" / "xhs.html"
        if not html_path.exists():
            self.skipTest("tmp/xhs.html not present")
        items = parse_html(html_path)
        self.assertGreater(len(items), 0)
        for i, item in enumerate(items):
            self.assertEqual(item.slide_index, i)
            self.assertTrue(item.image_url.startswith("http"))


# ---------------------------------------------------------------------------
# infer_suffix
# ---------------------------------------------------------------------------

class TestNoteIdFromUrl(unittest.TestCase):
    def test_standard_url(self):
        url = "https://www.xiaohongshu.com/explore/69c67f9d000000001a030e32?xsec_token=abc"
        self.assertEqual(_note_id_from_url(url), "69c67f9d000000001a030e32")

    def test_url_without_note_id(self):
        self.assertEqual(_note_id_from_url("https://www.xiaohongshu.com/"), "unknown")


class TestInferSuffix(unittest.TestCase):
    def test_extension_from_url_path(self):
        self.assertEqual(infer_suffix("https://cdn.example.com/img.jpg", None), ".jpg")

    def test_extension_from_content_type(self):
        self.assertEqual(infer_suffix("https://cdn.example.com/img", "image/webp"), ".webp")

    def test_fallback_when_unknown(self):
        result = infer_suffix("https://cdn.example.com/img", "application/octet-stream")
        self.assertTrue(result.startswith(".") or result == ".img")


# ---------------------------------------------------------------------------
# fetch_images_from_url — mocked HTTP
# ---------------------------------------------------------------------------

def _make_initial_state(image_urls: list[str]) -> str:
    image_list = [{"urlDefault": url} for url in image_urls]
    state = {
        "note": {
            "noteDetailMap": {
                "abc123": {
                    "note": {"imageList": image_list}
                }
            }
        }
    }
    return json.dumps(state)


class TestFetchImagesFromUrl(unittest.TestCase):
    def _mock_response(self, body: str, status: int = 200):
        mock_resp = MagicMock()
        mock_resp.status_code = status
        mock_resp.text = body
        mock_resp.raise_for_status = MagicMock()
        return mock_resp

    def _make_html(self, state_json: str) -> str:
        return f"<html><head></head><body><script>window.__INITIAL_STATE__={state_json}</script></body></html>"

    @patch("generate_xhs_image_docx.requests.get")
    def test_extracts_images_from_initial_state(self, mock_get):
        urls = ["https://cdn.xhs.com/img1.jpg", "https://cdn.xhs.com/img2.jpg"]
        mock_get.return_value = self._mock_response(self._make_html(_make_initial_state(urls)))

        items = fetch_images_from_url("https://www.xiaohongshu.com/explore/abc123")

        self.assertEqual(len(items), 2)
        self.assertEqual(items[0].image_url, urls[0])
        self.assertEqual(items[1].image_url, urls[1])

    @patch("generate_xhs_image_docx.requests.get")
    def test_handles_undefined_literals(self, mock_get):
        # XHS pages contain `undefined` values in the JS object
        state_with_undefined = (
            '{"note":{"noteDetailMap":{"x":{"note":{"imageList":'
            '[{"urlDefault":"https://cdn.xhs.com/img.jpg","extra":undefined}]}}}}}'
        )
        mock_get.return_value = self._mock_response(self._make_html(state_with_undefined))

        items = fetch_images_from_url("https://www.xiaohongshu.com/explore/x")
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0].image_url, "https://cdn.xhs.com/img.jpg")

    @patch("generate_xhs_image_docx.requests.get")
    def test_raises_when_no_initial_state(self, mock_get):
        mock_get.return_value = self._mock_response("<html><body>nothing here</body></html>")

        with self.assertRaises(RuntimeError, msg="未能在页面中找到"):
            fetch_images_from_url("https://www.xiaohongshu.com/explore/abc")

    @patch("generate_xhs_image_docx.requests.get")
    def test_raises_when_no_note_detail_map(self, mock_get):
        state = json.dumps({"note": {"noteDetailMap": {}}})
        mock_get.return_value = self._mock_response(self._make_html(state))

        with self.assertRaises(RuntimeError):
            fetch_images_from_url("https://www.xiaohongshu.com/explore/abc")


if __name__ == "__main__":
    unittest.main(verbosity=2)
