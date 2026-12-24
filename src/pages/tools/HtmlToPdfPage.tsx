import { useState } from "react";
import FileDropzone from "../../components/files/FileDropzone";
import FileQueue from "../../components/files/FileQueue";
import ResultPanel from "../../components/tools/ResultPanel";
import ToolPageHeader from "../../components/tools/ToolPageHeader";
import ToolProgress from "../../components/tools/ToolProgress";
import { PDF_TOOLS } from "../../data/pdfTools";
import { createQueueFile, type QueueFile } from "../../lib/files/queue";
import {
  HTML_FAILED_MESSAGE,
  HtmlToPdfError,
  htmlFileName,
  htmlToPdf,
  validateHtmlFile,
  type HtmlMargin,
  type HtmlOrientation,
  type HtmlPageSize,
} from "../../lib/html/htmlToPdf";
import type { ToolProgress as Progress } from "../../lib/tools/types";

const tool = PDF_TOOLS.find((entry) => entry.slug === "html-to-pdf")!;

export default function HtmlToPdfPage() {
  const [item, setItem] = useState<QueueFile | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof htmlToPdf>> | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<HtmlPageSize>("a4");
  const [orientation, setOrientation] = useState<HtmlOrientation>("portrait");
  const [margin, setMargin] = useState<HtmlMargin>("normal");
  const processing = progress !== null;

  const selectFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const next = { ...createQueueFile(file), status: "validating" as const };
    setItem(next); setResult(null); setError(null);
    try {
      await validateHtmlFile(file);
      setItem({ ...next, status: "valid" });
    } catch (err) {
      setItem({ ...next, status: "invalid", message: err instanceof Error ? err.message : "This file is not valid HTML." });
    }
  };

  const reset = () => { setItem(null); setResult(null); setProgress(null); setError(null); };
  const convert = async () => {
    if (!item || item.status !== "valid" || processing) return;
    setError(null); setProgress({ completed: 0, total: 0, label: "Starting…" });
    try {
      setResult(await htmlToPdf(item.file, { pageSize, orientation, margin, onProgress: setProgress }));
    } catch (err) {
      setError(err instanceof HtmlToPdfError ? err.message : HTML_FAILED_MESSAGE);
    } finally { setProgress(null); }
  };

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <ToolPageHeader tool={tool} badge="Beta" notice="Your HTML stays on your device. Scripts and external content are blocked." />
      {result ? (
        <div className="mt-8 space-y-4">
          <ResultPanel results={[result]} originalSize={item?.file.size} onReset={reset} />
          <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">PDF pages are images. Text, links, and forms are not interactive.</p>
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          <div><FileDropzone accepts={tool.accepts} disabled={processing} onFilesSelected={selectFile} /><p className="mt-2 text-xs text-slate-500">Choose one local .html or .htm file.</p></div>
          {item && <div><h2 className="text-base font-semibold text-slate-900">HTML to convert</h2><div className="mt-3"><FileQueue items={[item]} label="HTML to convert" onRemove={processing ? undefined : reset} /></div>{item.status === "valid" && <p className="mt-2 text-sm text-slate-600">Output: {htmlFileName(item.file.name)}</p>}</div>}
          <fieldset disabled={processing} className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
            <legend className="px-1 text-sm font-semibold text-slate-900">Page settings</legend>
            <label className="text-sm text-slate-700">Page size<select value={pageSize} onChange={(e) => setPageSize(e.target.value as HtmlPageSize)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"><option value="a4">A4</option><option value="letter">Letter</option></select></label>
            <label className="text-sm text-slate-700">Orientation<select value={orientation} onChange={(e) => setOrientation(e.target.value as HtmlOrientation)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
            <label className="text-sm text-slate-700">Margin<select value={margin} onChange={(e) => setMargin(e.target.value as HtmlMargin)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"><option value="none">None</option><option value="small">Small</option><option value="normal">Normal</option></select></label>
          </fieldset>
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><h2 className="font-semibold text-amber-900">Beta limitations</h2><ul className="mt-2 list-disc space-y-1 pl-5"><li>JavaScript, forms, external styles, fonts, and images are removed.</li><li>Embedded data images are supported.</li><li>Complex layouts may look different from the browser.</li><li>Files over 10 MB or documents over 100 pages are rejected.</li></ul></section>
          {progress && <ToolProgress progress={progress} />}
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex items-center gap-3"><button type="button" onClick={convert} disabled={item?.status !== "valid" || processing} className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400">{processing ? "Converting…" : "Convert to PDF"}</button>{!item && <p className="text-sm text-slate-600">Choose an HTML file to convert.</p>}</div>
        </div>
      )}
    </section>
  );
}
