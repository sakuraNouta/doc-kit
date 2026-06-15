import { generateXhsDocx } from "../server/docx/xhsConverter.js";
import { httpError, readJsonBody, requirePost, sendDocx, sendError } from "./_docxResponse.js";

export default async function handler(request, response) {
  if (!requirePost(request, response)) {
    return;
  }

  try {
    const { url, html } = await readJsonBody(request);
    if (!url && !html) {
      throw httpError(400, "请提供小红书链接或 HTML 内容。");
    }

    const result = await generateXhsDocx({ url, html });
    sendDocx(response, {
      ...result,
      fallbackFilename: "xhs-images.docx",
    });
  } catch (error) {
    sendError(response, error);
  }
}
