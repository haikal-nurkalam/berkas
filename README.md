# Berkas

Privacy-first PDF tools that run in your browser.

## Project documents

- [`PRD.md`](./PRD.md) — product scope and requirements.
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — technical architecture and boundaries.
- [`TOOL_SPECS.md`](./TOOL_SPECS.md) — per-tool implementation contracts.
- [`COMPRESS_PDF.md`](./COMPRESS_PDF.md) — Compress PDF investigation and preset decision.
- [`DOCX_TO_PDF.md`](./DOCX_TO_PDF.md) — DOCX to PDF Beta feasibility investigation and guardrails.
- [`AGENT_WORKFLOW.md`](./AGENT_WORKFLOW.md) — shared progress board and agent coordination.

## Requirements

- Node.js 22.12+, 24, or 26+ (developed and tested on Node 26.13.1)
- npm
- Google Chrome installed for browser tests (`playwright.config.ts` uses `channel: "chrome"`; no browser binary is downloaded)

## Setup

```bash
npm install
npm run dev
```

`npm run dev` starts the Vite dev server. Open the printed local URL.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server. |
| `npm run build` | Type-check (`tsc -b`) and build the production bundle into `dist/`. |
| `npm run preview` | Serve the production build locally. |
| `npm test` | Run unit tests with Vitest (`src/**/*.test.ts`). |
| `npm run test:e2e` | Build, preview on port 4173, and run Playwright tests in installed Chrome (`tests/e2e`). |
| `node scripts/compress-benchmark.mjs` | Re-run the Compress PDF benchmark from `COMPRESS_PDF.md` (Node only). |

## Tool status

| Status | Tools |
|---|---|
| Available | Merge PDF, Split PDF, Compress PDF, Organize PDF, Extract PDF Pages, Delete PDF Pages, Rotate PDF, Images to PDF, PDF to Images, PDF to Text, Remove PDF Metadata, Watermark PDF, Add Page Numbers |
| Beta | PDF to Excel and PDF to CSV (simple tables, one sheet or CSV per page; scanned pages use local OCR), DOCX to PDF (pages are JPEG images; text is not selectable and layout may differ from Word) |
| Coming soon (hidden from the homepage catalog; placeholder pages still exist at their URLs; PDF to Images already exports JPG, PNG, and WebP) | PDF to JPG, PDF to PNG, PDF to WebP, HTML to PDF |

## Privacy model

Supported operations must process files locally in the browser. Do not add an upload endpoint or a third-party conversion API without an explicit product decision and updated privacy documentation.

- No file bytes through fetch, XHR, WebSocket, form submission, or a third-party SDK.
- No file contents in analytics or error reports, and no file names or contents in URL parameters.
- Do not persist documents in localStorage, sessionStorage, IndexedDB, or Cache Storage by default.
- Heavy libraries (pdf-lib, PDF.js, docx-preview, html2canvas, jszip, tesseract.js) are lazy-loaded per route; PDF.js workers are bundled as local assets, with no CDN or third-party requests.
- OCR worker, WASM core, and `eng`/`ind` traineddata are served locally from `public/ocr`. Tesseract runs with `cacheMethod: "none"`, so it does not write to IndexedDB.
- PDF to Excel and PDF to CSV can open password-protected PDFs with a user-supplied password. The password stays in memory, is never sent, and is cleared on remove or reset.

## Privacy verification

`tests/e2e/network-audit.spec.ts` runs these flows in Chrome:

- Merge PDF
- Split PDF
- Images to PDF
- Organize PDF
- Extract PDF Pages
- Delete PDF Pages
- Rotate PDF
- PDF to Images
- Remove PDF Metadata
- Watermark PDF
- Add Page Numbers
- PDF to Text
- Compress PDF
- PDF to Excel
- PDF to CSV
- DOCX to PDF

For each flow the audit asserts that no file data leaves the browser: only same-origin static asset GET/HEAD requests with no request body, no file marker in URLs, no WebSocket or `sendBeacon` calls after interaction, and empty localStorage, sessionStorage, IndexedDB, and Cache Storage. Offline tests set the browser offline after the page has loaded and confirm processing and download still work: Merge PDF, Split PDF, Images to PDF, Remove PDF Metadata, and Compress PDF (lossless cleanup) run offline right after page load; Organize PDF, Extract/Delete/Rotate PDF, PDF to Images, Watermark PDF, Add Page Numbers, and PDF to Text run offline after their bundled PDF.js assets load. Compress PDF rasterize presets load bundled PDF.js assets on first use; the audit checks those requests are same-origin GETs with no body.

DOCX to PDF loads `docx-preview`, `html2canvas`, and `jszip` on first use, removes drawings that point at external or missing images before rendering, strips external `href`/`src` values after rendering, and works offline after those assets load. The audit fixture contains an external hyperlink, an external image link, and an altChunk; none of those URLs is requested. Because html2canvas clones the page into a capture iframe, the browser re-requests the app's own static assets during conversion; the audit allows only same-origin `/assets/` GET/HEAD requests with no body.

`tests/e2e/pdf-to-excel.spec.ts` covers PDF to Excel, PDF to CSV, and local OCR on a scanned table. It asserts that no external or body-carrying requests happen, and that localStorage, sessionStorage, and IndexedDB stay empty. The main network audit covers Excel and CSV with a text table; OCR and password-protected PDFs are audited in that spec.

There is no service worker yet, so a cold offline reload is not supported (QA-02).

Run it with `npm run test:e2e`. Manual check: open DevTools Network, clear requests, select a test file, run the operation, confirm no file-sized request or document data leaves the browser, then repeat offline after the app has loaded.

## Working with agents

Agents should read `PRD.md`, `ARCHITECTURE.md`, `TOOL_SPECS.md`, and `AGENT_WORKFLOW.md` before starting. Claim a task in `AGENT_WORKFLOW.md`, keep changes scoped, run relevant checks, and update the task status when done.
