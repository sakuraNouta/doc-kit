"""Tests for generate_wechat_article_docx.py"""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from generate_wechat_article_docx import (
    ImageBlock,
    TextBlock,
    _article_id_from_url,
    parse_article_html,
    parse_html_file,
)


SIMPLE_WECHAT_HTML = """
<html>
  <head>
    <title>示例文章</title>
  </head>
  <body>
    <h1 id="activity-name">测试标题</h1>
    <a id="js_name">测试作者</a>
    <em id="publish_time">2026-04-04</em>
    <div id="js_content">
      <section>
        <p>第一段正文。</p>
        <p><img data-src="https://example.com/cover.jpg" /></p>
        <h2>小节标题</h2>
        <p>第二段正文。</p>
        <ul>
          <li>要点一</li>
          <li>要点二</li>
        </ul>
      </section>
    </div>
  </body>
</html>
"""

VERIFY_HTML = """
<html>
  <head><title>微信公众平台</title></head>
  <body>
    <h2>环境异常</h2>
    <p>当前环境异常，完成验证后即可继续访问。</p>
  </body>
</html>
"""


class TestParseArticleHtml(unittest.TestCase):
    def test_extracts_basic_article(self):
        article = parse_article_html(SIMPLE_WECHAT_HTML)

        self.assertEqual(article.title, "测试标题")
        self.assertEqual(article.author, "测试作者")
        self.assertEqual(article.publish_time, "2026-04-04")
        self.assertEqual(article.blocks[0], TextBlock("paragraph", "第一段正文。"))
        self.assertIn(ImageBlock("image", "https://example.com/cover.jpg"), article.blocks)
        self.assertIn(TextBlock("heading", "小节标题"), article.blocks)
        self.assertIn(TextBlock("list", "要点一"), article.blocks)
        self.assertIn(TextBlock("list", "要点二"), article.blocks)

    def test_verification_page_raises(self):
        with self.assertRaises(RuntimeError):
            parse_article_html(VERIFY_HTML)

    def test_missing_content_raises(self):
        with self.assertRaises(RuntimeError):
            parse_article_html("<html><body><h1>empty</h1></body></html>")


class TestParseHtmlFile(unittest.TestCase):
    def test_parse_html_file(self):
        with tempfile.NamedTemporaryFile(mode="w", suffix=".html", delete=False, encoding="utf-8") as handle:
            handle.write(SIMPLE_WECHAT_HTML)
            html_path = Path(handle.name)

        try:
            article = parse_html_file(html_path)
            self.assertEqual(article.title, "测试标题")
        finally:
            html_path.unlink(missing_ok=True)


class TestArticleIdFromUrl(unittest.TestCase):
    def test_standard_share_url(self):
        self.assertEqual(
            _article_id_from_url("https://mp.weixin.qq.com/s/FoGaM1cSKzgVrtRzYBdMhg"),
            "FoGaM1cSKzgVrtRzYBdMhg",
        )

    def test_unknown_path(self):
        self.assertEqual(_article_id_from_url("https://mp.weixin.qq.com/"), "article")


if __name__ == "__main__":
    unittest.main(verbosity=2)
