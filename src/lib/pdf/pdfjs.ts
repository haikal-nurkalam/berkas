import type { PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import rendererUrl from "pdfjs-dist/build/pdf.renderer.min.mjs?url";
import { MAX_PDF_FILE_BYTES, PdfLoadError } from "./loadPdf";

export type PageSize = { width: number; height: number };

export const MAX_CANVAS_SIDE = 16_384;

export class PdfRenderError extends Error {
  readonly code: "too-large" | "failed";

  constructor(code: "too-large" | "failed") {
    super(
      code === "too-large"
        ? "This page is too large to render in this browser."
        : "Something went wrong while rendering this PDF. Your original file was not changed.",
    );
    this.name = "PdfRenderError";
    this.code = code;
  }
}

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

function loadPdfJs() {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    // Both workers are bundled as local assets; no CDN requests.
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    pdfjs.GlobalWorkerOptions.rendererSrc = rendererUrl;
    return pdfjs;
  });
  return pdfjsPromise;
}

function toPdfLoadError(error: unknown): PdfLoadError {
  const name = error instanceof Error ? error.name : "";
  if (name === "PasswordException") {
    const code = (error as { code?: number } | null)?.code;
    return new PdfLoadError(code === 2 ? "wrong-password" : "encrypted");
  }
  if (
    name === "InvalidPDFException" ||
    name === "FormatError" ||
    name === "MissingPDFException"
  ) {
    return new PdfLoadError("invalid");
  }
  return new PdfLoadError("unknown");
}

export async function openPdfDocument(
  file: File,
  password?: string,
): Promise<PDFDocumentProxy> {
  if (file.size > MAX_PDF_FILE_BYTES) throw new PdfLoadError("too-large");

  let data: Uint8Array;
  try {
    data = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new PdfLoadError("unknown");
  }

  const pdfjs = await loadPdfJs();
  // No cMapUrl/standardFontDataUrl/wasmUrl: pdf.js must not fetch anything.
  const task = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    ...(password ? { password } : {}),
  });
  try {
    return await task.promise;
  } catch (error) {
    void task.destroy();
    throw toPdfLoadError(error);
  }
}

export async function closePdfDocument(doc: PDFDocumentProxy): Promise<void> {
  try {
    await doc.loadingTask.destroy();
  } catch {
    // Already destroyed or worker unavailable; nothing left to release.
  }
}

export async function readPdfPageSizes(
  doc: PDFDocumentProxy,
): Promise<PageSize[]> {
  const sizes: PageSize[] = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    sizes.push({ width: viewport.width, height: viewport.height });
    page.cleanup();
  }
  return sizes;
}

export type RenderPdfPageOptions = {
  scale: number;
  rotation?: number;
  background?: string;
};

export async function renderPdfPage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  options: RenderPdfPageOptions,
): Promise<void> {
  const page = await doc.getPage(pageNumber);
  try {
    const viewport = page.getViewport({
      scale: options.scale,
      rotation: options.rotation,
    });
    const width = Math.max(1, Math.floor(viewport.width));
    const height = Math.max(1, Math.floor(viewport.height));
    if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE) {
      throw new PdfRenderError("too-large");
    }
    canvas.width = width;
    canvas.height = height;
    // Pass canvas only (no canvasContext) so pdf.js can render in its worker.
    await page.render({
      canvas,
      viewport,
      ...(options.background ? { background: options.background } : {}),
    }).promise;
  } finally {
    page.cleanup();
  }
}

export type RenderThumbnailOptions = {
  maxWidth: number;
  maxHeight: number;
  extraRotation?: number;
  pixelRatio?: number;
};

export async function renderPdfThumbnail(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  options: RenderThumbnailOptions,
): Promise<void> {
  const page = await doc.getPage(pageNumber);
  try {
    const rotation = (page.rotate + (options.extraRotation ?? 0)) % 360;
    const base = page.getViewport({ scale: 1, rotation });
    const fit = Math.min(
      options.maxWidth / base.width,
      options.maxHeight / base.height,
    );
    const ratio = Math.max(1, options.pixelRatio ?? 1);
    const viewport = page.getViewport({
      scale: fit * ratio,
      rotation,
    });
    const width = Math.max(1, Math.floor(viewport.width));
    const height = Math.max(1, Math.floor(viewport.height));
    if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE) {
      throw new PdfRenderError("too-large");
    }
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${Math.round(width / ratio)}px`;
    canvas.style.height = `${Math.round(height / ratio)}px`;
    await page.render({ canvas, viewport }).promise;
  } finally {
    page.cleanup();
  }
}
