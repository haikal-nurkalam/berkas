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

export type RasterPreset = "raster-high" | "raster-balanced" | "raster-low";
export type CompressPreset = "lossless" | RasterPreset;

export type CompressPdfResult = ToolResult & {
  originalSize: number;
  reductionPercent: number;
  smaller: boolean;
  textSelectable: boolean;
  preset: CompressPreset;
};

export type CompressPresetSpec = {
  value: RasterPreset;
  label: string;
  description: string;
  dpi: number;
  quality: number;
};

/**
 * Compression levels, ordered from smallest output to best quality.
 * Measured on the fixtures in COMPRESS_PDF.md (JPEG q in 0–1).
 */
export const COMPRESS_PRESETS: CompressPresetSpec[] = [
  {
    value: "raster-high",
    label: "High compression",
    description:
      "Smallest file: 96 DPI, JPEG 70%. Best for scanned pages you only need to read on screen.",
    dpi: 96,
    quality: 0.7,
  },
  {
    value: "raster-balanced",
    label: "Balanced",
    description:
      "Recommended: 150 DPI, JPEG 80%. Readable on screen and still usable when printed.",
    dpi: 150,
    quality: 0.8,
  },
  {
    value: "raster-low",
    label: "Low compression",
    description:
      "Best quality: 150 DPI, JPEG 90%. Keeps more detail, so it saves less.",
    dpi: 150,
    quality: 0.9,
  },
];

export const DEFAULT_COMPRESSION_LEVEL: RasterPreset = "raster-balanced";

export const LOSSLESS_LABEL = "Keep text, links, and forms (lossless)";
export const LOSSLESS_DESCRIPTION =
  "Removes document metadata only. Images and fonts are not recompressed, so the file usually shrinks by a few KB — or not at all.";

export type CompressPresetOption = {
  value: CompressPreset;
  label: string;
  description: string;
};

/** Radio options in display order: the safe lossless path first, then levels. */
export const PRESET_OPTIONS: CompressPresetOption[] = [
  {
    value: "lossless",
    label: LOSSLESS_LABEL,
    description: LOSSLESS_DESCRIPTION,
  },
  ...COMPRESS_PRESETS.map((preset) => ({
    value: preset.value,
    label: preset.label,
    description: preset.description,
  })),
];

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

export function getPresetSpec(preset: RasterPreset): CompressPresetSpec {
  const spec = COMPRESS_PRESETS.find((item) => item.value === preset);
  if (!spec) throw new CompressPdfError(COMPRESS_FAILED_MESSAGE);
  return spec;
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
  return getMemoryWarning(sizes, getPresetSpec(preset).dpi);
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

async function canvasToJpeg(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, "image/jpeg", quality);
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
    const spec = getPresetSpec(preset);
    const scale = spec.dpi / 72;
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
          jpegBytes = await canvasToJpeg(canvas, spec.quality);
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
