const UNSAFE_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g;

export function validatePdfPageRange({ startPage, endPage, pageCount }) {
  const parsedStart = parsePageNumber(startPage);
  const parsedEnd = parsePageNumber(endPage);

  if (parsedStart === null || parsedEnd === null) {
    throw new Error("请输入起始页和结束页。");
  }

  if (!Number.isInteger(pageCount) || pageCount < 1) {
    throw new Error("请先上传可读取页数的 PDF。");
  }

  if (parsedStart > parsedEnd) {
    throw new Error("起始页不能大于结束页。");
  }

  if (parsedStart < 1 || parsedEnd > pageCount) {
    throw new Error(`页码范围应在 1 到 ${pageCount} 之间。`);
  }

  return {
    startPage: parsedStart,
    endPage: parsedEnd,
    pageIndexes: Array.from(
      { length: parsedEnd - parsedStart + 1 },
      (_, index) => parsedStart - 1 + index,
    ),
  };
}

export function buildPdfRangeFilename(filename, startPage, endPage) {
  const base = String(filename || "")
    .replace(/\.pdf$/i, "")
    .replace(UNSAFE_FILENAME_CHARS, "_")
    .replace(/\s+/g, " ")
    .replace(/[._ ]+$/g, "")
    .trim()
    .slice(0, 80);

  return `${base || "split"}-pages-${startPage}-${endPage}.pdf`;
}

function parsePageNumber(value) {
  if (value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}
