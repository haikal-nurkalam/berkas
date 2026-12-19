import {
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
} from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";
import { loadPdfDocument } from "./loadPdf";

export type MetadataField = {
  key: string;
  label: string;
  value: string;
};

export type PdfMetadataReport = {
  fields: MetadataField[];
  hasXmp: boolean;
};

export type RemoveMetadataResult = ToolResult & {
  removed: MetadataField[];
  removedXmp: boolean;
};

const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

// Info dictionary keys we report and remove, in display order.
const INFO_FIELDS: { key: string; label: string; date?: boolean }[] = [
  { key: "Title", label: "Title" },
  { key: "Author", label: "Author" },
  { key: "Subject", label: "Subject" },
  { key: "Keywords", label: "Keywords" },
  { key: "Creator", label: "Creator (software)" },
  { key: "Producer", label: "Producer (software)" },
  { key: "CreationDate", label: "Creation date", date: true },
  { key: "ModDate", label: "Modification date", date: true },
];

function readText(value: unknown): string | undefined {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    try {
      return value.decodeText().trim() || undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function readDate(value: unknown): string | undefined {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    try {
      const date = value.decodeDate();
      if (Number.isNaN(date.getTime())) return undefined;
      return date.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function getInfoDict(document: PDFDocument): PDFDict | undefined {
  const info = document.context.lookup(document.context.trailerInfo.Info);
  return info instanceof PDFDict ? info : undefined;
}

export function readPdfMetadata(document: PDFDocument): PdfMetadataReport {
  const info = getInfoDict(document);
  const fields: MetadataField[] = [];

  if (info) {
    for (const field of INFO_FIELDS) {
      const raw = info.lookup(PDFName.of(field.key));
      const value = field.date ? readDate(raw) : readText(raw);
      if (value) {
        fields.push({ key: field.key, label: field.label, value });
      }
    }
  }

  return {
    fields,
    hasXmp: document.catalog.get(PDFName.of("Metadata")) !== undefined,
  };
}

export async function inspectPdfMetadata(
  file: File,
): Promise<PdfMetadataReport> {
  const document = await loadPdfDocument(file);
  return readPdfMetadata(document);
}

function cleanFileName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "").trim() || "document";
  return `${base}-clean.pdf`;
}

export async function removePdfMetadata(
  file: File,
  onProgress?: (progress: ToolProgress) => void,
): Promise<RemoveMetadataResult> {
  const total = 5;
  let completed = 0;
  onProgress?.({ completed, total, label: `Reading ${file.name}…` });
  const document = await loadPdfDocument(file);
  const pageCount = document.getPageCount();
  const report = readPdfMetadata(document);
  completed += 1;
  onProgress?.({ completed, total, label: "Inspecting document details…" });

  try {
    // Delete every key in the Info dictionary, not only the ones we display,
    // so custom producer fields do not survive the clean.
    const info = getInfoDict(document);
    if (info) {
      for (const key of info.keys()) info.delete(key);
    }
    const infoRef = document.context.trailerInfo.Info;
    if (infoRef instanceof PDFRef) document.context.delete(infoRef);
    delete document.context.trailerInfo.Info;
    completed += 1;
    onProgress?.({ completed, total, label: "Clearing document info…" });

    // XMP metadata is stored as a stream referenced from the catalog.
    const xmpRef = document.catalog.get(PDFName.of("Metadata"));
    if (xmpRef instanceof PDFRef) document.context.delete(xmpRef);
    document.catalog.delete(PDFName.of("Metadata"));
    completed += 1;
    onProgress?.({ completed, total, label: "Removing XMP metadata…" });

    onProgress?.({ completed, total, label: "Saving PDF…" });
    // pdf-lib only writes default Info entries on load, not on save, so the
    // output stays free of Producer/CreationDate/ModDate values.
    const bytes = await document.save();
    const blob = new Blob([Uint8Array.from(bytes)], {
      type: "application/pdf",
    });
    completed += 1;
    onProgress?.({ completed, total, label: "Done" });

    return {
      blob,
      fileName: cleanFileName(file.name),
      pageCount,
      size: blob.size,
      removed: report.fields,
      removedXmp: report.hasXmp,
    };
  } catch {
    throw new Error(CREATE_FAILED_MESSAGE);
  }
}
