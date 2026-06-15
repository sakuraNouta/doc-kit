const PAGE = {
  width: 11906,
  height: 16838,
  margin: {
    top: 1247,
    bottom: 1247,
    left: 1134,
    right: 1134,
  },
};

export async function buildImageOnlyDocx(imageAssets) {
  const { AlignmentType, Document, ImageRun, Packer, Paragraph } = await loadDocx();

  const children = imageAssets.map(
    (asset) =>
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        children: [
          new ImageRun({
            data: asset.data,
            transformation: asset.dimensions,
          }),
        ],
      }),
  );

  return Packer.toBuffer(
    new Document({
      sections: [{ properties: { page: PAGE }, children }],
    }),
  );
}

export async function buildWeChatDocx(article, imageAssets) {
  const { AlignmentType, Document, ImageRun, Packer, Paragraph, ShadingType, TextRun } = await loadDocx();
  const children = [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 200 },
      children: [new TextRun({ text: article.title, bold: true, size: 40 })],
    }),
  ];

  const meta = [article.author, article.publishTime].filter(Boolean).join("  ");
  if (meta) {
    children.push(
      new Paragraph({
        spacing: { after: 280 },
        children: [new TextRun({ text: meta, italics: true, size: 19, color: "666666" })],
      }),
    );
  }

  for (const block of article.blocks) {
    if (block.kind === "image") {
      const asset = imageAssets.get(block.imageUrl);
      if (!asset) {
        continue;
      }
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 160 },
          children: [
            new ImageRun({
              data: asset.data,
              transformation: asset.dimensions,
            }),
          ],
        }),
      );
      continue;
    }

    children.push(buildTextParagraph(block, { Paragraph, ShadingType, TextRun }));
  }

  return Packer.toBuffer(
    new Document({
      sections: [{ properties: { page: PAGE }, children }],
    }),
  );
}

function buildTextParagraph(block, { Paragraph, ShadingType, TextRun }) {
  if (block.kind === "heading") {
    return new Paragraph({
      spacing: { before: 160, after: 160 },
      children: [new TextRun({ text: block.text, bold: true, size: 28 })],
    });
  }

  if (block.kind === "list") {
    return new Paragraph({
      spacing: { after: 120 },
      children: [new TextRun({ text: `• ${block.text}`, size: 22 })],
    });
  }

  if (block.kind === "blockquote") {
    return new Paragraph({
      spacing: { after: 120 },
      indent: { left: 284, right: 170 },
      shading: {
        type: ShadingType.CLEAR,
        fill: "F3F6F8",
      },
      children: [new TextRun({ text: block.text, italics: true, size: 22 })],
    });
  }

  return new Paragraph({
    spacing: { after: 120 },
    indent: { firstLine: 420 },
    children: [new TextRun({ text: block.text, size: 22 })],
  });
}

async function loadDocx() {
  try {
    return await import("docx");
  } catch {
    throw new Error("缺少 Word 生成依赖 docx，请先执行 npm install 后重试。");
  }
}
