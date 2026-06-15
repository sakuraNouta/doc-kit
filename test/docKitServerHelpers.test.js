import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDocxFilename,
  parseDocKitMeta,
  sanitizeFilenameBase,
} from "../server/docKitServerHelpers.js";

test("parseDocKitMeta reads the last metadata line from script stdout", () => {
  const stdout = [
    "Parsed 4 blocks from input.html",
    'DOC_KIT_META {"title":"网页标题","source":"wechat"}',
    "Generated output.docx",
  ].join("\n");

  assert.deepEqual(parseDocKitMeta(stdout), {
    title: "网页标题",
    source: "wechat",
  });
});

test("sanitizeFilenameBase removes unsafe filename characters", () => {
  assert.equal(sanitizeFilenameBase("  一篇文章: 你好/世界?  "), "一篇文章_ 你好_世界");
});

test("buildDocxFilename prefers page title and falls back to default name", () => {
  assert.equal(buildDocxFilename("测试文章", "wechat-article.docx"), "测试文章.docx");
  assert.equal(buildDocxFilename("", "wechat-article.docx"), "wechat-article.docx");
});

