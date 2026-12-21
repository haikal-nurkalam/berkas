import { describe, expect, it } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import {
  NO_TEXT_MESSAGE,
  type PdfTextItemLike,
} from "./pdfToExcel";
import {
  buildCsvBlob,
  buildCsvText,
  csvFileName,
  csvOutputName,
  csvZipName,
  extractCsvFromDocument,
} from "./pdfToCsv";

function item(str: string, x: number, y: number): PdfTextItemLike {
  return {
    str,
    transform: [1, 0, 0, 1, x, y],
    width: Math.max(4, str.length * 5),
    height: 10,
  };
}

function fakeDoc(pages: Record<number, PdfTextItemLike[]>): PDFDocumentProxy {
  return {
    numPages: Math.max(0, ...Object.keys(pages).map(Number)),
    getPage: async (pageNumber: number) => ({
      getTextContent: async () => ({ items: pages[pageNumber] ?? [] }),
      cleanup: () => {},
    }),
  } as unknown as PDFDocumentProxy;
}

describe("buildCsvText", () => {
  it("escapes commas, quotes, newlines, and adds a UTF-8 BOM", () => {
    const csv = buildCsvText([
      ["Name", "Note", "Price"],
      ["Apple", 'Red, "sweet"', "3.00"],
      ["Line", "One\nTwo", ""],
    ]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toBe(
      '\uFEFFName,Note,Price\r\nApple,"Red, ""sweet""",3.00\r\nLine,"One\nTwo",\r\n',
    );
  });

  it("builds a CSV blob with the correct MIME type and UTF-8 BOM bytes", async () => {
    const blob = buildCsvBlob([["A", "B"]]);
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blob.text()).toBe("A,B\r\n");
  });
});

describe("CSV file names", () => {
  it("uses a plain name for one page and page suffixes for multiple pages", () => {
    expect(csvFileName("REPORT.PDF")).toBe("REPORT.csv");
    expect(csvFileName("REPORT.PDF", 1, 1)).toBe("REPORT.csv");
    expect(csvFileName("REPORT.PDF", 2, 3)).toBe("REPORT-page-2.csv");
    expect(csvZipName("REPORT.PDF")).toBe("REPORT-csv.zip");
    expect(csvOutputName("REPORT.PDF", 1)).toBe("REPORT.csv");
    expect(csvOutputName("REPORT.PDF", 3)).toBe("REPORT-csv.zip");
  });
});

describe("extractCsvFromDocument", () => {
  it("returns one CSV result per extracted page", async () => {
    const doc = fakeDoc({
      1: [
        item("Name", 10, 300),
        item("Count", 100, 300),
        item("A", 10, 280),
        item("2", 100, 280),
      ],
      2: [],
      3: [item("Only title", 10, 300)],
    });
    const events: { completed: number; total: number; label?: string }[] = [];

    const result = await extractCsvFromDocument(
      doc,
      "REPORT.PDF",
      [1, 2, 3],
      (progress) => events.push(progress),
      { ocr: false },
    );

    expect(result.pages).toEqual([
      { pageNumber: 1, rows: [["Name", "Count"], ["A", "2"]] },
      { pageNumber: 3, rows: [["Only title"]] },
    ]);
    expect(result.emptyPages).toEqual([2]);
    expect(result.rowCount).toBe(3);
    expect(result.columnCount).toBe(2);
    expect(result.zipName).toBe("REPORT-csv.zip");
    expect(result.results.map((entry) => entry.fileName)).toEqual([
      "REPORT-page-1.csv",
      "REPORT-page-3.csv",
    ]);
    expect(result.results[0].size).toBe(result.results[0].blob.size);
    const bytes = new Uint8Array(
      await result.results[0].blob.arrayBuffer(),
    );
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await result.results[0].blob.text()).toBe("Name,Count\r\nA,2\r\n");
    expect(events[0].label).toBe("Preparing table extraction…");
    expect(events[events.length - 1].label).toBe("Done");
    expect(events[events.length - 1].completed).toBe(5);
    expect(events[events.length - 1].total).toBe(5);
  });

  it("rejects empty selections and documents with no text", async () => {
    const doc = fakeDoc({ 1: [], 2: [] });
    await expect(
      extractCsvFromDocument(doc, "doc.pdf", [], undefined, { ocr: false }),
    ).rejects.toMatchObject({ message: NO_PAGES_MESSAGE });
    await expect(
      extractCsvFromDocument(doc, "doc.pdf", [1, 2], undefined, {
        ocr: false,
      }),
    ).rejects.toMatchObject({ message: NO_TEXT_MESSAGE });
  });
});
