import { useEffect, useState } from "react";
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
  const { pathname } = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    setIsMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMenuOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMenuOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isMenuOpen]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-slate-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="relative mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
          <Link
            to="/"
            className="flex items-center gap-2 text-base font-bold tracking-tight text-slate-900"
          >
            <img src="/favicon.svg" alt="" className="size-7" />
            Berkas
          </Link>

          <nav
            aria-label="Main"
            className="hidden items-center gap-x-5 lg:flex"
          >
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={navLinkClass}>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden justify-self-end lg:block">
            <NavLink
              to="/privacy"
              className={({ isActive }) =>
                `inline-flex rounded-full border px-4 py-2 text-sm font-medium shadow-sm transition-colors ${
                  isActive
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-950"
                }`
              }
            >
              Privacy &amp; About
            </NavLink>
          </div>

          <button
            type="button"
            aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setIsMenuOpen((open) => !open)}
            className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 hover:text-slate-950 lg:hidden"
          >
            {isMenuOpen ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="size-5">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true" className="size-5">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>

        {isMenuOpen && (
          <nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="border-t border-slate-200 bg-white px-4 py-3 shadow-[0_18px_35px_-24px_rgba(15,23,42,0.35)] sm:px-6 lg:hidden"
          >
            <div className="mx-auto grid max-w-6xl gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-blue-50 text-blue-700"
                        : "text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <div className="my-1 border-t border-slate-200" />
              <NavLink
                to="/privacy"
                className={({ isActive }) =>
                  `rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                  }`
                }
              >
                Privacy &amp; About
              </NavLink>
            </div>
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-800 bg-slate-950 text-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-14">
          <div className="grid gap-10 sm:grid-cols-[1.5fr_1fr_1fr]">
            <div className="max-w-sm">
              <Link to="/" className="flex items-center gap-2 text-base font-bold tracking-tight text-white">
                <span className="rounded-lg bg-white p-1"><img src="/favicon.svg" alt="" className="size-6" /></span>
                Berkas
              </Link>
              <p className="mt-4 text-sm leading-6 text-slate-300">Useful PDF tools that work where your files already are: on your device.</p>
              <p className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-400" /> Local processing by default</p>
            </div>
            <nav aria-label="Tools">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Tools</h2>
              <div className="mt-4 flex flex-col gap-2.5 text-sm text-slate-300">
                <Link to="/tools/merge-pdf" className="hover:text-white">Merge PDF</Link>
                <Link to="/tools/split-pdf" className="hover:text-white">Split PDF</Link>
                <Link to="/tools/compress-pdf" className="hover:text-white">Compress PDF</Link>
                <Link to="/tools/pdf-to-images" className="hover:text-white">Convert PDF</Link>
                <Link to="/" className="hover:text-white">All tools</Link>
              </div>
            </nav>
            <nav aria-label="Berkas">
              <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Berkas</h2>
              <div className="mt-4 flex flex-col gap-2.5 text-sm text-slate-300">
                <Link to="/privacy" className="hover:text-white">Privacy / About</Link>
                <a href="https://heykals.com" className="hover:text-white">Built by Haikal ↗</a>
              </div>
            </nav>
          </div>
          <div className="mt-12 flex flex-col gap-2 border-t border-slate-800 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 Berkas</p>
            <p>No accounts. No analytics. No file uploads.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
