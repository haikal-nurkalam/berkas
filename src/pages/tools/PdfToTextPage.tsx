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
import { closePdfDocument, openPdfDocument } from "../../lib/pdf/pdfjs";
import {
  extractTextFromDocument,
  type PdfToTextResult,
} from "../../lib/pdf/pdfToText";
import type { ToolProgress as ToolProgressState } from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "pdf-to-text")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_TEXT_FAILED_MESSAGE =
  "Something went wrong while extracting text. Your original file was not changed.";

type PageMode = "all" | "range";
type CopyState = "idle" | "copied" | "error";

export default function PdfToTextPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pageMode, setPageMode] = useState<PageMode>("all");
  const [ranges, setRanges] = useState("");

  const [result, setResult] = useState<PdfToTextResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<CopyState>("idle");

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const docRef = useRef<PDFDocumentProxy | null>(null);
  const validationRun = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && pageCount !== null;

  const destroyDoc = () => {
    const doc = docRef.current;
    docRef.current = null;
    if (doc) void closePdfDocument(doc);
  };

  useEffect(() => {
    return () => {
      validationRun.current += 1;
      const doc = docRef.current;
      docRef.current = null;
      if (doc) void closePdfDocument(doc);
    };
  }, []);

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
    setCopyState("idle");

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

  const handleExtract = async () => {
    const doc = docRef.current;
    if (!item || !doc || !isReady || processing) return;
    setError(null);
    if (rangeError) {
      setError(rangeError);
      return;
    }
    if (selectedPages.length === 0) {
      setError(NO_PAGES_MESSAGE);
      return;
    }

    setResult(null);
    setCopyState("idle");
    setProgress({
      completed: 0,
      total: selectedPages.length + 1,
      label: "Starting…",
    });
    try {
      const output = await extractTextFromDocument(
        doc,
        item.file.name,
        selectedPages,
        setProgress,
      );
      setResult(output);
      destroyDoc();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : CREATE_TEXT_FAILED_MESSAGE,
      );
    } finally {
      setProgress(null);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    setCopyState("idle");
    try {
      await navigator.clipboard.writeText(result.fullText);
      setCopyState("copied");
      return;
    } catch {
      // Clipboard API can be blocked; fall back to selecting the textarea.
    }
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.focus();
      textarea.select();
      try {
        if (document.execCommand("copy")) {
          setCopyState("copied");
          return;
        }
      } catch {
        // Fall through to the manual-copy message.
      }
    }
    setCopyState("error");
  };

  const handleReset = () => {
    validationRun.current += 1;
    destroyDoc();
    setItem(null);
    setPageCount(null);
    setPageMode("all");
    setRanges("");
    setResult(null);
    setProgress(null);
    setError(null);
    setCopyState("idle");
  };

  const hint = !item
    ? "Choose a PDF file to extract text from."
    : item.status === "invalid"
      ? "Remove or replace this file before extracting text."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const summary =
    pageCount === null || selectedPages.length === 0
      ? null
      : `Text will be extracted from ${selectedPages.length} ${
          selectedPages.length === 1 ? "page" : "pages"
        }.`;

  const emptyPagesText = result
    ? result.emptyPages.length === 1
      ? `page ${result.emptyPages[0]}`
      : `pages ${result.emptyPages.join(", ")}`
    : "";

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="Text is extracted on your device, not uploaded to a server."
      />

      {result ? (
        <div className="mt-8 space-y-6">
          <ResultPanel results={[result]} onReset={handleReset} />

          <section
            aria-labelledby="extracted-text-heading"
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="extracted-text-heading"
                  className="text-base font-semibold text-slate-900"
                >
                  Extracted text
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  {result.charCount.toLocaleString("en-US")}{" "}
                  {result.charCount === 1 ? "character" : "characters"} from{" "}
                  {result.pages.length}{" "}
                  {result.pages.length === 1 ? "page" : "pages"}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Copy text
              </button>
            </div>

            {copyState === "copied" && (
              <p role="status" className="mt-2 text-sm text-emerald-700">
                Copied to clipboard.
              </p>
            )}
            {copyState === "error" && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                Could not copy automatically. Select the text and copy it
                manually.
              </p>
            )}

            {result.emptyPages.length > 0 && (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                No selectable text was found on {emptyPagesText}. Scanned pages
                need OCR, which is not supported.
              </p>
            )}

            <textarea
              ref={textareaRef}
              readOnly
              value={result.fullText}
              aria-label="Extracted text"
              rows={14}
              spellCheck={false}
              className="mt-3 w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-blue-600"
            />
            <p className="mt-2 text-xs text-slate-500">
              The TXT file includes a --- Page N --- line before each page.
            </p>
          </section>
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
                PDF to extract text
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to extract text"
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

          <fieldset
            disabled={processing}
            className="rounded-xl border border-slate-200 bg-white p-4 disabled:opacity-60"
          >
            <legend className="px-1 text-sm font-semibold text-slate-900">
              Text extraction
            </legend>

            <div>
              <p className="text-sm font-medium text-slate-800">Pages</p>
              <div className="mt-2 space-y-2">
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="pdf-text-pages"
                    checked={pageMode === "all"}
                    onChange={() => setPageMode("all")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">All pages</span>
                    <span className="block text-slate-600">
                      Extract text from every page.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="pdf-text-pages"
                    checked={pageMode === "range"}
                    onChange={() => setPageMode("range")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">Selected pages</span>
                    <span className="block text-slate-600">
                      Extract text only from the pages you list.
                    </span>
                  </span>
                </label>
              </div>

              {pageMode === "range" && (
                <div className="mt-3">
                  <label
                    htmlFor="pdf-text-ranges"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Page range
                  </label>
                  <input
                    id="pdf-text-ranges"
                    type="text"
                    value={ranges}
                    onChange={(event) => {
                      setRanges(event.target.value);
                      setError(null);
                    }}
                    placeholder="e.g. 1-3, 5, 8-10"
                    aria-describedby="pdf-text-ranges-hint"
                    aria-invalid={rangeError ? true : undefined}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
                  />
                  <p
                    id="pdf-text-ranges-hint"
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

            <div className="mt-4 space-y-1 text-xs text-slate-500">
              <p>
                Scanned pages contain images, not selectable text. OCR is not
                supported, so those pages will be empty.
              </p>
              <p>
                Text order follows the PDF content stream; complex layouts may
                not match the visual order.
              </p>
            </div>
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
              onClick={handleExtract}
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Extracting text…" : "Extract text"}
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
