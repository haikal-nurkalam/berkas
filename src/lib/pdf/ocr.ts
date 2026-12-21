import type { PDFDocumentProxy } from "pdfjs-dist";
import { renderPdfPage } from "./pdfjs";

export type OcrTextItem = {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type TesseractWorker = Awaited<
  ReturnType<typeof import("tesseract.js").createWorker>
>;
type OcrProgressListener = (progress: number, status: string) => void;

export const OCR_RENDER_SCALE = 2;
const OCR_ROOT_PATH = "/ocr";
const OCR_LANGUAGES = "eng+ind";

let workerPromise: Promise<TesseractWorker> | null = null;
let progressListener: OcrProgressListener | null = null;

function ocrRoot(): string {
  return `${window.location.origin}${OCR_ROOT_PATH}`;
}

async function createLocalWorker(): Promise<TesseractWorker> {
  const { createWorker, OEM } = await import("tesseract.js");
  const root = ocrRoot();
  return createWorker(OCR_LANGUAGES, OEM.LSTM_ONLY, {
    workerPath: `${root}/worker.min.js`,
    corePath: root,
    langPath: root,
    // Keep the privacy audit true: no traineddata or result is persisted.
    cacheMethod: "none",
    gzip: true,
    logger: (message) => {
      progressListener?.(message.progress, message.status);
    },
  });
}

async function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = createLocalWorker().catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  const pending = workerPromise;
  workerPromise = null;
  progressListener = null;
  if (!pending) return;
  try {
    const worker = await pending;
    await worker.terminate();
  } catch {
    // Worker failed to start or is already gone; nothing left to release.
  }
}

export type OcrWordLike = {
  text?: string;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
};

export function mapOcrWordsToItems(
  words: readonly OcrWordLike[],
  canvasHeight: number,
  scale = OCR_RENDER_SCALE,
): OcrTextItem[] {
  const pageHeight = canvasHeight / scale;
  const items: OcrTextItem[] = [];

  for (const word of words) {
    const text = word.text?.trim();
    const bbox = word.bbox;
    if (!text || !bbox) continue;
    const width = (bbox.x1 - bbox.x0) / scale;
    const height = (bbox.y1 - bbox.y0) / scale;
    if (width <= 0 || height <= 0) continue;
    items.push({
      str: text,
      x: bbox.x0 / scale,
      y: pageHeight - bbox.y1 / scale,
      width,
      height,
    });
  }

  return items;
}

export async function recognizePage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  onProgress?: OcrProgressListener,
): Promise<OcrTextItem[]> {
  progressListener = onProgress ?? null;
  const canvas = document.createElement("canvas");
  try {
    const worker = await getWorker();
    await renderPdfPage(doc, pageNumber, canvas, {
      scale: OCR_RENDER_SCALE,
      background: "#ffffff",
    });
    const result = await worker.recognize(
      canvas,
      {},
      { blocks: true, text: false },
    );

    const words: OcrWordLike[] = [];
    for (const block of result.data.blocks ?? []) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          for (const word of line.words ?? []) {
            words.push({ text: word.text, bbox: word.bbox });
          }
        }
      }
    }
    return mapOcrWordsToItems(words, canvas.height);
  } finally {
    progressListener = null;
    canvas.width = 0;
    canvas.height = 0;
  }
}
