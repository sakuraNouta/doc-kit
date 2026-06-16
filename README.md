# Doc Kit

文档工具箱，面向内容整理、格式转换和文档归档的轻量工具集合。

## 当前工具

- 小红书转 Word：输入帖子链接，或粘贴包含轮播图片的 HTML，生成图片版 Word 文档。
- 微信文章转 Word：输入公众号文章链接，或粘贴完整文章 HTML，生成排版后的 Word 文档；可选择只导出文章图片。
- PDF 拆分：在浏览器本地上传 PDF、读取页数，并按连续页码范围下载新的 PDF 文件。

## 开发

安装前端与本地 API 依赖：

```sh
npm install
```

仅启动前端：

```sh
npm run dev
```

仅启动本地 API 服务：

```sh
npm run dev:server
```

同时启动前端和本地 API 服务：

```sh
npm run dev:all
```

本地 API 默认监听 `http://localhost:3456`，可通过 `DOC_KIT_API_PORT` 修改。

使用 Vercel 本地开发模式：

```sh
npm run dev:vercel
```

## Vercel 部署

项目已提供 `api/` 目录下的 Node Serverless API：

- `GET /api/health`
- `POST /api/xhs-to-docx`
- `POST /api/wechat-to-docx`

部署到 Vercel 时，前端仍使用相同的 `/api/*` 相对路径。Word 生成依赖 npm 包 `docx`，WebP 等图片转换依赖 `sharp`。PDF 拆分在浏览器本地完成，依赖 `pdf-lib`。

## 数据流

```txt
浏览器表单
  -> POST /api/xhs-to-docx 或 /api/wechat-to-docx
  -> api/xhs-to-docx.js 或 api/wechat-to-docx.js
  -> server/docx/* Node 转换器
  -> 浏览器下载 .docx

浏览器选择 PDF
  -> pdf-lib 本地读取页数和复制页码范围
  -> 浏览器下载 .pdf
```
