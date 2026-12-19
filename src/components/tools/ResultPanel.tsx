import { useId, useState } from "react";
import {
  downloadBlob,
  downloadZip,
  getSizeChangePercent,
} from "../../lib/download/download";
import { formatFileSize } from "../../lib/files/format";
import type { ToolResult } from "../../lib/tools/types";

type ResultPanelProps = {
  results: ToolResult[];
  originalSize?: number;
  zipName?: string;
  onReset?: () => void;
};

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-5"
    >
      <path d="m5 12 4 4 10-10" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-4"
    >
      <path d="M12 4v11" />
      <path d="m7 11 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function FileIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-5"
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </svg>
  );
}

function pageLabel(count: number): string {
  return `${count} ${count === 1 ? "page" : "pages"}`;
}

export default function ResultPanel({
  results,
  originalSize,
  zipName = "yoo-pdf-output.zip",
  onReset,
}: ResultPanelProps) {
  const headingId = useId();
  const [zipping, setZipping] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (results.length === 0) return null;

  const isMultiple = results.length > 1;
  const totalSize = results.reduce((sum, result) => sum + result.size, 0);
  const changePercent =
    originalSize !== undefined
      ? getSizeChangePercent(originalSize, totalSize)
      : null;

  const handleZip = async () => {
    setZipping(true);
    setError(null);
    try {
      await downloadZip(results, zipName);
    } catch {
      setError("Could not create the ZIP file. Try downloading files one by one.");
    } finally {
      setZipping(false);
    }
  };

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-slate-200 bg-white p-5"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="rounded-full bg-emerald-50 p-2 text-emerald-700"
        >
          <CheckIcon />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="text-base font-semibold text-slate-900">
            {isMultiple ? "Your files are ready" : "Your file is ready"}
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Saved on your device. Nothing was uploaded.
          </p>
        </div>
        {isMultiple && (
          <button
            type="button"
            onClick={handleZip}
            disabled={zipping}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-wait disabled:bg-slate-400"
          >
            <DownloadIcon />
            {zipping ? "Preparing ZIP…" : "Download all (.zip)"}
          </button>
        )}
      </div>

      {originalSize !== undefined && changePercent !== null && (
        <dl className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3">
          <div>
            <dt className="text-xs text-slate-500">Original size</dt>
            <dd className="mt-0.5 text-sm font-semibold text-slate-900">
              {formatFileSize(originalSize)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Result size</dt>
            <dd className="mt-0.5 text-sm font-semibold text-slate-900">
              {formatFileSize(totalSize)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Change</dt>
            <dd
              className={`mt-0.5 text-sm font-semibold ${
                changePercent > 0
                  ? "text-emerald-700"
                  : changePercent < 0
                    ? "text-amber-700"
                    : "text-slate-900"
              }`}
            >
              {changePercent > 0
                ? `${changePercent}% smaller`
                : changePercent < 0
                  ? `${Math.abs(changePercent)}% larger`
                  : "Same size"}
            </dd>
          </div>
        </dl>
      )}

      {changePercent !== null && changePercent < 0 && (
        <p className="mt-2 text-sm text-amber-800">
          The output is larger than the original file.
        </p>
      )}

      <ul className="mt-4 space-y-2">
        {results.map((result, index) => (
          <li
            key={`${result.fileName}-${index}`}
            className="flex flex-col gap-3 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span
                aria-hidden="true"
                className="shrink-0 rounded-md bg-slate-100 p-2 text-slate-600"
              >
                <FileIcon />
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-sm font-medium text-slate-900"
                  title={result.fileName}
                >
                  {result.fileName}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatFileSize(result.size)}
                  {result.pageCount !== undefined &&
                    ` · ${pageLabel(result.pageCount)}`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => downloadBlob(result.blob, result.fileName)}
              aria-label={`Download ${result.fileName}`}
              className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                isMultiple
                  ? "border border-slate-300 text-slate-800 hover:bg-slate-50"
                  : "bg-slate-900 text-white hover:bg-slate-700"
              }`}
            >
              <DownloadIcon />
              Download
            </button>
          </li>
        ))}
      </ul>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {onReset && (
        <div className="mt-4">
          <button
            type="button"
            onClick={onReset}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Process another file
          </button>
        </div>
      )}
    </section>
  );
}
