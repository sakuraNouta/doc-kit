from __future__ import annotations

import argparse
import mimetypes
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable
from urllib.parse import urlparse

import requests
from bs4 import BeautifulSoup, NavigableString, Tag
from PIL import Image

try:
    from docx import Document
    from docx.enum.style import WD_STYLE_TYPE
    from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Cm, Mm, Pt
except ImportError as exc:  # pragma: no cover
    raise SystemExit(
        "Missing dependency: python-docx. Install it with "
        "`pip3 install python-docx` or make it available on PYTHONPATH."
    ) from exc


REQUEST_TIMEOUT = 30
DEFAULT_HTML_PATH = Path("tmp/wechat.html")
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36"
)
WECHAT_HEADERS = {
    "User-Agent": USER_AGENT,
    "Referer": "https://mp.weixin.qq.com/",
    "Connection": "close",
}
MAX_IMAGE_WIDTH = Mm(160)
CONTENT_TYPE_SUFFIXES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/bmp": ".bmp",
    "image/tiff": ".tif",
}
SKIP_TAGS = {"script", "style", "noscript", "svg", "iframe", "video"}
HEADING_TAGS = {"h1", "h2", "h3", "h4"}


@dataclass(frozen=True)
class TextBlock:
    kind: str
    text: str


@dataclass(frozen=True)
class ImageBlock:
    kind: str
    image_url: str


Block = TextBlock | ImageBlock


@dataclass(frozen=True)
class WeChatArticle:
    title: str
    author: str
    publish_time: str
    blocks: list[Block]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate a DOCX from a WeChat article.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--url", type=str, default=None, help="WeChat article URL to fetch directly.")
    group.add_argument("--html", type=Path, default=None, help="Path to local WeChat article HTML.")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path to output docx (default: output/doc/wechat-<article_id>.docx).",
    )
    parser.add_argument(
        "--tmp-dir",
        type=Path,
        default=None,
        help="Directory for downloaded and converted images (default: tmp/docs/wechat-<article_id>).",
    )
    return parser.parse_args()


def fetch_html(url: str) -> str:
    response = requests.get(url, headers=WECHAT_HEADERS, timeout=REQUEST_TIMEOUT)
    response.raise_for_status()
    return response.text


def parse_article_html(html: str) -> WeChatArticle:
    soup = BeautifulSoup(html, "html.parser")
    _raise_if_verification_page(soup)

    content_root = (
        soup.select_one("#js_content")
        or soup.select_one(".rich_media_content")
        or soup.select_one("article")
    )
    if content_root is None:
        raise RuntimeError("未找到公众号正文容器（#js_content），请尝试手动粘贴完整页面 HTML。")

    title = (
        _first_text(
            soup.select_one("#activity-name"),
            soup.select_one(".rich_media_title"),
        )
        or _first_attr_text(soup.select_one("meta[property='og:title']"), "content")
        or "未命名微信文章"
    )

    author = _first_text(
        soup.select_one("#js_name"),
        soup.select_one(".account_nickname_inner"),
        soup.select_one(".profile_meta_value"),
    )
    publish_time = (
        _first_text(
            soup.select_one("#publish_time"),
            soup.select_one(".rich_media_meta.rich_media_meta_text"),
        )
        or _first_attr_text(soup.select_one("meta[property='article:published_time']"), "content")
    )

    blocks = _collect_blocks(content_root)
    if not blocks:
        raise RuntimeError("正文容器已找到，但未提取到正文内容。")

    return WeChatArticle(
        title=_normalize_text(title),
        author=_normalize_text(author),
        publish_time=_normalize_text(publish_time),
        blocks=blocks,
    )


def parse_html_file(html_path: Path) -> WeChatArticle:
    html = html_path.read_text(encoding="utf-8")
    return parse_article_html(html)


def _raise_if_verification_page(soup: BeautifulSoup) -> None:
    title = _normalize_text(soup.title.get_text(" ", strip=True) if soup.title else "")
    text = _normalize_text(soup.get_text(" ", strip=True))
    if "环境异常" in text and "完成验证后即可继续访问" in text:
        raise RuntimeError("微信返回了“环境异常 / 需要验证”页面。请改用浏览器打开后粘贴完整 HTML。")
    if "secitptpage/verify" in text or title == "微信公众平台":
        raise RuntimeError("微信页面需要额外验证，服务端无法直接抓取。请改用手动粘贴 HTML。")


def _first_text(*nodes: Tag | None) -> str:
    for node in nodes:
        if node is None:
            continue
        value = node.get_text(" ", strip=True)
        normalized = _normalize_text(value)
        if normalized:
            return normalized
    return ""


def _first_attr_text(node: Tag | None, attr: str) -> str:
    if node is None:
        return ""
    return _normalize_text(node.get(attr, ""))


def _collect_blocks(node: Tag) -> list[Block]:
    blocks: list[Block] = []
    seen_images: set[str] = set()

    def visit(current: Tag) -> None:
        for child in current.children:
            if isinstance(child, NavigableString):
                continue
            if not isinstance(child, Tag):
                continue
            if child.name in SKIP_TAGS:
                continue

            if child.name in HEADING_TAGS:
                text = _extract_text(child)
                if text:
                    blocks.append(TextBlock("heading", text))
                _collect_images_from_node(child, blocks, seen_images)
                continue

            if child.name in {"ul", "ol"}:
                for item in child.find_all("li", recursive=False):
                    text = _extract_text(item)
                    if text:
                        blocks.append(TextBlock("list", text))
                    _collect_images_from_node(item, blocks, seen_images)
                continue

            if child.name in {"p", "blockquote"}:
                text = _extract_text(child)
                if text:
                    blocks.append(TextBlock("paragraph", text))
                _collect_images_from_node(child, blocks, seen_images)
                continue

            if child.name in {"img", "figure"}:
                _collect_images_from_node(child, blocks, seen_images)
                continue

            visit(child)

    visit(node)
    return _dedupe_adjacent_text(blocks)


def _collect_images_from_node(node: Tag, blocks: list[Block], seen_images: set[str]) -> None:
    image_nodes = [node] if node.name == "img" else node.find_all("img")
    for image_node in image_nodes:
        image_url = _extract_image_url(image_node)
        if not image_url or image_url in seen_images:
            continue
        seen_images.add(image_url)
        blocks.append(ImageBlock("image", image_url))


def _extract_image_url(node: Tag) -> str:
    for key in ("data-src", "data-original", "src", "data-backsrc"):
        value = _normalize_text(node.get(key, ""))
        if value.startswith("//"):
            return f"https:{value}"
        if value.startswith("http://") or value.startswith("https://"):
            return value
    return ""


def _extract_text(node: Tag) -> str:
    for tag in node.find_all(SKIP_TAGS):
        tag.decompose()
    text = node.get_text(" ", strip=True)
    return _normalize_text(text)


def _dedupe_adjacent_text(blocks: list[Block]) -> list[Block]:
    deduped: list[Block] = []
    previous_key: tuple[str, str] | None = None

    for block in blocks:
        if isinstance(block, TextBlock):
            key = (block.kind, block.text)
            if key == previous_key:
                continue
            previous_key = key
        else:
            previous_key = None
        deduped.append(block)

    return deduped


def _normalize_text(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def _article_id_from_url(url: str) -> str:
    parsed = urlparse(url)
    match = re.search(r"/s/([A-Za-z0-9_-]+)", parsed.path)
    return match.group(1) if match else "article"


def ensure_dirs(tmp_dir: Path, output_path: Path) -> tuple[Path, Path]:
    image_dir = tmp_dir / "images"
    converted_dir = tmp_dir / "converted"
    image_dir.mkdir(parents=True, exist_ok=True)
    converted_dir.mkdir(parents=True, exist_ok=True)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    return image_dir, converted_dir


def infer_suffix(url: str, content_type: str | None) -> str:
    parsed = urlparse(url)
    suffix = Path(parsed.path).suffix.lower()
    if suffix:
        return suffix

    clean_content_type = (content_type or "").split(";", 1)[0].strip().lower()
    if clean_content_type in CONTENT_TYPE_SUFFIXES:
        return CONTENT_TYPE_SUFFIXES[clean_content_type]

    guessed = mimetypes.guess_extension(clean_content_type)
    return guessed or ".img"


def download_image(image_url: str, ordinal: int, image_dir: Path) -> Path:
    response = requests.get(image_url, headers=WECHAT_HEADERS, timeout=REQUEST_TIMEOUT)
    response.raise_for_status()

    suffix = infer_suffix(image_url, response.headers.get("Content-Type"))
    image_path = image_dir / f"image_{ordinal:02d}{suffix}"
    image_path.write_bytes(response.content)
    return image_path


def convert_for_docx(source_path: Path, converted_dir: Path, ordinal: int) -> Path:
    if source_path.suffix.lower() not in {".webp", ".img"}:
        return source_path

    converted_path = converted_dir / f"image_{ordinal:02d}.png"
    with Image.open(source_path) as image:
        converted = image.convert("RGB") if image.mode in {"RGBA", "P", "LA"} else image
        converted.save(converted_path, format="PNG")
    return converted_path


def download_images(article: WeChatArticle, image_dir: Path, converted_dir: Path) -> dict[str, Path]:
    image_paths: dict[str, Path] = {}
    image_urls = [
        block.image_url
        for block in article.blocks
        if isinstance(block, ImageBlock)
    ]
    for ordinal, image_url in enumerate(image_urls, start=1):
        source_path = download_image(image_url, ordinal, image_dir)
        image_paths[image_url] = convert_for_docx(source_path, converted_dir, ordinal)
    return image_paths


def configure_document(document: Document) -> None:
    section = document.sections[0]
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)

    styles = document.styles
    if "WechatQuote" not in styles:
        quote_style = styles.add_style("WechatQuote", WD_STYLE_TYPE.PARAGRAPH)
        quote_style.base_style = styles["Normal"]
        quote_style.font.size = Pt(11)


def _set_paragraph_shading(paragraph, fill: str) -> None:
    paragraph_properties = paragraph._element.get_or_add_pPr()
    shading = OxmlElement("w:shd")
    shading.set(qn("w:fill"), fill)
    paragraph_properties.append(shading)


def add_article_to_document(document: Document, article: WeChatArticle, image_paths: dict[str, Path]) -> None:
    title = document.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.LEFT
    title_format = title.paragraph_format
    title_format.space_after = Pt(10)
    title_run = title.add_run(article.title)
    title_run.bold = True
    title_run.font.size = Pt(20)

    meta_bits = [bit for bit in (article.author, article.publish_time) if bit]
    if meta_bits:
        meta = document.add_paragraph("  ".join(meta_bits))
        meta_format = meta.paragraph_format
        meta_format.space_after = Pt(14)
        meta_run = meta.runs[0]
        meta_run.italic = True
        meta_run.font.size = Pt(9.5)

    for block in article.blocks:
        if isinstance(block, ImageBlock):
            image_path = image_paths.get(block.image_url)
            if image_path is None:
                continue
            paragraph = document.add_paragraph()
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
            paragraph.paragraph_format.space_after = Pt(8)
            run = paragraph.add_run()
            run.add_picture(str(image_path), width=MAX_IMAGE_WIDTH)
            continue

        paragraph = document.add_paragraph()
        fmt = paragraph.paragraph_format
        fmt.space_before = Pt(0)
        fmt.space_after = Pt(6)
        fmt.line_spacing_rule = WD_LINE_SPACING.SINGLE
        fmt.first_line_indent = Cm(0.74) if block.kind == "paragraph" else Cm(0)

        if block.kind == "heading":
            fmt.space_before = Pt(8)
            fmt.space_after = Pt(8)
            run = paragraph.add_run(block.text)
            run.bold = True
            run.font.size = Pt(14)
        elif block.kind == "list":
            run = paragraph.add_run(f"• {block.text}")
            run.font.size = Pt(11)
        elif block.kind == "blockquote":
            paragraph.style = "WechatQuote"
            fmt.left_indent = Cm(0.5)
            fmt.right_indent = Cm(0.3)
            _set_paragraph_shading(paragraph, "F3F6F8")
            run = paragraph.add_run(block.text)
            run.italic = True
            run.font.size = Pt(11)
        else:
            run = paragraph.add_run(block.text)
            run.font.size = Pt(11)


def build_docx(article: WeChatArticle, image_paths: dict[str, Path], output_path: Path) -> None:
    document = Document()
    configure_document(document)
    add_article_to_document(document, article, image_paths)
    document.save(output_path)


def main() -> None:
    args = parse_args()

    if args.url:
        article_id = _article_id_from_url(args.url)
        article = parse_article_html(fetch_html(args.url))
        source_desc = args.url
    else:
        html_path = args.html or DEFAULT_HTML_PATH
        if not html_path.exists():
            raise SystemExit(f"HTML file not found: {html_path}")
        article = parse_html_file(html_path)
        article_id = html_path.stem
        source_desc = str(html_path)

    output = args.output or Path(f"output/doc/wechat-{article_id}.docx")
    tmp_dir = args.tmp_dir or Path(f"tmp/docs/wechat-{article_id}")
    image_dir, converted_dir = ensure_dirs(tmp_dir, output)
    image_paths = download_images(article, image_dir, converted_dir)
    build_docx(article, image_paths, output)

    print(f"Parsed {len(article.blocks)} blocks from {source_desc}")
    print(f"Generated {output}")


if __name__ == "__main__":
    main()
