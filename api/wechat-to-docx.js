import { generateWeChatDocx } from "../server/docx/wechatConverter.js";
import { httpError, readJsonBody, requirePost, sendDocx, sendError } from "./_docxResponse.js";

export default async function handler(request, response) {
  if (!requirePost(request, response)) {
    return;
  }

  try {
    const { url, html } = await readJsonBody(request);
    if (!url && !html) {
      throw httpError(400, "请提供微信文章链接或 HTML 内容。");
    }

    const result = await generateWeChatDocx({ url, html });
    sendDocx(response, {
      ...result,
      fallbackFilename: "wechat-article.docx",
    });
  } catch (error) {
    sendError(response, error);
  }
}
