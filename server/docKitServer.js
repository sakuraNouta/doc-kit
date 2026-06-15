import express from "express";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { spawn } from "child_process";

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

  await runDocxScript({
    requestId,
    response,
    tempPrefix: "xhs-to-docx-",
    scriptPath: "scripts/generate_xhs_image_docx.py",
    url: xhsUrl,
    htmlContent,
    outputFilename: "xhs-images.docx",
    successLogName: "xhs-to-docx",
  });
});

app.post("/api/wechat-to-docx", express.json({ limit: "10mb" }), async (request, response) => {
  const { url: articleUrl, html: htmlContent } = request.body || {};
  const requestId = `wechat-${Date.now().toString(36)}`;

  if (!articleUrl && !htmlContent) {
    response.status(400).json({ error: "请提供微信文章链接或 HTML 内容。" });
    return;
  }

  await runDocxScript({
    requestId,
    response,
    tempPrefix: "wechat-to-docx-",
    scriptPath: "scripts/generate_wechat_article_docx.py",
    url: articleUrl,
    htmlContent,
    outputFilename: "wechat-article.docx",
    successLogName: "wechat-to-docx",
  });
});

app.listen(port, () => {
  console.log(`Doc Kit API listening on http://localhost:${port}`);
});

async function runDocxScript({
  requestId,
  response,
  tempPrefix,
  scriptPath,
  url,
  htmlContent,
  outputFilename,
  successLogName,
}) {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), tempPrefix));
  const tempHtml = path.join(tempRoot, "input.html");
  const tempDocx = path.join(tempRoot, "output.docx");

  try {
    const resolvedScriptPath = path.resolve(scriptPath);
    const pythonCmd = process.platform === "win32" ? "python" : "python3";
    const scriptArgs = url
      ? [resolvedScriptPath, "--url", url, "--output", tempDocx, "--tmp-dir", tempRoot]
      : [resolvedScriptPath, "--html", tempHtml, "--output", tempDocx, "--tmp-dir", tempRoot];

    if (!url) {
      await fs.writeFile(tempHtml, htmlContent, "utf8");
    }

    await spawnScript(pythonCmd, scriptArgs);

    const docxBuffer = await fs.readFile(tempDocx);
    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    response.setHeader("Content-Disposition", `attachment; filename="${outputFilename}"`);
    response.send(docxBuffer);
    console.log(`[${requestId}] ${successLogName} 完成，输出 ${docxBuffer.length} 字节`);
  } catch (error) {
    const message = buildReadableError(error);
    console.error(`[${requestId}] ${successLogName} 失败: ${message}`);
    response.status(500).json({ error: message });
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

function spawnScript(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });

    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(stderr.trim() || `Python 脚本退出码 ${code}`));
      }
    });
  });
}

function buildReadableError(error) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return String(error);
}

