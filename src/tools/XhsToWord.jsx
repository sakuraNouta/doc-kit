import { useState } from "react";
import { requestDocxDownload } from "./docxDownload.js";

export function XhsToWord({ titleId }) {
  const [url, setUrl] = useState("");
  const [html, setHtml] = useState("");
  const [htmlMode, setHtmlMode] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const handleConvert = async () => {
    const useUrl = !htmlMode;
    if (useUrl && !url.trim()) {
      setError("请先输入小红书帖子链接。");
      return;
    }
    if (!useUrl && !html.trim()) {
      setError("请先粘贴帖子 HTML 内容。");
      return;
    }

    setPending(true);
    setError("");
    setStatus("正在提取图片并生成 Word 文档...");

    try {
      await requestDocxDownload({
        endpoint: "/api/xhs-to-docx",
        body: useUrl ? { url: url.trim() } : { html },
        filename: "xhs-images.docx",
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
          <h2 id={titleId}>小红书转 Word</h2>
        </div>
        <p>
          输入帖子链接，或在页面被限制时粘贴包含轮播图片的 HTML 片段，生成图片版
          Word 文档。
        </p>
      </header>

      <div className="panel-surface">
        {!htmlMode ? (
          <label className="field">
            <span>帖子链接</span>
            <input
              type="url"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setError("");
                setStatus("");
              }}
              placeholder="https://www.xiaohongshu.com/explore/..."
            />
          </label>
        ) : (
          <label className="field">
            <span>帖子 HTML</span>
            <textarea
              rows={12}
              value={html}
              onChange={(event) => {
                setHtml(event.target.value);
                setError("");
                setStatus("");
              }}
              placeholder="粘贴包含 swiper-slide 图片的 HTML 片段。"
            />
          </label>
        )}

        <div className="action-row">
          <button type="button" className="primary-button" onClick={handleConvert} disabled={pending}>
            {pending ? "生成中..." : "提取图片并下载 Word"}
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

