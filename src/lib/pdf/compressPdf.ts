import { PDFDocument } from "pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ToolProgress, ToolResult } from "../tools/types";
import { getSizeChangePercent } from "../download/download";
import { loadPdfDocument, PdfLoadError } from "./loadPdf";
import { getMemoryWarning } from "./pdfToImages";
import {
  PdfRenderError,
  closePdfDocument,
  openPdfDocument,
  renderPdfPage,
} from "./pdfjs";
import { removePdfMetadata } from "./removePdfMetadata";

export type CompressPreset = "lossless" | "raster-150" | "raster-96";
export type RasterPreset = "raster-150" | "raster-96";

export type CompressPdfResult = ToolResult & {
  originalSize: number;
  reductionPercent: number;
  smaller: boolean;
  textSelectable: boolean;
  preset: CompressPreset;
};

export type CompressPresetSpec = {
  value: CompressPreset;
  label: string;
  description: string;
  textSelectable: boolean;
  rasterizes: boolean;
};

export const COMPRESS_PRESETS: CompressPresetSpec[] = [
  {
    value: "lossless",
    label: "Lossless cleanup",
    description:
      "Removes document metadata. Text, vectors, links, forms, and annotations stay intact.",
    textSelectable: true,
    rasterizes: false,
  },
  {
    value: "raster-150",
    label: "Rasterize — 150 DPI",
    description:
      "Turns every page into a JPEG image. Best for scanned PDFs; balanced quality.",
    textSelectable: false,
    rasterizes: true,
  },
  {
    value: "raster-96",
    label: "Rasterize — 96 DPI",
    description:
      "Turns every page into a smaller JPEG image. Best for scanned PDFs; lower quality.",
    textSelectable: false,
    rasterizes: true,
  },
];

export const RASTER_DPI: Record<RasterPreset, number> = {
  "raster-150": 150,
  "raster-96": 96,
};
export const RASTER_JPEG_QUALITY = 0.8;

export const RASTER_WARNING_MESSAGE =
  "Rasterizing turns every page into a JPEG image. Text is no longer selectable, and links, forms, annotations, bookmarks, and attachments are removed. Text-heavy PDFs usually get larger.";
export const COMPRESS_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

export class CompressPdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompressPdfError";
  }
}

export function isRasterPreset(preset: CompressPreset): preset is RasterPreset {
  return preset !== "lossless";
}

export function compressedFileName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}-compressed.pdf`;
}

export function getCompressMemoryWarning(
  preset: CompressPreset,
  pageCount: number,
): string | null {
  if (!isRasterPreset(preset) || pageCount < 1) return null;
  const sizes = Array.from({ length: pageCount }, () => ({
    width: 595.28,
    height: 841.89,
  }));
  return getMemoryWarning(sizes, RASTER_DPI[preset]);
}

async function validateOutput(
  bytes: Uint8Array,
  expectedPages: number,
): Promise<void> {
  try {
    const document = await loadPdfDocument(bytes);
    if (document.getPageCount() !== expectedPages) {
      throw new Error("Unexpected page count");
    }
  } catch {
    throw new CompressPdfError(COMPRESS_FAILED_MESSAGE);
  }
}

function buildCompressResult(
  blob: Blob,
  sourceFileName: string,
  pageCount: number,
  preset: CompressPreset,
  originalSize: number,
): CompressPdfResult {
  const size = blob.size;
  return {
    blob,
    fileName: compressedFileName(sourceFileName),
    pageCount,
    size,
    originalSize,
    reductionPercent: getSizeChangePercent(originalSize, size) ?? 0,
    smaller: size < originalSize,
    textSelectable: preset === "lossless",
    preset,
  };
}

export async function compressPdfLossless(
  file: File,
  onProgress?: (progress: ToolProgress) => void,
): Promise<CompressPdfResult> {
  const originalSize = file.size;
  let cleaned: Awaited<ReturnType<typeof removePdfMetadata>>;
  try {
    cleaned = await removePdfMetadata(file, onProgress);
  } catch (error) {
    if (error instanceof PdfLoadError) throw error;
    throw new CompressPdfError(COMPRESS_FAILED_MESSAGE);
  }
  const pageCount = cleaned.pageCount ?? 0;
  const bytes = new Uint8Array(await cleaned.blob.arrayBuffer());
  await validateOutput(bytes, pageCount);
  return buildCompressResult(
    cleaned.blob,
    file.name,
    pageCount,
    "lossless",
    originalSize,
  );
}

async function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, "image/jpeg", RASTER_JPEG_QUALITY);
    } catch {
      resolve(null);
    }
  });
  if (!blob) throw new CompressPdfError(COMPRESS_FAILED_MESSAGE);
  return new Uint8Array(await blob.arrayBuffer());
}

function rasterizeDocument(
  doc: PDFDocumentProxy,
  file: File,
  preset: RasterPreset,
  onProgress?: (progress: ToolProgress) => void,
): Promise<CompressPdfResult> {
  return (async () => {
    const pageCount = doc.numPages;
    if (pageCount < 1) throw new CompressPdfError(COMPRESS_FAILED_MESSAGE);
    const scale = RASTER_DPI[preset] / 72;
    const total = pageCount + 1;

    try {
      onProgress?.({ completed: 0, total, label: "Preparing pages…" });
      const output = await PDFDocument.create({ updateMetadata: false });

      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        onProgress?.({
          completed: pageNumber - 1,
          total,
          label: `Rasterizing page ${pageNumber} of ${pageCount}…`,
        });
        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const pageWidth = viewport.width;
        const pageHeight = viewport.height;
        page.cleanup();

        const canvas = document.createElement("canvas");
        let jpegBytes: Uint8Array;
        try {
          await renderPdfPage(doc, pageNumber, canvas, {
            scale,
            background: "#ffffff",
          });
          jpegBytes = await canvasToJpeg(canvas);
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }

        const image = await output.embedJpg(jpegBytes);
        const outputPage = output.addPage([pageWidth, pageHeight]);
        outputPage.drawImage(image, {
          x: 0,
          y: 0,
          width: pageWidth,
          height: pageHeight,
        });
        onProgress?.({
          completed: pageNumber,
          total,
          label: `Rasterized page ${pageNumber} of ${pageCount}`,
        });
      }

      onProgress?.({ completed: pageCount, total, label: "Saving PDF…" });
      const bytes = Uint8Array.from(await output.save());
      await validateOutput(bytes, pageCount);
      const blob = new Blob([bytes], { type: "application/pdf" });
      onProgress?.({ completed: total, total, label: "Done" });
      return buildCompressResult(
        blob,
        file.name,
        pageCount,
        preset,
        file.size,
      );
    } catch (error) {
      if (error instanceof CompressPdfError) throw error;
      if (error instanceof PdfRenderError) {
        throw new CompressPdfError(error.message);
      }
      throw new CompressPdfError(COMPRESS_FAILED_MESSAGE);
    }
  })();
}

export async function compressPdfRaster(
  file: File,
  preset: RasterPreset,
  onProgress?: (progress: ToolProgress) => void,
): Promise<CompressPdfResult> {
  onProgress?.({ completed: 0, total: 0, label: `Reading ${file.name}…` });
  const doc = await openPdfDocument(file);
  try {
    return await rasterizeDocument(doc, file, preset, onProgress);
  } finally {
    await closePdfDocument(doc);
  }
}

export async function compressPdf(
  file: File,
  preset: CompressPreset,
  onProgress?: (progress: ToolProgress) => void,
): Promise<CompressPdfResult> {
  return isRasterPreset(preset)
    ? compressPdfRaster(file, preset, onProgress)
    : compressPdfLossless(file, onProgress);
}
