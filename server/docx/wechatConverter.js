import { buildImageOnlyDocx, buildWeChatDocx } from "./docxBuilder.js";
import { DEFAULT_USER_AGENT, downloadImage, fetchHtml } from "./imageAssets.js";
import {
  absolutizeProtocolUrl,
  firstMatchAttr,
  firstMatchText,
  normalizeText,
  readAttributes,
  stripTags,
} from "./htmlUtils.js";

const WECHAT_HEADERS = {
  "User-Agent": DEFAULT_USER_AGENT,
  Referer: "https://mp.weixin.qq.com/",
  Connection: "close",
};

const SKIP_BLOCK_PATTERN = /<(script|style|noscript|svg|iframe|video)\b[\s\S]*?<\/\1>/gi;

export async function generateWeChatDocx(
  { url, html, imagesOnly = false },
  {
    buildImageOnlyDocx: imageOnlyDocxBuilder = buildImageOnlyDocx,
    buildWeChatDocx: weChatDocxBuilder = buildWeChatDocx,
    downloadImage: imageDownloader = downloadImage,
  } = {},
) {
  const sourceHtml = url ? await fetchHtml(url, WECHAT_HEADERS) : html;
  const article = parseWeChatArticleHtml(sourceHtml);
  const imageAssets = new Map();

  for (const block of article.blocks) {
    if (block.kind !== "image" || imageAssets.has(block.imageUrl)) {
      continue;
    }
    imageAssets.set(block.imageUrl, await imageDownloader(block.imageUrl, WECHAT_HEADERS));
  }

  if (imagesOnly) {
    if (!imageAssets.size) {
      throw new Error("正文容器已找到，但未提取到图片。");
    }

    return {
      buffer: await imageOnlyDocxBuilder([...imageAssets.values()]),
      title: article.title,
    };
  }

  return {
    buffer: await weChatDocxBuilder(article, imageAssets),
    title: article.title,
  };
}

export function parseWeChatArticleHtml(html) {
  const source = String(html || "");
  raiseIfVerificationPage(source);

  const content = extractContentRoot(source);
  if (!content) {
    throw new Error("未找到公众号正文容器（#js_content），请尝试手动粘贴完整页面 HTML。");
  }

  const article = {
    title:
      firstMatchText(source, [
        /<[^>]+\bid\s*=\s*["']activity-name["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
        /<[^>]+\bclass\s*=\s*["'][^"']*\brich_media_title\b[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
      ]) ||
      firstMatchAttr(source, [/<meta[^>]+\bproperty\s*=\s*["']og:title["'][^>]+\bcontent\s*=\s*["']([^"']+)["'][^>]*>/i]) ||
      "未命名微信文章",
    author: firstMatchText(source, [
      /<[^>]+\bid\s*=\s*["']js_name["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
      /<[^>]+\bclass\s*=\s*["'][^"']*\baccount_nickname_inner\b[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
      /<[^>]+\bclass\s*=\s*["'][^"']*\bprofile_meta_value\b[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
    ]),
    publishTime:
      firstMatchText(source, [
        /<[^>]+\bid\s*=\s*["']publish_time["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
        /<[^>]+\bclass\s*=\s*["'][^"']*\brich_media_meta_text\b[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i,
      ]) ||
      firstMatchAttr(source, [
        /<meta[^>]+\bproperty\s*=\s*["']article:published_time["'][^>]+\bcontent\s*=\s*["']([^"']+)["'][^>]*>/i,
      ]),
    blocks: collectBlocks(content),
  };

  if (!article.blocks.length) {
    throw new Error("正文容器已找到，但未提取到正文内容。");
  }

  return article;
}

function raiseIfVerificationPage(html) {
  const text = stripTags(html);
  const title = firstMatchText(html, [/<title[^>]*>([\s\S]*?)<\/title>/i]);

  if (text.includes("环境异常") && text.includes("完成验证后即可继续访问")) {
    throw new Error("微信返回了“环境异常 / 需要验证”页面。请改用浏览器打开后粘贴完整 HTML。");
  }

  if (text.includes("secitptpage/verify") || title === "微信公众平台") {
    throw new Error("微信页面需要额外验证，服务端无法直接抓取。请改用手动粘贴 HTML。");
  }
}

function extractContentRoot(html) {
  return (
    extractElementById(html, "js_content") ||
    extractElementByClass(html, "rich_media_content") ||
    extractFirstElement(html, "article")
  );
}

function collectBlocks(html) {
  const blocks = [];
  const seenImages = new Set();
  const cleaned = html.replace(SKIP_BLOCK_PATTERN, "");
  const blockPattern = /<(h[1-4]|p|blockquote|ul|ol|img|figure)\b([^>]*)>([\s\S]*?)<\/\1>|<img\b([^>]*)>/gi;

  for (const match of cleaned.matchAll(blockPattern)) {
    const tag = (match[1] || "img").toLowerCase();
    const attrs = readAttributes(match[2] || match[4] || "");
    const body = match[3] || "";

    if (tag === "img") {
      pushImages(`<img ${match[4] || ""}>`, blocks, seenImages);
      continue;
    }

    if (tag === "figure") {
      pushImages(body, blocks, seenImages);
      continue;
    }

    if (tag === "ul" || tag === "ol") {
      for (const itemMatch of body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
        pushText(blocks, "list", stripTags(itemMatch[1]));
        pushImages(itemMatch[1], blocks, seenImages);
      }
      continue;
    }

    const kind = tag.startsWith("h") ? "heading" : tag === "blockquote" ? "blockquote" : "paragraph";
    pushText(blocks, kind, stripTags(body));
    pushImages(body || attrs.src || "", blocks, seenImages);
  }

  return dedupeAdjacentText(blocks);
}

function pushText(blocks, kind, text) {
  const normalized = normalizeText(text);
  if (normalized) {
    blocks.push({ kind, text: normalized });
  }
}

function pushImages(html, blocks, seenImages) {
  for (const imgMatch of String(html || "").matchAll(/<img\b([^>]*)>/gi)) {
    const attrs = readAttributes(imgMatch[1]);
    const imageUrl = extractImageUrl(attrs);
    if (!imageUrl || seenImages.has(imageUrl)) {
      continue;
    }
    seenImages.add(imageUrl);
    blocks.push({ kind: "image", imageUrl });
  }
}

function extractImageUrl(attrs) {
  for (const key of ["data-src", "data-original", "src", "data-backsrc"]) {
    const imageUrl = absolutizeProtocolUrl(attrs[key] || "");
    if (imageUrl) {
      return imageUrl;
    }
  }
  return "";
}

function dedupeAdjacentText(blocks) {
  const deduped = [];
  let previousKey = "";

  for (const block of blocks) {
    if (block.kind === "image") {
      previousKey = "";
      deduped.push(block);
      continue;
    }

    const key = `${block.kind}\n${block.text}`;
    if (key === previousKey) {
      continue;
    }
    previousKey = key;
    deduped.push(block);
  }

  return deduped;
}

function extractElementById(html, id) {
  const pattern = new RegExp(`<([a-zA-Z0-9]+)\\b[^>]*\\bid\\s*=\\s*["']${escapeRegExp(id)}["'][^>]*>`, "i");
  return extractBalancedElement(html, pattern);
}

function extractElementByClass(html, className) {
  const pattern = new RegExp(
    `<([a-zA-Z0-9]+)\\b[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${escapeRegExp(className)}\\b[^"']*["'][^>]*>`,
    "i",
  );
  return extractBalancedElement(html, pattern);
}

function extractFirstElement(html, tagName) {
  return extractBalancedElement(html, new RegExp(`<(${escapeRegExp(tagName)})\\b[^>]*>`, "i"));
}

function extractBalancedElement(html, startPattern) {
  const start = html.match(startPattern);
  if (!start || start.index === undefined) {
    return "";
  }

  const tagName = start[1].toLowerCase();
  const contentStart = start.index + start[0].length;
  const tagPattern = new RegExp(`</?${escapeRegExp(tagName)}\\b[^>]*>`, "gi");
  tagPattern.lastIndex = contentStart;
  let depth = 1;
  let match;

  while ((match = tagPattern.exec(html)) !== null) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(contentStart, match.index);
      }
    } else {
      depth += 1;
    }
  }

  return "";
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
