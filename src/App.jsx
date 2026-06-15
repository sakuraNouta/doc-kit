const TOOLS = [
  {
    id: "xhs-to-word",
    title: "小红书转 Word",
    description: "整理帖子内容与图片，导出为可编辑的 Word 文档。",
  },
  {
    id: "wechat-to-word",
    title: "微信文章转 Word",
    description: "提取公众号正文结构，生成适合归档和二次编辑的 Word 文档。",
  },
];

function App() {
  return (
    <main className="app-shell">
      <section className="hero">
        <p className="eyebrow">Doc Kit</p>
        <h1>文档工具箱</h1>
        <p className="hero-copy">
          面向内容整理、格式转换和文档归档的轻量工具集合。
        </p>
      </section>

      <section className="tool-grid" aria-label="工具列表">
        {TOOLS.map((tool) => (
          <article className="tool-card" key={tool.id}>
            <div>
              <p className="tool-kind">内容转文档</p>
              <h2>{tool.title}</h2>
            </div>
            <p>{tool.description}</p>
            <button type="button">准备迁移</button>
          </article>
        ))}
      </section>
    </main>
  );
}

export default App;

