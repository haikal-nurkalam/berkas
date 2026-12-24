import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ToolIcon from "../components/catalog/ToolIcon";
import HeroFloatingChips from "../components/home/HeroFloatingChips";
import HeroPreviewPanel from "../components/home/HeroPreviewPanel";
import {
  CATEGORY_FILTERS,
  PDF_TOOLS,
  type CategoryFilter,
  type ToolDefinition,
} from "../data/pdfTools";

const categoryLabel = (id: ToolDefinition["category"]) =>
  CATEGORY_FILTERS.find((item) => item.id === id)?.label ?? id;

const statusLabel: Record<ToolDefinition["status"], string | null> = {
  available: null,
  beta: "Beta",
  "coming-soon": "Coming soon",
};

function ToolCard({ tool }: { tool: ToolDefinition }) {
  const badge = statusLabel[tool.status];

  return (
    <Link
      to={tool.route}
      className="group relative flex h-full min-h-52 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-[0_20px_45px_-28px_rgba(37,99,235,0.45)]"
    >
      <span className="pointer-events-none absolute -right-12 -top-12 size-32 rounded-full bg-blue-100/0 blur-2xl transition-colors duration-300 group-hover:bg-blue-100/70" />
      <div className="flex items-start justify-between gap-3">
        <span className="relative rounded-xl border border-slate-200/80 bg-white p-2.5 text-slate-700 shadow-sm transition-colors group-hover:border-blue-200 group-hover:bg-blue-50 group-hover:text-blue-700">
          <ToolIcon name={tool.icon} />
        </span>
        {badge && (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              tool.status === "beta"
                ? "bg-amber-50 text-amber-800"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {badge}
          </span>
        )}
      </div>
      <h3 className="relative mt-5 text-base font-semibold text-slate-950">
        {tool.name}
      </h3>
      <p className="relative mt-1.5 text-sm leading-relaxed text-slate-600">
        {tool.description}
      </p>
      <span className="relative mt-auto flex items-center justify-between pt-5 text-xs font-medium text-slate-500">
        <span>{categoryLabel(tool.category)}</span>
        <span aria-hidden="true" className="text-blue-600 opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100">→</span>
      </span>
    </Link>
  );
}

const privacyPoints = [
  {
    title: "No upload",
    body: "Files are read on your device. Nothing is sent to a server.",
  },
  {
    title: "No account",
    body: "Open a tool and use it. No sign-up or email required.",
  },
  {
    title: "No tracking",
    body: "No analytics scripts, third-party embeds, or session recording.",
  },
];

export default function HomePage() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter["id"]>("all");

  const normalizedQuery = query.trim().toLowerCase();
  const isFiltering = normalizedQuery !== "" || category !== "all";

  const visibleTools = useMemo(
    () => PDF_TOOLS.filter((tool) => tool.status !== "coming-soon"),
    [],
  );

  const filteredTools = useMemo(
    () =>
      visibleTools.filter((tool) => {
        if (category !== "all" && tool.category !== category) return false;
        if (!normalizedQuery) return true;
        const haystack =
          `${tool.name} ${tool.description} ${categoryLabel(tool.category)}`.toLowerCase();
        return haystack.includes(normalizedQuery);
      }),
    [visibleTools, category, normalizedQuery],
  );

  const featuredTools = visibleTools.filter((tool) => tool.featured);

  const resetFilters = () => {
    setQuery("");
    setCategory("all");
  };

  return (
    <>
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(37,99,235,0.08),transparent_72%)]"
        />

        <div className="relative mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
          <HeroFloatingChips />

          <div className="mx-auto max-w-2xl text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <span className="flex size-1.5">
                <span className="size-1.5 rounded-full bg-emerald-500 motion-safe:animate-ping" />
              </span>
              Local processing · No upload · No account
            </p>

            <h1 className="mt-6 text-balance text-[36px] font-bold leading-[1.05] tracking-[-0.035em] text-slate-950 sm:text-5xl lg:text-[52px]">
              Every PDF tool you need.
              <span className="block">Nothing leaves your device.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-[34rem] text-pretty text-base leading-relaxed text-slate-600">
              Merge, split, compress, convert, and organize PDFs right in your
              tab. No upload, no account, no waiting.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a
                href="#tools"
                className="w-full rounded-full bg-slate-950 px-6 py-3 text-sm font-medium text-white shadow-[0_10px_24px_-14px_rgba(15,23,42,0.7)] transition-colors hover:bg-slate-800 sm:w-auto"
              >
                Browse {visibleTools.length} tools
              </a>
              <Link
                to="/privacy"
                className="w-full rounded-full border border-slate-200 bg-white px-6 py-3 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-900 sm:w-auto"
              >
                See how it works
              </Link>
            </div>

            <p className="mt-4 text-xs text-slate-500">
              No sign-up · No file leaves this tab
            </p>
          </div>

          <HeroPreviewPanel />
        </div>
      </section>

      <section id="tools" className="relative scroll-mt-20 overflow-hidden border-b border-slate-200/80 bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_46%,#f8fafc_100%)]">
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-20 size-[500px] -translate-x-1/2 rounded-full bg-blue-100/40 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-lg">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Local PDF toolkit</p>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Find a tool
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Search by name or pick a category.
            </p>
          </div>
          <div className="relative w-full md:max-w-sm">
            <label htmlFor="tool-search" className="sr-only">
              Search tools
            </label>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              id="tool-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search tools, e.g. merge or compress"
              className="w-full rounded-xl border border-slate-200 bg-white/90 py-2.5 pl-9 pr-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-blue-600"
            />
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter by category"
          className="mt-6 flex flex-wrap gap-2"
        >
          {CATEGORY_FILTERS.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(item.id)}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {!isFiltering && (
          <div className="mt-10">
            <h3 className="text-lg font-semibold text-slate-900">
              Featured tools
            </h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featuredTools.map((tool) => (
                <ToolCard key={tool.slug} tool={tool} />
              ))}
            </div>
          </div>
        )}

        <div className="mt-10">
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="text-lg font-semibold text-slate-900">
              {isFiltering ? "Search results" : "All tools"}
            </h3>
            <p role="status" className="text-sm text-slate-600">
              {filteredTools.length}{" "}
              {filteredTools.length === 1 ? "tool" : "tools"}
            </p>
          </div>

          {filteredTools.length > 0 ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTools.map((tool) => (
                <ToolCard key={tool.slug} tool={tool} />
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <p className="font-medium text-slate-900">
                No tools match your search.
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Try a different word or clear the filters.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
              >
                Clear search and filters
              </button>
            </div>
          )}
        </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-32 size-[520px] rounded-full bg-blue-600/20 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-end">
          <div className="max-w-2xl">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.16em] text-blue-300">Built differently</p>
            <h2 className="max-w-xl text-3xl font-bold tracking-[-0.03em] text-white sm:text-4xl">
              Privacy is the product, not a setting.
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-300">
              Every Berkas tool is built to run inside your browser. When you
              pick a file, it is read on your device and the result is created
              there too. Nothing is sent to a server, and nothing is stored
              after you close the tab.
            </p>
            <Link
              to="/privacy"
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-blue-50"
            >
              See how Berkas works <span aria-hidden="true">→</span>
            </Link>
          </div>

          <dl className="grid gap-3">
            {privacyPoints.map((point) => (
              <div key={point.title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-sm">
                <dt className="flex items-center gap-3 font-semibold text-white"><span className="flex size-6 items-center justify-center rounded-full bg-emerald-400/15 text-xs text-emerald-300">✓</span>{point.title}</dt>
                <dd className="mt-2 pl-9 text-sm leading-relaxed text-slate-400">
                  {point.body}
                </dd>
              </div>
            ))}
          </dl>
          </div>
        </div>
      </section>
    </>
  );
}
