import { PDFDocument, degrees } from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";
import { loadPdfDocument } from "./loadPdf";
import { parsePageRanges } from "./pageRanges";

export type OrganizePage = {
  id: string;
  sourcePage: number;
  rotation: number;
};

export const NO_PAGES_MESSAGE = "Choose at least one page.";
export const DELETE_ALL_MESSAGE =
  "Keep at least one page. You cannot delete every page.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

export function normalizeRotation(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

export function initialPages(pageCount: number): OrganizePage[] {
  return Array.from({ length: pageCount }, (_, index) => ({
    id: crypto.randomUUID(),
    sourcePage: index + 1,
    rotation: 0,
  }));
}

export function rotatePage(
  pages: OrganizePage[],
  id: string,
  delta = 90,
): OrganizePage[] {
  return pages.map((page) =>
    page.id === id
      ? { ...page, rotation: normalizeRotation(page.rotation + delta) }
      : page,
  );
}

export function duplicatePage(
  pages: OrganizePage[],
  id: string,
): OrganizePage[] {
  const index = pages.findIndex((page) => page.id === id);
  if (index < 0) return pages;
  const copy: OrganizePage = { ...pages[index], id: crypto.randomUUID() };
  return [...pages.slice(0, index + 1), copy, ...pages.slice(index + 1)];
}

export function deletePage(
  pages: OrganizePage[],
  id: string,
): OrganizePage[] {
  if (pages.length <= 1) return pages;
  return pages.filter((page) => page.id !== id);
}

export function movePage(
  pages: OrganizePage[],
  fromIndex: number,
  toIndex: number,
): OrganizePage[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= pages.length ||
    toIndex >= pages.length
  ) {
    return pages;
  }
  const next = [...pages];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function pagesFromRanges(input: string, pageCount: number): number[] {
  const groups = parsePageRanges(input, pageCount);
  return [...new Set(groups.flatMap((group) => group.pages))].sort(
    (a, b) => a - b,
  );
}

export function formatPageRanges(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = 0;
  while (start < sorted.length) {
    let end = start;
    while (
      end + 1 < sorted.length &&
      sorted[end + 1] === sorted[end] + 1
    ) {
      end += 1;
    }
    parts.push(
      start === end ? `${sorted[start]}` : `${sorted[start]}-${sorted[end]}`,
    );
    start = end + 1;
  }
  return parts.join(", ");
}

export function extractPages(
  pageCount: number,
  selected: Set<number>,
): OrganizePage[] {
  return initialPages(pageCount).filter((page) =>
    selected.has(page.sourcePage),
  );
}

export function deletePages(
  pageCount: number,
  selected: Set<number>,
): OrganizePage[] {
  return initialPages(pageCount).filter(
    (page) => !selected.has(page.sourcePage),
  );
}

export function applyRotation(
  pages: OrganizePage[],
  selected: Set<number>,
  delta = 90,
): OrganizePage[] {
  return pages.map((page) =>
    selected.has(page.sourcePage)
      ? { ...page, rotation: normalizeRotation(page.rotation + delta) }
      : page,
  );
}

function organizedFileName(fileName: string, suffix: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}-${suffix}.pdf`;
}

export async function organizePdfFile(
  file: File,
  pages: OrganizePage[],
  onProgress?: (progress: ToolProgress) => void,
  outputSuffix = "organized",
): Promise<ToolResult> {
  if (pages.length === 0) throw new Error(NO_PAGES_MESSAGE);

  const total = pages.length + 2;
  let completed = 0;
  onProgress?.({ completed, total, label: `Reading ${file.name}…` });
  const source = await loadPdfDocument(file);
  const pageCount = source.getPageCount();
  if (pages.some((page) => page.sourcePage < 1 || page.sourcePage > pageCount)) {
    throw new Error(NO_PAGES_MESSAGE);
  }

  try {
    const output = await PDFDocument.create();
    const copied = await output.copyPages(
      source,
      pages.map((page) => page.sourcePage - 1),
    );
    completed += 1;
    onProgress?.({ completed, total, label: "Preparing pages…" });

    for (let index = 0; index < copied.length; index += 1) {
      const entry = pages[index];
      const page = copied[index];
      const baseRotation = page.getRotation().angle;
      page.setRotation(
        degrees(normalizeRotation(baseRotation + entry.rotation)),
      );
      output.addPage(page);
      completed += 1;
      onProgress?.({
        completed,
        total,
        label: `Building page ${index + 1} of ${pages.length}…`,
      });
    }

    onProgress?.({ completed, total, label: "Saving PDF…" });
    const bytes = await output.save();
    const blob = new Blob([Uint8Array.from(bytes)], {
      type: "application/pdf",
    });
    completed += 1;
    onProgress?.({ completed, total, label: "Done" });

    return {
      blob,
      fileName: organizedFileName(file.name, outputSuffix),
      pageCount: output.getPageCount(),
      size: blob.size,
    };
  } catch {
    throw new Error(CREATE_FAILED_MESSAGE);
  }
}
