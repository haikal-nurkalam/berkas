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
  NO_PAGES_MESSAGE,
  deletePage,
  duplicatePage,
  initialPages,
  movePage,
  organizePdfFile,
  rotatePage,
  type OrganizePage,
} from "../../lib/pdf/organizePdf";
import {
  closePdfDocument,
  openPdfDocument,
  renderPdfThumbnail,
} from "../../lib/pdf/pdfjs";
import type {
  ToolProgress as ToolProgressState,
  ToolResult,
} from "../../lib/tools/types";

const tool = PDF_TOOLS.find((item) => item.slug === "organize-pdf")!;

const READ_FAILED_MESSAGE =
  "Something went wrong while reading this PDF. Your original file was not changed.";

type ThumbState = "pending" | "ready" | "failed";

type IconName = "left" | "right" | "rotate" | "duplicate" | "delete";

function ActionIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, string[]> = {
    left: ["M19 12H5", "m11 6-6 6 6 6"],
    right: ["M5 12h14", "m13 6 6 6-6 6"],
    rotate: ["M21 12a9 9 0 1 1-3-6.7", "M21 3v6h-6"],
    duplicate: [
      "M9 9h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z",
      "M5 15H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1",
    ],
    delete: [
      "M4 7h16",
      "M10 11v6",
      "M14 11v6",
      "M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12",
      "M9 7V4h6v3",
    ],
  };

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
      {paths[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export default function OrganizePdfPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pages, setPages] = useState<OrganizePage[] | null>(null);
  const [thumbState, setThumbState] = useState<Record<string, ThumbState>>({});
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [progress, setProgress] = useState<ToolProgressState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const docRef = useRef<PDFDocumentProxy | null>(null);
  const canvasesRef = useRef(new Map<string, HTMLCanvasElement>());
  const renderedRef = useRef(new Map<string, string>());
  const validationRun = useRef(0);
  const renderToken = useRef(0);

  const processing = progress !== null;
  const isReady = item?.status === "valid" && pages !== null && pages.length > 0;

  const destroyDoc = () => {
    renderToken.current += 1;
    const doc = docRef.current;
    docRef.current = null;
    if (doc) void closePdfDocument(doc);
  };

  useEffect(() => {
    return () => {
      validationRun.current += 1;
      renderToken.current += 1;
      const doc = docRef.current;
      docRef.current = null;
      if (doc) void closePdfDocument(doc);
    };
  }, []);

  useEffect(() => {
    const doc = docRef.current;
    if (!doc || !pages) return;

    const token = ++renderToken.current;
    let cancelled = false;

    void (async () => {
      for (const entry of pages) {
        if (cancelled || renderToken.current !== token) return;
        const signature = `${entry.sourcePage}:${entry.rotation}`;
        if (renderedRef.current.get(entry.id) === signature) continue;
        const canvas = canvasesRef.current.get(entry.id);
        if (!canvas) continue;

        try {
          await renderPdfThumbnail(doc, entry.sourcePage, canvas, {
            maxWidth: 150,
            maxHeight: 170,
            extraRotation: entry.rotation,
            pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
          });
          if (cancelled || renderToken.current !== token) return;
          renderedRef.current.set(entry.id, signature);
          setThumbState((prev) => ({ ...prev, [entry.id]: "ready" }));
        } catch {
          if (cancelled || renderToken.current !== token) return;
          setThumbState((prev) => ({ ...prev, [entry.id]: "failed" }));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pages]);

  const handleFilesSelected = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    const run = validationRun.current + 1;
    validationRun.current = run;
    destroyDoc();
    renderedRef.current.clear();

    const nextItem: QueueFile = {
      ...createQueueFile(file),
      status: "validating",
    };
    setItem(nextItem);
    setPageCount(null);
    setPages(null);
    setThumbState({});
    setResult(null);
    setError(null);
    setDragIndex(null);
    setDragOverIndex(null);

    try {
      const { pageCount: count } = await validatePdfFile(file);
      if (validationRun.current !== run) return;
      if (count < 1) {
        setItem((prev) =>
          prev && prev.id === nextItem.id
            ? {
                ...prev,
                status: "invalid",
                message: "This PDF has no pages to organize.",
              }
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
      setPages(initialPages(count));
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
      setPages(null);
    }
  };

  const handleRemove = () => {
    validationRun.current += 1;
    destroyDoc();
    renderedRef.current.clear();
    setItem(null);
    setPageCount(null);
    setPages(null);
    setThumbState({});
    setError(null);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleRotate = (id: string) => {
    setPages((prev) => (prev ? rotatePage(prev, id) : prev));
  };

  const handleDuplicate = (id: string) => {
    setPages((prev) => (prev ? duplicatePage(prev, id) : prev));
  };

  const handleDelete = (id: string) => {
    setPages((prev) => (prev ? deletePage(prev, id) : prev));
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    setPages((prev) => (prev ? movePage(prev, fromIndex, toIndex) : prev));
  };

  const handleSave = async () => {
    if (!item || !pages || pages.length === 0 || processing) return;
    setError(null);
    setResult(null);
    setProgress({ completed: 0, total: pages.length + 2, label: "Starting…" });
    try {
      const output = await organizePdfFile(item.file, pages, setProgress);
      setResult(output);
      destroyDoc();
    } catch (err) {
      setError(err instanceof Error ? err.message : NO_PAGES_MESSAGE);
    } finally {
      setProgress(null);
    }
  };

  const handleReset = () => {
    validationRun.current += 1;
    destroyDoc();
    renderedRef.current.clear();
    setItem(null);
    setPageCount(null);
    setPages(null);
    setThumbState({});
    setResult(null);
    setProgress(null);
    setError(null);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const hint = !item
    ? "Choose a PDF file to organize."
    : item.status === "invalid"
      ? "Remove or replace this file before organizing."
      : item.status !== "valid"
        ? "Checking your file…"
        : null;

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader
        tool={tool}
        notice="PDF pages are rearranged on your device, not uploaded to a server."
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
                PDF to organize
              </h2>
              <div className="mt-3">
                <FileQueue
                  items={[item]}
                  label="PDF to organize"
                  onRemove={processing ? undefined : handleRemove}
                />
              </div>
              {pageCount !== null && (
                <p className="mt-2 text-sm text-slate-600">
                  This PDF has {pageCount} {pageCount === 1 ? "page" : "pages"}.
                  {pages && (
                    <>
                      {" "}
                      Output will have {pages.length}{" "}
                      {pages.length === 1 ? "page" : "pages"}.
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {pages && pages.length > 0 && (
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Pages
                </h2>
                <p className="text-xs text-slate-500">
                  Drag a page to reorder, or use the arrow buttons. Rotate turns
                  a page 90° clockwise.
                </p>
              </div>

              <ul
                aria-label="Pages to organize"
                className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3"
              >
                {pages.map((entry, index) => {
                  const state = thumbState[entry.id] ?? "pending";
                  const isDragging = dragIndex === index;
                  const isDragOver =
                    dragOverIndex === index && dragIndex !== index;

                  return (
                    <li
                      key={entry.id}
                      draggable={!processing}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", String(index));
                        setDragIndex(index);
                      }}
                      onDragOver={(event) => {
                        if (dragIndex === null) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "move";
                        setDragOverIndex(index);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const raw = event.dataTransfer.getData("text/plain");
                        const from = raw === "" ? dragIndex : Number(raw);
                        if (from !== null && Number.isInteger(from)) {
                          handleMove(from, index);
                        }
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDragOverIndex(null);
                      }}
                      className={`flex flex-col rounded-xl border bg-white p-3 transition-shadow ${
                        isDragOver
                          ? "border-blue-500 ring-2 ring-blue-200"
                          : "border-slate-200"
                      } ${isDragging ? "opacity-50" : ""}`}
                    >
                      <div className="flex h-44 items-center justify-center rounded-lg bg-slate-50 p-2">
                        <canvas
                          ref={(node) => {
                            if (node) {
                              canvasesRef.current.set(entry.id, node);
                            } else {
                              canvasesRef.current.delete(entry.id);
                            }
                          }}
                          role="img"
                          aria-label={`Thumbnail of page ${index + 1}`}
                          className={
                            state === "ready"
                              ? "max-h-full max-w-full rounded border border-slate-200 bg-white shadow-sm"
                              : "hidden"
                          }
                        />
                        {state !== "ready" && (
                          <span className="text-xs text-slate-500">
                            {state === "failed"
                              ? "Preview unavailable"
                              : "Rendering…"}
                          </span>
                        )}
                      </div>

                      <div className="mt-2 flex items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          Page {index + 1}
                        </p>
                        <p className="text-xs text-slate-500">
                          From page {entry.sourcePage}
                          {entry.rotation ? ` · ${entry.rotation}°` : ""}
                        </p>
                      </div>

                      <div className="mt-2 flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleMove(index, index - 1)}
                          disabled={processing || index === 0}
                          aria-label={`Move page ${index + 1} left`}
                          title="Move left"
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ActionIcon name="left" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMove(index, index + 1)}
                          disabled={processing || index === pages.length - 1}
                          aria-label={`Move page ${index + 1} right`}
                          title="Move right"
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ActionIcon name="right" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRotate(entry.id)}
                          disabled={processing}
                          aria-label={`Rotate page ${index + 1} clockwise`}
                          title="Rotate 90° clockwise"
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ActionIcon name="rotate" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(entry.id)}
                          disabled={processing}
                          aria-label={`Duplicate page ${index + 1}`}
                          title="Duplicate"
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ActionIcon name="duplicate" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(entry.id)}
                          disabled={processing || pages.length <= 1}
                          aria-label={`Delete page ${index + 1}`}
                          title="Delete"
                          className="rounded-md p-1.5 text-slate-600 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ActionIcon name="delete" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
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
              onClick={handleSave}
              disabled={!isReady || processing}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {processing ? "Saving…" : "Save PDF"}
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
