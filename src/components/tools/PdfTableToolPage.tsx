import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import {
  csvOutputName,
  extractCsvFromDocument,
  type PdfToCsvResult,
} from "../../lib/pdf/pdfToCsv";
import {
  excelFileName,
  extractExcelFromDocument,
  type PdfToExcelResult,
} from "../../lib/pdf/pdfToExcel";
import { PdfLoadError } from "../../lib/pdf/loadPdf";
import { closePdfDocument, openPdfDocument } from "../../lib/pdf/pdfjs";
import type { ToolProgress as ToolProgressState } from "../../lib/tools/types";
import FileDropzone from "../files/FileDropzone";
import FileQueue from "../files/FileQueue";
import ResultPanel from "./ResultPanel";
import ToolPageHeader from "./ToolPageHeader";
import ToolProgress from "./ToolProgress";

type TableFormat = "excel" | "csv";
type TableResult = PdfToExcelResult | PdfToCsvResult;

type PdfTableToolPageProps = {
  format: TableFormat;
};

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_TABLE_FAILED_MESSAGE =
  "Something went wrong while extracting tables. Your original file was not changed.";
const MAX_PREVIEW_ROWS = 100;

function CellText({ value }: { value: string }) {
  return <>{value === "" ? "\u00A0" : value}</>;
}

export default function PdfTableToolPage({
  format,
}: PdfTableToolPageProps) {
  const tool = PDF_TOOLS.find(
    (item) =>
      item.slug === (format === "excel" ? "pdf-to-excel" : "pdf-to-csv"),
  )!;
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [result, setResult] = useState<TableResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const docRef = useRef<PDFDocumentProxy | null>(null);
  const validationRun = useRef(0);

  const processing = progress !== null;
  const unlocking = item?.status === "validating";
  const isReady = item?.status === "valid" && pageCount !== null;
  const isExcel = format === "excel";
  const previewHeading = isExcel ? "Spreadsheet preview" : "CSV preview";
  const actionLabel = isExcel ? "Convert to Excel" : "Convert to CSV";

  const destroyDoc = () => {
    const doc = docRef.current;
    docRef.current = null;
    if (doc) void closePdfDocument(doc);
  };

  useEffect(() => {
    return () => {
      validationRun.current += 1;
      destroyDoc();
    };
  }, []);

  const openSelectedFile = async (
    file: File,
    targetItem: QueueFile,
    run: number,
    passwordValue?: string,
  ) => {
    try {
      const doc = await openPdfDocument(file, passwordValue);
      if (validationRun.current !== run) {
        void closePdfDocument(doc);
        return;
      }
      if (doc.numPages < 1) {
        setItem((prev) =>
          prev && prev.id === targetItem.id
            ? { ...prev, status: "invalid", message: "This PDF has no pages." }
            : prev,
        );
        setPasswordRequired(false);
        return;
      }

      docRef.current = doc;
      setPageCount(doc.numPages);
      setItem((prev) =>
        prev && prev.id === targetItem.id
          ? { ...prev, status: "valid", message: undefined }
          : prev,
      );
      setPasswordRequired(false);
      setPassword("");
      setPasswordError(null);
    } catch (err) {
      if (validationRun.current !== run) return;

      if (err instanceof PdfLoadError && err.code === "encrypted") {
        setPasswordRequired(true);
        setPasswordError(null);
        setItem((prev) =>
          prev && prev.id === targetItem.id
            ? {
                ...prev,
                status: "invalid",
                message:
                  "This PDF is password-protected. Enter the password to continue.",
              }
            : prev,
        );
      } else if (err instanceof PdfLoadError && err.code === "wrong-password") {
        setPasswordRequired(true);
        setPasswordError(err.message);
        setItem((prev) =>
          prev && prev.id === targetItem.id
            ? { ...prev, status: "invalid", message: err.message }
            : prev,
        );
      } else {
        const message =
          err instanceof PdfLoadError ? err.message : READ_FAILED_MESSAGE;
        setPasswordRequired(false);
        setPasswordError(null);
        setItem((prev) =>
          prev && prev.id === targetItem.id
            ? { ...prev, status: "invalid", message }
            : prev,
        );
      }
      setPageCount(null);
    }
  };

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
    setPasswordRequired(false);
    setPassword("");
    setPasswordError(null);

    await openSelectedFile(file, nextItem, run);
  };

  const handleUnlock = async () => {
    const current = item;
    if (
      !current ||
      current.status === "valid" ||
      processing ||
      unlocking
    ) {
      return;
    }
    if (password === "") {
      setPasswordError("Enter the PDF password.");
      return;
    }

    const run = validationRun.current + 1;
    validationRun.current = run;
    destroyDoc();
    setItem((prev) =>
      prev && prev.id === current.id
        ? { ...prev, status: "validating", message: undefined }
        : prev,
    );
    setPageCount(null);
    setPasswordError(null);
    await openSelectedFile(current.file, current, run, password);
  };

  const handleRemove = () => {
    validationRun.current += 1;
    destroyDoc();
    setItem(null);
    setPageCount(null);
    setError(null);
    setPasswordRequired(false);
    setPassword("");
    setPasswordError(null);
  };

  const handleConvert = async () => {
    const doc = docRef.current;
    if (!item || !doc || !isReady || processing || pageCount === null) return;
    setError(null);
    setResult(null);

    const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
    const total = pages.length + 2;
    setProgress({ completed: 0, total, label: "Starting…" });
    try {
      const output: TableResult = isExcel
        ? await extractExcelFromDocument(
            doc,
            item.file.name,
            pages,
            setProgress,
          )
        : await extractCsvFromDocument(
            doc,
            item.file.name,
            pages,
            setProgress,
          );
      setResult(output);
      destroyDoc();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : CREATE_TABLE_FAILED_MESSAGE,
      );
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    destroyDoc();
    setItem(null);
    setPageCount(null);
    setResult(null);
    setProgress(null);
    setError(null);
    setPasswordRequired(false);
    setPassword("");
    setPasswordError(null);
  };

  const hint = !item
    ? "Choose a PDF file to extract tables from."
    : item.status === "invalid"
      ? passwordRequired
        ? null
        : "Remove or replace this file before extracting tables."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const outputName =
    item?.status === "valid" && pageCount !== null
      ? isExcel
        ? excelFileName(item.file.name)
        : csvOutputName(item.file.name, pageCount)
      : null;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        badge="Beta"
        notice="Tables are extracted on your device, not uploaded to a server."
      />

      {result ? (
        <div className="mt-8 space-y-6">
          <ResultPanel
            results={"results" in result ? result.results : [result]}
            zipName={"zipName" in result ? result.zipName : undefined}
            onReset={handleReset}
          />

          {result.emptyPages.length > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              No readable text was found on{" "}
              {result.emptyPages.length === 1
                ? `page ${result.emptyPages[0]}`
                : `pages ${result.emptyPages.join(", ")}`}
              , even with OCR. Try a clearer scan or check that{" "}
              {result.emptyPages.length === 1
                ? "the page is"
                : "the pages are"}{" "}
              not blank.
            </p>
          )}

          <section
            aria-labelledby="table-preview-heading"
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div>
              <h2
                id="table-preview-heading"
                className="text-base font-semibold text-slate-900"
              >
                {previewHeading}
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {result.pages.length}{" "}
                {result.pages.length === 1 ? "page" : "pages"},{" "}
                {result.rowCount.toLocaleString("en-US")}{" "}
                {result.rowCount === 1 ? "row" : "rows"}. Each extracted page
                becomes one {isExcel ? "worksheet" : "CSV file"}.
              </p>
            </div>

            <div className="mt-5 space-y-6">
              {result.pages.map((page) => {
                const previewRows = page.rows.slice(0, MAX_PREVIEW_ROWS);
                return (
                  <div key={page.pageNumber}>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Page {page.pageNumber}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {page.rows.length}{" "}
                        {page.rows.length === 1 ? "row" : "rows"}
                      </p>
                    </div>
                    <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                      <table className="min-w-full border-collapse text-left text-xs text-slate-700">
                        <caption className="sr-only">
                          Extracted table preview for page {page.pageNumber}
                        </caption>
                        <tbody>
                          {previewRows.map((row, rowIndex) => (
                            <tr
                              key={rowIndex}
                              className={
                                rowIndex === 0
                                  ? "bg-slate-50 font-medium text-slate-900"
                                  : "border-t border-slate-100"
                              }
                            >
                              {row.map((cell, cellIndex) => (
                                <td
                                  key={cellIndex}
                                  className="max-w-72 whitespace-pre-wrap break-words px-3 py-2 align-top"
                                >
                                  <CellText value={cell} />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {page.rows.length > MAX_PREVIEW_ROWS && (
                      <p className="mt-2 text-xs text-slate-500">
                        Showing the first {MAX_PREVIEW_ROWS} rows. The export
                        includes all {page.rows.length} rows.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          <div>
            <FileDropzone
              accepts={tool.accepts}
              disabled={processing || unlocking}
              onFilesSelected={handleFilesSelected}
            />
            <p className="mt-2 text-xs text-slate-500">
              Password-protected PDFs can be unlocked here with your password.
            </p>
          </div>

          {item && (
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                PDF to extract tables
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to extract tables"
                  onRemove={
                    processing || unlocking ? undefined : handleRemove
                  }
                />
              </div>
              {outputName && (
                <p className="mt-2 text-sm text-slate-600">
                  Output: {outputName}
                </p>
              )}
              {passwordRequired && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleUnlock();
                  }}
                  className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-4"
                >
                  <label
                    htmlFor="pdf-password"
                    className="block text-sm font-medium text-amber-950"
                  >
                    PDF password
                  </label>
                  <p
                    id="pdf-password-hint"
                    className="mt-1 text-xs text-amber-900"
                  >
                    Used only in this tab. Your password is never uploaded or
                    saved.
                  </p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input
                      id="pdf-password"
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setPasswordError(null);
                      }}
                      disabled={unlocking}
                      aria-invalid={passwordError ? true : undefined}
                      aria-describedby={
                        passwordError
                          ? "pdf-password-hint pdf-password-error"
                          : "pdf-password-hint"
                      }
                      placeholder="Enter the PDF password"
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={unlocking || password.length === 0}
                      className="shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
                    >
                      {unlocking ? "Unlocking…" : "Unlock PDF"}
                    </button>
                  </div>
                  {passwordError && (
                    <p
                      id="pdf-password-error"
                      role="alert"
                      className="mt-2 text-sm text-red-700"
                    >
                      {passwordError}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}

          <section
            aria-labelledby="table-tool-limits-heading"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <h2
              id="table-tool-limits-heading"
              className="text-sm font-semibold text-amber-900"
            >
              Beta limitations
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                Works best with simple tables that repeat the same columns on
                each row.
              </li>
              <li>
                Scanned pages use OCR on your device. OCR works best with clear,
                straight pages.
              </li>
              <li>
                Merged cells, wrapped text, and pages with several tables may
                need cleanup after export.
              </li>
              <li>OCR can be slow on long documents and low-memory devices.</li>
            </ul>
          </section>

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
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Extracting tables…" : actionLabel}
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
