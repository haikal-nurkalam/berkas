import { useRef, useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import { PdfLoadError } from "../../lib/pdf/loadPdf";
import {
  inspectPdfMetadata,
  removePdfMetadata,
  type MetadataField,
  type PdfMetadataReport,
  type RemoveMetadataResult,
} from "../../lib/pdf/removePdfMetadata";
import type { ToolProgress as ToolProgressState } from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "remove-pdf-metadata")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

function MetadataList({ fields }: { fields: MetadataField[] }) {
  return (
    <dl className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
      {fields.map((field) => (
        <div
          key={field.key}
          className="grid gap-1 px-3 py-2 sm:grid-cols-[10rem_1fr] sm:gap-3"
        >
          <dt className="text-xs font-medium text-slate-500 sm:text-sm">
            {field.label}
          </dt>
          <dd className="break-words text-sm text-slate-900">{field.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function RemoveMetadataPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [report, setReport] = useState<PdfMetadataReport | null>(null);
  const [result, setResult] = useState<RemoveMetadataResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const validationRun = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && report !== null;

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
    setReport(null);
    setResult(null);
    setError(null);

    try {
      const metadata = await inspectPdfMetadata(file);
      if (validationRun.current !== run) return;
      setReport(metadata);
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
    setReport(null);
    setError(null);
  };

  const handleClean = async () => {
    if (!item || !isReady || processing) return;
    setError(null);
    setResult(null);
    setProgress({ completed: 0, total: 5, label: "Starting…" });
    try {
      const output = await removePdfMetadata(item.file, setProgress);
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
    setReport(null);
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = !item
    ? "Choose a PDF file to clean."
    : item.status === "invalid"
      ? "Remove or replace this file before cleaning."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const hasMetadata =
    report !== null && (report.fields.length > 0 || report.hasXmp);

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="Metadata is removed on your device, not uploaded to a server."
      />

      {result ? (
        <div className="mt-8 space-y-4">
          <ResultPanel results={[result]} onReset={handleReset} />
          <section
            aria-labelledby="removed-metadata-heading"
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <h2
              id="removed-metadata-heading"
              className="text-base font-semibold text-slate-900"
            >
              Removed from this copy
            </h2>
            {result.removed.length > 0 || result.removedXmp ? (
              <>
                <MetadataList fields={result.removed} />
                {result.removedXmp && (
                  <p className="mt-2 text-sm text-slate-600">
                    XMP metadata packet: removed
                  </p>
                )}
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                No supported metadata fields were found in this PDF. The copy
                was still saved without document info fields.
              </p>
            )}
            <p className="mt-3 text-xs text-slate-500">
              Visible page content is not changed. This does not remove every
              possible hidden object, such as attachments, annotations, form
              data, or embedded scripts.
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
                PDF to clean
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to clean"
                  onRemove={processing ? undefined : handleRemove}
                />
              </div>
            </div>
          )}

          {report && (
            <section
              aria-labelledby="found-metadata-heading"
              className="rounded-xl border border-slate-200 bg-white p-4"
            >
              <h2
                id="found-metadata-heading"
                className="text-base font-semibold text-slate-900"
              >
                Metadata found
              </h2>
              {hasMetadata ? (
                <>
                  {report.fields.length > 0 && (
                    <MetadataList fields={report.fields} />
                  )}
                  {report.hasXmp && (
                    <p className="mt-2 text-sm text-slate-600">
                      XMP metadata packet: present
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm text-slate-600">
                  No supported metadata fields were found in this PDF.
                </p>
              )}
              <p className="mt-3 text-xs text-slate-500">
                Removing metadata clears document info fields (title, author,
                subject, keywords, creator, producer, and dates) and any XMP
                metadata packet. Visible page content is not changed, and not
                every possible hidden object is removed.
              </p>
            </section>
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
              onClick={handleClean}
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Removing metadata…" : "Remove metadata"}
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
