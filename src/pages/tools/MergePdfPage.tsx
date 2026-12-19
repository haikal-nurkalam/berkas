import { useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import { PdfLoadError, validatePdfFile } from "../../lib/pdf/loadPdf";
import { mergePdfFiles } from "../../lib/pdf/mergePdf";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "merge-pdf")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";

export default function MergePdfPage() {
  const [items, setItems] = useState<QueueFile[]>([]);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const processing = progress !== null;
  const hasInvalid = items.some((item) => item.status === "invalid");
  const isValidating = items.some(
    (item) => item.status === "pending" || item.status === "validating",
  );
  const canMerge =
    items.length >= 2 &&
    !hasInvalid &&
    !isValidating &&
    items.every((item) => item.status === "valid");

  const validateItems = async (newItems: QueueFile[]) => {
    for (const item of newItems) {
      try {
        await validatePdfFile(item.file);
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: "valid", message: undefined }
              : entry,
          ),
        );
      } catch (err) {
        const message =
          err instanceof PdfLoadError ? err.message : READ_FAILED_MESSAGE;
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: "invalid", message }
              : entry,
          ),
        );
      }
    }
  };

  const handleFilesSelected = (files: File[]) => {
    const newItems = files.map((file) => ({
      ...createQueueFile(file),
      status: "validating" as const,
    }));
    setItems((prev) => [...prev, ...newItems]);
    setError(null);
    void validateItems(newItems);
  };

  const handleRemove = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMove = (id: string, direction: "up" | "down") => {
    setItems((prev) => {
      const index = prev.findIndex((item) => item.id === id);
      const target = direction === "up" ? index - 1 : index + 1;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleMerge = async () => {
    if (!canMerge || processing) return;
    setError(null);
    setProgress({ completed: 0, total: items.length + 1, label: "Starting…" });
    try {
      const merged = await mergePdfFiles(
        items.map((item) => item.file),
        setProgress,
      );
      setResult(merged);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while creating the PDF. Your original file was not changed.",
      );
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    setItems([]);
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = isValidating
    ? "Checking your files…"
    : items.length < 2
      ? "Select at least two PDF files to merge."
      : hasInvalid
        ? "Remove or replace files that need attention before merging."
        : null;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="Files are read and merged on your device, not uploaded to a server."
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
              multiple
              disabled={processing}
              onFilesSelected={handleFilesSelected}
            />
            <p className="mt-2 text-xs text-slate-500">
              Password-protected PDFs are not supported yet.
            </p>
          </div>

          {items.length > 0 && (
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Files to merge
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Files are merged in this order. Use the arrows to reorder.
              </p>
              <div className="mt-3">
                <FileQueue
                  items={items}
                  label="Files to merge"
                  onRemove={processing ? undefined : handleRemove}
                  onMove={processing ? undefined : handleMove}
                />
              </div>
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
              onClick={handleMerge}
              disabled={!canMerge || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Merging…" : "Merge PDF"}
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
