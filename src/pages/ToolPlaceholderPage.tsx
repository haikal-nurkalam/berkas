import { Link, useParams } from "react-router-dom";
import { PDF_TOOLS } from "../data/pdfTools";

export default function ToolPlaceholderPage() {
  const { slug = "" } = useParams();
  const tool = PDF_TOOLS.find((item) => item.slug === slug);

  if (!tool) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <Link
          to="/"
          className="text-sm font-medium text-blue-700 hover:underline"
        >
          ← All PDF Tools
        </Link>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
          Tool not found
        </h1>
        <p className="mt-3 text-slate-600">
          This tool does not exist. Browse the catalog to find a PDF tool.
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link
        to="/"
        className="text-sm font-medium text-blue-700 hover:underline"
      >
        ← All PDF Tools
      </Link>
      <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
        {tool.name}
      </h1>
      <p className="mt-3 text-slate-600">{tool.description}</p>
      <p className="mt-6 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        This tool is not available yet. It will run locally in your browser
        when it ships.
      </p>
    </section>
  );
}
