import ToolIcon from "../catalog/ToolIcon";

const exampleFiles = [
  { name: "report-q3.pdf", size: "8.2 MB" },
  { name: "invoice-may.pdf", size: "4.6 MB" },
  { name: "contract.pdf", size: "11.3 MB" },
];

function DocGlyph() {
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
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </svg>
  );
}

/**
 * Static illustration of a real Berkas run: files in, compressed result out.
 * It is not interactive and not part of the tab order. The whole panel is a
 * single labelled image so screen readers get the gist without the fake UI.
 */
export default function HeroPreviewPanel() {
  return (
    <div className="mx-auto mt-12 max-w-5xl pb-10 sm:mt-14 sm:pb-12">
      <div
        role="img"
        aria-label="Example run: three PDFs are compressed in the browser from 24.1 megabytes to 6.4 megabytes, 73 percent smaller."
        className="pointer-events-none relative select-none rounded-[28px] border border-slate-200 bg-slate-50/80 p-2.5 shadow-[0_30px_60px_-40px_rgba(15,23,42,0.35)] sm:p-3"
      >
        <div className="relative overflow-hidden rounded-[20px] border border-slate-200/70 bg-white">
          <div className="grid gap-px bg-slate-100 lg:grid-cols-[1.15fr_1fr]">
            <div className="relative z-10 bg-white px-4 pb-5 pt-12 sm:px-6 sm:pb-6 lg:pr-14">
              <span className="absolute left-4 top-4 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500 sm:left-6">
                Example
              </span>

              <div className="absolute right-0 top-1/2 hidden size-14 -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-full bg-slate-950 text-white shadow-[0_16px_30px_-12px_rgba(15,23,42,0.6)] lg:flex">
                <ToolIcon name="compress" className="size-6" />
              </div>

              <div className="flex items-baseline justify-between">
                <p className="text-[13px] font-semibold text-slate-900">
                  Compressing 3 files
                </p>
                <p className="text-[11px] text-slate-500">68%</p>
              </div>

              <ul className="mt-3 space-y-2">
                {exampleFiles.map((file) => (
                  <li
                    key={file.name}
                    className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2.5"
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                      <DocGlyph />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-slate-700">
                      {file.name}
                    </span>
                    <span className="text-[11px] tabular-nums text-slate-500">
                      {file.size}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-[68%] rounded-full bg-slate-900" />
              </div>
            </div>

            <div className="bg-white px-4 pb-5 pt-12 sm:px-6 sm:pb-6 lg:pl-14">
              <div className="flex items-baseline justify-between">
                <p className="text-[13px] font-semibold text-slate-900">
                  Result
                </p>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  73% smaller
                </span>
              </div>

              <p className="mt-3 text-[22px] font-semibold tracking-tight text-slate-900 sm:text-2xl">
                24.1 MB
                <span className="mx-1.5 font-normal text-slate-400">→</span>
                6.4 MB
              </p>
              <p className="mt-1 text-[12px] text-slate-500">
                processed in this tab, no upload
              </p>

              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-slate-950 px-4 py-2 text-[12px] font-medium text-white">
                Download
              </span>

              <div className="mt-5 space-y-2">
                <div className="h-2 w-full rounded-full bg-slate-100" />
                <div className="h-2 w-5/6 rounded-full bg-slate-100" />
                <div className="h-2 w-2/3 rounded-full bg-slate-100" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
