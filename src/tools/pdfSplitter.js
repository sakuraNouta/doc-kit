import { PDFDocument } from "pdf-lib";

export async function readPdfPageCount(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await PDFDocument.load(arrayBuffer);
  return pdf.getPageCount();
}

export async function splitPdfPages(file, pageIndexes) {
  const arrayBuffer = await file.arrayBuffer();
  const sourcePdf = await PDFDocument.load(arrayBuffer);
  const outputPdf = await PDFDocument.create();
  const copiedPages = await outputPdf.copyPages(sourcePdf, pageIndexes);

  for (const page of copiedPages) {
    outputPdf.addPage(page);
  }

  return outputPdf.save();
}
