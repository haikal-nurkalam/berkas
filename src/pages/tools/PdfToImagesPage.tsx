import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import { PdfLoadError, validatePdfFile } from "../../lib/pdf/loadPdf";
import { PageRangeError } from "../../lib/pdf/pageRanges";
import {
  CREATE_IMAGES_FAILED_MESSAGE,
  DEFAULT_DPI,
  DEFAULT_FORMAT,
  DPI_PRESETS,
  IMAGE_FORMATS,
  PdfToImagesError,
  canEncodeWebp,
  closePdf,
  convertPages,
  fitPreviewScale,
  getExportSizeError,
  getMemoryWarning,
  openPdfForImages,
  outputBaseName,
  readPageSizes,
  renderPageToCanvas,
  resolvePageSelection,
  type DpiPreset,
  type ImageFormat,
  type PageSelectionMode,
  type PageSize,
} from "../../lib/pdf/pdfToImages";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "pdf-to-images")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const PREVIEW_FAILED_MESSAGE =
  "Something went wrong while rendering the preview. Your original file was not changed.";

export default function PdfToImagesPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pageSizes, setPageSizes] = useState<PageSize[] | null>(null);
  const [format, setFormat] = useState<ImageFormat>(DEFAULT_FORMAT);
  const [dpi, setDpi] = useState<DpiPreset>(DEFAULT_DPI);
  const [pageMode, setPageMode] = useState<PageSelectionMode>("all");
  const [ranges, setRanges] = useState("");
  const [results, setResults] = useState<ToolResult[] | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewPage, setPreviewPage] = useState<number | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const docRef = useRef<PDFDocumentProxy | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const validationRun = useRef(0);
  const previewRun = useRef(0);

  const webpSupported = useMemo(() => canEncodeWebp(), []);
  const processing = progress !== null;

  const selection = useMemo(() => {
    if (pageCount === null) return { pages: null, error: null };
    if (pageMode === "all") {
      return { pages: resolvePageSelection(pageCount, "all", ""), error: null };
    }
    try {
      return {
        pages: resolvePageSelection(pageCount, "range", ranges),
        error: null,
      };
    } catch (err) {
      return {
        pages: null,
        error:
          err instanceof PageRangeError
            ? err.message
            : "Use page numbers like 1-3, 5, 8-10.",
      };
    }
  }, [pageCount, pageMode, ranges]);
  const selectedPages = selection.pages;
  const rangeError = selection.error;

  const selectedSizes = useMemo(() => {
    if (!pageSizes || !selectedPages) return [];
    return selectedPages
      .map((page) => pageSizes[page - 1])
      .filter((size): size is PageSize => Boolean(size));
  }, [pageSizes, selectedPages]);

  const memoryWarning = useMemo(
    () => getMemoryWarning(selectedSizes, dpi),
    [selectedSizes, dpi],
  );
  const sizeError = useMemo(
    () => getExportSizeError(selectedSizes, dpi),
    [selectedSizes, dpi],
  );

  const isReady = item?.status === "valid" && pageSizes !== null;

  const destroyDoc = useCallback(() => {
    const doc = docRef.current;
    docRef.current = null;
    if (doc) void closePdf(doc);
  }, []);

  useEffect(() => {
    return () => {
      validationRun.current += 1;
      previewRun.current += 1;
      destroyDoc();
    };
  }, [destroyDoc]);

  const renderPreview = useCallback(
    async (pageNumber: number, sizes: PageSize[]) => {
      const doc = docRef.current;
      const canvas = previewCanvasRef.current;
      const size = sizes[pageNumber - 1];
      if (!doc || !canvas || !size) return;

      const run = previewRun.current + 1;
      previewRun.current = run;
      setPreviewBusy(true);
      setPreviewError(null);
      try {
        await renderPageToCanvas(doc, pageNumber, fitPreviewScale(size), canvas);
        if (previewRun.current !== run) return;
        setPreviewPage(pageNumber);
      } catch (err) {
        if (previewRun.current !== run) return;
        setPreviewError(
          err instanceof PdfToImagesError
            ? err.message
            : PREVIEW_FAILED_MESSAGE,
        );
      } finally {
        if (previewRun.current === run) setPreviewBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!pageSizes || previewPage !== null || results || !docRef.current) {
      return;
    }
    void renderPreview(1, pageSizes);
  }, [pageSizes, previewPage, results, renderPreview]);

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    const run = validationRun.current + 1;
    validationRun.current = run;
    previewRun.current += 1;
    destroyDoc();

    const nextItem: QueueFile = {
      ...createQueueFile(file),
      status: "validating",
    };
    setItem(nextItem);
    setPageCount(null);
    setPageSizes(null);
    setPreviewPage(null);
    setPreviewError(null);
    setPreviewBusy(false);
    setResults(null);
    setError(null);

    try {
      const { pageCount: count } = await validatePdfFile(file);
      if (validationRun.current !== run) return;
      setItem((prev) =>
        prev && prev.id === nextItem.id
          ? { ...prev, status: "valid", message: undefined }
          : prev,
      );
      setPageCount(count);
    } catch (err) {
      if (validationRun.current !== run) return;
      const message =
        err instanceof PdfLoadError ? err.message : READ_FAILED_MESSAGE;
      setItem((prev) =>
        prev && prev.id === nextItem.id
          ? { ...prev, status: "invalid", message }
          : prev,
      );
      return;
    }

    try {
      const doc = await openPdfForImages(file);
      if (validationRun.current !== run) {
        void closePdf(doc);
        return;
      }
      docRef.current = doc;
      const sizes = await readPageSizes(doc);
      if (validationRun.current !== run) return;
      setPageSizes(sizes);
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
    previewRun.current += 1;
    destroyDoc();
    setItem(null);
    setPageCount(null);
    setPageSizes(null);
    setPreviewPage(null);
    setPreviewError(null);
    setPreviewBusy(false);
    setError(null);
  };

  const handleConvert = async () => {
    const doc = docRef.current;
    if (!item || !doc || !selectedPages || !pageSizes || processing) return;
    if (sizeError || rangeError) return;

    setError(null);
    setResults(null);
    setProgress({ completed: 0, total: selectedPages.length, label: "Starting…" });
    try {
      const output = await convertPages(
        doc,
        outputBaseName(item.file.name),
        selectedPages,
        { format, dpi },
        setProgress,
      );
      setResults(output);
    } catch (err) {
      setError(
        err instanceof PdfToImagesError || err instanceof PdfLoadError
          ? err.message
          : CREATE_IMAGES_FAILED_MESSAGE,
      );
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    previewRun.current += 1;
    destroyDoc();
    setItem(null);
    setPageCount(null);
    setPageSizes(null);
    setFormat(DEFAULT_FORMAT);
    setDpi(DEFAULT_DPI);
    setPageMode("all");
    setRanges("");
    setResults(null);
    setProgress(null);
    setError(null);
    setPreviewPage(null);
    setPreviewError(null);
    setPreviewBusy(false);
  };

  const hint = !item
    ? "Choose a PDF file to convert."
    : item.status === "invalid"
      ? "Remove or replace this file before converting."
      : item.status !== "valid"
        ? "Checking your file…"
        : !pageSizes
          ? "Preparing the preview…"
          : null;

  const previewTarget = selectedPages?.[0] ?? 1;
  const formatLabel =
    IMAGE_FORMATS.find((entry) => entry.value === format)?.label ?? "PNG";
  const summary =
    selectedPages && selectedPages.length > 0
      ? `${selectedPages.length} ${
          selectedPages.length === 1 ? "page" : "pages"
        } → ${formatLabel} at ${dpi} DPI.`
      : null;
  const zipName = item
    ? `${outputBaseName(item.file.name)}-images.zip`
    : "pdf-images.zip";

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="PDF pages are rendered into images on your device, not uploaded to a server."
      />

      {results ? (
        <div className="mt-8">
          <ResultPanel
            results={results}
            zipName={zipName}
            onReset={handleReset}
          />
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
                PDF to convert
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to convert"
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

          {item?.status === "valid" && pageSizes && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Preview
                </h2>
                <button
                  type="button"
                  onClick={() => void renderPreview(previewTarget, pageSizes)}
                  disabled={processing || previewBusy}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {previewBusy
                    ? "Rendering preview…"
                    : `Preview page ${previewTarget}`}
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Check one page before exporting. The preview is low resolution;
                export uses the selected DPI.
              </p>
              <div className="mt-3 flex min-h-40 justify-center rounded-lg bg-slate-50 p-3">
                <canvas
                  ref={previewCanvasRef}
                  role="img"
                  aria-label={
                    previewPage ? `Preview of page ${previewPage}` : "Page preview"
                  }
                  className={
                    previewPage
                      ? "max-h-[420px] w-auto max-w-full rounded border border-slate-200 bg-white shadow-sm"
                      : "hidden"
                  }
                />
                {previewPage === null && (
                  <p className="self-center py-10 text-sm text-slate-500">
                    {previewError ??
                      (previewBusy
                        ? "Rendering preview…"
                        : "Preview will appear here.")}
                  </p>
                )}
              </div>
              {previewPage !== null && previewError && (
                <p role="alert" className="mt-2 text-sm text-red-700">
                  {previewError}
                </p>
              )}
            </div>
          )}

          <fieldset
            disabled={processing}
            className="rounded-xl border border-slate-200 bg-white p-4 disabled:opacity-60"
          >
            <legend className="px-1 text-sm font-semibold text-slate-900">
              Export settings
            </legend>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="pdf-images-format"
                  className="block text-sm font-medium text-slate-800"
                >
                  Format
                </label>
                <select
                  id="pdf-images-format"
                  value={format}
                  onChange={(event) =>
                    setFormat(event.target.value as ImageFormat)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600"
                >
                  {IMAGE_FORMATS.map((entry) => (
                    <option
                      key={entry.value}
                      value={entry.value}
                      disabled={entry.value === "webp" && !webpSupported}
                    >
                      {entry.value === "webp" && !webpSupported
                        ? "WebP (not supported by this browser)"
                        : entry.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {webpSupported
                    ? "PNG is lossless, JPG is smaller, WebP is smaller where supported. Pages are rendered on a white background."
                    : "WebP encoding is not available in this browser. PNG and JPG work everywhere."}
                </p>
              </div>

              <div>
                <label
                  htmlFor="pdf-images-dpi"
                  className="block text-sm font-medium text-slate-800"
                >
                  Resolution (DPI)
                </label>
                <select
                  id="pdf-images-dpi"
                  value={dpi}
                  onChange={(event) =>
                    setDpi(Number(event.target.value) as DpiPreset)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600"
                >
                  {DPI_PRESETS.map((preset) => (
                    <option key={preset.value} value={preset.value}>
                      {preset.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  Higher DPI means larger images and more memory.
                </p>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-sm font-medium text-slate-800">Pages</p>
              <div className="mt-2 space-y-2">
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="pdf-images-pages"
                    checked={pageMode === "all"}
                    onChange={() => setPageMode("all")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">All pages</span>
                    <span className="block text-slate-600">
                      Every page becomes one image.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="pdf-images-pages"
                    checked={pageMode === "range"}
                    onChange={() => setPageMode("range")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">Page range</span>
                    <span className="block text-slate-600">
                      Selected pages become one image each.
                    </span>
                  </span>
                </label>
              </div>

              {pageMode === "range" && (
                <div className="mt-3">
                  <label
                    htmlFor="pdf-images-ranges"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Page range
                  </label>
                  <input
                    id="pdf-images-ranges"
                    type="text"
                    value={ranges}
                    onChange={(event) => setRanges(event.target.value)}
                    placeholder="e.g. 1-3, 5, 8-10"
                    aria-describedby="pdf-images-ranges-hint"
                    aria-invalid={rangeError ? true : undefined}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
                  />
                  <p id="pdf-images-ranges-hint" className="mt-1 text-xs text-slate-500">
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

            {summary && (
              <p className="mt-4 text-sm text-slate-600">{summary}</p>
            )}

            {memoryWarning && (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {memoryWarning}
              </p>
            )}

            {sizeError && (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {sizeError}
              </p>
            )}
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
              onClick={handleConvert}
              disabled={
                !isReady ||
                processing ||
                !selectedPages ||
                Boolean(rangeError) ||
                Boolean(sizeError)
              }
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Converting…" : "Convert to images"}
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
