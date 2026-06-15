import assert from "node:assert/strict";
import test from "node:test";
import {
  extractXhsNoteFromHtml,
  extractXhsNoteFromInitialState,
} from "../server/docx/xhsConverter.js";
import { generateWeChatDocx, parseWeChatArticleHtml } from "../server/docx/wechatConverter.js";

test("extractXhsNoteFromHtml reads ordered unique slide images and title", () => {
  const html = `
    <html>
      <head><title>  小红书 标题  </title></head>
      <body>
        <div class="swiper-slide active" data-swiper-slide-index="1">
          <img src="https://example.com/second.webp">
        </div>
        <div class="swiper-slide" data-swiper-slide-index="0">
          <img src="https://example.com/first.jpg">
          <img src="https://example.com/first.jpg">
        </div>
      </body>
    </html>
  `;

  const note = extractXhsNoteFromHtml(html);

  assert.equal(note.title, "小红书 标题");
  assert.deepEqual(note.images, [
    { slideIndex: 0, imageUrl: "https://example.com/first.jpg" },
    { slideIndex: 1, imageUrl: "https://example.com/second.webp" },
  ]);
});

test("extractXhsNoteFromInitialState reads title and image list from embedded state", () => {
  const html = `
    <script>
      window.__INITIAL_STATE__={
        "note": {
          "noteDetailMap": {
            "abc": {
              "note": {
                "title": "状态标题",
                "imageList": [
                  {"urlDefault": "https://example.com/a.jpg"},
                  {"url": "https://example.com/b.png"}
                ]
              }
            }
          }
        }
      }</script>
  `;

  const note = extractXhsNoteFromInitialState(html);

  assert.equal(note.title, "状态标题");
  assert.deepEqual(note.images, [
    { slideIndex: 0, imageUrl: "https://example.com/a.jpg" },
    { slideIndex: 1, imageUrl: "https://example.com/b.png" },
  ]);
});

test("parseWeChatArticleHtml extracts metadata, text blocks, and deduped images", () => {
  const html = `
    <html>
      <head><meta property="og:title" content="Fallback Title"></head>
      <body>
        <h1 id="activity-name">微信标题</h1>
        <span id="js_name">作者名</span>
        <span id="publish_time">2026-06-15</span>
        <div id="js_content">
          <h2>小标题</h2>
          <p>第一段正文</p>
          <p>第一段正文</p>
          <ul><li>列表项</li></ul>
          <blockquote>引用内容</blockquote>
          <p><img data-src="//example.com/image.webp"><img src="//example.com/image.webp"></p>
        </div>
      </body>
    </html>
  `;

  const article = parseWeChatArticleHtml(html);

  assert.equal(article.title, "微信标题");
  assert.equal(article.author, "作者名");
  assert.equal(article.publishTime, "2026-06-15");
  assert.deepEqual(article.blocks, [
    { kind: "heading", text: "小标题" },
    { kind: "paragraph", text: "第一段正文" },
    { kind: "list", text: "列表项" },
    { kind: "blockquote", text: "引用内容" },
    { kind: "image", imageUrl: "https://example.com/image.webp" },
  ]);
});

test("generateWeChatDocx can build an image-only document from article images", async () => {
  const imageUrl = "https://example.com/wechat-image.png";
  const html = `
    <html>
      <body>
        <h1 id="activity-name">微信图片文章</h1>
        <div id="js_content">
          <p>这一段不应该进入图片版 Word</p>
          <p><img data-src="${imageUrl}"></p>
        </div>
      </body>
    </html>
  `;
  const calls = [];

  const result = await generateWeChatDocx(
    { html, imagesOnly: true },
    {
      downloadImage: async (url) => ({ imageUrl: url, data: Buffer.from("image") }),
      buildImageOnlyDocx: async (assets) => {
        calls.push(assets);
        return Buffer.from("image-only-docx");
      },
      buildWeChatDocx: async () => {
        throw new Error("不应生成带正文的微信 Word");
      },
    },
  );

  assert.equal(result.title, "微信图片文章");
  assert.deepEqual(result.buffer, Buffer.from("image-only-docx"));
  assert.deepEqual(calls, [[{ imageUrl, data: Buffer.from("image") }]]);
});
