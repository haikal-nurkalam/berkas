import ToolIcon from "../catalog/ToolIcon";

const chipShadow = "shadow-[0_12px_28px_-16px_rgba(15,23,42,0.38)]";

const bubbleClass =
  "relative rounded-2xl border border-slate-200/80 bg-white px-2.5 py-2 text-[12px] font-medium text-slate-700";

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

function IconChip({ name }: { name: "merge" | "split" | "compress" }) {
  return (
    <span
      className={`flex size-12 items-center justify-center rounded-full border border-slate-200/80 bg-gradient-to-br from-white to-slate-50 text-slate-600 ${chipShadow}`}
    >
      <ToolIcon name={name} className="size-5" />
    </span>
  );
}

function FilePill({ name, size }: { name: string; size: string }) {
  return (
    <div
      className={`flex w-44 items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-3 py-2 ${chipShadow}`}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <DocGlyph />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[12px] font-medium text-slate-800">
          {name}
        </span>
        <span className="block text-[11px] leading-tight text-slate-500">
          {size}
        </span>
      </span>
    </div>
  );
}

/**
 * Decorative layer behind the hero copy. Chips replace the "floating avatars"
 * pattern with file and tool glyphs, because Berkas has no users to show yet
 * and every avatar photo would cost a network request.
 *
 * Hidden below xl so the copy never collides with the chips.
 */
export default function HeroFloatingChips() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 hidden h-[430px] xl:block"
    >
      <div className="relative mx-auto h-full max-w-6xl">
        <div className="absolute left-0 top-[68px] h-full w-52">
          <div
            className="absolute left-0 top-0 motion-safe:animate-hero-rise"
            style={{ animationDelay: "120ms" }}
          >
            <FilePill name="report.pdf" size="12.4 MB" />
          </div>

          <div
            className="absolute left-2 top-[88px] motion-safe:animate-hero-rise"
            style={{ animationDelay: "200ms" }}
          >
            <IconChip name="compress" />
          </div>

          <div
            className={`absolute left-0 top-[166px] ${bubbleClass} motion-safe:animate-hero-rise`}
            style={{ animationDelay: "280ms" }}
          >
            Merged 3 files → 1
            <span className="absolute -bottom-1 left-6 size-2.5 rotate-45 rounded-[1px] border-b border-r border-slate-200/80 bg-white" />
          </div>
        </div>

        <div className="absolute right-0 top-[68px] h-full w-52">
          <div
            className={`absolute right-0 top-0 ${bubbleClass} motion-safe:animate-hero-rise`}
            style={{ animationDelay: "160ms" }}
          >
            2.9s · nothing uploaded
            <span className="absolute -bottom-1 right-6 size-2.5 rotate-45 rounded-[1px] border-b border-r border-slate-200/80 bg-white" />
          </div>

          <div
            className="absolute right-2 top-[94px] motion-safe:animate-hero-rise"
            style={{ animationDelay: "240ms" }}
          >
            <IconChip name="split" />
          </div>

          <div
            className="absolute right-0 top-[172px] motion-safe:animate-hero-rise"
            style={{ animationDelay: "320ms" }}
          >
            <FilePill name="output.pdf" size="6.4 MB" />
          </div>
        </div>
      </div>
    </div>
  );
}
