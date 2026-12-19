import { PDFDocument } from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";
import { loadPdfDocument } from "./loadPdf";

export const MERGE_ERROR_MESSAGES = {
  notEnoughFiles: "Select at least two PDF files to merge.",
  createFailed:
    "Something went wrong while creating the PDF. Your original file was not changed.",
};

function mergedFileName(firstFileName: string): string {
  const base = firstFileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}-merged.pdf`;
}

export async function mergePdfFiles(
  files: File[],
  onProgress?: (progress: ToolProgress) => void,
): Promise<ToolResult> {
  if (files.length < 2) {
    throw new Error(MERGE_ERROR_MESSAGES.notEnoughFiles);
  }

  const total = files.length + 1;
  let completed = 0;
  const merged = await PDFDocument.create();

  for (const file of files) {
    onProgress?.({
      completed,
      total,
      label: `Reading ${file.name}…`,
    });
    const source = await loadPdfDocument(file);
    const pages = await merged.copyPages(source, source.getPageIndices());
    for (const page of pages) merged.addPage(page);
    completed += 1;
  }

  onProgress?.({ completed, total, label: "Saving merged PDF…" });

  try {
    const bytes = await merged.save();
    const blob = new Blob([Uint8Array.from(bytes)], {
      type: "application/pdf",
    });
    completed += 1;
    onProgress?.({ completed, total, label: "Done" });

    return {
      blob,
      fileName: mergedFileName(files[0].name),
      pageCount: merged.getPageCount(),
      size: blob.size,
    };
  } catch {
    throw new Error(MERGE_ERROR_MESSAGES.createFailed);
  }
}
