import { useMemo, useRef, useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import { PdfLoadError, validatePdfFile } from "../../lib/pdf/loadPdf";
import {
  NO_PAGES_MESSAGE,
  applyRotation,
  formatPageRanges,
  initialPages,
  organizePdfFile,
  pagesFromRanges,
} from "../../lib/pdf/organizePdf";
import { PageRangeError } from "../../lib/pdf/pageRanges";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "rotate-pdf")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

type RotateScope = "all" | "selected";
type RotateAngle = 90 | 180 | 270;

const ANGLES: { value: RotateAngle; label: string }[] = [
  { value: 90, label: "90° clockwise" },
  { value: 180, label: "180°" },
  { value: 270, label: "270° clockwise" },
];

export default function RotatePdfPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [scope, setScope] = useState<RotateScope>("all");
  const [ranges, setRanges] = useState("");
  const [angle, setAngle] = useState<RotateAngle>(90);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const validationRun = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && pageCount !== null;

  const selection = useMemo(() => {
    if (pageCount === null) return { pages: [] as number[], error: null };
    if (scope === "all") {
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
  }, [pageCount, scope, ranges]);

  const selectedPages = selection.pages;
  const rangeError = selection.error;
  const selectedSet = useMemo(
    () => new Set(selectedPages),
    [selectedPages],
  );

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
    setResult(null);
    setError(null);

    try {
      const { pageCount: count } = await validatePdfFile(file);
      if (validationRun.current !== run) return;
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
    }
  };

  const handleRemove = () => {
    validationRun.current += 1;
    setItem(null);
    setPageCount(null);
    setError(null);
  };

  const handleRotate = async () => {
    if (!item || !isReady || processing) return;
    setError(null);
    if (rangeError) {
      setError(rangeError);
      return;
    }
    if (selectedPages.length === 0) {
      setError(NO_PAGES_MESSAGE);
      return;
    }

    const pages = applyRotation(
      initialPages(pageCount),
      selectedSet,
      angle,
    );

    setResult(null);
    setProgress({ completed: 0, total: pageCount + 2, label: "Starting…" });
    try {
      const output = await organizePdfFile(
        item.file,
        pages,
        setProgress,
        "rotated",
      );
      setResult(output);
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
    setScope("all");
    setRanges("");
    setAngle(90);
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = !item
    ? "Choose a PDF file to rotate."
    : item.status === "invalid"
      ? "Remove or replace this file before rotating."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const summary =
    pageCount === null
      ? null
      : selectedPages.length === 0
        ? null
        : `Rotating ${selectedPages.length} ${
            selectedPages.length === 1 ? "page" : "pages"
          } by ${angle}° clockwise. Output will have ${pageCount} ${
            pageCount === 1 ? "page" : "pages"
          }.`;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="PDF pages are rotated on your device, not uploaded to a server."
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
                PDF to rotate
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to rotate"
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
              Rotation
            </legend>

            <div className="mt-2">
              <p className="text-sm font-medium text-slate-800">Pages</p>
              <div className="mt-2 space-y-2">
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="rotate-scope"
                    checked={scope === "all"}
                    onChange={() => setScope("all")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">All pages</span>
                    <span className="block text-slate-600">
                      Rotate every page in the PDF.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-3 text-sm text-slate-800">
                  <input
                    type="radio"
                    name="rotate-scope"
                    checked={scope === "selected"}
                    onChange={() => setScope("selected")}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">Selected pages</span>
                    <span className="block text-slate-600">
                      Rotate only the pages you list.
                    </span>
                  </span>
                </label>
              </div>

              {scope === "selected" && (
                <div className="mt-3">
                  <label
                    htmlFor="rotate-ranges"
                    className="block text-sm font-medium text-slate-800"
                  >
                    Page range
                  </label>
                  <input
                    id="rotate-ranges"
                    type="text"
                    value={ranges}
                    onChange={(event) => {
                      setRanges(event.target.value);
                      setError(null);
                    }}
                    placeholder="e.g. 1-3, 5, 8-10"
                    aria-describedby="rotate-ranges-hint"
                    aria-invalid={rangeError ? true : undefined}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
                  />
                  <p
                    id="rotate-ranges-hint"
                    className="mt-1 text-xs text-slate-500"
                  >
                    Separate ranges with commas. Example: 1-3, 5, 8-10.
                  </p>
                  {rangeError && (
                    <p role="alert" className="mt-1 text-sm text-red-700">
                      {rangeError}
                    </p>
                  )}
                  {!rangeError && selectedPages.length > 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                      Selected: {formatPageRanges(selectedPages)}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4">
              <p className="text-sm font-medium text-slate-800">Angle</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {ANGLES.map((option) => (
                  <label
                    key={option.value}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                      angle === option.value
                        ? "border-blue-500 bg-blue-50 text-blue-900"
                        : "border-slate-300 text-slate-800 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="rotate-angle"
                      value={option.value}
                      checked={angle === option.value}
                      onChange={() => setAngle(option.value)}
                      className="accent-blue-600"
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </div>

            {summary && (
              <p className="mt-4 text-sm text-slate-600">{summary}</p>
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
              onClick={handleRotate}
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Rotating…" : "Rotate PDF"}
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
