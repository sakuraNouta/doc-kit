import express from "express";
import { fileURLToPath } from "url";
import {
  buildDocxFilename,
  encodeContentDispositionFilename,
} from "./docKitServerHelpers.js";
import { generateXhsDocx } from "./docx/xhsConverter.js";
import { generateWeChatDocx } from "./docx/wechatConverter.js";

const app = express();
const port = Number.parseInt(process.env.DOC_KIT_API_PORT || "3456", 10);

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, service: "doc-kit" });
});

app.post("/api/xhs-to-docx", express.json({ limit: "10mb" }), async (request, response) => {
  const { url: xhsUrl, html: htmlContent } = request.body || {};
  const requestId = `xhs-${Date.now().toString(36)}`;

  if (!xhsUrl && !htmlContent) {
    response.status(400).json({ error: "请提供小红书链接或 HTML 内容。" });
    return;
  }

  await runDocxConverter({
    requestId,
    response,
    converter: () => generateXhsDocx({ url: xhsUrl, html: htmlContent }),
    outputFilename: "xhs-images.docx",
    successLogName: "xhs-to-docx",
  });
});

app.post("/api/wechat-to-docx", express.json({ limit: "10mb" }), async (request, response) => {
  const { url: articleUrl, html: htmlContent, imagesOnly = false } = request.body || {};
  const requestId = `wechat-${Date.now().toString(36)}`;

  if (!articleUrl && !htmlContent) {
    response.status(400).json({ error: "请提供微信文章链接或 HTML 内容。" });
    return;
  }

  await runDocxConverter({
    requestId,
    response,
    converter: () => generateWeChatDocx({ url: articleUrl, html: htmlContent, imagesOnly }),
    outputFilename: imagesOnly ? "wechat-images.docx" : "wechat-article.docx",
    successLogName: "wechat-to-docx",
  });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(port, () => {
    console.log(`Doc Kit API listening on http://localhost:${port}`);
  });
}

export default app;

async function runDocxConverter({
  requestId,
  response,
  converter,
  outputFilename,
  successLogName,
}) {
  try {
    const { buffer, title } = await converter();
    const downloadFilename = buildDocxFilename(title, outputFilename);

    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    response.setHeader("Content-Disposition", encodeContentDispositionFilename(downloadFilename));
    response.setHeader("X-Doc-Kit-Filename", encodeURIComponent(downloadFilename));
    response.send(buffer);
    console.log(`[${requestId}] ${successLogName} 完成，输出 ${buffer.length} 字节`);
  } catch (error) {
    const message = buildReadableError(error);
    console.error(`[${requestId}] ${successLogName} 失败: ${message}`);
    response.status(500).json({ error: message });
  }
}

function buildReadableError(error) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return String(error);
}
