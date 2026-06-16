import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPdfRangeFilename,
  validatePdfPageRange,
} from "../src/tools/pdfRange.js";

test("validatePdfPageRange converts a 1-based inclusive range to page indexes", () => {
  assert.deepEqual(validatePdfPageRange({ startPage: 2, endPage: 5, pageCount: 10 }), {
    startPage: 2,
    endPage: 5,
    pageIndexes: [1, 2, 3, 4],
  });
});

test("validatePdfPageRange rejects invalid or out-of-bounds ranges", () => {
  assert.throws(
    () => validatePdfPageRange({ startPage: "", endPage: 5, pageCount: 10 }),
    /请输入起始页和结束页/,
  );
  assert.throws(
    () => validatePdfPageRange({ startPage: 6, endPage: 5, pageCount: 10 }),
    /起始页不能大于结束页/,
  );
  assert.throws(
    () => validatePdfPageRange({ startPage: 0, endPage: 5, pageCount: 10 }),
    /页码范围应在 1 到 10 之间/,
  );
  assert.throws(
    () => validatePdfPageRange({ startPage: 2, endPage: 11, pageCount: 10 }),
    /页码范围应在 1 到 10 之间/,
  );
});

test("buildPdfRangeFilename keeps the original name and appends the selected range", () => {
  assert.equal(buildPdfRangeFilename("report.pdf", 2, 5), "report-pages-2-5.pdf");
  assert.equal(buildPdfRangeFilename("  ", 1, 3), "split-pages-1-3.pdf");
});
