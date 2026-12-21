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
  excelFileName,
  extractExcelFromDocument,
  type PdfToExcelResult,
} from "../../lib/pdf/pdfToExcel";
import { closePdfDocument, openPdfDocument } from "../../lib/pdf/pdfjs";
import type { ToolProgress as ToolProgressState } from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "pdf-to-excel")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_EXCEL_FAILED_MESSAGE =
  "Something went wrong while extracting tables. Your original file was not changed.";
const MAX_PREVIEW_ROWS = 100;

function CellText({ value }: { value: string }) {
  return <>{value === "" ? "\u00A0" : value}</>;
}

export default function PdfToExcelPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [result, setResult] = useState<PdfToExcelResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      destroyDoc();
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

  const handleConvert = async () => {
    const doc = docRef.current;
    if (!item || !doc || !isReady || processing || pageCount === null) return;
    setError(null);
    setResult(null);

    const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
    const total = pages.length + 2;
    setProgress({ completed: 0, total, label: "Starting…" });
    try {
      const output = await extractExcelFromDocument(
        doc,
        item.file.name,
        pages,
        setProgress,
      );
      setResult(output);
      destroyDoc();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : CREATE_EXCEL_FAILED_MESSAGE,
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
  };

  const hint = !item
    ? "Choose a PDF file to extract tables from."
    : item.status === "invalid"
      ? "Remove or replace this file before extracting tables."
      : item.status !== "valid"
        ? "Checking your file…"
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
          <ResultPanel results={[result]} onReset={handleReset} />

          {result.emptyPages.length > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              No selectable text was found on{" "}
              {result.emptyPages.length === 1
                ? `page ${result.emptyPages[0]}`
                : `pages ${result.emptyPages.join(", ")}`}
              . Scanned pages need OCR, which is not supported yet.
            </p>
          )}

          <section
            aria-labelledby="spreadsheet-preview-heading"
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div>
              <h2
                id="spreadsheet-preview-heading"
                className="text-base font-semibold text-slate-900"
              >
                Spreadsheet preview
              </h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {result.pages.length}{" "}
                {result.pages.length === 1 ? "page" : "pages"},{" "}
                {result.rowCount.toLocaleString("en-US")}{" "}
                {result.rowCount === 1 ? "row" : "rows"}. Each page becomes one
                worksheet.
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
                        Showing the first {MAX_PREVIEW_ROWS} rows. The workbook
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
                PDF to extract tables
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to extract tables"
                  onRemove={processing ? undefined : handleRemove}
                />
              </div>
              {item.status === "valid" && (
                <p className="mt-2 text-sm text-slate-600">
                  Output: {excelFileName(item.file.name)}
                </p>
              )}
            </div>
          )}

          <section
            aria-labelledby="excel-limits-heading"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <h2
              id="excel-limits-heading"
              className="text-sm font-semibold text-amber-900"
            >
              Beta limitations
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                Works best with simple tables that repeat the same columns on
                each row.
              </li>
              <li>Scanned pages need OCR, which is not supported yet.</li>
              <li>
                Merged cells, wrapped text, and pages with several tables may
                need cleanup in Excel.
              </li>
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
              {processing ? "Extracting tables…" : "Convert to Excel"}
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
