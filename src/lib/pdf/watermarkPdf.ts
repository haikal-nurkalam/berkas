import {
  StandardFontEmbedder,
  StandardFonts,
  degrees,
  rgb,
} from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";
import { loadPdfDocument } from "./loadPdf";
import { NO_PAGES_MESSAGE, normalizeRotation } from "./organizePdf";
import { PageRangeError } from "./pageRanges";

export type WatermarkPosition =
  | "center"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

export type WatermarkOptions = {
  text: string;
  opacity: number;
  size: number;
  color: string;
  angle: number;
  position: WatermarkPosition;
  pages: number[];
};

export const WATERMARK_POSITIONS: {
  value: WatermarkPosition;
  label: string;
}[] = [
  { value: "center", label: "Center" },
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
];

export const WATERMARK_SIZE_RANGE = { min: 8, max: 200 };
export const WATERMARK_OPACITY_RANGE = { min: 0.05, max: 1 };
export const WATERMARK_ANGLE_RANGE = { min: -180, max: 180 };
export const WATERMARK_MARGIN = 36;

export const WATERMARK_EMPTY_MESSAGE = "Enter watermark text.";
export const WATERMARK_UNSUPPORTED_MESSAGE =
  "This text contains characters the built-in font cannot show. Use Latin letters, numbers, and common punctuation.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

export class WatermarkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WatermarkError";
  }
}

let embedder: StandardFontEmbedder | null = null;

function getEmbedder(): StandardFontEmbedder {
  embedder ??= StandardFontEmbedder.for(
    StandardFonts.HelveticaBold as unknown as Parameters<
      typeof StandardFontEmbedder.for
    >[0],
  );
  return embedder;
}

export function normalizeWatermarkText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function validateWatermarkText(text: string): string | null {
  const normalized = normalizeWatermarkText(text);
  if (!normalized) return WATERMARK_EMPTY_MESSAGE;
  try {
    getEmbedder().encodeText(normalized);
    return null;
  } catch {
    return WATERMARK_UNSUPPORTED_MESSAGE;
  }
}

export function measureWatermarkText(
  text: string,
  size: number,
): { width: number; height: number } | null {
  const normalized = normalizeWatermarkText(text);
  if (!normalized) return null;
  try {
    const font = getEmbedder();
    return {
      width: font.widthOfTextAtSize(normalized, size),
      height: font.heightOfFontAtSize(size, { descender: false }),
    };
  } catch {
    return null;
  }
}

function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) throw new WatermarkError("Choose a valid color.");
  const value = parseInt(match[1], 16);
  return {
    r: ((value >> 16) & 255) / 255,
    g: ((value >> 8) & 255) / 255,
    b: (value & 255) / 255,
  };
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizePageRotation(angle: number): 0 | 90 | 180 | 270 {
  const rounded = Math.round(angle / 90) * 90;
  return (((rounded % 360) + 360) % 360) as 0 | 90 | 180 | 270;
}

export type WatermarkPlacementInput = {
  pageWidth: number;
  pageHeight: number;
  pageRotation: number;
  textWidth: number;
  textHeight: number;
  angle: number;
  position: WatermarkPosition;
  margin?: number;
};

export type WatermarkPlacement = {
  /** Baseline start in unrotated page coordinates, for page.drawText. */
  x: number;
  y: number;
  /** Counter-clockwise degrees in page space, for page.drawText. */
  rotation: number;
  /** Center of the watermark in displayed-page coordinates (y up). */
  visualCenterX: number;
  visualCenterY: number;
  visualWidth: number;
  visualHeight: number;
  /** Counter-clockwise degrees as displayed. */
  visualAngle: number;
};

export function computeWatermarkPlacement(
  input: WatermarkPlacementInput,
): WatermarkPlacement {
  const pageRotation = normalizePageRotation(input.pageRotation);
  const margin = input.margin ?? WATERMARK_MARGIN;
  const angle = normalizeRotation(input.angle);
  const radians = (angle * Math.PI) / 180;
  const boxWidth =
    Math.abs(input.textWidth * Math.cos(radians)) +
    Math.abs(input.textHeight * Math.sin(radians));
  const boxHeight =
    Math.abs(input.textWidth * Math.sin(radians)) +
    Math.abs(input.textHeight * Math.cos(radians));

  const swapped = pageRotation === 90 || pageRotation === 270;
  const visualWidth = swapped ? input.pageHeight : input.pageWidth;
  const visualHeight = swapped ? input.pageWidth : input.pageHeight;

  let visualCenterX = visualWidth / 2;
  let visualCenterY = visualHeight / 2;
  if (input.position !== "center") {
    const left = input.position.endsWith("left");
    const top = input.position.startsWith("top");
    visualCenterX = left
      ? margin + boxWidth / 2
      : visualWidth - margin - boxWidth / 2;
    visualCenterY = top
      ? visualHeight - margin - boxHeight / 2
      : margin + boxHeight / 2;
  }

  // Map the displayed-page center back into unrotated page coordinates.
  let pageCenterX = visualCenterX;
  let pageCenterY = visualCenterY;
  if (pageRotation === 90) {
    pageCenterX = input.pageWidth - visualCenterY;
    pageCenterY = visualCenterX;
  } else if (pageRotation === 180) {
    pageCenterX = input.pageWidth - visualCenterX;
    pageCenterY = input.pageHeight - visualCenterY;
  } else if (pageRotation === 270) {
    pageCenterX = visualCenterY;
    pageCenterY = input.pageHeight - visualCenterX;
  }

  const pageAngle = normalizeRotation(angle + pageRotation);
  const pageRadians = (pageAngle * Math.PI) / 180;
  const offsetX =
    (input.textWidth / 2) * Math.cos(pageRadians) -
    (input.textHeight / 2) * Math.sin(pageRadians);
  const offsetY =
    (input.textWidth / 2) * Math.sin(pageRadians) +
    (input.textHeight / 2) * Math.cos(pageRadians);

  return {
    x: pageCenterX - offsetX,
    y: pageCenterY - offsetY,
    rotation: pageAngle,
    visualCenterX,
    visualCenterY,
    visualWidth,
    visualHeight,
    visualAngle: angle,
  };
}

function watermarkedFileName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}-watermarked.pdf`;
}

export async function watermarkPdfFile(
  file: File,
  options: WatermarkOptions,
  onProgress?: (progress: ToolProgress) => void,
): Promise<ToolResult> {
  const text = normalizeWatermarkText(options.text);
  const textError = validateWatermarkText(text);
  if (textError) throw new WatermarkError(textError);

  const pages = [...new Set(options.pages)]
    .filter((page) => Number.isInteger(page) && page >= 1)
    .sort((a, b) => a - b);
  if (pages.length === 0) throw new WatermarkError(NO_PAGES_MESSAGE);

  const color = parseHexColor(options.color);
  const size = clamp(
    options.size,
    WATERMARK_SIZE_RANGE.min,
    WATERMARK_SIZE_RANGE.max,
  );
  const opacity = clamp(
    options.opacity,
    WATERMARK_OPACITY_RANGE.min,
    WATERMARK_OPACITY_RANGE.max,
  );
  const angle = clamp(
    options.angle,
    WATERMARK_ANGLE_RANGE.min,
    WATERMARK_ANGLE_RANGE.max,
  );

  const total = pages.length + 3;
  let completed = 0;
  onProgress?.({ completed, total, label: `Reading ${file.name}…` });
  const document = await loadPdfDocument(file);
  const pageCount = document.getPageCount();
  if (pages.some((page) => page > pageCount)) {
    throw new PageRangeError("outOfBounds");
  }
  completed += 1;

  try {
    onProgress?.({ completed, total, label: "Preparing watermark…" });
    const font = await document.embedFont(StandardFonts.HelveticaBold);
    const textWidth = font.widthOfTextAtSize(text, size);
    const textHeight = font.heightAtSize(size, { descender: false });
    const pdfPages = document.getPages();
    completed += 1;

    for (let index = 0; index < pages.length; index += 1) {
      const pageNumber = pages[index];
      const page = pdfPages[pageNumber - 1];
      const sizeOnPage = page.getSize();
      const placement = computeWatermarkPlacement({
        pageWidth: sizeOnPage.width,
        pageHeight: sizeOnPage.height,
        pageRotation: page.getRotation().angle,
        textWidth,
        textHeight,
        angle,
        position: options.position,
      });
      page.drawText(text, {
        x: placement.x,
        y: placement.y,
        size,
        font,
        color: rgb(color.r, color.g, color.b),
        opacity,
        rotate: degrees(placement.rotation),
      });
      completed += 1;
      onProgress?.({
        completed,
        total,
        label: `Adding watermark to page ${pageNumber}…`,
      });
    }

    onProgress?.({ completed, total, label: "Saving PDF…" });
    const bytes = await document.save();
    const blob = new Blob([Uint8Array.from(bytes)], {
      type: "application/pdf",
    });
    completed += 1;
    onProgress?.({ completed, total, label: "Done" });

    return {
      blob,
      fileName: watermarkedFileName(file.name),
      pageCount,
      size: blob.size,
    };
  } catch (error) {
    if (error instanceof WatermarkError || error instanceof PageRangeError) {
      throw error;
    }
    throw new WatermarkError(CREATE_FAILED_MESSAGE);
  }
}
