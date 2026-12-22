import { useEffect } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { PDF_TOOLS } from "../../data/pdfTools";

const DEFAULT_TITLE = "Berkas: PDF Tools Without the Upload";

function useDocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    const tool = PDF_TOOLS.find((item) => item.route === pathname);
    document.title = tool
      ? `${tool.name} — Berkas`
      : pathname === "/privacy"
        ? "Privacy — Berkas"
        : DEFAULT_TITLE;
  }, [pathname]);
}

const navItems = [
  { label: "Merge PDF", to: "/tools/merge-pdf" },
  { label: "Split PDF", to: "/tools/split-pdf" },
  { label: "Compress PDF", to: "/tools/compress-pdf" },
  { label: "Convert PDF", to: "/tools/pdf-to-images" },
];

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `text-sm font-medium transition-colors hover:text-slate-900 ${
    isActive ? "text-slate-900" : "text-slate-600"
  }`;

export default function AppLayout() {
  useDocumentTitle();
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900"
          >
            <img src="/favicon.svg" alt="" className="size-7" />
            Berkas
          </Link>

          <nav
            aria-label="Main"
            className="flex flex-wrap items-center gap-x-5 gap-y-2"
          >
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
            <NavLink to="/" end className={navLinkClass}>
              All PDF Tools
            </NavLink>
            <NavLink to="/privacy" className={navLinkClass}>
              Privacy / About
            </NavLink>
          </nav>
        </div>
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="grid gap-8 sm:grid-cols-3">
            <div>
              <Link to="/" className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900">
                <img src="/favicon.svg" alt="" className="size-7" />
                Berkas
              </Link>
              <p className="mt-3 text-sm text-slate-600">PDF tools without the upload.</p>
              <p className="mt-1 text-sm text-slate-500">Your files never leave your device.</p>
            </div>
            <nav aria-label="Tools">
              <h2 className="text-sm font-semibold text-slate-900">Tools</h2>
              <div className="mt-3 flex flex-col gap-2 text-sm text-slate-600">
                <Link to="/tools/merge-pdf" className="hover:text-slate-900">Merge</Link>
                <Link to="/tools/split-pdf" className="hover:text-slate-900">Split</Link>
                <Link to="/tools/compress-pdf" className="hover:text-slate-900">Compress</Link>
                <Link to="/tools/pdf-to-images" className="hover:text-slate-900">Convert</Link>
                <Link to="/" className="hover:text-slate-900">All tools</Link>
              </div>
            </nav>
            <nav aria-label="Berkas">
              <h2 className="text-sm font-semibold text-slate-900">Berkas</h2>
              <div className="mt-3 flex flex-col gap-2 text-sm text-slate-600">
                <Link to="/privacy" className="hover:text-slate-900">Privacy</Link>
                <a href="https://heykals.com" className="hover:text-slate-900">About</a>
              </div>
            </nav>
          </div>
          <div className="mt-10 flex flex-col gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 Berkas</p>
            <a href="https://heykals.com" className="hover:text-slate-900">Built by Haikal</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
