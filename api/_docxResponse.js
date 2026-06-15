import {
  buildDocxFilename,
  encodeContentDispositionFilename,
} from "../server/docKitServerHelpers.js";

const JSON_LIMIT_BYTES = 10 * 1024 * 1024;

export async function readJsonBody(request) {
  if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) {
    return request.body;
  }

  const chunks = [];
  let size = 0;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > JSON_LIMIT_BYTES) {
      throw httpError(413, "请求内容过大。");
    }
    chunks.push(chunk);
  }

  if (!chunks.length) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw httpError(400, "请求 JSON 无法解析。");
  }
}

export function requirePost(request, response) {
  if (request.method === "POST") {
    return true;
  }

  response.setHeader("Allow", "POST");
  response.status(405).json({ error: "Method Not Allowed" });
  return false;
}

export function sendDocx(response, { buffer, title, fallbackFilename }) {
  const downloadFilename = buildDocxFilename(title, fallbackFilename);
  response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  response.setHeader("Content-Disposition", encodeContentDispositionFilename(downloadFilename));
  response.setHeader("X-Doc-Kit-Filename", encodeURIComponent(downloadFilename));
  response.status(200).send(buffer);
}

export function sendError(response, error) {
  const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
  const message = error instanceof Error && error.message ? error.message : String(error);
  response.status(statusCode).json({ error: message });
}

export function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}
