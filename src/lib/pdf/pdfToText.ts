import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ToolProgress, ToolResult } from "../tools/types";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import { PageRangeError } from "./pageRanges";
import { closePdfDocument, openPdfDocument } from "./pdfjs";

export type ExtractedPage = {
  pageNumber: number;
  text: string;
};

export type PdfToTextResult = ToolResult & {
  pages: ExtractedPage[];
  fullText: string;
  emptyPages: number[];
  charCount: number;
};

export type TextItemLike = {
  str: string;
  hasEOL?: boolean;
};

export const NO_TEXT_MESSAGE =
  "No selectable text was found in this PDF. Scanned pages need OCR, which is not supported.";
const CREATE_TEXT_FAILED_MESSAGE =
  "Something went wrong while extracting text. Your original file was not changed.";

export class PdfToTextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfToTextError";
  }
}

function normalizePages(pages: number[]): number[] {
  return [...new Set(pages)]
    .filter((page) => Number.isInteger(page) && page >= 1)
    .sort((a, b) => a - b);
}

export function extractPageText(items: readonly TextItemLike[]): string {
  let text = "";
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    text += item.str;
    if (item.hasEOL && !text.endsWith("\n")) text += "\n";
  }
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

export function buildTextOutput(pages: readonly ExtractedPage[]): string {
  const body = pages
    .map((page) =>
      page.text
        ? `--- Page ${page.pageNumber} ---\n${page.text}`
        : `--- Page ${page.pageNumber} ---`,
    )
    .join("\n\n");
  return `${body}\n`;
}

export function textFileName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}.txt`;
}

export async function extractPdfText(
  doc: PDFDocumentProxy,
  pages: number[],
  onProgress?: (progress: ToolProgress) => void,
): Promise<ExtractedPage[]> {
  if (pages.length === 0) throw new PdfToTextError(NO_PAGES_MESSAGE);

  const total = pages.length;
  const results: ExtractedPage[] = [];
  for (let index = 0; index < pages.length; index += 1) {
    const pageNumber = pages[index];
    onProgress?.({
      completed: index,
      total,
      label: `Extracting text from page ${pageNumber} (${index + 1} of ${total})…`,
    });
    const page = await doc.getPage(pageNumber);
    let text: string;
    try {
      const content = await page.getTextContent();
      text = extractPageText(
        content.items.map((item) =>
          "str" in item
            ? { str: item.str, hasEOL: item.hasEOL }
            : { str: "" },
        ),
      );
    } finally {
      page.cleanup();
    }
    results.push({ pageNumber, text });
    onProgress?.({
      completed: index + 1,
      total,
      label: `Extracted page ${pageNumber}`,
    });
  }
  return results;
}

export async function extractTextFromDocument(
  doc: PDFDocumentProxy,
  fileName: string,
  pages: number[],
  onProgress?: (progress: ToolProgress) => void,
): Promise<PdfToTextResult> {
  const selected = normalizePages(pages);
  if (selected.length === 0) throw new PdfToTextError(NO_PAGES_MESSAGE);
  if (selected.some((page) => page > doc.numPages)) {
    throw new PageRangeError("outOfBounds");
  }

  const total = selected.length + 1;
  onProgress?.({
    completed: 0,
    total,
    label: "Preparing text extraction…",
  });

  try {
    const extracted = await extractPdfText(
      doc,
      selected,
      (progress) => {
        onProgress?.({
          completed: progress.completed,
          total,
          label: progress.label,
        });
      },
    );

    const emptyPages = extracted
      .filter((page) => page.text === "")
      .map((page) => page.pageNumber);
    if (emptyPages.length === extracted.length) {
      throw new PdfToTextError(NO_TEXT_MESSAGE);
    }

    onProgress?.({
      completed: selected.length,
      total,
      label: "Saving TXT…",
    });
    const fullText = buildTextOutput(extracted);
    const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
    onProgress?.({ completed: total, total, label: "Done" });

    return {
      blob,
      fileName: textFileName(fileName),
      size: blob.size,
      pages: extracted,
      fullText,
      emptyPages,
      charCount: extracted.reduce((sum, page) => sum + page.text.length, 0),
    };
  } catch (error) {
    if (error instanceof PdfToTextError || error instanceof PageRangeError) {
      throw error;
    }
    throw new PdfToTextError(CREATE_TEXT_FAILED_MESSAGE);
  }
}

export async function pdfToText(
  file: File,
  options: { pages: number[] },
  onProgress?: (progress: ToolProgress) => void,
): Promise<PdfToTextResult> {
  const pages = normalizePages(options.pages);
  if (pages.length === 0) throw new PdfToTextError(NO_PAGES_MESSAGE);

  const total = pages.length + 2;
  onProgress?.({ completed: 0, total, label: `Reading ${file.name}…` });
  const doc = await openPdfDocument(file);
  try {
    onProgress?.({
      completed: 1,
      total,
      label: "Preparing text extraction…",
    });
    return await extractTextFromDocument(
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
