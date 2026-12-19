import { useEffect, useRef, useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import {
  DOCX_FAILED_MESSAGE,
  DOCX_INVALID_MESSAGE,
  DocxToPdfError,
  docxFileName,
  docxToPdf,
  getDocxMemoryWarning,
  validateDocxFile,
} from "../../lib/docx/docxToPdf";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import type { ToolProgress as ToolProgressState } from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "docx-to-pdf")!;

export default function DocxToPdfPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [result, setResult] = useState<Awaited<
    ReturnType<typeof docxToPdf>
  > | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const validationRun = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid";
  const memoryWarning =
    pageCount !== null ? getDocxMemoryWarning(pageCount) : null;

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
      await validateDocxFile(file);
      if (validationRun.current !== run) return;
      setItem((prev) =>
        prev && prev.id === nextItem.id
          ? { ...prev, status: "valid", message: undefined }
          : prev,
      );
    } catch (err) {
      if (validationRun.current !== run) return;
      const message =
        err instanceof DocxToPdfError ? err.message : DOCX_INVALID_MESSAGE;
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

  const handleConvert = async () => {
    if (!item || !isReady || processing) return;
    setError(null);
    setResult(null);
    setPageCount(null);
    setProgress({ completed: 0, total: 0, label: "Starting…" });
    try {
      const output = await docxToPdf(item.file, {
        onProgress: setProgress,
        onPageCount: setPageCount,
      });
      setResult(output);
    } catch (err) {
      setError(err instanceof Error ? err.message : DOCX_FAILED_MESSAGE);
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    setItem(null);
    setPageCount(null);
    setResult(null);
    setProgress(null);
    setError(null);
  };

  const hint = !item
    ? "Choose a DOCX file to convert."
    : item.status === "invalid"
      ? "Remove or replace this file before converting."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        badge="Beta"
        notice="Your DOCX is converted on your device, not uploaded to a server."
      />

      {result ? (
        <div className="mt-8 space-y-4">
          <ResultPanel
            results={[result]}
            originalSize={item?.file.size}
            onReset={handleReset}
          />
          <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            Pages are JPEG images; text is not selectable. The original DOCX was
            not changed.
          </p>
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
              Only .docx files are supported. Legacy .doc files are not
              supported.
            </p>
          </div>

          {item && (
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                DOCX to convert
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="DOCX to convert"
                  onRemove={processing ? undefined : handleRemove}
                />
              </div>
              {item.status === "valid" && (
                <p className="mt-2 text-sm text-slate-600">
                  Output: {docxFileName(item.file.name)}
                </p>
              )}
            </div>
          )}

          <section
            aria-labelledby="docx-limits-heading"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <h2
              id="docx-limits-heading"
              className="text-sm font-semibold text-amber-900"
            >
              Beta limitations — read before converting
            </h2>
            <p className="mt-2">
              Pages are saved as JPEG images, so text is not selectable and
              links, bookmarks, and form fields are not included.
            </p>
            <p className="mt-2 font-medium">Supported in this Beta:</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>
                Paragraphs, headings, bold/italic/underline, and basic font
                sizes and colors
              </li>
              <li>Simple tables and inline PNG/JPEG images</li>
              <li>Text headers and footers</li>
              <li>
                Manual or saved page breaks on A4 or Letter pages, portrait or
                landscape
              </li>
            </ul>
            <p className="mt-2 font-medium">
              May not match Word or may be lost:
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>
                Tables, fonts, and font substitution (fonts come from your
                browser and OS)
              </li>
              <li>
                Headers, footers, and fields (page number fields such as PAGE
                and TOTAL_PAGES render blank)
              </li>
              <li>
                Page breaks: only manual or saved breaks are honored. Documents
                without saved page breaks are rejected instead of producing
                clipped or oversized pages.
              </li>
              <li>
                Equations, floating objects and text boxes, charts, tracked
                changes, and comments
              </li>
            </ul>
            <p className="mt-2">
              Files over 25 MB or more than 100 pages are rejected. External
              links and linked images are stripped; nothing is uploaded.
            </p>
          </section>

          {memoryWarning && (
            <p
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
            >
              {memoryWarning}
            </p>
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
              onClick={handleConvert}
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Converting…" : "Convert to PDF"}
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
