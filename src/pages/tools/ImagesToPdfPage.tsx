import { useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import {
  ImageDecodeError,
  MAX_MARGIN_MM,
  imagesToPdf,
  validateImageFile,
  type Orientation,
  type PageSize,
} from "../../lib/pdf/imagesToPdf";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "images-to-pdf")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this image. Your original file was not changed.";
const CREATE_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

export default function ImagesToPdfPage() {
  const [items, setItems] = useState<QueueFile[]>([]);
  const [pageSize, setPageSize] = useState<PageSize>("original");
  const [orientation, setOrientation] = useState<Orientation>("auto");
  const [marginMm, setMarginMm] = useState(0);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const processing = progress !== null;
  const hasInvalid = items.some((item) => item.status === "invalid");
  const isValidating = items.some(
    (item) => item.status === "pending" || item.status === "validating",
  );
  const canConvert =
    items.length >= 1 &&
    !hasInvalid &&
    !isValidating &&
    items.every((item) => item.status === "valid");

  const validateItems = async (newItems: QueueFile[]) => {
    for (const item of newItems) {
      try {
        await validateImageFile(item.file);
        setItems((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: "valid", message: undefined }
              : entry,
          ),
        );
      } catch (err) {
        const message =
          err instanceof ImageDecodeError ? err.message : READ_FAILED_MESSAGE;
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

  const handleConvert = async () => {
    if (!canConvert || processing) return;
    setError(null);
    setResult(null);
    setProgress({ completed: 0, total: items.length + 1, label: "Starting…" });
    try {
      const output = await imagesToPdf(
        items.map((item) => item.file),
        { pageSize, orientation, marginMm },
        setProgress,
      );
      setResult(output);
    } catch (err) {
      setError(err instanceof Error ? err.message : CREATE_FAILED_MESSAGE);
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    setItems([]);
    setPageSize("original");
    setOrientation("auto");
    setMarginMm(0);
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = isValidating
    ? "Checking your images…"
    : items.length === 0
      ? "Choose at least one image to convert."
      : hasInvalid
        ? "Remove or replace images that need attention before converting."
        : null;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="Images are read and combined into a PDF on your device, not uploaded to a server."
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
              Transparent PNG and WebP areas stay transparent; most PDF viewers
              show them as white. WebP images are converted to PNG locally.
            </p>
          </div>

          {items.length > 0 && (
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Images to include
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Images become pages in this order. Use the arrows to reorder.
              </p>
              <div className="mt-3">
                <FileQueue
                  items={items}
                  label="Images to include"
                  onRemove={processing ? undefined : handleRemove}
                  onMove={processing ? undefined : handleMove}
                />
              </div>
            </div>
          )}

          <fieldset
            disabled={processing}
            className="rounded-xl border border-slate-200 bg-white p-4 disabled:opacity-60"
          >
            <legend className="px-1 text-sm font-semibold text-slate-900">
              Page settings
            </legend>
            <div className="mt-2 grid gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="images-page-size"
                  className="block text-sm font-medium text-slate-800"
                >
                  Page size
                </label>
                <select
                  id="images-page-size"
                  value={pageSize}
                  onChange={(event) =>
                    setPageSize(event.target.value as PageSize)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600"
                >
                  <option value="original">Original</option>
                  <option value="a4">A4</option>
                  <option value="letter">Letter</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="images-orientation"
                  className="block text-sm font-medium text-slate-800"
                >
                  Orientation
                </label>
                <select
                  id="images-orientation"
                  value={orientation}
                  disabled={pageSize === "original"}
                  onChange={(event) =>
                    setOrientation(event.target.value as Orientation)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  <option value="auto">Auto</option>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="images-margin"
                  className="block text-sm font-medium text-slate-800"
                >
                  Margin (mm)
                </label>
                <input
                  id="images-margin"
                  type="number"
                  min={0}
                  max={MAX_MARGIN_MM}
                  step={1}
                  value={marginMm}
                  onChange={(event) =>
                    setMarginMm(Number(event.target.value) || 0)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600"
                />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {pageSize === "original"
                ? "Original uses each image's pixel size at 72 DPI; orientation follows the image."
                : "Auto orientation matches each image's shape; images are scaled to fit and centered."}
            </p>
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
              disabled={!canConvert || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Creating PDF…" : "Convert to PDF"}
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
