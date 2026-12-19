import { PDFDocument, type PDFImage } from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";

export type PageSize = "original" | "a4" | "letter";
export type Orientation = "auto" | "portrait" | "landscape";

export type ImagesToPdfOptions = {
  pageSize: PageSize;
  orientation: Orientation;
  marginMm: number;
};

export type PageLayout = {
  pageWidth: number;
  pageHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export const IMAGE_DECODE_FAILED_MESSAGE =
  "Your browser could not decode this image format.";
export const NO_IMAGES_MESSAGE = "Choose at least one image to convert.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

export const MAX_MARGIN_MM = 50;
const MM_TO_PT = 72 / 25.4;
const FIXED_PAGE_SIZES: Record<"a4" | "letter", [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

export class ImageDecodeError extends Error {
  constructor() {
    super(IMAGE_DECODE_FAILED_MESSAGE);
    this.name = "ImageDecodeError";
  }
}

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").trim() || "images";
}

export function computePageLayout(
  imageWidth: number,
  imageHeight: number,
  options: ImagesToPdfOptions,
): PageLayout {
  const margin =
    Math.min(Math.max(options.marginMm, 0), MAX_MARGIN_MM) * MM_TO_PT;

  if (options.pageSize === "original") {
    return {
      pageWidth: imageWidth + margin * 2,
      pageHeight: imageHeight + margin * 2,
      x: margin,
      y: margin,
      width: imageWidth,
      height: imageHeight,
    };
  }

  const [shortSide, longSide] = FIXED_PAGE_SIZES[options.pageSize];
  const orientation =
    options.orientation === "auto"
      ? imageWidth > imageHeight
        ? "landscape"
        : "portrait"
      : options.orientation;
  const pageWidth = orientation === "landscape" ? longSide : shortSide;
  const pageHeight = orientation === "landscape" ? shortSide : longSide;

  const contentWidth = pageWidth - margin * 2;
  const contentHeight = pageHeight - margin * 2;
  const scale = Math.min(
    contentWidth / imageWidth,
    contentHeight / imageHeight,
  );
  const width = imageWidth * scale;
  const height = imageHeight * scale;

  return {
    pageWidth,
    pageHeight,
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  };
}

async function convertToPngBytes(file: File): Promise<Uint8Array> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageDecodeError();
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new ImageDecodeError();
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!blob) throw new ImageDecodeError();
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

async function embedImage(
  pdf: PDFDocument,
  file: File,
): Promise<PDFImage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  const isJpeg = type === "image/jpeg" || /\.jpe?g$/.test(name);
  const isPng = type === "image/png" || /\.png$/.test(name);

  if (isJpeg) {
    try {
      return await pdf.embedJpg(bytes);
    } catch {
      // Fall through to canvas re-encode (e.g. uncommon JPEG variants).
    }
  } else if (isPng) {
    try {
      return await pdf.embedPng(bytes);
    } catch {
      // Fall through to canvas re-encode (e.g. interlaced or 16-bit PNG).
    }
  }

  const pngBytes = await convertToPngBytes(file);
  try {
    return await pdf.embedPng(pngBytes);
  } catch {
    throw new ImageDecodeError();
  }
}

export async function validateImageFile(file: File): Promise<void> {
  try {
    const bitmap = await createImageBitmap(file);
    bitmap.close();
  } catch {
    throw new ImageDecodeError();
  }
}

export async function imagesToPdf(
  files: File[],
  options: ImagesToPdfOptions,
  onProgress?: (progress: ToolProgress) => void,
): Promise<ToolResult> {
  if (files.length === 0) throw new Error(NO_IMAGES_MESSAGE);

  const total = files.length + 1;
  let completed = 0;
  const pdf = await PDFDocument.create();

  try {
    for (const file of files) {
      onProgress?.({ completed, total, label: `Adding ${file.name}…` });
      const image = await embedImage(pdf, file);
      const layout = computePageLayout(image.width, image.height, options);
      const page = pdf.addPage([layout.pageWidth, layout.pageHeight]);
      page.drawImage(image, {
        x: layout.x,
        y: layout.y,
        width: layout.width,
        height: layout.height,
      });
      completed += 1;
    }

    onProgress?.({ completed, total, label: "Saving PDF…" });
    const bytes = await pdf.save();
    const blob = new Blob([Uint8Array.from(bytes)], {
      type: "application/pdf",
    });
    completed += 1;
    onProgress?.({ completed, total, label: "Done" });

    return {
      blob,
      fileName: `${baseName(files[0].name)}.pdf`,
      pageCount: files.length,
      size: blob.size,
    };
  } catch (error) {
    if (error instanceof ImageDecodeError) throw error;
    throw new Error(CREATE_FAILED_MESSAGE);
  }
}
