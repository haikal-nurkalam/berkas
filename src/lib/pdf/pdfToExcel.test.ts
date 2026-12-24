import { describe, expect, it } from "vitest";
import type { PDFDocumentProxy } from "pdfjs-dist";
import JSZip from "jszip";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import { PageRangeError } from "./pageRanges";
import {
  NO_TEXT_MESSAGE,
  PdfToExcelError,
  buildTableRows,
  buildXlsxBlob,
  excelFileName,
  extractExcelFromDocument,
  extractTablesFromPdf,
  type PdfTextItemLike,
} from "./pdfToExcel";

function item(
  str: string,
  x: number,
  y: number,
  width = Math.max(4, str.length * 5),
  height = 10,
): PdfTextItemLike {
  return { str, transform: [1, 0, 0, 1, x, y], width, height };
}

function fakeDoc(
  pages: Record<number, PdfTextItemLike[]>,
  cleaned: number[] = [],
): PDFDocumentProxy {
  return {
    numPages: Math.max(0, ...Object.keys(pages).map(Number)),
    getPage: async (pageNumber: number) => ({
      getTextContent: async () => ({ items: pages[pageNumber] ?? [] }),
      cleanup: () => {
        cleaned.push(pageNumber);
      },
    }),
  } as unknown as PDFDocumentProxy;
}

describe("buildTableRows", () => {
  it("groups baseline-aligned items into rows and gap-separated cells", () => {
    const rows = buildTableRows([
      item("Model", 20, 300),
      item("Qty", 150, 300),
      item("Price", 250, 300),
      item("Apple", 20, 280),
      item("2", 154, 280),
      item("3.00", 246, 280),
      item("Banana", 20, 260),
      item("5", 154, 260),
      item("1.50", 246, 260),
    ]);

    expect(rows).toEqual([
      ["Model", "Qty", "Price"],
      ["Apple", "2", "3.00"],
      ["Banana", "5", "1.50"],
    ]);
  });

  it("joins nearby items in the same cell and tolerates small baseline jitter", () => {
    const rows = buildTableRows([
      item("Hello", 10, 100, 20),
      item("world", 31, 98, 25),
      item("Right", 200, 100, 20),
    ]);

    expect(rows).toEqual([["Hello world", "Right"]]);
  });

  it("pads shorter rows so every row has the same number of cells", () => {
    const rows = buildTableRows([
      item("Title", 10, 300),
      item("A", 10, 280),
      item("B", 100, 280),
    ]);

    expect(rows).toEqual([
      ["Title", ""],
      ["A", "B"],
    ]);
  });

  it("ignores blank text and returns no rows when nothing is selectable", () => {
    expect(buildTableRows([item("   ", 10, 10), item("", 20, 10)])).toEqual(
      [],
    );
  });

  it("combines multiline bank statement transactions into logical rows", () => {
    const rows = buildTableRows([
      item("Tanggal", 36, 680), item("Keterangan", 104, 680),
      item("Cabang", 331, 680), item("Jumlah", 371, 680), item("Saldo", 458, 680),
      item("01/10", 36, 636), item("TRSF E-BANKING CR", 104, 650),
      item("0110/FTSCY/WS95031 750000.00", 104, 636), item("DIAH NOVITASARI", 104, 622),
      item("8990", 331, 636), item("750,000.00 CR", 371, 636), item("491,392,660.26", 458, 636),
      item("02/10", 36, 580), item("TRSF E-BANKING DB", 104, 594),
      item("Payment note", 104, 580), item("5855", 331, 580),
      item("3,750,000.00", 371, 587), item("DB", 371, 573), item("487,642,660.26", 458, 580),
    ]);

    expect(rows).toEqual([
      ["Tanggal Transaksi", "Keterangan", "Cabang", "Jumlah", "Saldo"],
      ["01/10", "TRSF E-BANKING CR\n0110/FTSCY/WS95031 750000.00\nDIAH NOVITASARI", "8990", "750,000.00 CR", "491,392,660.26"],
      ["02/10", "TRSF E-BANKING DB\nPayment note", "5855", "3,750,000.00\nDB", "487,642,660.26"],
    ]);
  });

  it("uses statement headers when descriptions contain visual subcolumns", () => {
    const rows = buildTableRows([
      item("TANGGAL", 33, 596), item("KETERANGAN", 164, 596),
      item("CBG", 308, 596), item("MUTASI", 380, 596), item("SALDO", 500, 596),
      item("01/10", 44, 562, 19, 7), item("TRSF E-BANKING DB", 89, 562, 71, 7),
      item("3009/FTSCY/WS95051", 194, 562, 81, 7), item("16875000.00", 194, 550, 47, 7),
      item("MAJU KARYA PLASTIN", 194, 526, 77, 7), item("16,875,000.00", 386, 562, 51, 7),
      item("DB", 442, 562, 10, 7), item("1,033,640,625.50", 508, 562, 61, 7),
      item("02/10", 44, 511, 19, 7), item("TRSF E-BANKING CR", 89, 511, 71, 7),
      item("0210/FTSCY/WS95031", 194, 511, 80, 7), item("CUSTOMER NAME", 194, 499, 60, 7),
      item("0253", 308, 511, 18, 7), item("850,000.00", 394, 511, 43, 7),
      item("1,034,490,625.50", 508, 511, 61, 7),
    ]);

    expect(rows).toEqual([
      ["TANGGAL", "KETERANGAN", "CBG", "MUTASI", "SALDO"],
      ["01/10", "TRSF E-BANKING DB 3009/FTSCY/WS95051\n16875000.00\nMAJU KARYA PLASTIN", "", "16,875,000.00 DB", "1,033,640,625.50"],
      ["02/10", "TRSF E-BANKING CR 0210/FTSCY/WS95031\nCUSTOMER NAME", "0253", "850,000.00", "1,034,490,625.50"],
    ]);
  });
});

describe("extractTablesFromPdf", () => {
  it("extracts each page and reports empty pages", async () => {
    const cleaned: number[] = [];
    const doc = fakeDoc(
      {
        1: [item("Name", 10, 300), item("Count", 100, 300), item("A", 10, 280), item("2", 100, 280)],
        2: [],
        3: [item("Only title", 10, 300)],
      },
      cleaned,
    );
    const events: { completed: number; total: number; label?: string }[] = [];

    const result = await extractTablesFromPdf(doc, [3, 1, 2], (progress) =>
      events.push(progress),
    );

    expect(result.pages).toEqual([
      { pageNumber: 1, rows: [["Name", "Count"], ["A", "2"]] },
      { pageNumber: 3, rows: [["Only title"]] },
    ]);
    expect(result.emptyPages).toEqual([2]);
    expect(cleaned).toEqual([1, 2, 3]);
    expect(events[events.length - 1]).toMatchObject({
      completed: 3,
      total: 3,
    });
  });

  it("rejects empty selections, out-of-bounds pages, and documents with no text", async () => {
    const doc = fakeDoc({ 1: [], 2: [] });

    await expect(extractTablesFromPdf(doc, [])).rejects.toMatchObject({
      name: "PdfToExcelError",
      message: NO_PAGES_MESSAGE,
    });
    await expect(extractTablesFromPdf(doc, [3])).rejects.toBeInstanceOf(
      PageRangeError,
    );
    await expect(extractTablesFromPdf(doc, [1, 2])).rejects.toMatchObject({
      message: NO_TEXT_MESSAGE,
    });
  });
});

describe("buildXlsxBlob", () => {
  it("builds a valid workbook zip with one sheet per page and escaped text", async () => {
    const blob = await buildXlsxBlob([
      {
        pageNumber: 1,
        rows: [
          ["Name", "Value"],
          ["A & B <C>", "1,000"],
        ],
      },
      { pageNumber: 2, rows: [["Second page"]] },
    ]);

    expect(blob.type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(blob.size).toBeGreaterThan(0);

    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    expect(
      Object.keys(zip.files)
        .filter((name) => !name.endsWith("/"))
        .sort(),
    ).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/_rels/workbook.xml.rels",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
    ]);

    const workbook = await zip.file("xl/workbook.xml")!.async("string");
    expect(workbook).toContain('name="Page 1"');
    expect(workbook).toContain('name="Page 2"');

    const sheet1 = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet1).toContain("A &amp; B &lt;C&gt;");
    expect(sheet1).toContain('r="A1"');
    expect(sheet1).toContain('r="B2"');
  });
});

describe("extractExcelFromDocument", () => {
  it("returns a downloadable workbook summary", async () => {
    const doc = fakeDoc({
      1: [item("Name", 10, 300), item("Count", 100, 300), item("A", 10, 280), item("2", 100, 280)],
      2: [],
    });
    const events: { completed: number; total: number; label?: string }[] = [];

    const result = await extractExcelFromDocument(
      doc,
      "REPORT.PDF",
      [1, 2],
      (progress) => events.push(progress),
      { ocr: false },
    );

    expect(result.fileName).toBe("REPORT.xlsx");
    expect(result.pageCount).toBe(1);
    expect(result.rowCount).toBe(2);
    expect(result.columnCount).toBe(2);
    expect(result.pages).toEqual([
      { pageNumber: 1, rows: [["Name", "Count"], ["A", "2"]] },
    ]);
    expect(result.emptyPages).toEqual([2]);
    expect(result.size).toBe(result.blob.size);
    expect(events[0].label).toBe("Preparing table extraction…");
    expect(events[events.length - 1].label).toBe("Done");
    expect(events[events.length - 1].completed).toBe(4);
    expect(events[events.length - 1].total).toBe(4);
  });
});

describe("excelFileName", () => {
  it("replaces a .pdf extension with .xlsx", () => {
    expect(excelFileName("REPORT.PDF")).toBe("REPORT.xlsx");
    expect(excelFileName("my report.pdf")).toBe("my report.xlsx");
    expect(excelFileName(".pdf")).toBe("document.xlsx");
  });
});

describe("PdfToExcelError", () => {
  it("is an Error subclass", () => {
    expect(new PdfToExcelError("failed")).toBeInstanceOf(Error);
  });
});
