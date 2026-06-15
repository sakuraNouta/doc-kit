import { buildImageOnlyDocx } from "./docxBuilder.js";
import { DEFAULT_USER_AGENT, downloadImage, fetchHtml } from "./imageAssets.js";
import { firstMatchText, normalizeText, readAttributes } from "./htmlUtils.js";

const XHS_HEADERS = {
  "User-Agent": DEFAULT_USER_AGENT,
  Referer: "https://www.xiaohongshu.com/",
  Origin: "https://www.xiaohongshu.com",
  Connection: "close",
};

export async function generateXhsDocx({ url, html }) {
  const sourceHtml = url ? await fetchHtml(url, XHS_HEADERS) : html;
  const note = url ? extractXhsNoteFromInitialState(sourceHtml) : extractXhsNoteFromHtml(sourceHtml);
  const imageAssets = [];

  for (const item of note.images) {
    try {
      imageAssets.push(await downloadImage(item.imageUrl, XHS_HEADERS));
    } catch (error) {
      throw new Error(`下载小红书图片失败：${item.imageUrl}`);
    }
  }

  return {
    buffer: await buildImageOnlyDocx(imageAssets),
    title: note.title,
  };
}

export function extractXhsNoteFromInitialState(html) {
  const match = String(html || "").match(/window\.__INITIAL_STATE__=(\{.+?\})<\/script>/s);
  if (!match) {
    throw new Error("未能在页面中找到 window.__INITIAL_STATE__，请尝试手动粘贴 HTML。");
  }

  let state;
  try {
    state = JSON.parse(match[1].replace(/\bundefined\b/g, "null"));
  } catch (error) {
    throw new Error(`解析 __INITIAL_STATE__ JSON 失败：${error.message}`);
  }

  const noteDetailMap = state?.note?.noteDetailMap || {};
  const images = [];
  let title = "";

  for (const noteData of Object.values(noteDetailMap)) {
    const note = noteData?.note || {};
    title = normalizeText(note.title || note.desc || title);
    for (const [index, image] of (note.imageList || []).entries()) {
      const imageUrl = image.urlDefault || image.url_default || image.url || "";
      if (imageUrl) {
        images.push({ slideIndex: index, imageUrl });
      }
    }
  }

  if (!images.length) {
    throw new Error("未从页面数据中提取到图片，请尝试手动粘贴 HTML。");
  }

  return { title, images };
}

export function extractXhsNoteFromHtml(html) {
  const source = String(html || "");
  const slidePattern = /<div\b([^>]*\bclass\s*=\s*(?:"[^"]*\bswiper-slide\b[^"]*"|'[^']*\bswiper-slide\b[^']*')[^>]*)>([\s\S]*?)<\/div>/gi;
  const byUrl = new Map();

  for (const slideMatch of source.matchAll(slidePattern)) {
    const slideAttrs = readAttributes(slideMatch[1]);
    if (slideAttrs["data-swiper-slide-index"] === undefined) {
      continue;
    }

    const slideIndex = Number.parseInt(slideAttrs["data-swiper-slide-index"], 10);
    const body = slideMatch[2];
    for (const imgMatch of body.matchAll(/<img\b([^>]*)>/gi)) {
      const imgAttrs = readAttributes(imgMatch[1]);
      const imageUrl = normalizeText(imgAttrs.src || "");
      if (imageUrl && !byUrl.has(imageUrl)) {
        byUrl.set(imageUrl, { slideIndex, imageUrl });
      }
    }
  }

  const images = [...byUrl.values()].sort((left, right) => left.slideIndex - right.slideIndex);
  if (!images.length) {
    throw new Error("未从 HTML 中提取到轮播图片。");
  }

  return {
    title: firstMatchText(source, [/<title[^>]*>([\s\S]*?)<\/title>/i]),
    images,
  };
}
