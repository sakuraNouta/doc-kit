import { useState } from "react";
import { downloadBlob } from "./browserDownload.js";
import { buildPdfRangeFilename, validatePdfPageRange } from "./pdfRange.js";
import { readPdfPageCount, splitPdfPages } from "./pdfSplitter.js";

export function PdfSplit({ titleId }) {
  const [file, setFile] = useState(null);
  const [pageCount, setPageCount] = useState(0);
  const [startPage, setStartPage] = useState("");
  const [endPage, setEndPage] = useState("");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const handleFileChange = async (event) => {
    const selectedFile = event.target.files?.[0] || null;
    setFile(null);
    setPageCount(0);
    setStartPage("");
    setEndPage("");
    setStatus("");
    setError("");

    if (!selectedFile) {
      return;
    }

    if (selectedFile.type && selectedFile.type !== "application/pdf") {
      setError("请上传 PDF 文件。");
      event.target.value = "";
      return;
    }

    setPending(true);
    setStatus("正在读取 PDF 页数...");

    try {
      const count = await readPdfPageCount(selectedFile);
      setFile(selectedFile);
      setPageCount(count);
      setStartPage("1");
      setEndPage(String(count));
      setStatus(`已读取 ${count} 页，可选择要拆分下载的页码范围。`);
    } catch {
      setError("无法读取该 PDF，请确认文件未损坏或未加密。");
      setStatus("");
      event.target.value = "";
    } finally {
      setPending(false);
    }
  };

  const handleSplit = async () => {
    if (!file) {
      setError("请先上传 PDF 文件。");
      return;
    }

    setPending(true);
    setError("");
    setStatus("正在生成拆分后的 PDF...");

    try {
      const range = validatePdfPageRange({ startPage, endPage, pageCount });
      const bytes = await splitPdfPages(file, range.pageIndexes);
      downloadBlob({
        blob: new Blob([bytes], { type: "application/pdf" }),
        filename: buildPdfRangeFilename(file.name, range.startPage, range.endPage),
      });
      setStatus(`已下载第 ${range.startPage}-${range.endPage} 页 PDF。`);
    } catch (splitError) {
      setError(splitError.message || "PDF 拆分失败。");
      setStatus("");
    } finally {
      setPending(false);
    }
  };

  const clearRangeMessage = () => {
    setError("");
    if (file && pageCount) {
      setStatus(`已读取 ${pageCount} 页，可选择要拆分下载的页码范围。`);
    }
  };

  return (
    <article className="tool-panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">PDF 处理</p>
          <h2 id={titleId}>PDF 拆分</h2>
        </div>
        <p>上传 PDF 后在浏览器本地读取页数，选择连续页码范围并下载新的 PDF 文件。</p>
      </header>

      <div className="panel-surface">
        <label className="field">
          <span>PDF 文件</span>
          <input type="file" accept="application/pdf,.pdf" onChange={handleFileChange} disabled={pending} />
        </label>

        {file && pageCount ? (
          <div className="pdf-summary" aria-live="polite">
            <strong>{file.name}</strong>
            <span>共 {pageCount} 页</span>
          </div>
        ) : null}

        <div className="range-fields">
          <label className="field">
            <span>起始页</span>
            <input
              type="number"
              min="1"
              max={pageCount || undefined}
              value={startPage}
              onChange={(event) => {
                setStartPage(event.target.value);
                clearRangeMessage();
              }}
              placeholder="1"
              disabled={!file || pending}
            />
          </label>
          <label className="field">
            <span>结束页</span>
            <input
              type="number"
              min="1"
              max={pageCount || undefined}
              value={endPage}
              onChange={(event) => {
                setEndPage(event.target.value);
                clearRangeMessage();
              }}
              placeholder={pageCount ? String(pageCount) : "10"}
              disabled={!file || pending}
            />
          </label>
        </div>

        <div className="action-row">
          <button type="button" className="primary-button" onClick={handleSplit} disabled={!file || pending}>
            {pending ? "处理中..." : "拆分并下载 PDF"}
          </button>
        </div>

        {status && !error ? <p className="status-message">{status}</p> : null}
        {error ? <p className="status-message status-error">{error}</p> : null}
      </div>
    </article>
  );
}
