export default function PrivacyPage() {
  return (
    <div className="bg-[linear-gradient(180deg,#eff6ff_0%,#f8fafc_32rem,#f8fafc_100%)]">
      <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Privacy / About</p>
        <h1 className="mt-4 text-balance text-4xl font-bold tracking-[-0.035em] text-slate-950 sm:text-5xl">Your files are yours. Berkas keeps it that way.</h1>
        <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">Berkas is a collection of practical PDF tools designed to process files locally, directly inside your browser.</p>
        <div className="mt-7 flex flex-wrap gap-2 text-sm font-medium text-slate-700">
          {['No upload', 'No account', 'No tracking'].map((item) => <span key={item} className="rounded-full border border-blue-200 bg-white/80 px-3 py-1.5 shadow-sm"><span className="mr-2 text-emerald-600">✓</span>{item}</span>)}
        </div>
        <p className="mt-5 text-xs text-slate-500">Last updated: December 21, 2026</p>
      </div>

      <div className="mt-14 grid gap-10 lg:grid-cols-[220px_1fr] lg:items-start">
      <nav aria-label="On this page" className="rounded-2xl border border-slate-200 bg-white/80 p-5 text-sm shadow-sm backdrop-blur lg:sticky lg:top-24">
        <p className="font-semibold text-slate-900">On this page</p>
        <div className="mt-3 flex flex-col gap-2.5 text-slate-600">
          <a href="#summary">Summary</a><a href="#files">Your files</a><a href="#collection">What we do not collect</a><a href="#verify">Verify</a><a href="#hosting">Hosting</a>
        </div>
      </nav>
      <div className="space-y-5 text-slate-600 [&_section]:scroll-mt-28 [&_section]:rounded-2xl [&_section]:border [&_section]:border-slate-200 [&_section]:bg-white [&_section]:p-6 [&_section]:shadow-[0_1px_2px_rgba(15,23,42,0.03)] [&_h2]:tracking-tight [&_p]:leading-7 sm:[&_section]:p-8">
        <section id="summary"><h2 className="text-xl font-bold text-slate-900">Summary</h2><p className="mt-3">Berkas processes your files in your browser. You can use it without creating an account, and the site does not use analytics or session recording.</p></section>
        <section id="files"><h2 className="text-xl font-bold text-slate-900">How your files are handled</h2><p className="mt-3">Files are read in your browser and processed locally on your device. The result is generated locally. If you unlock a password-protected PDF in PDF to Excel or PDF to CSV, your password is used only in this tab and is never uploaded or saved. Nothing is persisted by Berkas after you close the tab.</p></section>
        <section id="collection"><h2 className="text-xl font-bold text-slate-900">What Berkas does not collect</h2><p className="mt-3">Berkas does not collect accounts, email addresses, analytics data, cookies, or file contents. The site has no third-party embeds.</p></section>
        <section id="verify"><h2 className="text-xl font-bold text-slate-900">How to verify this yourself</h2><p className="mt-3">Open DevTools, select the Network tab, and process a file. You will not see a file request from the tools. After the page and its required assets have loaded, the audited tools can also process files offline.</p></section>
        <section id="hosting"><h2 className="text-xl font-bold text-slate-900">Hosting</h2><p className="mt-3">Berkas is a static site served from <a className="text-blue-700 hover:underline" href="https://berkas.heykals.com">berkas.heykals.com</a>. The host may keep standard server logs, such as an IP address and requested URL. These logs do not include your files.</p></section>
        <section><h2 className="text-xl font-bold text-slate-900">Limits</h2><p className="mt-3">Processing happens in your browser memory. Very large files may be slow or may fail on devices with limited memory. Offline processing is not available after a cold reload.</p></section>
        <section><h2 className="text-xl font-bold text-slate-900">Changes to this page</h2><p className="mt-3">If this privacy page changes, the updated date above will change too.</p></section>
        <section><h2 className="text-xl font-bold text-slate-900">Contact</h2><p className="mt-3">For questions, visit <a className="text-blue-700 hover:underline" href="https://heykals.com">heykals.com</a>.</p></section>
      </div>
      </div>
    </section>
    </div>
  );
}
