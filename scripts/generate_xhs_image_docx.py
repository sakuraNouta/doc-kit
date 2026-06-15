from __future__ import annotations

import argparse
import json
import mimetypes
import re
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Iterable
from urllib.parse import urlparse

import requests
from PIL import Image

try:
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
    from docx.shared import Cm, Mm, Pt
except ImportError as exc:  # pragma: no cover - exercised in environments without python-docx
    raise SystemExit(
        "Missing dependency: python-docx. Install it with "
        "`pip3 install python-docx` or make it available on PYTHONPATH."
    ) from exc


DEFAULT_HTML_PATH = Path("tmp/xhs.html")
REQUEST_TIMEOUT = 30
USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36"
)
XHS_HEADERS = {
    "User-Agent": USER_AGENT,
    "Referer": "https://www.xiaohongshu.com/",
    "Origin": "https://www.xiaohongshu.com",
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


@dataclass(frozen=True)
class SlideImage:
    slide_index: int
    image_url: str


class XhsSlideParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._current_index: int | None = None
        self._div_depth = 0
        self._in_slide = False
        self._items: list[SlideImage] = []

    @property
    def items(self) -> list[SlideImage]:
        return self._items

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = dict(attrs)
        if tag == "div":
            classes = attrs_dict.get("class", "") or ""
            if self._is_slide(classes) and attrs_dict.get("data-swiper-slide-index") is not None:
                self._in_slide = True
                self._div_depth = 1
                self._current_index = int(attrs_dict["data-swiper-slide-index"])
                return
            if self._in_slide:
                self._div_depth += 1
                return

        if tag == "img" and self._in_slide and self._current_index is not None:
            src = (attrs_dict.get("src") or "").strip()
            if src:
                self._items.append(SlideImage(self._current_index, src))

    def handle_endtag(self, tag: str) -> None:
        if tag != "div" or not self._in_slide:
            return
        self._div_depth -= 1
        if self._div_depth <= 0:
            self._in_slide = False
            self._current_index = None
            self._div_depth = 0

    @staticmethod
    def _is_slide(classes: str) -> bool:
        class_set = set(classes.split())
        return "swiper-slide" in class_set


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Generate a pure-image DOCX from xiaohongshu.")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--url", type=str, default=None, help="Xiaohongshu post URL to fetch directly.")
    group.add_argument("--html", type=Path, default=None, help="Path to local xiaohongshu HTML.")
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Path to output docx (default: output/doc/xhs-<note_id>.docx).",
    )
    parser.add_argument(
        "--tmp-dir",
        type=Path,
        default=None,
        help="Directory for downloaded and converted images (default: tmp/docs/xhs-<note_id>).",
    )
    return parser.parse_args()


def ensure_dirs(tmp_dir: Path, output_path: Path) -> tuple[Path, Path]:
    image_dir = tmp_dir / "images"
    converted_dir = tmp_dir / "converted"
    image_dir.mkdir(parents=True, exist_ok=True)
    converted_dir.mkdir(parents=True, exist_ok=True)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    return image_dir, converted_dir


def fetch_images_from_url(url: str) -> list[SlideImage]:
    """Fetch a XHS post page and extract image URLs from window.__INITIAL_STATE__."""
    response = requests.get(url, headers=XHS_HEADERS, timeout=REQUEST_TIMEOUT)
    response.raise_for_status()
    html = response.text

    match = re.search(r"window\.__INITIAL_STATE__=(\{.+?\})</script>", html, re.DOTALL)
    if not match:
        raise RuntimeError("未能在页面中找到 window.__INITIAL_STATE__，请尝试手动粘贴 HTML。")

    # XHS embeds JS object with `undefined` literals — replace before JSON parse
    raw_json = match.group(1).replace("undefined", "null")
    try:
        state = json.loads(raw_json)
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"解析 __INITIAL_STATE__ JSON 失败: {exc}") from exc

    note_detail_map = state.get("note", {}).get("noteDetailMap", {})
    if not note_detail_map:
        raise RuntimeError("页面数据中未找到 noteDetailMap，可能需要登录或链接已失效。")

    items: list[SlideImage] = []
    for note_data in note_detail_map.values():
        image_list = note_data.get("note", {}).get("imageList", [])
        for idx, img in enumerate(image_list):
            img_url = img.get("urlDefault") or img.get("url_default") or img.get("url") or ""
            if img_url:
                items.append(SlideImage(idx, img_url))

    if not items:
        raise RuntimeError("未从页面数据中提取到图片，请尝试手动粘贴 HTML。")

    return items


def parse_html(html_path: Path) -> list[SlideImage]:
    html = html_path.read_text(encoding="utf-8")
    parser = XhsSlideParser()
    parser.feed(html)

    if not parser.items:
        raise RuntimeError(f"No slide images found in {html_path}")

    unique_by_url: dict[str, SlideImage] = {}
    for item in sorted(parser.items, key=lambda current: current.slide_index):
        unique_by_url.setdefault(item.image_url, item)

    ordered = sorted(unique_by_url.values(), key=lambda current: current.slide_index)
    expected_indexes = list(range(len(ordered)))
    actual_indexes = [item.slide_index for item in ordered]
    if actual_indexes != expected_indexes:
        raise RuntimeError(
            f"Unexpected slide indexes after deduplication: expected {expected_indexes}, got {actual_indexes}"
        )
    return ordered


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


def download_image(item: SlideImage, ordinal: int, image_dir: Path) -> Path:
    response = requests.get(
        item.image_url,
        headers=XHS_HEADERS,
        timeout=REQUEST_TIMEOUT,
    )
    response.raise_for_status()

    suffix = infer_suffix(item.image_url, response.headers.get("Content-Type"))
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


def download_and_prepare_images(items: Iterable[SlideImage], image_dir: Path, converted_dir: Path) -> list[Path]:
    prepared_paths: list[Path] = []
    for ordinal, item in enumerate(items, start=1):
        try:
            source_path = download_image(item, ordinal, image_dir)
            prepared_paths.append(convert_for_docx(source_path, converted_dir, ordinal))
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"Failed to download image {ordinal}: {item.image_url}") from exc
    return prepared_paths


def configure_document(document: Document) -> None:
    section = document.sections[0]
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)


def add_images_to_document(document: Document, image_paths: Iterable[Path]) -> None:
    for image_path in image_paths:
        paragraph = document.add_paragraph()
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        fmt = paragraph.paragraph_format
        fmt.space_before = Pt(0)
        fmt.space_after = Pt(6)
        fmt.line_spacing_rule = WD_LINE_SPACING.SINGLE

        run = paragraph.add_run()
        run.add_picture(str(image_path), width=MAX_IMAGE_WIDTH)


def build_docx(image_paths: Iterable[Path], output_path: Path) -> None:
    document = Document()
    configure_document(document)
    add_images_to_document(document, image_paths)
    document.save(output_path)


def _note_id_from_url(url: str) -> str:
    """Extract note ID from a XHS URL path, e.g. /explore/<noteId>."""
    match = re.search(r"/explore/([0-9a-f]+)", url)
    return match.group(1) if match else "unknown"


def main() -> None:
    args = parse_args()

    if args.url:
        note_id = _note_id_from_url(args.url)
        items = fetch_images_from_url(args.url)
        source_desc = args.url
    else:
        html_path = args.html or DEFAULT_HTML_PATH
        if not html_path.exists():
            raise SystemExit(f"HTML file not found: {html_path}")
        items = parse_html(html_path)
        source_desc = str(html_path)
        note_id = html_path.stem

    output = args.output or Path(f"output/doc/xhs-{note_id}.docx")
    tmp_dir = args.tmp_dir or Path(f"tmp/docs/xhs-{note_id}")

    image_dir, converted_dir = ensure_dirs(tmp_dir, output)
    prepared_paths = download_and_prepare_images(items, image_dir, converted_dir)
    build_docx(prepared_paths, output)
    print(f"Parsed {len(items)} unique images from {source_desc}")
    print(f"Generated {output}")


if __name__ == "__main__":
    main()
