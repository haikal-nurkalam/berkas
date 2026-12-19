import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  DOCX_INVALID_MESSAGE,
  DOCX_MEMORY_WARNING_PAGES,
  DOCX_OVERFLOW_MESSAGE,
  DOCX_OVERFLOW_TOLERANCE_PX,
  DOCX_TOO_LARGE_MESSAGE,
  DocxToPdfError,
  MAX_DOCX_FILE_BYTES,
  cssPxToPt,
  docxFileName,
  getDocxMemoryWarning,
  getDocxSizeError,
  isPageOverflow,
  validateDocxFile,
} from "./docxToPdf";

async function makeDocx(
  files: Record<string, string> = {
    "[Content_Types].xml": "<Types/>",
    "word/document.xml": "<w:document/>",
  },
): Promise<File> {
  const zip = new JSZip();
  for (const [path, content] of Object.entries(files)) {
    zip.file(path, content);
  }
  const bytes = await zip.generateAsync({ type: "uint8array" });
  return new File([Uint8Array.from(bytes)], "sample.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

describe("docxFileName", () => {
  it("replaces a .docx extension with .pdf", () => {
    expect(docxFileName("report.docx")).toBe("report.pdf");
    expect(docxFileName("REPORT.DOCX")).toBe("REPORT.pdf");
    expect(docxFileName("my.report.docx")).toBe("my.report.pdf");
  });

  it("appends .pdf when there is no .docx extension", () => {
    expect(docxFileName("notes")).toBe("notes.pdf");
    expect(docxFileName(".docx")).toBe("document.pdf");
    expect(docxFileName("  ")).toBe("document.pdf");
  });
});

describe("cssPxToPt", () => {
  it("converts CSS pixels to points at 96 px per inch", () => {
    expect(cssPxToPt(96)).toBe(72);
    expect(cssPxToPt(794)).toBeCloseTo(595.5, 5);
  });
});

describe("isPageOverflow", () => {
  it("allows pages within the tolerance", () => {
    expect(isPageOverflow(1123, 1123)).toBe(false);
    expect(isPageOverflow(1123 + DOCX_OVERFLOW_TOLERANCE_PX, 1123)).toBe(
      false,
    );
    expect(isPageOverflow(1128, 1123)).toBe(false);
  });

  it("flags pages that grow past the configured height", () => {
    expect(isPageOverflow(1123 + DOCX_OVERFLOW_TOLERANCE_PX + 0.5, 1123)).toBe(
      true,
    );
    expect(isPageOverflow(3792, 1123)).toBe(true);
  });

  it("treats a missing or invalid configured height as overflow", () => {
    expect(isPageOverflow(1123, 0)).toBe(true);
    expect(isPageOverflow(1123, Number.NaN)).toBe(true);
    expect(isPageOverflow(1123, -10)).toBe(true);
  });
});

describe("getDocxMemoryWarning", () => {
  it("warns only above the page threshold", () => {
    expect(getDocxMemoryWarning(DOCX_MEMORY_WARNING_PAGES)).toBeNull();
    expect(getDocxMemoryWarning(DOCX_MEMORY_WARNING_PAGES + 1)).toContain(
      "21 pages",
    );
  });
});

describe("getDocxSizeError", () => {
  it("rejects files over the 25 MB cap", () => {
    expect(getDocxSizeError(MAX_DOCX_FILE_BYTES)).toBeNull();
    expect(getDocxSizeError(MAX_DOCX_FILE_BYTES + 1)).toBe(
      DOCX_TOO_LARGE_MESSAGE,
    );
  });
});

describe("validateDocxFile", () => {
  it("accepts a zip package with word/document.xml", async () => {
    await expect(validateDocxFile(await makeDocx())).resolves.toBeUndefined();
  });

  it("rejects files that are not a zip package", async () => {
    const file = new File(["not a zip"], "fake.docx");
    await expect(validateDocxFile(file)).rejects.toThrow(DOCX_INVALID_MESSAGE);
  });

  it("rejects a zip without word/document.xml", async () => {
    const file = await makeDocx({ "hello.txt": "hi" });
    await expect(validateDocxFile(file)).rejects.toThrow(DOCX_INVALID_MESSAGE);
  });

  it("rejects files over the size cap before reading them", async () => {
    const file = new File(["x"], "big.docx");
    Object.defineProperty(file, "size", {
      value: MAX_DOCX_FILE_BYTES + 1,
    });
    await expect(validateDocxFile(file)).rejects.toThrow(
      DOCX_TOO_LARGE_MESSAGE,
    );
  });

  it("uses a DocxToPdfError with the overflow copy constant", () => {
    const err = new DocxToPdfError(DOCX_OVERFLOW_MESSAGE);
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("DocxToPdfError");
    expect(err.message).toContain("does not contain saved page breaks");
  });
});
