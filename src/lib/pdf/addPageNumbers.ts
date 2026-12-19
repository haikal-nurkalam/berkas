import { StandardFontEmbedder, StandardFonts, degrees, rgb } from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";
import { loadPdfDocument } from "./loadPdf";
import { NO_PAGES_MESSAGE, normalizeRotation } from "./organizePdf";
import { PageRangeError } from "./pageRanges";

export type PageNumberPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type AddPageNumbersOptions = {
  position: PageNumberPosition;
  startNumber: number;
  size: number;
  color: string;
  pages: number[];
};

export const PAGE_NUMBER_POSITIONS: {
  value: PageNumberPosition;
  label: string;
}[] = [
  { value: "bottom-center", label: "Bottom center" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
  { value: "top-center", label: "Top center" },
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
];

export const PAGE_NUMBER_START_RANGE = { min: 0, max: 99999 };
export const PAGE_NUMBER_SIZE_RANGE = { min: 8, max: 48 };
export const PAGE_NUMBER_MARGIN = 24;

export const PAGE_NUMBER_START_MESSAGE =
  "Enter a whole starting number from 0 to 99999.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

export class PageNumberError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PageNumberError";
  }
}

let embedder: StandardFontEmbedder | null = null;

function getEmbedder(): StandardFontEmbedder {
  embedder ??= StandardFontEmbedder.for(
    StandardFonts.Helvetica as unknown as Parameters<
      typeof StandardFontEmbedder.for
    >[0],
  );
  return embedder;
}

export function validateStartNumber(value: number): string | null {
  if (
    !Number.isInteger(value) ||
    value < PAGE_NUMBER_START_RANGE.min ||
    value > PAGE_NUMBER_START_RANGE.max
  ) {
    return PAGE_NUMBER_START_MESSAGE;
  }
  return null;
}

export function measurePageNumberText(
  text: string,
  size: number,
): { width: number; height: number } | null {
  if (!text) return null;
  try {
    const font = getEmbedder();
    return {
      width: font.widthOfTextAtSize(text, size),
      height: font.heightOfFontAtSize(size, { descender: false }),
    };
  } catch {
    return null;
  }
}

function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) throw new PageNumberError("Choose a valid color.");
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

export type PageNumberPlacementInput = {
  pageWidth: number;
  pageHeight: number;
  pageRotation: number;
  textWidth: number;
  textHeight: number;
  position: PageNumberPosition;
  margin?: number;
};

export type PageNumberPlacement = {
  /** Baseline start in unrotated page coordinates, for page.drawText. */
  x: number;
  y: number;
  /** Counter-clockwise degrees in page space, for page.drawText. */
  rotation: number;
  /** Center of the number in displayed-page coordinates (y up). */
  visualCenterX: number;
  visualCenterY: number;
  visualWidth: number;
  visualHeight: number;
};

export function computePageNumberPlacement(
  input: PageNumberPlacementInput,
): PageNumberPlacement {
  const pageRotation = normalizePageRotation(input.pageRotation);
  const margin = input.margin ?? PAGE_NUMBER_MARGIN;
  const swapped = pageRotation === 90 || pageRotation === 270;
  const visualWidth = swapped ? input.pageHeight : input.pageWidth;
  const visualHeight = swapped ? input.pageWidth : input.pageHeight;

  const left = input.position.endsWith("left");
  const center = input.position.endsWith("center");
  const top = input.position.startsWith("top");
  const visualCenterX = left
    ? margin + input.textWidth / 2
    : center
      ? visualWidth / 2
      : visualWidth - margin - input.textWidth / 2;
  const visualCenterY = top
    ? visualHeight - margin - input.textHeight / 2
    : margin + input.textHeight / 2;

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

  const rotation = normalizeRotation(pageRotation);
  const radians = (rotation * Math.PI) / 180;
  const offsetX =
    (input.textWidth / 2) * Math.cos(radians) -
    (input.textHeight / 2) * Math.sin(radians);
  const offsetY =
    (input.textWidth / 2) * Math.sin(radians) +
    (input.textHeight / 2) * Math.cos(radians);

  return {
    x: pageCenterX - offsetX,
    y: pageCenterY - offsetY,
    rotation,
    visualCenterX,
    visualCenterY,
    visualWidth,
    visualHeight,
  };
}

function numberedFileName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}-numbered.pdf`;
}

export async function addPageNumbersFile(
  file: File,
  options: AddPageNumbersOptions,
  onProgress?: (progress: ToolProgress) => void,
): Promise<ToolResult> {
  const startError = validateStartNumber(options.startNumber);
  if (startError) throw new PageNumberError(startError);

  const pages = [...new Set(options.pages)]
    .filter((page) => Number.isInteger(page) && page >= 1)
    .sort((a, b) => a - b);
  if (pages.length === 0) throw new PageNumberError(NO_PAGES_MESSAGE);

  const color = parseHexColor(options.color);
  const size = clamp(
    options.size,
    PAGE_NUMBER_SIZE_RANGE.min,
    PAGE_NUMBER_SIZE_RANGE.max,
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
    onProgress?.({ completed, total, label: "Preparing page numbers…" });
    const font = await document.embedFont(StandardFonts.Helvetica);
    const pdfPages = document.getPages();
    completed += 1;

    for (let index = 0; index < pages.length; index += 1) {
      const pageNumber = pages[index];
      const page = pdfPages[pageNumber - 1];
      const text = String(options.startNumber + index);
      const sizeOnPage = page.getSize();
      const placement = computePageNumberPlacement({
        pageWidth: sizeOnPage.width,
        pageHeight: sizeOnPage.height,
        pageRotation: page.getRotation().angle,
        textWidth: font.widthOfTextAtSize(text, size),
        textHeight: font.heightAtSize(size, { descender: false }),
        position: options.position,
      });
      page.drawText(text, {
        x: placement.x,
        y: placement.y,
        size,
        font,
        color: rgb(color.r, color.g, color.b),
        rotate: degrees(placement.rotation),
      });
      completed += 1;
      onProgress?.({
        completed,
        total,
        label: `Adding page number to page ${pageNumber}…`,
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
      fileName: numberedFileName(file.name),
      pageCount,
      size: blob.size,
    };
  } catch (error) {
    if (error instanceof PageNumberError || error instanceof PageRangeError) {
      throw error;
    }
    throw new PageNumberError(CREATE_FAILED_MESSAGE);
  }
}
