import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ToolProgress, ToolResult } from "../tools/types";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import { PageRangeError } from "./pageRanges";
import {
  PdfToExcelError,
  extractTablesFromPdf,
  normalizePages,
  type ExtractDocumentOptions,
  type TablePage,
} from "./pdfToExcel";
import { closePdfDocument, openPdfDocument } from "./pdfjs";

export type PdfToCsvResult = {
  results: ToolResult[];
  zipName: string;
  pages: TablePage[];
  emptyPages: number[];
  rowCount: number;
  columnCount: number;
};

const CREATE_CSV_FAILED_MESSAGE =
  "Something went wrong while creating the CSV files. Your original file was not changed.";

function csvBaseName(fileName: string): string {
  return fileName.replace(/\.pdf$/i, "").trim() || "document";
}

export function csvFileName(
  fileName: string,
  pageNumber?: number,
  pageCount?: number,
): string {
  const base = csvBaseName(fileName);
  return pageNumber !== undefined &&
    pageCount !== undefined &&
    pageCount > 1
    ? `${base}-page-${pageNumber}.csv`
    : `${base}.csv`;
}

export function csvZipName(fileName: string): string {
  return `${csvBaseName(fileName)}-csv.zip`;
}

export function csvOutputName(fileName: string, pageCount: number): string {
  return pageCount > 1 ? csvZipName(fileName) : `${csvBaseName(fileName)}.csv`;
}

function escapeCsvCell(value: string): string {
  return /[",\r\n]|^\s|\s$/.test(value)
    ? `"${value.replace(/"/g, '""')}"`
    : value;
}

export function buildCsvText(rows: readonly string[][]): string {
  const body = rows
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");
  return `\uFEFF${body}\r\n`;
}

export function buildCsvBlob(rows: readonly string[][]): Blob {
  return new Blob([buildCsvText(rows)], {
    type: "text/csv;charset=utf-8",
  });
}

function countRows(pages: readonly TablePage[]): number {
  return pages.reduce((sum, page) => sum + page.rows.length, 0);
}

function countColumns(pages: readonly TablePage[]): number {
  return pages.reduce(
    (max, page) => Math.max(max, ...page.rows.map((row) => row.length)),
    0,
  );
}

export async function extractCsvFromDocument(
  doc: PDFDocumentProxy,
  fileName: string,
  pages: number[],
  onProgress?: (progress: ToolProgress) => void,
  options: ExtractDocumentOptions = {},
): Promise<PdfToCsvResult> {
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
      label: "Building CSV files…",
    });

    const pageCount = extracted.pages.length;
    const results: ToolResult[] = extracted.pages.map((page) => {
      const blob = buildCsvBlob(page.rows);
      return {
        blob,
        fileName: csvFileName(fileName, page.pageNumber, pageCount),
        size: blob.size,
      };
    });

    onProgress?.({ completed: total, total, label: "Done" });

    return {
      results,
      zipName: csvZipName(fileName),
      pages: extracted.pages,
      emptyPages: extracted.emptyPages,
      rowCount: countRows(extracted.pages),
      columnCount: countColumns(extracted.pages),
    };
  } catch (error) {
    if (error instanceof PdfToExcelError || error instanceof PageRangeError) {
      throw error;
    }
    throw new PdfToExcelError(CREATE_CSV_FAILED_MESSAGE);
  }
}

export async function pdfToCsv(
  file: File,
  options: { pages: number[] },
  onProgress?: (progress: ToolProgress) => void,
): Promise<PdfToCsvResult> {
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
    return await extractCsvFromDocument(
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
