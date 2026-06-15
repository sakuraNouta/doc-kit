import { useState } from "react";
import { requestDocxDownload } from "./docxDownload.js";

export function WechatToWord({ titleId }) {
  const [url, setUrl] = useState("");
  const [html, setHtml] = useState("");
  const [htmlMode, setHtmlMode] = useState(false);
  const [imagesOnly, setImagesOnly] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const handleConvert = async () => {
    const useUrl = !htmlMode;
    if (useUrl && !url.trim()) {
      setError("请先输入微信文章链接。");
      return;
    }
    if (!useUrl && !html.trim()) {
      setError("请先粘贴微信文章 HTML 内容。");
      return;
    }

    setPending(true);
    setError("");
    setStatus(imagesOnly ? "正在提取图片并生成 Word 文档..." : "正在提取正文并生成 Word 文档...");

    try {
      await requestDocxDownload({
        endpoint: "/api/wechat-to-docx",
        body: useUrl ? { url: url.trim(), imagesOnly } : { html, imagesOnly },
        filename: imagesOnly ? "wechat-images.docx" : "wechat-article.docx",
      });
      setStatus("Word 文档已生成并下载。");
    } catch (convertError) {
      setError(convertError.message);
      setStatus("");
    } finally {
      setPending(false);
    }
  };

  const handleModeToggle = () => {
    setHtmlMode((current) => !current);
    setError("");
    setStatus("");
  };

  return (
    <article className="tool-panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">内容转文档</p>
          <h2 id={titleId}>微信文章转 Word</h2>
        </div>
        <p>
          优先输入公众号文章链接；如果微信返回环境异常或需要验证，可改用完整 HTML
          粘贴模式。
        </p>
      </header>

      <div className="panel-surface">
        {!htmlMode ? (
          <label className="field">
            <span>文章链接</span>
            <input
              type="url"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError("");
                setStatus("");
              }}
              placeholder="https://mp.weixin.qq.com/s/..."
            />
          </label>
        ) : (
          <label className="field">
            <span>文章 HTML</span>
            <textarea
              rows={12}
              value={html}
              onChange={(event) => {
                setHtml(event.target.value);
                setError("");
                setStatus("");
              }}
              placeholder="粘贴包含 #js_content 的完整微信文章 HTML。"
            />
          </label>
        )}

        <label className="choice-field">
          <input
            type="checkbox"
            checked={imagesOnly}
            onChange={(event) => {
              setImagesOnly(event.target.checked);
              setError("");
              setStatus("");
            }}
          />
          <span>只导出文章图片</span>
        </label>

        <div className="action-row">
          <button type="button" className="primary-button" onClick={handleConvert} disabled={pending}>
            {pending ? "生成中..." : imagesOnly ? "提取图片并下载 Word" : "提取正文并下载 Word"}
          </button>
          <button type="button" className="secondary-button" onClick={handleModeToggle}>
            {htmlMode ? "改用链接" : "手动粘贴 HTML"}
          </button>
        </div>

        {status && !error ? <p className="status-message">{status}</p> : null}
        {error ? <p className="status-message status-error">{error}</p> : null}
      </div>
    </article>
  );
}
