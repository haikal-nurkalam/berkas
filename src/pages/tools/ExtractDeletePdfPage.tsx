import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import { PdfLoadError, validatePdfFile } from "../../lib/pdf/loadPdf";
import {
  DELETE_ALL_MESSAGE,
  NO_PAGES_MESSAGE,
  deletePages,
  extractPages,
  formatPageRanges,
  organizePdfFile,
  pagesFromRanges,
} from "../../lib/pdf/organizePdf";
import { PageRangeError } from "../../lib/pdf/pageRanges";
import {
  closePdfDocument,
  openPdfDocument,
  renderPdfThumbnail,
} from "../../lib/pdf/pdfjs";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

type SelectionMode = "extract" | "delete";
type ThumbState = "pending" | "ready" | "failed";

function PageSelectionTool({ mode }: { mode: SelectionMode }) {
  const slug = mode === "extract" ? "extract-pdf-pages" : "delete-pdf-pages";
  const tool = PDF_TOOLS.find((item) => item.slug === slug)!;
  const queueLabel =
    mode === "extract" ? "PDF to extract from" : "PDF to delete from";

  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [rangeText, setRangeText] = useState("");
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [thumbState, setThumbState] = useState<Record<number, ThumbState>>({});
  const [result, setResult] = useState<ToolResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const docRef = useRef<PDFDocumentProxy | null>(null);
  const canvasesRef = useRef(new Map<number, HTMLCanvasElement>());
  const renderedRef = useRef(new Set<number>());
  const validationRun = useRef(0);
  const renderToken = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && pageCount !== null;
  const selectedCount = selected.size;
  const outputCount =
    pageCount === null
      ? 0
      : mode === "extract"
        ? selectedCount
        : pageCount - selectedCount;
  const deletesAll =
    mode === "delete" && pageCount !== null && selectedCount >= pageCount;

  const destroyDoc = () => {
    renderToken.current += 1;
    const doc = docRef.current;
    docRef.current = null;
    setPdfDoc(null);
    if (doc) void closePdfDocument(doc);
  };

  useEffect(() => {
    return () => {
      validationRun.current += 1;
      renderToken.current += 1;
      const doc = docRef.current;
      docRef.current = null;
      if (doc) void closePdfDocument(doc);
    };
  }, []);

  useEffect(() => {
    const doc = pdfDoc;
    if (!doc || !pageCount) return;

    const token = ++renderToken.current;
    let cancelled = false;

    void (async () => {
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        if (cancelled || renderToken.current !== token) return;
        if (renderedRef.current.has(pageNumber)) continue;
        const canvas = canvasesRef.current.get(pageNumber);
        if (!canvas) continue;

        try {
          await renderPdfThumbnail(doc, pageNumber, canvas, {
            maxWidth: 150,
            maxHeight: 170,
            pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          });
          if (cancelled || renderToken.current !== token) return;
          renderedRef.current.add(pageNumber);
          setThumbState((prev) => ({ ...prev, [pageNumber]: "ready" }));
        } catch {
          if (cancelled || renderToken.current !== token) return;
          setThumbState((prev) => ({ ...prev, [pageNumber]: "failed" }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageCount]);

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    const run = validationRun.current + 1;
    validationRun.current = run;
    destroyDoc();
    renderedRef.current.clear();

    const nextItem: QueueFile = {
      ...createQueueFile(file),
      status: "validating",
    };
    setItem(nextItem);
    setPageCount(null);
    setSelected(new Set());
    setRangeText("");
    setRangeError(null);
    setThumbState({});
    setResult(null);
    setError(null);

    try {
      const { pageCount: count } = await validatePdfFile(file);
      if (validationRun.current !== run) return;
      if (count < 1) {
        setItem((prev) =>
          prev && prev.id === nextItem.id
            ? {
                ...prev,
                status: "invalid",
                message: "This PDF has no pages.",
              }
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
    renderedRef.current.clear();
    setItem(null);
    setPageCount(null);
    setSelected(new Set());
    setRangeText("");
    setRangeError(null);
    setThumbState({});
    setError(null);
  };

  const togglePage = (pageNumber: number) => {
    const next = new Set(selected);
    if (next.has(pageNumber)) next.delete(pageNumber);
    else next.add(pageNumber);
    setSelected(next);
    setRangeText(formatPageRanges([...next]));
    setRangeError(null);
    setError(null);
  };

  const handleRangeChange = (value: string) => {
    setRangeText(value);
    setError(null);
    if (value.trim() === "") {
      setSelected(new Set());
      setRangeError(null);
      return;
    }
    try {
      const pages = pagesFromRanges(value, pageCount ?? 0);
      setSelected(new Set(pages));
      setRangeError(null);
    } catch (err) {
      setSelected(new Set());
      setRangeError(
        err instanceof PageRangeError
          ? err.message
          : "Use page numbers like 1-3, 5, 8-10.",
      );
    }
  };

  const handleConvert = async () => {
    if (!item || item.status !== "valid" || pageCount === null || processing) {
      return;
    }
    setError(null);
    if (rangeError) {
      setError(rangeError);
      return;
    }
    if (selected.size === 0) {
      setError(NO_PAGES_MESSAGE);
      return;
    }
    if (mode === "delete" && selected.size >= pageCount) {
      setError(DELETE_ALL_MESSAGE);
      return;
    }

    const pages =
      mode === "extract"
        ? extractPages(pageCount, selected)
        : deletePages(pageCount, selected);

    setResult(null);
    setProgress({ completed: 0, total: pages.length + 2, label: "Starting…" });
    try {
      const output = await organizePdfFile(
        item.file,
        pages,
        setProgress,
        mode === "extract" ? "extracted" : "deleted",
      );
      setResult(output);
      destroyDoc();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : CREATE_FAILED_MESSAGE,
      );
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    destroyDoc();
    renderedRef.current.clear();
    setItem(null);
    setPageCount(null);
    setSelected(new Set());
    setRangeText("");
    setRangeError(null);
    setThumbState({});
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = !item
    ? mode === "extract"
      ? "Choose a PDF file to extract pages from."
      : "Choose a PDF file to delete pages from."
    : item.status === "invalid"
      ? "Remove or replace this file before continuing."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const summary =
    pageCount === null
      ? null
      : selectedCount === 0
        ? null
        : mode === "extract"
          ? `Output will have ${outputCount} ${
              outputCount === 1 ? "page" : "pages"
            }.`
          : `Output will have ${outputCount} ${
              outputCount === 1 ? "page" : "pages"
            }.`;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="PDF pages are selected and copied on your device, not uploaded to a server."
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
                {mode === "extract" ? "PDF to extract from" : "PDF to delete from"}
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label={queueLabel}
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
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  {mode === "extract"
                    ? "Pages to extract"
                    : "Pages to delete"}
                </h2>
                <p className="text-xs text-slate-500">
                  Click thumbnails or type a range. Selected pages are
                  highlighted.
                </p>
              </div>

      <div className="mt-4">
        <label
          htmlFor={`${slug}-ranges`}
          className="block text-sm font-medium text-slate-800"
        >
          Page range
        </label>
        <input
          id={`${slug}-ranges`}
          type="text"
          value={rangeText}
          onChange={(event) => handleRangeChange(event.target.value)}
          placeholder="e.g. 1-3, 5, 8-10"
          aria-describedby={`${slug}-ranges-hint`}
          aria-invalid={rangeError ? true : undefined}
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
        />
        <p
          id={`${slug}-ranges-hint`}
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

      <ul
        aria-label="Pages"
        className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"
      >
        {Array.from({ length: pageCount }, (_, index) => {
          const pageNumber = index + 1;
          const state = thumbState[pageNumber] ?? "pending";
          const isSelected = selected.has(pageNumber);

          return (
            <li key={pageNumber}>
              <button
                type="button"
                onClick={() => togglePage(pageNumber)}
                aria-pressed={isSelected}
                aria-label={`Select page ${pageNumber}`}
                disabled={processing}
                className={`flex w-full flex-col rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed ${
                  isSelected
                    ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <span className="flex h-44 items-center justify-center rounded-lg bg-slate-50 p-2">
                  <canvas
                    ref={(node) => {
                      if (node) {
                        canvasesRef.current.set(pageNumber, node);
                      } else {
                        canvasesRef.current.delete(pageNumber);
                      }
                    }}
                    role="img"
                    aria-label={`Thumbnail of page ${pageNumber}`}
                    className={
                      state === "ready"
                        ? "max-h-full max-w-full rounded border border-slate-200 bg-white shadow-sm"
                        : "hidden"
                    }
                  />
                  {state !== "ready" && (
                    <span className="text-xs text-slate-500">
                      {state === "failed"
                        ? "Preview unavailable"
                        : "Rendering…"}
                    </span>
                  )}
                </span>
                <span className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Page {pageNumber}
                  </span>
                  {isSelected && (
                    <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs font-medium text-white">
                      Selected
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

              {summary && (
                <p className="mt-3 text-sm text-slate-600">{summary}</p>
              )}
              {deletesAll && (
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  {DELETE_ALL_MESSAGE}
                </p>
              )}
            </div>
          )}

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
              disabled={!isReady || processing || deletesAll}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing
                ? mode === "extract"
                  ? "Extracting…"
                  : "Deleting…"
                : mode === "extract"
                  ? "Extract pages"
                  : "Delete pages"}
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

export function ExtractPdfPage() {
  return <PageSelectionTool mode="extract" />;
}

export function DeletePdfPage() {
  return <PageSelectionTool mode="delete" />;
}
