import { describe, expect, it } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import { PageRangeError } from "./pageRanges";
import {
  NO_TEXT_MESSAGE,
  PdfToTextError,
  buildTextOutput,
  extractPageText,
  extractPdfText,
  extractTextFromDocument,
  pdfToText,
  textFileName,
} from "./pdfToText";

describe("extractPageText", () => {
  it("joins text items and starts a new line on hasEOL", () => {
    expect(
      extractPageText([
        { str: "Hello World", hasEOL: true },
        { str: "Second line", hasEOL: false },
        { str: " ", hasEOL: false },
        { str: "Right", hasEOL: false },
      ]),
    ).toBe("Hello World\nSecond line Right");
  });

  it("normalizes line endings and trims trailing spaces", () => {
    expect(
      extractPageText([
        { str: "First  \r\n", hasEOL: true },
        { str: "Second\t", hasEOL: true },
      ]),
    ).toBe("First\nSecond");
  });

  it("returns an empty string when there is no text", () => {
    expect(extractPageText([])).toBe("");
    expect(extractPageText([{ str: "   ", hasEOL: true }])).toBe("");
  });
});

describe("buildTextOutput", () => {
  it("adds a page marker before each page and a trailing newline", () => {
    expect(
      buildTextOutput([
        { pageNumber: 1, text: "Hello" },
        { pageNumber: 2, text: "World" },
      ]),
    ).toBe("--- Page 1 ---\nHello\n\n--- Page 2 ---\nWorld\n");
  });

  it("keeps the marker for an empty page", () => {
    expect(buildTextOutput([{ pageNumber: 2, text: "" }])).toBe(
      "--- Page 2 ---\n",
    );
  });
});

describe("textFileName", () => {
  it("replaces a .pdf extension with .txt", () => {
    expect(textFileName("REPORT.PDF")).toBe("REPORT.txt");
    expect(textFileName("my report.pdf")).toBe("my report.txt");
    expect(textFileName(".pdf")).toBe("document.txt");
  });
});

function fakeDoc(
  texts: Record<number, { str: string; hasEOL?: boolean }[]>,
  cleaned: number[] = [],
): PDFDocumentProxy {
  return {
    numPages: Object.keys(texts).length,
    getPage: async (pageNumber: number) => ({
      getTextContent: async () => ({ items: texts[pageNumber] ?? [] }),
      cleanup: () => {
        cleaned.push(pageNumber);
      },
    }),
  } as unknown as PDFDocumentProxy;
}

describe("extractPdfText", () => {
  it("extracts requested pages in order and reports progress", async () => {
    const cleaned: number[] = [];
    const doc = fakeDoc(
      {
        1: [{ str: "Page one", hasEOL: false }],
        2: [],
        3: [{ str: "Page three", hasEOL: false }],
      },
      cleaned,
    );
    const events: { completed: number; total: number; label?: string }[] = [];
    const pages = await extractPdfText(doc, [1, 3], (progress) =>
      events.push(progress),
    );

    expect(pages).toEqual([
      { pageNumber: 1, text: "Page one" },
      { pageNumber: 3, text: "Page three" },
    ]);
    expect(cleaned).toEqual([1, 3]);
    expect(events[0].label).toContain("page 1");
    expect(events[events.length - 1].label).toBe("Extracted page 3");
    expect(events[events.length - 1].completed).toBe(2);
    expect(events[events.length - 1].total).toBe(2);
  });

  it("rejects an empty page list with the PRD message", async () => {
    const error = await extractPdfText(fakeDoc({}), []).catch((err) => err);
    expect(error).toBeInstanceOf(PdfToTextError);
    expect(error.message).toBe(NO_PAGES_MESSAGE);
  });
});

describe("extractTextFromDocument", () => {
  it("builds the TXT result with page markers and empty-page info", async () => {
    const doc = fakeDoc({
      1: [{ str: "Hello", hasEOL: false }],
      2: [],
    });
    const events: { completed: number; total: number; label?: string }[] = [];
    const result = await extractTextFromDocument(
      doc,
      "REPORT.PDF",
      [2, 1],
      (progress) => events.push(progress),
    );

    expect(result.fileName).toBe("REPORT.txt");
    expect(result.fullText).toBe("--- Page 1 ---\nHello\n\n--- Page 2 ---\n");
    expect(result.pages).toEqual([
      { pageNumber: 1, text: "Hello" },
      { pageNumber: 2, text: "" },
    ]);
    expect(result.emptyPages).toEqual([2]);
    expect(result.charCount).toBe(5);
    expect(await result.blob.text()).toBe(result.fullText);
    expect(result.size).toBe(result.blob.size);
    expect(events[0].label).toBe("Preparing text extraction…");
    expect(events[events.length - 1].label).toBe("Done");
    expect(events[events.length - 1].completed).toBe(3);
    expect(events[events.length - 1].total).toBe(3);
  });

  it("rejects documents with no selectable text", async () => {
    const doc = fakeDoc({ 1: [], 2: [] });
    const error = await extractTextFromDocument(doc, "scan.pdf", [1, 2]).catch(
      (err) => err,
    );
    expect(error).toBeInstanceOf(PdfToTextError);
    expect(error.message).toBe(NO_TEXT_MESSAGE);
  });

  it("rejects empty and out-of-bounds page selections", async () => {
    const doc = fakeDoc({ 1: [{ str: "Hi" }], 2: [] });

    const empty = await extractTextFromDocument(doc, "doc.pdf", []).catch(
      (err) => err,
    );
    expect(empty).toBeInstanceOf(PdfToTextError);
    expect(empty.message).toBe(NO_PAGES_MESSAGE);

    const outOfBounds = await extractTextFromDocument(doc, "doc.pdf", [
      1, 9,
    ]).catch((err) => err);
    expect(outOfBounds).toBeInstanceOf(PageRangeError);
    expect(outOfBounds.message).toBe(
      "The selected page range is outside this document.",
    );
  });
});

describe("pdfToText", () => {
  it("rejects an empty page list before opening the file", async () => {
    const file = new File(["not a pdf"], "fake.pdf", {
      type: "application/pdf",
    });
    const error = await pdfToText(file, { pages: [] }).catch((err) => err);
    expect(error).toBeInstanceOf(PdfToTextError);
    expect(error.message).toBe(NO_PAGES_MESSAGE);
  });

  it("defines the OCR message for documents without selectable text", () => {
    expect(NO_TEXT_MESSAGE).toBe(
      "No selectable text was found in this PDF. Scanned pages need OCR, which is not supported.",
    );
  });
});
