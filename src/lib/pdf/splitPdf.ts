import { PDFDocument } from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";
import { loadPdfDocument } from "./loadPdf";
import {
  everyPageGroups,
  parsePageRanges,
  type PageGroup,
} from "./pageRanges";

export type SplitMode = "ranges" | "every-page";

export type SplitOptions = {
  mode: SplitMode;
  ranges?: string;
};

const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

function baseName(fileName: string): string {
  return fileName.replace(/\.pdf$/i, "").trim() || "document";
}

function uniqueFileName(base: string, label: string, used: Set<string>): string {
  let name = `${base}-${label}.pdf`;
  let counter = 2;
  while (used.has(name)) {
    name = `${base}-${label}-${counter}.pdf`;
    counter += 1;
  }
  used.add(name);
  return name;
}

export async function splitPdfFile(
  file: File,
  options: SplitOptions,
  onProgress?: (progress: ToolProgress) => void,
): Promise<ToolResult[]> {
  onProgress?.({ completed: 0, total: 0, label: `Reading ${file.name}…` });
  const source = await loadPdfDocument(file);
  const pageCount = source.getPageCount();

  const groups: PageGroup[] =
    options.mode === "every-page"
      ? everyPageGroups(pageCount)
      : parsePageRanges(options.ranges ?? "", pageCount);

  const total = groups.length + 1;
  const base = baseName(file.name);
  const usedNames = new Set<string>();
  const results: ToolResult[] = [];
  let completed = 1;

  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    onProgress?.({
      completed,
      total,
      label: `Creating part ${index + 1} of ${groups.length}…`,
    });

    try {
      const part = await PDFDocument.create();
      const copied = await part.copyPages(
        source,
        group.pages.map((page) => page - 1),
      );
      for (const page of copied) part.addPage(page);
      const bytes = await part.save();
      const blob = new Blob([Uint8Array.from(bytes)], {
        type: "application/pdf",
      });
      results.push({
        blob,
        fileName: uniqueFileName(base, group.label, usedNames),
        pageCount: group.pages.length,
        size: blob.size,
      });
    } catch {
      throw new Error(CREATE_FAILED_MESSAGE);
    }

    completed += 1;
  }

  onProgress?.({ completed, total, label: "Done" });
  return results;
}
