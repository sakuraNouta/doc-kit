import { useState } from "react";
import { PdfSplit } from "./tools/PdfSplit.jsx";
import { WechatToWord } from "./tools/WechatToWord.jsx";
import { XhsToWord } from "./tools/XhsToWord.jsx";

const TOOLS = [
  {
    id: "xhs-to-word",
    title: "小红书转 Word",
    description: "整理帖子图片，导出为可编辑的 Word 文档。",
    component: XhsToWord,
  },
  {
    id: "wechat-to-word",
    title: "微信文章转 Word",
    description: "提取公众号正文结构，生成适合归档和二次编辑的 Word 文档。",
    component: WechatToWord,
  },
  {
    id: "pdf-split",
    title: "PDF 拆分",
    description: "上传 PDF，按页码范围拆分并下载新文件。",
    component: PdfSplit,
  },
];

function App() {
  const [selectedToolId, setSelectedToolId] = useState(TOOLS[0].id);
  const selectedTool = TOOLS.find((tool) => tool.id === selectedToolId) || TOOLS[0];
  const SelectedToolPanel = selectedTool.component;

  return (
    <main className="app-shell">
      <aside className="tool-sidebar" aria-label="文档工具箱">
        <div className="brand-block">
          <p className="eyebrow">Doc Kit</p>
          <h1>文档工具箱</h1>
          <p>面向内容整理、格式转换和文档归档的轻量工具集合。</p>
        </div>

        <nav className="tool-nav" aria-label="工具列表">
          {TOOLS.map((tool) => (
            <button
              type="button"
              className={tool.id === selectedToolId ? "tool-tab tool-tab-active" : "tool-tab"}
              key={tool.id}
              onClick={() => setSelectedToolId(tool.id)}
            >
              <span>{tool.title}</span>
              <small>{tool.description}</small>
            </button>
          ))}
        </nav>
      </aside>

      <section className="workspace" aria-labelledby="active-tool-title">
        <SelectedToolPanel titleId="active-tool-title" />
      </section>
    </main>
  );
}

export default App;
