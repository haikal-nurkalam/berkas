import { useRef, useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import { PdfLoadError, validatePdfFile } from "../../lib/pdf/loadPdf";
import { splitPdfFile, type SplitMode } from "../../lib/pdf/splitPdf";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "split-pdf")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

function baseName(fileName: string): string {
  return fileName.replace(/\.pdf$/i, "").trim() || "document";
}

export default function SplitPdfPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [mode, setMode] = useState<SplitMode>("ranges");
  const [ranges, setRanges] = useState("");
  const [results, setResults] = useState<ToolResult[] | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const validationRun = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && pageCount !== null;

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    const run = validationRun.current + 1;
    validationRun.current = run;
    const nextItem: QueueFile = {
      ...createQueueFile(file),
      status: "validating",
    };
    setItem(nextItem);
    setPageCount(null);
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
    }
  };

  const handleRemove = () => {
    validationRun.current += 1;
    setItem(null);
    setPageCount(null);
    setError(null);
  };

  const handleSplit = async () => {
    if (!item || !isReady || processing) return;
    setError(null);
    setResults(null);
    setProgress({ completed: 0, total: 0, label: "Starting…" });
    try {
      const output = await splitPdfFile(item.file, { mode, ranges }, setProgress);
      setResults(output);
    } catch (err) {
      setError(err instanceof Error ? err.message : CREATE_FAILED_MESSAGE);
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    setItem(null);
    setPageCount(null);
    setMode("ranges");
    setRanges("");
    setResults(null);
    setProgress(null);
    setError(null);
  };

  const hint = !item
    ? "Choose a PDF file to split."
    : item.status === "invalid"
      ? "Remove or replace this file before splitting."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const zipName = item ? `${baseName(item.file.name)}-split.zip` : "split-pdf.zip";

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="Files are read and split on your device, not uploaded to a server."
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
                PDF to split
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to split"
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
              How to split
            </legend>
            <div className="mt-2 space-y-2">
              <label className="flex items-start gap-3 text-sm text-slate-800">
                <input
                  type="radio"
                  name="split-mode"
                  checked={mode === "ranges"}
                  onChange={() => setMode("ranges")}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">Split by page ranges</span>
                  <span className="block text-slate-600">
                    Each range becomes its own PDF.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 text-sm text-slate-800">
                <input
                  type="radio"
                  name="split-mode"
                  checked={mode === "every-page"}
                  onChange={() => setMode("every-page")}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">Split every page</span>
                  <span className="block text-slate-600">
                    Each page becomes its own PDF.
                  </span>
                </span>
              </label>
            </div>

            {mode === "ranges" && (
              <div className="mt-4">
                <label
                  htmlFor="split-ranges"
                  className="block text-sm font-medium text-slate-800"
                >
                  Page ranges
                </label>
                <input
                  id="split-ranges"
                  type="text"
                  value={ranges}
                  onChange={(event) => setRanges(event.target.value)}
                  placeholder="e.g. 1-3, 5, 8-10"
                  aria-describedby="split-ranges-hint"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
                />
                <p id="split-ranges-hint" className="mt-1 text-xs text-slate-500">
                  Separate ranges with commas. Example: 1-3, 5, 8-10.
                </p>
              </div>
            )}

            {mode === "every-page" && pageCount !== null && (
              <p className="mt-3 text-sm text-slate-600">
                This PDF will be saved as {pageCount} separate{" "}
                {pageCount === 1 ? "file" : "files"}.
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
              onClick={handleSplit}
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Splitting…" : "Split PDF"}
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
