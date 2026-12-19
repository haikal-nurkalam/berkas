import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import { PdfLoadError, validatePdfFile } from "../../lib/pdf/loadPdf";
import { NO_PAGES_MESSAGE, pagesFromRanges } from "../../lib/pdf/organizePdf";
import { PageRangeError } from "../../lib/pdf/pageRanges";
import { closePdfDocument, openPdfDocument, renderPdfPage } from "../../lib/pdf/pdfjs";
import { fitPreviewScale } from "../../lib/pdf/pdfToImages";
import {
  WATERMARK_OPACITY_RANGE,
  WATERMARK_POSITIONS,
  WATERMARK_SIZE_RANGE,
  computeWatermarkPlacement,
  measureWatermarkText,
  normalizeWatermarkText,
  validateWatermarkText,
  watermarkPdfFile,
  type WatermarkPosition,
} from "../../lib/pdf/watermarkPdf";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "watermark-pdf")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";
const PREVIEW_FAILED_MESSAGE =
  "Something went wrong while rendering the preview. Your original file was not changed.";

const DEFAULT_TEXT = "CONFIDENTIAL";
const DEFAULT_OPACITY_PERCENT = 25;
const DEFAULT_SIZE = 48;
const DEFAULT_COLOR = "#64748b";
const DEFAULT_ANGLE = 45;
const DEFAULT_POSITION: WatermarkPosition = "center";

type PageMode = "all" | "range";

type PreviewInfo = {
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
  pageRotation: number;
};

export default function WatermarkPdfPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [previewInfo, setPreviewInfo] = useState<PreviewInfo | null>(null);
  const [previewPage, setPreviewPage] = useState<number | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [watermarkText, setWatermarkText] = useState(DEFAULT_TEXT);
  const [opacityPercent, setOpacityPercent] = useState(
    DEFAULT_OPACITY_PERCENT,
  );
  const [fontSize, setFontSize] = useState(DEFAULT_SIZE);
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [angle, setAngle] = useState(DEFAULT_ANGLE);
  const [position, setPosition] =
    useState<WatermarkPosition>(DEFAULT_POSITION);
  const [pageMode, setPageMode] = useState<PageMode>("all");
  const [ranges, setRanges] = useState("");

  const [result, setResult] = useState<ToolResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const docRef = useRef<PDFDocumentProxy | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const validationRun = useRef(0);
  const previewRun = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && pageCount !== null;

  const selection = useMemo(() => {
    if (pageCount === null) return { pages: [] as number[], error: null };
    if (pageMode === "all") {
      return {
        pages: Array.from({ length: pageCount }, (_, index) => index + 1),
        error: null,
      };
    }
    if (ranges.trim() === "") {
      return { pages: [] as number[], error: null };
    }
    try {
      return { pages: pagesFromRanges(ranges, pageCount), error: null };
    } catch (err) {
      return {
        pages: [] as number[],
        error:
          err instanceof PageRangeError
            ? err.message
            : "Use page numbers like 1-3, 5, 8-10.",
      };
    }
  }, [pageCount, pageMode, ranges]);

  const selectedPages = selection.pages;
  const rangeError = selection.error;
  const textError = validateWatermarkText(watermarkText);
  const previewTarget = pageMode === "all" ? 1 : (selectedPages[0] ?? 1);

  const destroyDoc = () => {
    previewRun.current += 1;
    const doc = docRef.current;
    docRef.current = null;
    setPdfDoc(null);
    setPreviewInfo(null);
    setPreviewPage(null);
    setPreviewBusy(false);
    setPreviewError(null);
    baseCanvasRef.current = null;
    if (doc) void closePdfDocument(doc);
  };

  useEffect(() => {
    return () => {
      validationRun.current += 1;
      previewRun.current += 1;
      const doc = docRef.current;
      docRef.current = null;
      if (doc) void closePdfDocument(doc);
    };
  }, []);

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    const run = validationRun.current + 1;
    validationRun.current = run;
    destroyDoc();

    const nextItem: QueueFile = {
      ...createQueueFile(file),
      status: "validating",
    };
    setItem(nextItem);
    setPageCount(null);
    setResult(null);
    setError(null);

    try {
      const { pageCount: count } = await validatePdfFile(file);
      if (validationRun.current !== run) return;
      if (count < 1) {
        setItem((prev) =>
          prev && prev.id === nextItem.id
            ? { ...prev, status: "invalid", message: "This PDF has no pages." }
            : prev,
        );
        return;
      }

      const doc = await openPdfDocument(file);
      if (validationRun.current !== run) {
        void closePdfDocument(doc);
        return;
      }
      docRef.current = doc;
      setPdfDoc(doc);
      setPageCount(count);
      setItem((prev) =>
        prev && prev.id === nextItem.id
          ? { ...prev, status: "valid", message: undefined }
          : prev,
      );
    } catch (err) {
      if (validationRun.current !== run) return;
      const message =
        err instanceof PdfLoadError ? err.message : READ_FAILED_MESSAGE;
      setItem((prev) =>
        prev && prev.id === nextItem.id
          ? { ...prev, status: "invalid", message }
          : prev,
      );
      setPageCount(null);
    }
  };

  const handleRemove = () => {
    validationRun.current += 1;
    destroyDoc();
    setItem(null);
    setPageCount(null);
    setError(null);
  };

  // Render the base page once per preview target; the overlay redraws on
  // setting changes without re-rendering the PDF.
  useEffect(() => {
    const doc = pdfDoc;
    if (!doc || !pageCount || result) return;
    const run = previewRun.current + 1;
    previewRun.current = run;
    setPreviewBusy(true);
    setPreviewError(null);

    void (async () => {
      try {
        const page = await doc.getPage(previewTarget);
        const rotated = page.getViewport({ scale: 1 });
        const unrotated = page.getViewport({ scale: 1, rotation: 0 });
        const rotation = page.rotate;
        page.cleanup();
        if (previewRun.current !== run) return;

        const scale = fitPreviewScale({
          width: rotated.width,
          height: rotated.height,
        });
        const base =
          baseCanvasRef.current ??
          (baseCanvasRef.current = document.createElement("canvas"));
        await renderPdfPage(doc, previewTarget, base, { scale });
        if (previewRun.current !== run) return;

        setPreviewInfo({
          pageNumber: previewTarget,
          pageWidth: unrotated.width,
          pageHeight: unrotated.height,
          pageRotation: rotation,
        });
        setPreviewPage(previewTarget);
      } catch (err) {
        if (previewRun.current !== run) return;
        setPreviewError(
          err instanceof Error ? err.message : PREVIEW_FAILED_MESSAGE,
        );
      } finally {
        if (previewRun.current === run) setPreviewBusy(false);
      }
    })();
  }, [pdfDoc, pageCount, previewTarget, result]);

  // Draw the watermark overlay on top of the cached base page.
  useEffect(() => {
    const base = baseCanvasRef.current;
    const canvas = previewCanvasRef.current;
    const info = previewInfo;
    if (!base || !canvas || !info || previewPage !== info.pageNumber) return;

    canvas.width = base.width;
    canvas.height = base.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(base, 0, 0);

    const text = normalizeWatermarkText(watermarkText);
    const measured = measureWatermarkText(text, fontSize);
    if (!text || !measured) return;

    const placement = computeWatermarkPlacement({
      pageWidth: info.pageWidth,
      pageHeight: info.pageHeight,
      pageRotation: info.pageRotation,
      textWidth: measured.width,
      textHeight: measured.height,
      angle,
      position,
    });
    const scale = canvas.width / placement.visualWidth;
    ctx.save();
    ctx.globalAlpha = opacityPercent / 100;
    ctx.fillStyle = color;
    ctx.font = `700 ${fontSize * scale}px Helvetica, Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.translate(
      placement.visualCenterX * scale,
      (placement.visualHeight - placement.visualCenterY) * scale,
    );
    ctx.rotate((-placement.visualAngle * Math.PI) / 180);
    ctx.fillText(text, 0, (measured.height * scale) / 2);
    ctx.restore();
  }, [
    previewInfo,
    previewPage,
    watermarkText,
    fontSize,
    opacityPercent,
    color,
    angle,
    position,
  ]);

  const handleWatermark = async () => {
    if (!item || !isReady || processing) return;
    setError(null);
    if (textError) {
      setError(textError);
      return;
    }
    if (rangeError) {
      setError(rangeError);
      return;
    }
    if (selectedPages.length === 0) {
      setError(NO_PAGES_MESSAGE);
      return;
    }

    setResult(null);
    setProgress({
      completed: 0,
      total: selectedPages.length + 3,
      label: "Starting…",
    });
    try {
      const output = await watermarkPdfFile(
        item.file,
        {
          text: watermarkText,
          opacity: opacityPercent / 100,
          size: fontSize,
          color,
          angle,
          position,
          pages: selectedPages,
        },
        setProgress,
      );
      setResult(output);
      destroyDoc();
    } catch (err) {
      setError(err instanceof Error ? err.message : CREATE_FAILED_MESSAGE);
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    destroyDoc();
    setItem(null);
    setPageCount(null);
    setWatermarkText(DEFAULT_TEXT);
    setOpacityPercent(DEFAULT_OPACITY_PERCENT);
    setFontSize(DEFAULT_SIZE);
    setColor(DEFAULT_COLOR);
    setAngle(DEFAULT_ANGLE);
    setPosition(DEFAULT_POSITION);
    setPageMode("all");
    setRanges("");
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = !item
    ? "Choose a PDF file to watermark."
    : item.status === "invalid"
      ? "Remove or replace this file before watermarking."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const summary =
    pageCount === null || selectedPages.length === 0
      ? null
      : `Watermark will be added to ${selectedPages.length} ${
          selectedPages.length === 1 ? "page" : "pages"
        }.`;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="Watermarks are added on your device, not uploaded to a server."
      />

      {result ? (
        <div className="mt-8">
          <ResultPanel results={[result]} onReset={handleReset} />
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          <div>
            <FileDropzone
              accepts={tool.accepts}
              disabled={processing}
              onFilesSelected={handleFilesSelected}
            />
            <p className="mt-2 text-xs text-slate-500">
              Password-protected PDFs are not supported yet.
            </p>
          </div>

          {item && (
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                PDF to watermark
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to watermark"
                  onRemove={processing ? undefined : handleRemove}
                />
              </div>
              {pageCount !== null && (
                <p className="mt-2 text-sm text-slate-600">
                  This PDF has {pageCount} {pageCount === 1 ? "page" : "pages"}.
                </p>
              )}
            </div>
          )}

          {pageCount !== null && (
            <section
              aria-labelledby="watermark-preview-heading"
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="watermark-preview-heading"
                  className="text-sm font-semibold text-slate-900"
                >
                  Preview
                </h2>
                {previewPage !== null && (
                  <span className="text-xs text-slate-500">
                    Page {previewPage} of {pageCount}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Preview shows the first selected page. Export uses the built-in
                Helvetica Bold font.
              </p>
              <div className="mt-3 flex min-h-40 justify-center rounded-lg bg-slate-50 p-3">
                <canvas
                  ref={previewCanvasRef}
                  role="img"
                  aria-label={
                    previewPage
                      ? `Preview of page ${previewPage} with watermark`
                      : "Watermark preview"
                  }
                  className={
                    previewPage
                      ? "block max-h-[420px] w-auto max-w-full rounded border border-slate-200 bg-white shadow-sm"
                      : "hidden"
                  }
                />
                {previewPage === null && (
                  <p className="self-center py-10 text-sm text-slate-500">
                    {previewError ??
                      (previewBusy
                        ? "Rendering preview."
                        : "Preview will appear here.")}
                  </p>
                )}
              </div>
              {previewPage !== null && previewError && (
                <p role="alert" className="mt-2 text-sm text-red-700">
                  {previewError}
                </p>
              )}
            </section>
          )}

          <fieldset
            disabled={processing}
            className="rounded-xl border border-slate-200 bg-white p-4 disabled:opacity-60"
          >
            <legend className="px-1 text-sm font-semibold text-slate-900">
              Watermark
            </legend>

            <div>
              <label
                htmlFor="watermark-text"
                className="block text-sm font-medium text-slate-800"
              >
                Watermark text
              </label>
              <input
                id="watermark-text"
                type="text"
                value={watermarkText}
                onChange={(event) => {
                  setWatermarkText(event.target.value);
                  setError(null);
                }}
                maxLength={120}
                placeholder="e.g. CONFIDENTIAL"
                aria-invalid={textError ? true : undefined}
                aria-describedby="watermark-text-hint"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
              />
              <p id="watermark-text-hint" className="mt-1 text-xs text-slate-500">
                Single line. The built-in font supports Latin letters, numbers,
                and common punctuation.
              </p>
              {textError && (
                <p role="alert" className="mt-1 text-sm text-red-700">
                  {textError}
                </p>
              )}
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="watermark-position"
                  className="block text-sm font-medium text-slate-800"
                >
                  Position
                </label>
                <select
                  id="watermark-position"
                  value={position}
                  onChange={(event) =>
                    setPosition(event.target.value as WatermarkPosition)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600"
                >
                  {WATERMARK_POSITIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="watermark-color"
                  className="block text-sm font-medium text-slate-800"
                >
                  Color
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="watermark-color"
                    type="color"
                    value={color}
                    onChange={(event) => setColor(event.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border border-slate-300 bg-white p-1"
                  />
                  <span className="text-sm text-slate-600">{color}</span>
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="watermark-opacity"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Opacity
                  </label>
                  <span className="text-sm text-slate-600">
                    {opacityPercent}%
                  </span>
                </div>
                <input
                  id="watermark-opacity"
                  type="range"
                  min={Math.round(WATERMARK_OPACITY_RANGE.min * 100)}
                  max={Math.round(WATERMARK_OPACITY_RANGE.max * 100)}
                  step={5}
                  value={opacityPercent}
                  onChange={(event) =>
                    setOpacityPercent(Number(event.target.value))
                  }
                  className="mt-2 w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="watermark-size"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Size
                  </label>
                  <span className="text-sm text-slate-600">
                    {fontSize} pt
                  </span>
                </div>
                <input
                  id="watermark-size"
                  type="range"
                  min={WATERMARK_SIZE_RANGE.min}
                  max={WATERMARK_SIZE_RANGE.max}
                  step={2}
                  value={fontSize}
                  onChange={(event) => setFontSize(Number(event.target.value))}
                  className="mt-2 w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="watermark-angle"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Angle
                  </label>
                  <span className="text-sm text-slate-600">{angle}°</span>
                </div>
                <input
                  id="watermark-angle"
                  type="range"
                  min={-180}
                  max={180}
                  step={5}
                  value={angle}
                  onChange={(event) => setAngle(Number(event.target.value))}
                  className="mt-2 w-full accent-blue-600"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Positive angles turn counter-clockwise. 45° is a diagonal
                  rising to the right.
                </p>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-sm font-medium text-slate-800">Pages</p>
              <div className="mt-2 space-y-2">
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="watermark-pages"
                    checked={pageMode === "all"}
                    onChange={() => setPageMode("all")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">All pages</span>
                    <span className="block text-slate-600">
                      Add the watermark to every page.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="watermark-pages"
                    checked={pageMode === "range"}
                    onChange={() => setPageMode("range")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">Selected pages</span>
                    <span className="block text-slate-600">
                      Add the watermark only to the pages you list.
                    </span>
                  </span>
                </label>
              </div>

              {pageMode === "range" && (
                <div className="mt-3">
                  <label
                    htmlFor="watermark-ranges"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Page range
                  </label>
                  <input
                    id="watermark-ranges"
                    type="text"
                    value={ranges}
                    onChange={(event) => {
                      setRanges(event.target.value);
                      setError(null);
                    }}
                    placeholder="e.g. 1-3, 5, 8-10"
                    aria-describedby="watermark-ranges-hint"
                    aria-invalid={rangeError ? true : undefined}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
                  />
                  <p
                    id="watermark-ranges-hint"
                    className="mt-1 text-xs text-slate-500"
                  >
                    Separate ranges with commas. Example: 1-3, 5, 8-10.
                  </p>
                  {rangeError && (
                    <p role="alert" className="mt-1 text-sm text-red-700">
                      {rangeError}
                    </p>
                  )}
                </div>
              )}
            </div>

            {summary && <p className="mt-4 text-sm text-slate-600">{summary}</p>}
          </fieldset>

          {progress && <ToolProgress progress={progress} />}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handleWatermark}
              disabled={!isReady || processing || textError !== null}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Adding watermark…" : "Add watermark"}
            </button>
            {!processing && hint && (
              <p className="text-sm text-slate-600">{hint}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
