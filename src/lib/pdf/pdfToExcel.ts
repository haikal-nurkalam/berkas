import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ToolProgress, ToolResult } from "../tools/types";
import { recognizePage, terminateOcrWorker, type OcrTextItem } from "./ocr";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import { PageRangeError } from "./pageRanges";
import { closePdfDocument, openPdfDocument } from "./pdfjs";

export type PdfTextItemLike = {
  str: string;
  transform: readonly number[];
  width?: number;
  height?: number;
};

export type TablePage = {
  pageNumber: number;
  rows: string[][];
};

export type PdfToExcelResult = ToolResult & {
  pages: TablePage[];
  emptyPages: number[];
  rowCount: number;
  columnCount: number;
};

export const NO_TEXT_MESSAGE =
  "No readable text was found in this PDF, even after OCR.";
export const OCR_FAILED_MESSAGE =
  "OCR could not read this PDF. Check that the scan is clear and try again.";
const CREATE_EXCEL_FAILED_MESSAGE =
  "Something went wrong while creating the Excel file. Your original file was not changed.";

export type ExtractDocumentOptions = {
  ocr?: boolean;
};

export type TableRowOptions = {
  cellGapTolerance?: number;
};

export class PdfToExcelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfToExcelError";
  }
}

type GeometryItem = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type RawRow = {
  y: number;
  items: GeometryItem[];
};

type RawCell = {
  text: string;
  x: number;
  endX: number;
};

const TRANSACTION_DATE = /^\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?$/;

const STATEMENT_HEADERS = [
  /^(?:tanggal(?: transaksi)?)$/i,
  /^keterangan$/i,
  /^(?:cbg|cabang)$/i,
  /^(?:mutasi|jumlah)$/i,
  /^saldo$/i,
];

function joinCellItems(items: readonly GeometryItem[]): string {
  const lines: { y: number; items: GeometryItem[] }[] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 3);
    if (line) line.items.push(item);
    else lines.push({ y: item.y, items: [item] });
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((line) =>
      line.items
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

function findStatementHeaders(geometry: readonly GeometryItem[]): GeometryItem[] | null {
  for (const dateHeader of geometry.filter((item) => STATEMENT_HEADERS[0].test(item.text))) {
    const aligned = geometry.filter(
      (item) => Math.abs(item.y - dateHeader.y) <= Math.max(3, dateHeader.height * 0.8),
    );
    const headers = STATEMENT_HEADERS.map((pattern) =>
      aligned.find((item) => pattern.test(item.text)),
    );
    if (headers.every(Boolean)) return headers as GeometryItem[];
  }
  return null;
}

function buildHeaderDrivenTransactionRows(
  geometry: readonly GeometryItem[],
): string[][] | null {
  const headers = findStatementHeaders(geometry);
  if (!headers) return null;
  // Use this stricter path for statements whose printed header exposes the
  // compact CBG/MUTASI schema. Other statements keep the adaptive extractor.
  if (!/^cbg$/i.test(headers[2].text) || !/^mutasi$/i.test(headers[3].text)) {
    return null;
  }
  const starts = headers.map((item) => item.x);
  const dateRight = Math.max(...geometry
    .filter((item) => TRANSACTION_DATE.test(item.text) && item.x < starts[1])
    .map((item) => item.x + item.width));
  const boundaries = [
    dateRight + 8,
    starts[2] - 15,
    starts[3] - 15,
    starts[4] - Math.max(10, (starts[4] - starts[3]) * 0.2),
  ];
  const anchors = geometry
    .filter(
      (item) =>
        item.y < headers[0].y - 2 &&
        item.x < boundaries[0] &&
        TRANSACTION_DATE.test(item.text),
    )
    .sort((a, b) => b.y - a.y);
  if (anchors.length < 2) return null;

  const rows: string[][] = [];
  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index];
    const above = index === 0
      ? Math.min(headers[0].y - 2, anchor.y + anchor.height * 0.8)
      : anchor.y + anchor.height * 0.8;
    const below = index === anchors.length - 1
      ? Number.NEGATIVE_INFINITY
      : anchors[index + 1].y + anchors[index + 1].height * 0.8;
    const rowItems = geometry.filter(
      (item) =>
        item.y < above &&
        item.y >= below &&
        item.y < headers[0].y - 2 &&
        item.height >= anchor.height * 0.7,
    );
    const cells = starts.map((_, column) =>
      joinCellItems(
        rowItems.filter((item) => {
          const left = column === 0 ? Number.NEGATIVE_INFINITY : boundaries[column - 1];
          const right = column === boundaries.length ? Number.POSITIVE_INFINITY : boundaries[column];
          return item.x >= left && item.x < right;
        }),
      ),
    );
    cells[0] = anchor.text;
    if (cells.slice(1).filter(Boolean).length >= 2) rows.push(cells);
  }
  return rows.length >= 2
    ? [headers.map((header) => header.text), ...rows]
    : null;
}

// Statements commonly render one logical transaction over several physical
// text lines. A date starts the row while branch, amount, and balance remain
// in stable horizontal columns. Preserve that logical row before falling back
// to the simpler baseline/gap table inference below.
function buildTransactionRows(geometry: readonly GeometryItem[]): string[][] | null {
  const anchors = geometry
    .filter((item) => TRANSACTION_DATE.test(item.text))
    .sort((a, b) => b.y - a.y);
  if (anchors.length < 2) return null;

  const candidates = anchors.map((anchor) => {
    const aligned = geometry.filter(
      (item) => Math.abs(item.y - anchor.y) <= Math.max(3, anchor.height * 0.8),
    );
    return { anchor, aligned };
  });
  const valid = candidates.filter(({ anchor, aligned }) => {
    const right = aligned.filter((item) => item.x > anchor.x + anchor.width + 40);
    return right.length >= 3;
  });
  if (valid.length < 2 || valid.length / anchors.length < 0.6) return null;

  const starts = valid
    .flatMap(({ anchor, aligned }) =>
      aligned.filter((item) => item.x > anchor.x + anchor.width + 40).map((item) => item.x),
    )
    .sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const x of starts) {
    const cluster = clusters.find((values) => Math.abs(median(values) - x) <= 14);
    if (cluster) cluster.push(x);
    else clusters.push([x]);
  }
  const columnStarts = clusters
    .filter((cluster) => cluster.length >= Math.max(2, valid.length * 0.45))
    .map(median)
    .sort((a, b) => a - b);
  if (columnStarts.length < 4) return null;
  const starts5 = [median(valid.map(({ anchor }) => anchor.x)), ...columnStarts.slice(-4)];
  const boundaries = starts5.slice(0, -1).map((start, index) => (start + starts5[index + 1]) / 2);

  const rows: string[][] = [];
  const sortedAnchors = valid.map(({ anchor }) => anchor).sort((a, b) => b.y - a.y);
  const typicalRowGap = median(
    sortedAnchors.slice(0, -1).map((anchor, index) => anchor.y - sortedAnchors[index + 1].y),
  );
  for (let index = 0; index < sortedAnchors.length; index += 1) {
    const anchor = sortedAnchors[index];
    const above = index === 0 ? anchor.y + typicalRowGap / 2 : (sortedAnchors[index - 1].y + anchor.y) / 2;
    const below = index === sortedAnchors.length - 1 ? Number.NEGATIVE_INFINITY : (anchor.y + sortedAnchors[index + 1].y) / 2;
    const rowItems = geometry.filter(
      (item) => item.y < above && item.y >= below && item.height >= anchor.height * 0.75,
    );
    const cells = starts5.map((_, column) =>
      joinCellItems(
        rowItems.filter((item) => {
          const left = column === 0 ? Number.NEGATIVE_INFINITY : boundaries[column - 1];
          const right = column === boundaries.length ? Number.POSITIVE_INFINITY : boundaries[column];
          return item.x >= left && item.x < right;
        }),
      ),
    );
    cells[0] = anchor.text;
    if (cells.slice(1).filter(Boolean).length >= 3) rows.push(cells);
  }
  return rows.length >= 2 ? [["Tanggal Transaksi", "Keterangan", "Cabang", "Jumlah", "Saldo"], ...rows] : null;
}

export function normalizePages(pages: number[]): number[] {
  return [...new Set(pages)]
    .filter((page) => Number.isInteger(page) && page >= 1)
    .sort((a, b) => a - b);
}

function median(values: number[]): number {
  if (values.length === 0) return 10;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 10;
}

// PDFs have no table model; rows and cells are inferred from text baseline
// and horizontal gaps. This is intentionally tuned for simple, one-table pages.
export function buildTableRows(
  items: readonly PdfTextItemLike[],
  options: TableRowOptions = {},
): string[][] {
  const geometry: GeometryItem[] = [];

  for (const item of items) {
    if (typeof item.str !== "string" || item.str.trim() === "") continue;
    const transform = item.transform;
    if (!transform || transform.length < 6) continue;
    const x = transform[4];
    const y = transform[5];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    const text = item.str.trim();
    const height =
      typeof item.height === "number" &&
      Number.isFinite(item.height) &&
      item.height > 0
        ? item.height
        : Math.abs(transform[3]) || 10;
    const width =
      typeof item.width === "number" &&
      Number.isFinite(item.width) &&
      item.width > 0
        ? item.width
        : Math.max(1, text.length * height * 0.5);

    geometry.push({ text, x, y, width, height });
  }

  if (geometry.length === 0) return [];

  const transactionRows =
    buildHeaderDrivenTransactionRows(geometry) ?? buildTransactionRows(geometry);
  if (transactionRows) return transactionRows;

  const medianHeight = median(geometry.map((item) => item.height));
  const rowTolerance = Math.max(2, Math.min(6, medianHeight * 0.4));
  const cellGapTolerance =
    options.cellGapTolerance ??
    Math.max(2, Math.min(4, medianHeight * 0.3));
  const sorted = [...geometry].sort(
    (a, b) => b.y - a.y || a.x - b.x,
  );

  const rawRows: RawRow[] = [];
  for (const item of sorted) {
    const row = rawRows.find(
      (candidate) => Math.abs(candidate.y - item.y) <= rowTolerance,
    );
    if (row) row.items.push(item);
    else rawRows.push({ y: item.y, items: [item] });
  }

  rawRows.sort((a, b) => b.y - a.y);

  const rows: string[][] = [];
  for (const row of rawRows) {
    const cells: RawCell[] = [];
    for (const item of row.items.sort((a, b) => a.x - b.x || b.width - a.width)) {
      const current = cells[cells.length - 1];
      const gap = current ? item.x - current.endX : Number.POSITIVE_INFINITY;
      if (current && gap <= cellGapTolerance) {
        const needsSpace =
          gap > 0.5 &&
          !/\s$/.test(current.text) &&
          !/^\s/.test(item.text);
        current.text += `${needsSpace ? " " : ""}${item.text}`;
        current.endX = Math.max(current.endX, item.x + item.width);
      } else {
        cells.push({ text: item.text, x: item.x, endX: item.x + item.width });
      }
    }

    const texts = cells.map((cell) => cell.text.trim()).filter(Boolean);
    if (texts.length > 0) rows.push(texts);
  }

  if (rows.length === 0) return [];
  const columnCount = Math.max(...rows.map((row) => row.length));
  return rows.map((row) => [
    ...row,
    ...Array.from({ length: columnCount - row.length }, () => ""),
  ]);
}

function ocrItemToTextItem(item: OcrTextItem): PdfTextItemLike {
  return {
    str: item.str,
    transform: [1, 0, 0, 1, item.x, item.y],
    width: item.width,
    height: item.height,
  };
}

export async function extractTablesFromPdf(
  doc: PDFDocumentProxy,
  pages: number[],
  onProgress?: (progress: ToolProgress) => void,
  options: ExtractDocumentOptions = {},
): Promise<{ pages: TablePage[]; emptyPages: number[] }> {
  const selected = normalizePages(pages);
  if (selected.length === 0) throw new PdfToExcelError(NO_PAGES_MESSAGE);
  if (selected.some((page) => page > doc.numPages)) {
    throw new PageRangeError("outOfBounds");
  }

  const total = selected.length;
  const tablePages: TablePage[] = [];
  const emptyPages: number[] = [];
  const useOcr = options.ocr ?? false;

  try {
    for (let index = 0; index < selected.length; index += 1) {
      const pageNumber = selected[index];
      onProgress?.({
        completed: index,
        total,
        label: `Reading page ${pageNumber} (${index + 1} of ${total})…`,
      });

      const page = await doc.getPage(pageNumber);
      let rows: string[][];
      try {
        const content = await page.getTextContent();
        const items: PdfTextItemLike[] = [];
        for (const item of content.items) {
          if ("str" in item) {
            items.push({
              str: item.str,
              transform: item.transform,
              width: item.width,
              height: item.height,
            });
          }
        }
        rows = buildTableRows(items);
      } finally {
        page.cleanup();
      }

      if (rows.length === 0 && useOcr) {
        onProgress?.({
          completed: index,
          total,
          label: `Running OCR on page ${pageNumber} (${index + 1} of ${total})…`,
        });
        try {
          const ocrItems = await recognizePage(doc, pageNumber, (progress) => {
            onProgress?.({
              completed: index,
              total,
              label: `Running OCR on page ${pageNumber} (${Math.round(progress * 100)}%)…`,
            });
          });
          rows = buildTableRows(ocrItems.map(ocrItemToTextItem), {
            cellGapTolerance: 8,
          });
        } catch {
          throw new PdfToExcelError(OCR_FAILED_MESSAGE);
        }
      }

      if (rows.length === 0) emptyPages.push(pageNumber);
      else tablePages.push({ pageNumber, rows });

      onProgress?.({
        completed: index + 1,
        total,
        label: `Extracted page ${pageNumber}`,
      });
    }
  } finally {
    if (useOcr) await terminateOcrWorker();
  }

  if (tablePages.length === 0) throw new PdfToExcelError(NO_TEXT_MESSAGE);
  return { pages: tablePages, emptyPages };
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number): string {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function columnWidths(rows: readonly string[][]): number[] {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, index) => {
      widths[index] = Math.max(widths[index] ?? 0, cell.length);
    });
  }
  return widths.map((width) => Math.max(10, Math.min(60, width + 2)));
}

function sheetXml(rows: readonly string[][]): string {
  const widths = columnWidths(rows);
  const cols =
    widths.length > 0
      ? `<cols>${widths
          .map(
            (width, index) =>
              `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
          )
          .join("")}</cols>`
      : "";

  const sheetRows = rows
    .map((row, rowIndex) => {
      const rowNumber = rowIndex + 1;
      const cells = row
        .map((cell, columnIndex) => {
          const ref = `${columnName(columnIndex)}${rowNumber}`;
          if (cell === "") return `<c r="${ref}"/>`;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowNumber}">${cells}</row>`;
    })
    .join("");

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `${cols}<sheetData>${sheetRows}</sheetData>` +
    "</worksheet>"
  );
}

export async function buildXlsxBlob(
  pages: readonly TablePage[],
): Promise<Blob> {
  if (pages.length === 0) throw new PdfToExcelError(NO_TEXT_MESSAGE);
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();

  const sheetOverrides = pages
    .map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      `${sheetOverrides}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>",
  );
  zip.file(
    "xl/workbook.xml",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      pages
        .map(
          (page, index) =>
            `<sheet name="${escapeXml(`Page ${page.pageNumber}`)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
        )
        .join("") +
      "</sheets></workbook>",
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      pages
        .map(
          (_, index) =>
            `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
        )
        .join("") +
      "</Relationships>",
  );

  pages.forEach((page, index) => {
    zip.file(`xl/worksheets/sheet${index + 1}.xml`, sheetXml(page.rows));
  });

  const data = await zip.generateAsync({
    type: "arraybuffer",
    compression: "DEFLATE",
  });
  return new Blob([data], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function excelFileName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}.xlsx`;
}

export async function extractExcelFromDocument(
  doc: PDFDocumentProxy,
  fileName: string,
  pages: number[],
  onProgress?: (progress: ToolProgress) => void,
  options: ExtractDocumentOptions = {},
): Promise<PdfToExcelResult> {
  const selected = normalizePages(pages);
  if (selected.length === 0) throw new PdfToExcelError(NO_PAGES_MESSAGE);
  if (selected.some((page) => page > doc.numPages)) {
    throw new PageRangeError("outOfBounds");
  }

  const total = selected.length + 2;
  onProgress?.({
    completed: 0,
    total,
    label: "Preparing table extraction…",
  });

  try {
    const extracted = await extractTablesFromPdf(
      doc,
      selected,
      (progress) => {
        onProgress?.({
          completed: progress.completed,
          total,
          label: progress.label,
        });
      },
      { ocr: options.ocr ?? true },
    );

    onProgress?.({
      completed: selected.length,
      total,
      label: "Building Excel workbook…",
    });
    const blob = await buildXlsxBlob(extracted.pages);
    const rowCount = extracted.pages.reduce(
      (sum, page) => sum + page.rows.length,
      0,
    );
    const columnCount = extracted.pages.reduce(
      (max, page) =>
        Math.max(max, ...page.rows.map((row) => row.length)),
      0,
    );
    onProgress?.({ completed: total, total, label: "Done" });

    return {
      blob,
      fileName: excelFileName(fileName),
      size: blob.size,
      pageCount: extracted.pages.length,
      pages: extracted.pages,
      emptyPages: extracted.emptyPages,
      rowCount,
      columnCount,
    };
  } catch (error) {
    if (error instanceof PdfToExcelError || error instanceof PageRangeError) {
      throw error;
    }
    throw new PdfToExcelError(CREATE_EXCEL_FAILED_MESSAGE);
  }
}

export async function pdfToExcel(
  file: File,
  options: { pages: number[] },
  onProgress?: (progress: ToolProgress) => void,
): Promise<PdfToExcelResult> {
  const pages = normalizePages(options.pages);
  if (pages.length === 0) throw new PdfToExcelError(NO_PAGES_MESSAGE);

  const total = pages.length + 3;
  onProgress?.({ completed: 0, total, label: `Reading ${file.name}…` });
  const doc = await openPdfDocument(file);
  try {
    onProgress?.({
      completed: 1,
      total,
      label: "Preparing table extraction…",
    });
    return await extractExcelFromDocument(
      doc,
      file.name,
      pages,
      (progress) => {
        onProgress?.({
          completed: 1 + progress.completed,
          total,
          label: progress.label,
        });
      },
    );
  } finally {
    await closePdfDocument(doc);
  }
}
