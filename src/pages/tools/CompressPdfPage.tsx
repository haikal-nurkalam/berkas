import { useEffect, useRef, useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { formatFileSize } from "../../lib/files/format";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import {
  COMPRESS_FAILED_MESSAGE,
  COMPRESS_PRESETS,
  RASTER_WARNING_MESSAGE,
  compressPdf,
  compressedFileName,
  getCompressMemoryWarning,
  isRasterPreset,
  type CompressPdfResult,
  type CompressPreset,
} from "../../lib/pdf/compressPdf";
import { PdfLoadError, validatePdfFile } from "../../lib/pdf/loadPdf";
import type { ToolProgress as ToolProgressState } from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "compress-pdf")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";

export default function CompressPdfPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [preset, setPreset] = useState<CompressPreset>("lossless");
  const [result, setResult] = useState<CompressPdfResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const validationRun = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && pageCount !== null;
  const memoryWarning =
    pageCount !== null ? getCompressMemoryWarning(preset, pageCount) : null;

  useEffect(() => {
    return () => {
      validationRun.current += 1;
    };
  }, []);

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
      if (count < 1) {
        setItem((prev) =>
          prev && prev.id === nextItem.id
            ? { ...prev, status: "invalid", message: "This PDF has no pages." }
            : prev,
        );
        return;
      }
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
    setItem(null);
    setPageCount(null);
    setError(null);
  };

  const handleCompress = async () => {
    if (!item || !isReady || processing) return;
    setError(null);
    setResult(null);
    setProgress({ completed: 0, total: 0, label: "Starting…" });
    try {
      const output = await compressPdf(item.file, preset, setProgress);
      setResult(output);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : COMPRESS_FAILED_MESSAGE,
      );
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    setItem(null);
    setPageCount(null);
    setPreset("lossless");
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = !item
    ? "Choose a PDF file to compress."
    : item.status === "invalid"
      ? "Remove or replace this file before compressing."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  const changeLabel = result
    ? result.size === result.originalSize
      ? "Same size"
      : result.reductionPercent < 0
        ? `${Math.abs(result.reductionPercent)}% larger`
        : "Less than 1% larger"
    : "";

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="Your PDF is compressed on your device, not uploaded to a server."
      />

      {result ? (
        result.smaller ? (
          <div className="mt-8 space-y-4">
            <ResultPanel
              results={[result]}
              originalSize={result.originalSize}
              onReset={handleReset}
            />
            <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
              {result.textSelectable
                ? "Text remains selectable in this PDF."
                : "Pages are JPEG images; text is no longer selectable."}
            </p>
          </div>
        ) : (
          <section
            aria-labelledby="no-smaller-heading"
            className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-5"
          >
            <h2
              id="no-smaller-heading"
              className="text-base font-semibold text-amber-900"
            >
              No smaller output
            </h2>
            <p className="mt-1 text-sm text-amber-900">
              This preset did not make the file smaller. Your original file is
              unchanged, and the larger output was not kept.
            </p>
            <dl className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-white/70 p-3">
              <div>
                <dt className="text-xs text-amber-800">Original size</dt>
                <dd className="mt-0.5 text-sm font-semibold text-amber-950">
                  {formatFileSize(result.originalSize)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-amber-800">Result size</dt>
                <dd className="mt-0.5 text-sm font-semibold text-amber-950">
                  {formatFileSize(result.size)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-amber-800">Change</dt>
                <dd className="mt-0.5 text-sm font-semibold text-amber-950">
                  {changeLabel}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-amber-900">
              {result.textSelectable
                ? "Text remains selectable in your original file."
                : "For text-based PDFs, try Lossless cleanup or keep the original file."}
            </p>
            <button
              type="button"
              onClick={handleReset}
              className="mt-4 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              Process another file
            </button>
          </section>
        )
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
                PDF to compress
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to compress"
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
              Compression preset
            </legend>

            <div className="mt-2 space-y-2">
              {COMPRESS_PRESETS.map((option) => (
                <label
                  key={option.value}
                  className="flex items-start gap-3 text-sm text-slate-800"
                >
                  <input
                    type="radio"
                    name="compress-preset"
                    checked={preset === option.value}
                    onChange={() => {
                      setPreset(option.value);
                      setError(null);
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">{option.label}</span>
                    <span className="block text-slate-600">
                      {option.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>

            {isRasterPreset(preset) && (
              <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {RASTER_WARNING_MESSAGE}
              </p>
            )}

            {memoryWarning && (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                {memoryWarning}
              </p>
            )}

            {item && (
              <p className="mt-4 text-sm text-slate-600">
                Output: {compressedFileName(item.file.name)}
              </p>
            )}

            <div className="mt-3 space-y-1 text-xs text-slate-500">
              <p>
                Lossless cleanup removes metadata only; it cannot recompress
                embedded images or fonts without rasterizing.
              </p>
              <p>
                Rasterize presets convert pages to JPEG images at 80% quality
                on a white background. Your original file is never changed.
              </p>
              <p>
                A result is only offered when it is smaller than the original
                file.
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
              onClick={handleCompress}
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Compressing…" : "Compress PDF"}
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
