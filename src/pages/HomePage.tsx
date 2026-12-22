import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import ToolIcon from "../components/catalog/ToolIcon";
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
      className="group flex h-full flex-col rounded-xl border border-slate-200 bg-white p-5 transition hover:border-slate-300 hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="rounded-lg bg-slate-100 p-2 text-slate-700 transition-colors group-hover:bg-blue-50 group-hover:text-blue-700">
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
      <h3 className="mt-4 text-base font-semibold text-slate-900">
        {tool.name}
      </h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        {tool.description}
      </p>
      <span className="mt-auto pt-4 text-xs font-medium text-slate-500">
        {categoryLabel(tool.category)}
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
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <p className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
            Local processing · No upload · No account required
          </p>
          <h1 className="mt-5 max-w-3xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            PDF tools without the upload.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-600">
            Merge, split, convert, and organize PDFs directly in your browser.
            Your files stay on your device.
          </p>
        </div>
      </section>

      <section id="tools" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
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
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600"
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
      </section>

      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Privacy is the product, not a setting.
            </h2>
            <p className="mt-3 text-slate-600">
               Every Berkas tool is built to run inside your browser. When you
              pick a file, it is read on your device and the result is created
              there too. Nothing is sent to a server, and nothing is stored
              after you close the tab.
            </p>
          </div>

          <dl className="mt-8 grid gap-6 sm:grid-cols-3">
            {privacyPoints.map((point) => (
              <div key={point.title}>
                <dt className="font-semibold text-slate-900">{point.title}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-slate-600">
                  {point.body}
                </dd>
              </div>
            ))}
          </dl>

          <Link
            to="/privacy"
            className="mt-8 inline-block text-sm font-medium text-blue-700 hover:underline"
          >
            Read the privacy note →
          </Link>
        </div>
      </section>
    </>
  );
}
