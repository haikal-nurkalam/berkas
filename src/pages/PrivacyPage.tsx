export default function PrivacyPage() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">
        Privacy
      </h1>
      <p className="mt-2 text-sm text-slate-500">Last updated: December 21, 2026</p>
      <nav aria-label="On this page" className="mt-6 rounded-lg border border-slate-200 bg-white p-4 text-sm">
        <p className="font-semibold text-slate-900">On this page</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-blue-700">
          <a href="#summary">Summary</a><a href="#files">Your files</a><a href="#collection">What we do not collect</a><a href="#verify">Verify</a><a href="#hosting">Hosting</a>
        </div>
      </nav>
      <div className="mt-10 space-y-10 text-slate-600">
        <section id="summary"><h2 className="text-xl font-bold text-slate-900">Summary</h2><ul className="mt-3 list-disc space-y-1 pl-5"><li>No upload.</li><li>No account.</li><li>No tracking.</li></ul></section>
        <section id="files"><h2 className="text-xl font-bold text-slate-900">How your files are handled</h2><p className="mt-3">Files are read in your browser and processed locally on your device. The result is generated locally. If you unlock a password-protected PDF in PDF to Excel or PDF to CSV, your password is used only in this tab and is never uploaded or saved. Nothing is persisted by Berkas after you close the tab.</p></section>
        <section id="collection"><h2 className="text-xl font-bold text-slate-900">What Berkas does not collect</h2><p className="mt-3">Berkas does not collect accounts, email addresses, analytics data, cookies, or file contents. The site has no third-party embeds.</p></section>
        <section id="verify"><h2 className="text-xl font-bold text-slate-900">How to verify this yourself</h2><p className="mt-3">Open DevTools, select the Network tab, and process a file. You will not see a file request from the tools. After the page and its required assets have loaded, the audited tools can also process files offline.</p></section>
        <section id="hosting"><h2 className="text-xl font-bold text-slate-900">Hosting</h2><p className="mt-3">Berkas is a static site served from <a className="text-blue-700 hover:underline" href="https://berkas.heykals.com">berkas.heykals.com</a>. The host may keep standard server logs, such as an IP address and requested URL. These logs do not include your files.</p></section>
        <section><h2 className="text-xl font-bold text-slate-900">Limits</h2><p className="mt-3">Processing happens in your browser memory. Very large files may be slow or may fail on devices with limited memory. Offline processing is not available after a cold reload.</p></section>
        <section><h2 className="text-xl font-bold text-slate-900">Changes to this page</h2><p className="mt-3">If this privacy page changes, the updated date above will change too.</p></section>
        <section><h2 className="text-xl font-bold text-slate-900">Contact</h2><p className="mt-3">For questions, visit <a className="text-blue-700 hover:underline" href="https://heykals.com">heykals.com</a>.</p></section>
      </div>
    </section>
  );
}
