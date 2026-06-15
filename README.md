# Doc Kit

文档工具箱，面向内容整理、格式转换和文档归档的轻量工具集合。

## 当前工具

- 小红书转 Word：输入帖子链接，或粘贴包含轮播图片的 HTML，生成图片版 Word 文档。
- 微信文章转 Word：输入公众号文章链接，或粘贴完整文章 HTML，生成排版后的 Word 文档。

## 开发

安装前端与本地 API 依赖：

```sh
npm install
```

安装 Python 脚本依赖：

```sh
pip3 install -r requirements.txt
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

## 数据流

```txt
浏览器表单
  -> POST /api/xhs-to-docx 或 /api/wechat-to-docx
  -> server/docKitServer.js
  -> scripts/generate_xhs_image_docx.py 或 scripts/generate_wechat_article_docx.py
  -> 浏览器下载 .docx
```

