import { describe, expect, it } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PageRangeError } from "./pageRanges";
import {
  EXPORT_TOO_LARGE_MESSAGE,
  MAX_CANVAS_SIDE,
  MEMORY_WARNING_PIXELS,
  NO_PAGES_MESSAGE,
  PdfToImagesError,
  convertPages,
  estimateOutputPixels,
  fitPreviewScale,
  getExportSizeError,
  getMemoryWarning,
  imageFileName,
  outputBaseName,
  pixelDimensions,
  resolvePageSelection,
} from "./pdfToImages";

describe("resolvePageSelection", () => {
  it("returns every page for all-pages mode", () => {
    expect(resolvePageSelection(4, "all", "")).toEqual([1, 2, 3, 4]);
  });

  it("flattens ranges in order and drops duplicates", () => {
    expect(resolvePageSelection(10, "range", "1-3, 5, 8-10")).toEqual([
      1, 2, 3, 5, 8, 9, 10,
    ]);
    expect(resolvePageSelection(5, "range", "3, 1-2, 3")).toEqual([3, 1, 2]);
  });

  it("reuses the shared range errors", () => {
    const cases: [string, string][] = [
      ["", "Choose at least one page."],
      ["abc", "Use page numbers like 1-3, 5, 8-10."],
      ["1-9", "The selected page range is outside this document."],
    ];
    for (const [input, message] of cases) {
      const error = (() => {
        try {
          resolvePageSelection(3, "range", input);
        } catch (err) {
          return err;
        }
      })();
      expect(error).toBeInstanceOf(PageRangeError);
      expect((error as PageRangeError).message).toBe(message);
    }
  });

  it("returns no pages for an empty document", () => {
    expect(resolvePageSelection(0, "all", "")).toEqual([]);
  });
});

describe("file naming", () => {
  it("strips a .pdf extension case-insensitively", () => {
    expect(outputBaseName("SCAN.PDF")).toBe("SCAN");
    expect(outputBaseName("my report.pdf")).toBe("my report");
    expect(outputBaseName(".pdf")).toBe("document");
  });

  it("names images with page number and format extension", () => {
    expect(imageFileName("doc", 1, "png")).toBe("doc-page-1.png");
    expect(imageFileName("doc", 2, "jpg")).toBe("doc-page-2.jpg");
    expect(imageFileName("doc", 3, "webp")).toBe("doc-page-3.webp");
  });
});

describe("pixel estimates", () => {
  it("scales page points by DPI over 72 and floors dimensions", () => {
    expect(pixelDimensions({ width: 200, height: 100 }, 72)).toEqual({
      width: 200,
      height: 100,
    });
    expect(pixelDimensions({ width: 100, height: 200 }, 150)).toEqual({
      width: 208,
      height: 416,
    });
    expect(pixelDimensions({ width: 595.28, height: 841.89 }, 300)).toEqual({
      width: 2480,
      height: 3507,
    });
  });

  it("sums pixels and tracks the largest side and page", () => {
    const estimate = estimateOutputPixels(
      [
        { width: 200, height: 100 },
        { width: 80, height: 120 },
      ],
      72,
    );
    expect(estimate.totalPixels).toBe(20_000 + 9_600);
    expect(estimate.maxSide).toBe(200);
    expect(estimate.maxPagePixels).toBe(20_000);
  });
});

describe("getMemoryWarning", () => {
  it("stays quiet for small exports", () => {
    expect(getMemoryWarning([{ width: 200, height: 100 }], 72)).toBeNull();
    expect(getMemoryWarning([], 300)).toBeNull();
  });

  it("warns when total pixels exceed the threshold", () => {
    const warning = getMemoryWarning([{ width: 2000, height: 2000 }], 300);
    expect(warning).toContain("This export is large");
    expect(warning).toContain("1 page at 300 DPI");
    expect(warning).toContain("may use a lot of memory");
  });

  it("warns when there are more than 20 pages", () => {
    const sizes = Array.from({ length: 21 }, () => ({
      width: 50,
      height: 50,
    }));
    const warning = getMemoryWarning(sizes, 72);
    expect(warning).toContain("21 pages at 72 DPI");
  });

  it("threshold matches the exported constant", () => {
    const side = Math.ceil(Math.sqrt(MEMORY_WARNING_PIXELS)) + 1;
    expect(
      getMemoryWarning([{ width: side, height: side }], 72),
    ).not.toBeNull();
  });
});

describe("getExportSizeError", () => {
  it("allows normal exports", () => {
    expect(getExportSizeError([{ width: 200, height: 100 }], 300)).toBeNull();
    expect(getExportSizeError([], 300)).toBeNull();
  });

  it("blocks pages beyond the maximum canvas side", () => {
    const size = { width: MAX_CANVAS_SIDE + 1, height: 10 };
    expect(getExportSizeError([size], 72)).toBe(EXPORT_TOO_LARGE_MESSAGE);
  });

  it("blocks pages beyond the maximum pixel count", () => {
    const size = { width: 12_000, height: 12_000 };
    expect(getExportSizeError([size], 72)).toBe(EXPORT_TOO_LARGE_MESSAGE);
  });
});

describe("fitPreviewScale", () => {
  it("fits large pages inside the preview box", () => {
    expect(fitPreviewScale({ width: 2000, height: 2000 })).toBeCloseTo(0.21);
    expect(fitPreviewScale({ width: 200, height: 100 })).toBe(1.5);
  });
});

describe("convertPages", () => {
  it("rejects an empty page list with the PRD message", async () => {
    const error = await convertPages(
      {} as PDFDocumentProxy,
      "doc",
      [],
      { format: "png", dpi: 72 },
    ).catch((err) => err);

    expect(error).toBeInstanceOf(PdfToImagesError);
    expect(error.message).toBe(NO_PAGES_MESSAGE);
  });
});
