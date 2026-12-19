import { Link } from "react-router-dom";
import type { ToolDefinition } from "../../data/pdfTools";

type ToolPageHeaderProps = {
  tool: ToolDefinition;
  notice: string;
  badge?: string;
};

export default function ToolPageHeader({
  tool,
  notice,
  badge,
}: ToolPageHeaderProps) {
  return (
    <>
      <Link
        to="/"
        className="text-sm font-medium text-blue-700 hover:underline"
      >
        ← All PDF Tools
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          {tool.name}
        </h1>
        {badge && (
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-3 text-slate-600">{tool.description}</p>

      <p className="mt-6 flex items-start gap-3 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0"
        >
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        <span>
          <strong className="font-semibold">Local processing.</strong> {notice}
        </span>
      </p>
    </>
  );
}
