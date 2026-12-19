import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ToolProgress, ToolResult } from "../tools/types";
import { PdfLoadError } from "./loadPdf";
import { parsePageRanges } from "./pageRanges";
import {
  MAX_CANVAS_SIDE,
  PdfRenderError,
  closePdfDocument,
  openPdfDocument,
  readPdfPageSizes,
  renderPdfPage,
  type PageSize,
} from "./pdfjs";

export { MAX_CANVAS_SIDE } from "./pdfjs";
export type { PageSize } from "./pdfjs";

export type ImageFormat = "png" | "jpg" | "webp";
export type PageSelectionMode = "all" | "range";

export type ImageFormatSpec = {
  value: ImageFormat;
  label: string;
  mimeType: string;
  extension: string;
};

export const IMAGE_FORMATS: ImageFormatSpec[] = [
  { value: "png", label: "PNG", mimeType: "image/png", extension: "png" },
  { value: "jpg", label: "JPG", mimeType: "image/jpeg", extension: "jpg" },
  { value: "webp", label: "WebP", mimeType: "image/webp", extension: "webp" },
];

export const DPI_PRESETS = [
  { value: 72, label: "72 DPI — Screen" },
  { value: 150, label: "150 DPI — Standard" },
  { value: 300, label: "300 DPI — Print" },
] as const;

export type DpiPreset = (typeof DPI_PRESETS)[number]["value"];

export const DEFAULT_FORMAT: ImageFormat = "png";
export const DEFAULT_DPI: DpiPreset = 150;
export const IMAGE_QUALITY = 0.92;

export const MEMORY_WARNING_PIXELS = 25_000_000;
export const MAX_PAGE_PIXELS = 100_000_000;

export const NO_PAGES_MESSAGE = "Choose at least one page.";
export const EXPORT_TOO_LARGE_MESSAGE =
  "This export is too large for this browser to process safely. Choose a lower DPI or fewer pages.";
export const CREATE_IMAGES_FAILED_MESSAGE =
  "Something went wrong while creating the images. Your original file was not changed.";
export const WEBP_UNSUPPORTED_MESSAGE =
  "Your browser could not encode WebP images. Choose PNG or JPG.";

export class PdfToImagesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfToImagesError";
  }
}

export function resolvePageSelection(
  pageCount: number,
  mode: PageSelectionMode,
  rangeInput: string,
): number[] {
  if (pageCount < 1) return [];
  if (mode === "all") {
    return Array.from({ length: pageCount }, (_, index) => index + 1);
  }
  const groups = parsePageRanges(rangeInput, pageCount);
  return [...new Set(groups.flatMap((group) => group.pages))];
}

export function outputBaseName(fileName: string): string {
  return fileName.replace(/\.pdf$/i, "").trim() || "document";
}

export function imageFileName(
  baseName: string,
  pageNumber: number,
  format: ImageFormat,
): string {
  const spec = IMAGE_FORMATS.find((item) => item.value === format)!;
  return `${baseName}-page-${pageNumber}.${spec.extension}`;
}

export function pixelDimensions(
  size: PageSize,
  dpi: number,
): { width: number; height: number } {
  const scale = dpi / 72;
  return {
    width: Math.max(1, Math.floor(size.width * scale)),
    height: Math.max(1, Math.floor(size.height * scale)),
  };
}

export function estimateOutputPixels(
  pageSizes: PageSize[],
  dpi: number,
): { totalPixels: number; maxSide: number; maxPagePixels: number } {
  let totalPixels = 0;
  let maxSide = 0;
  let maxPagePixels = 0;
  for (const size of pageSizes) {
    const { width, height } = pixelDimensions(size, dpi);
    const pixels = width * height;
    totalPixels += pixels;
    maxPagePixels = Math.max(maxPagePixels, pixels);
    maxSide = Math.max(maxSide, width, height);
  }
  return { totalPixels, maxSide, maxPagePixels };
}

export function getMemoryWarning(
  pageSizes: PageSize[],
  dpi: number,
): string | null {
  if (pageSizes.length === 0) return null;
  const { totalPixels } = estimateOutputPixels(pageSizes, dpi);
  if (totalPixels <= MEMORY_WARNING_PIXELS && pageSizes.length <= 20) {
    return null;
  }
  const megapixels = totalPixels / 1_000_000;
  const sizeText =
    megapixels >= 1 ? ` (about ${Math.round(megapixels)} megapixels total)` : "";
  return `This export is large: ${pageSizes.length} ${
    pageSizes.length === 1 ? "page" : "pages"
  } at ${dpi} DPI${sizeText}. It may use a lot of memory or slow down your browser.`;
}

export function getExportSizeError(
  pageSizes: PageSize[],
  dpi: number,
): string | null {
  if (pageSizes.length === 0) return null;
  const { maxSide, maxPagePixels } = estimateOutputPixels(pageSizes, dpi);
  if (maxSide > MAX_CANVAS_SIDE || maxPagePixels > MAX_PAGE_PIXELS) {
    return EXPORT_TOO_LARGE_MESSAGE;
  }
  return null;
}

export function fitPreviewScale(
  size: PageSize,
  maxWidth = 420,
  maxHeight = 560,
): number {
  const scale = Math.min(maxWidth / size.width, maxHeight / size.height);
  return Math.max(0.05, Math.min(scale, 1.5));
}

export function canEncodeWebp(): boolean {
  if (typeof document === "undefined") return false;
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  return canvas.toDataURL("image/webp").startsWith("data:image/webp");
}

export const openPdfForImages = openPdfDocument;
export const closePdf = closePdfDocument;
export const readPageSizes = readPdfPageSizes;

export async function renderPageToCanvas(
  doc: PDFDocumentProxy,
  pageNumber: number,
  scale: number,
  canvas: HTMLCanvasElement,
): Promise<void> {
  try {
    await renderPdfPage(doc, pageNumber, canvas, { scale });
  } catch (error) {
    if (error instanceof PdfRenderError && error.code === "too-large") {
      throw new PdfToImagesError(EXPORT_TOO_LARGE_MESSAGE);
    }
    throw error;
  }
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  format: ImageFormat,
): Promise<Blob> {
  const spec = IMAGE_FORMATS.find((item) => item.value === format)!;
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(
        resolve,
        spec.mimeType,
        format === "png" ? undefined : IMAGE_QUALITY,
      );
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new PdfToImagesError(CREATE_IMAGES_FAILED_MESSAGE);
  if (format === "webp" && blob.type !== "image/webp") {
    throw new PdfToImagesError(WEBP_UNSUPPORTED_MESSAGE);
  }
  return blob;
}

export async function renderPageToBlob(
  doc: PDFDocumentProxy,
  pageNumber: number,
  dpi: number,
  format: ImageFormat,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  try {
    await renderPageToCanvas(doc, pageNumber, dpi / 72, canvas);
    return await encodeCanvas(canvas, format);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export type PdfToImagesOptions = {
  format: ImageFormat;
  dpi: number;
};

function isMemoryError(error: unknown): boolean {
  if (error instanceof RangeError) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /memory|allocation|too large|canvas/i.test(message);
}

export async function convertPages(
  doc: PDFDocumentProxy,
  baseName: string,
  pages: number[],
  options: PdfToImagesOptions,
  onProgress?: (progress: ToolProgress) => void,
): Promise<ToolResult[]> {
  if (pages.length === 0) throw new PdfToImagesError(NO_PAGES_MESSAGE);

  const total = pages.length;
  const results: ToolResult[] = [];

  try {
    for (let index = 0; index < pages.length; index += 1) {
      const pageNumber = pages[index];
      onProgress?.({
        completed: index,
        total,
        label: `Rendering page ${pageNumber} (${index + 1} of ${total})…`,
      });
      const blob = await renderPageToBlob(
        doc,
        pageNumber,
        options.dpi,
        options.format,
      );
      results.push({
        blob,
        fileName: imageFileName(baseName, pageNumber, options.format),
        size: blob.size,
      });
      onProgress?.({
        completed: index + 1,
        total,
        label: index + 1 === total ? "Done" : `Rendered page ${pageNumber}`,
      });
    }
    return results;
  } catch (error) {
    if (error instanceof PdfToImagesError || error instanceof PdfLoadError) {
      throw error;
    }
    if (isMemoryError(error)) {
      throw new PdfToImagesError(EXPORT_TOO_LARGE_MESSAGE);
    }
    throw new PdfToImagesError(CREATE_IMAGES_FAILED_MESSAGE);
  }
}

export async function pdfToImages(
  file: File,
  options: PdfToImagesOptions & { pages: number[] },
  onProgress?: (progress: ToolProgress) => void,
): Promise<ToolResult[]> {
  const doc = await openPdfForImages(file);
  try {
    return await convertPages(
      doc,
      outputBaseName(file.name),
      options.pages,
      options,
      onProgress,
    );
  } finally {
    await closePdf(doc);
  }
}
