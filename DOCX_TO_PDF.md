# DOCX to PDF — Feasibility Investigation

**Task:** DOC-01 (Investigate DOCX to PDF locally)  
**Date:** 2026-12-17  
**Status:** Investigation complete; implemented as DOC-03 (Beta).

## Requirements being investigated

From `PRD.md`:

- Must remain browser-only to preserve the product promise.
- Support only tested document structures.
- Label Beta.
- Warn about tables, fonts, headers, footers, page breaks, equations, and
  floating objects.
- Never silently send DOCX files to a remote conversion API.

From `TOOL_SPECS.md`:

- Browser-only processing.
- Clearly labeled Beta.
- Tested document subset documented.
- Layout limitations displayed before processing.
- No silent upload fallback.

## Candidates considered

| Candidate | License | Size (min) | Verdict |
|---|---|---:|---|
| `docx-preview` 0.4.1 + `html2canvas` 1.4.1 + `pdf-lib` 1.17.1 | Apache-2.0 / MIT / MIT | 75 KB + 199 KB + already shipped | **Chosen for the spike** |
| `mammoth` 1.13.1 + `html2canvas` + `pdf-lib` | BSD-2-Clause | ~semantic HTML only | Rejected: converts DOCX to semantic HTML and intentionally ignores visual styling, table borders, headers, footers, and page breaks |
| Browser print dialog (`window.print` on rendered HTML) | Platform | 0 KB | Rejected for v1: no deterministic file output/download to validate; browser/print-driver setup varies |
| Remote conversion API / Office.js online | n/a | n/a | Rejected by the privacy requirement |
| WASM office suites | varies | multi-MB | Not evaluated; heavier than needed for a Beta subset |

`docx-preview` renders WordprocessingML to styled HTML (`styles.xml`,
numbering, headers, footers, tables, images, explicit page breaks). `html2canvas`
captures each rendered page to a canvas. `pdf-lib` embeds the JPEG pages into a
PDF at the DOCX page size.

## Method

Spike run in a temp directory outside the repo (no dependencies added to the
project):

- Node v26.13.1; headless Chrome via `@playwright/test` 1.66.0.
- `docx-preview` 0.4.1, `html2canvas` 1.4.1, `pdf-lib` 1.17.1, `jszip` 3.10.2.
- `docx-preview` options: `inWrapper: true`, `breakPages: true`,
  `useBase64URL: true`, `renderHeaders: true`, `renderFooters: true`.
- Each `.docx-wrapper > section.docx` captured with `html2canvas({ scale: 2,
  backgroundColor: "#ffffff" })`, encoded as JPEG quality 0.85, embedded with
  `pdf-lib` at CSS size × 0.75 pt (96 CSS px = 72 pt = 1 inch).
- `long-breaks.docx` was run with `ignoreLastRenderedPageBreak: false`
  (docx-preview's default is `true`).

Fixtures generated with `docx` 9.x:

| Fixture | Contents | Size |
|---|---|---:|
| `sample.docx` | 2 pages: Heading 1, bold/italic paragraph, 3×3 table, inline PNG, explicit page break, text header, footer with `PAGE` and `TOTAL_PAGES` fields | 12.1 KB |
| `long.docx` | 100 plain paragraphs, no explicit or saved page breaks | ~46 KB |
| `long-breaks.docx` | Same 100 paragraphs with `<w:lastRenderedPageBreak/>` before paragraphs 25, 50, 75 | ~46 KB |

## Results

| Fixture | Expected pages | Rendered `.docx` pages | Rendered page size (CSS px) | Output PDF | Observations |
|---|---:|---:|---|---:|---|
| `sample.docx` | 2 | 2 | 794 × 1123 (A4) each | 129.6 KB, 2 pages | Text, heading, bold/italic, table, image, explicit break, header and footer text present. Footer page numbers rendered blank: `DOC-FOOTER page  of `. Render 29 ms, capture 185 ms, JPEG + PDF 76 ms. Output is ~10.7× the input size. |
| `long.docx` | ~4 A4 | **1** | 794 × **3792** | n/a in spike (would be one 595 × 2844 pt page) | All 100 paragraphs present, none clipped, but the page grows instead of breaking. A longer document would produce an arbitrarily tall/oversized page. |
| `long-breaks.docx` (`ignoreLastRenderedPageBreak: false`) | 4 | 4 | 794 × 1123, last page 794 × 1128 | not built in spike | Saved break markers split pages at paragraphs 25, 50, 75. Last page is 5 px taller than the configured page height. Default option (`ignoreLastRenderedPageBreak: true`) ignores these markers. |

Output PDFs contain only image pages: text is **not selectable** and there are
no links, bookmarks, or form fields. The PDF is built from page images, not
from vector or text objects.

## Findings

1. **The basic pipeline works for a fixed subset, fully in the browser.**
   Styled paragraphs, headings, bold/italic, simple tables, inline images,
   explicit page breaks, and header/footer text render and export to a valid
   PDF with matching page count. No network is needed; all assets are local.
2. **Real-time pagination is not implemented by `docx-preview`, and this is the
   blocker for arbitrary DOCX files.** The library only breaks pages on manual
   `<w:br w:type="page"/>`, saved `<w:lastRenderedPageBreak/>` markers (only
   when `ignoreLastRenderedPageBreak: false`), or section changes. A 100-
   paragraph file without markers became one 3792 px tall page instead of
   ~4 A4 pages. This is not clipping, but it is not a correct A4 PDF either,
   and long files can exceed PDF/canvas page limits.
3. **Overflow is detectable after render, so unsupported files can be
   rejected.** Rendered pages keep their configured `min-height` in the inline
   style and expand when content overflows. Compare each page's rendered height
   with its configured page height; reject files whose page height exceeds the
   expected height by more than a small tolerance (the saved-break fixture's
   last page was +5 px; the unpaginated file was +2669 px). This keeps the
   tool honest instead of emitting giant or clipped pages.
4. **Document fields are not evaluated.** In `sample.docx`, the footer's
   `PAGE` / `TOTAL_PAGES` fields rendered as blank (`page  of `). Table of
   contents fields, cross-references, and similar computed fields should be
   treated as unsupported. The README also states TOC fields are not supported.
5. **Equations, text boxes/floating objects, and advanced Word layout are not
   supported or not verified.** PRD requires warning about equations and
   floating objects; the Beta UI must list them as unsupported/likely lost and
   not claim Word fidelity.
6. **Fonts depend on the viewer's browser/OS.** `docx-preview` uses the font
   families named in the DOCX; without that font installed the browser falls
   back, which can shift line breaks. No fonts are bundled (privacy/no-CDN and
   bundle-size constraints). Font substitution must be disclosed.
7. **Output is raster only, so text is not selectable and files get larger.**
   The sample went from 12.1 KB to 129.6 KB (mostly blank pages). Text pages
   will be larger still. That is acceptable only for a Beta tool that states it
   before processing and does not advertise selectable text.
8. **Privacy is achievable, but external content in the DOCX must be blocked.**
   The pipeline makes no network requests when assets are local and
   `useBase64URL: true`. DOCX altChunks can contain HTML and linked images can
   reference remote URLs; the implementation must disable altChunks
   (`renderAltChunks: false`) and strip/block non-`data:`/`blob:` `src`/`href`
   values before rendering, then verify with the network audit.
9. **Bundle cost is a lazy chunk.** `docx-preview` (~75 KB min) +
   `html2canvas` (~199 KB min) can be lazy-loaded on the route; `jszip` and
   `pdf-lib` already ship. No new heavy runtime dependency is needed beyond
   those two.

## Decision: conditional GO for Beta (DOC-03)

Implement **DOCX to PDF** as a Beta tool only with these guardrails. The tool
must not be marked `available`; catalog status is `beta` and the page says
Beta.

**Supported/tested subset (v1 Beta):**

- `.docx` files created by Word/`docx` with stored page boundaries (manual
  page breaks or `lastRenderedPageBreak` markers), A4 or Letter pages, portrait
  or landscape per section.
- Paragraphs, headings, bold/italic/underline, basic font sizes/colors, simple
  bullet/numbered lists if verified, simple tables, inline images (PNG/JPEG
  in the DOCX), text headers/footers, and explicit/saved page breaks.

**Required behavior:**

- Render with `docx-preview` using `breakPages: true`,
  `ignoreLastRenderedPageBreak: false`, `useBase64URL: true`,
  `renderAltChunks: false`, and local-only assets.
- Detect pagination failure: for each rendered `.docx` page, if rendered
  height exceeds the configured page height by more than a small tolerance
  (~16 CSS px), abort with a clear error (no tall custom page, no clipped
  content). Suggested copy: "This DOCX does not contain saved page breaks, so
  its pages cannot be laid out reliably in your browser. Open it in Word, save
  it again, or use another file."
- Rasterize each rendered page to a white-background canvas (scale 2 ≈ 144
  DPI; JPEG quality ~0.85; keep one page in memory at a time), rebuild the PDF
  with `pdf-lib` at the displayed page size (`CSS px × 0.75 pt`), and validate
  by reloading with `pdf-lib` and matching the page count.
- Output name `<base>.pdf`. Show `ResultPanel` with original/result sizes. Do
  not reject larger output automatically; report sizes honestly (unlike
  Compress, DOCX→PDF creates a new file, and the size increase is expected).
- Show the layout limitations **before processing**: pages are JPEG images and
  text is not selectable; tables, fonts/font substitution, headers/footers and
  fields, page breaks (only saved/manual breaks are honored), equations, and
  floating objects may not match Word. Label Beta in the page header/copy and
  catalog badge.
- Cap input size and page count with explicit PRD-style errors; warn/reject
  before heavy work (proposed: 25 MB file cap; memory warning above 20 pages;
  reject above 100 pages or if rendered page count exceeds a safe cap). Keep
  the original file unchanged on every error.
- Privacy: no upload, no external requests, no persistence. Add DOCX fixture
  tests, network audit (offline after load, no requests, empty storage), and a
  check that a file with a remote-linked image does not trigger a request.

**Explicitly out of scope for Beta v1:** selectable/vector text, TOC field
evaluation, page-number fields, equations (OMML), floating shapes/text boxes,
charts, tracked changes/comments, macros, `.doc` (legacy binary), and
auto-reflow of documents without saved page breaks.

## Acceptance criteria mapping

| Criterion | How the decision covers it |
|---|---|
| Browser-only processing | `docx-preview` + `html2canvas` + `pdf-lib` all run locally; no upload endpoint |
| Clearly labeled Beta | Catalog `status: "beta"` (existing Beta badge) + page label/notice |
| Tested document subset documented | Supported subset above; tests for paragraphs, headings, formatting, tables, inline images, headers/footers, explicit/saved page breaks |
| Layout limitations displayed before processing | Permanent limitations panel + rasterization notice shown before the Convert button |
| No silent upload fallback | Network audit asserts zero file-data requests, zero WebSocket/beacon, empty storage; external URLs stripped |
| Warn about tables, fonts, headers, footers, page breaks, equations, floating objects | Explicit list in the limitations panel; page-number/TOC fields and unsupported content called out |
| Reliable enough | Unsupported pagination is rejected by the overflow guard instead of producing clipped or giant pages |

## Implementation (DOC-03)

Implemented per the guardrails above:

- `src/lib/docx/docxToPdf.ts`: `validateDocxFile` (25 MB cap, zip must contain
  `word/document.xml`), `sanitizeDocxPackage`, `sanitizeRenderedDocx`,
  `docxToPdf` (docx-preview render, overflow guard, 100-page cap, html2canvas
  scale 2 + JPEG q0.85, pdf-lib rebuild at CSS px × 0.75, output page-count
  validation), `getDocxMemoryWarning` (above 20 pages), `docxFileName`.
- `src/pages/tools/DocxToPdfPage.tsx`: Beta badge, permanent limitations panel
  before Convert, single-file queue, progress, memory warning, result panel
  with original/result sizes, reset. Catalog entry `docx-to-pdf` with
  `status: "beta"`; lazy route.
- Implementation notes:
  - docx-preview sets `img.src = null` for unresolved images, which the browser
    turns into a same-origin request. `sanitizeDocxPackage` therefore removes
    drawings whose image relationship is external or missing from the zip
    before rendering; `sanitizeRenderedDocx` strips any remaining non-data/blob
    URLs, blocked tags, and external CSS `url()`/`@import` values.
  - html2canvas 1.4.1 cannot parse Tailwind v4 `oklch()` colors. During capture,
    `document.body` background/color are temporarily set to plain rgb values
    equivalent to slate-50/slate-900, then restored.
  - html2canvas clones the page into a capture iframe, so the browser
    re-requests the app's own static assets during conversion. The network
    audit allows only same-origin `/assets/` GET/HEAD requests with no body;
    the remote-linked fixture (external hyperlink, external image, altChunk)
    makes zero remote requests.
- Tests: `src/lib/docx/docxToPdf.test.ts` (13 unit tests),
  `tests/e2e/docx-to-pdf.spec.ts` (4 browser tests),
  `tests/e2e/network-audit.spec.ts` DOCX flow (offline after assets load,
  remote content stripped, empty storage).

## Follow-up

- Revisit real-time pagination only if a local layout engine or browser pagination
  API becomes reliable; until then, documents without saved breaks stay rejected.
- Replace html2canvas 1.4.1 with a maintained renderer that supports modern CSS
  colors if the oklch workaround or capture-iframe asset re-requests become a
  problem.
