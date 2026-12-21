import { EncryptedPDFError, PDFDocument } from "pdf-lib";

export type PdfErrorCode =
  | "invalid"
  | "encrypted"
  | "wrong-password"
  | "too-large"
  | "unknown";

export const PDF_ERROR_MESSAGES: Record<PdfErrorCode, string> = {
  invalid: "This file is not a valid PDF.",
  encrypted:
    "This PDF is password-protected. Remove the password or use another file.",
  "wrong-password": "That password did not work. Check it and try again.",
  "too-large": "This file is too large for this browser to process safely.",
  unknown:
    "Something went wrong while reading this PDF. Your original file was not changed.",
};

// shortcut: fixed 100 MB cap, revisit with real-device memory tests in QA-01.
export const MAX_PDF_FILE_BYTES = 100 * 1024 * 1024;

export class PdfLoadError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode) {
    super(PDF_ERROR_MESSAGES[code]);
    this.name = "PdfLoadError";
    this.code = code;
  }
}

export type LoadedPdf = {
  document: PDFDocument;
  pageCount: number;
};

export async function loadPdfDocument(
  source: File | ArrayBuffer | Uint8Array,
): Promise<PDFDocument> {
  if (source instanceof File && source.size > MAX_PDF_FILE_BYTES) {
    throw new PdfLoadError("too-large");
  }

  let bytes: ArrayBuffer | Uint8Array;
  if (source instanceof File) {
    try {
      bytes = await source.arrayBuffer();
    } catch {
      throw new PdfLoadError("unknown");
    }
  } else {
    bytes = source;
  }

  try {
    // updateMetadata: false keeps the original file's metadata untouched.
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    if (isEncryptedPdfError(error)) {
      throw new PdfLoadError("encrypted");
    }
    throw new PdfLoadError("invalid");
  }
}

// pdf-lib's EncryptedPDFError loses its prototype when transpiled to ES5,
// so instanceof alone misses it.
function isEncryptedPdfError(error: unknown): boolean {
  return (
    error instanceof EncryptedPDFError ||
    (error instanceof Error && /is encrypted/i.test(error.message))
  );
}

export async function loadPdf(
  source: File | ArrayBuffer | Uint8Array,
): Promise<LoadedPdf> {
  const document = await loadPdfDocument(source);
  return { document, pageCount: document.getPageCount() };
}

export async function validatePdfFile(
  file: File,
): Promise<{ pageCount: number }> {
  const { pageCount } = await loadPdf(file);
  return { pageCount };
}
