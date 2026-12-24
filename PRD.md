# Berkas — Product Requirements Document

**Status:** Draft for implementation  
**Version:** 0.1  
**Product type:** Browser-based, privacy-first PDF toolkit

## Product promise

> PDF tools without the upload.

Berkas is a web-based collection of everyday PDF tools. Processing happens locally in the user's browser. No PDF, image, document text, preview, or filename is uploaded to an application server.

## Goals

- Provide a searchable catalog of practical PDF tools.
- Require no account or signup.
- Process supported operations locally in the browser.
- Use consistent UX across all tool pages.
- Work well on desktop and remain usable on mobile.
- Keep the architecture simple enough for multiple agents to work independently.

## Non-goals for v1

- Server-side file conversion.
- OCR and scanned-document understanding.
- AI features.
- Full PDF text editing.
- Password cracking or bypassing unknown passwords.
- Guaranteed support for very large files beyond browser memory limits.
- Full Microsoft Word, PowerPoint, or Excel compatibility.

## v1 tool scope

### Core

1. Merge PDF
2. Split PDF
3. Organize PDF
4. Extract PDF Pages
5. Delete PDF Pages
6. Rotate PDF
7. Images to PDF
8. PDF to Images

### Utility

9. Compress PDF
10. Remove PDF Metadata
11. Watermark PDF
12. Add Page Numbers
13. PDF to Text
14. HTML to PDF, with documented browser limitations

### Beta / conditional

15. DOCX to PDF, only if a browser-only implementation is reliable enough. Label as Beta and document layout limitations.

### Deferred

- PDF to Word
- PDF to PowerPoint
- PDF to Excel
- PowerPoint to PDF
- Excel to PDF
- PDF/A conversion
- OCR PDF
- PDF table extraction
- Redaction
- PDF repair
- Full PDF text editing

## Homepage

The homepage is a catalog, not a single workflow. Users browse or search for a tool and choose it themselves.

### Navigation

- Berkas logo
- Merge PDF
- Split PDF
- Compress PDF
- Convert PDF
- All PDF Tools
- Privacy / About

Do not include Login or Sign up in v1.

### Homepage sections

1. Header
2. Hero
3. Local-processing notice
4. Tool search
5. Category filters
6. Featured tools
7. All tools grid
8. Privacy explanation
9. Footer

### Hero

**Headline:** Every PDF tool you need. / Nothing leaves your device.  
**Subheadline:** Merge, split, compress, convert, and organize PDFs right in your tab. No upload, no account, no waiting.  
**Trust line (badge):** Local processing · No upload · No account  
**Primary CTA:** Browse `<n>` tools → `#tools`, where `n` is derived from `PDF_TOOLS` (`status !== "coming-soon"`). Never hardcode the count.  
**Secondary CTA:** See how it works → `/privacy`  
**Micro line:** No sign-up · No file leaves this tab

The brand line `PDF tools without the upload.` stays in `<title>`, the meta description, the OG tags, and the footer.

**Hero visual:** `src/components/home/HeroFloatingChips.tsx` and `HeroPreviewPanel.tsx`. Chips replace user avatars: Berkas has no users to show, and any avatar photo would be an external request. Chips are file pills, tool icon circles, and micro-copy bubbles with example numbers, shown only at `xl` and above. The panel is one static example run (three files in, compressed result out), exposed as a single `role="img"` with an `aria-label`, not interactive, and labelled "Example" so it never reads as real user data.

### Categories

- All
- Workflows
- Organize PDF
- Convert PDF
- Optimize PDF
- Edit PDF
- PDF Security

Do not show `PDF Intelligence` until OCR, extraction, or similar features exist.

### Initial catalog cards

1. Merge PDF
2. Split PDF
3. Compress PDF
4. Organize PDF
5. Extract PDF Pages
6. Delete PDF Pages
7. Rotate PDF
8. Images to PDF
9. PDF to Images
10. PDF to JPG
11. PDF to PNG
12. PDF to WebP
13. PDF to Text
14. HTML to PDF
15. Remove PDF Metadata
16. Watermark PDF
17. Add Page Numbers

`PDF to JPG`, `PDF to PNG`, and `PDF to WebP` may share one implementation and engine.

## Shared tool-page UX

Every tool page must contain:

1. Back link or breadcrumb to All PDF Tools.
2. Tool name and short description.
3. Local-processing notice.
4. File dropzone.
5. File queue or page preview.
6. Tool-specific settings.
7. Primary action.
8. Progress state.
9. Result summary.
10. Download action.
11. Reset / process another file action.
12. Supported-format and limitation note where relevant.

### Dropzone

- Click to select.
- Drag and drop on desktop.
- Display accepted extensions and MIME types.
- Reject unsupported files before processing.
- Validate locally; never upload for validation.
- Support multiple files only where needed.

### Result

- Show output filename and size.
- Show page count where available.
- Show before/after sizes for compression.
- Offer individual download.
- Offer ZIP download for multiple outputs.
- Revoke temporary object URLs when finished.

## Functional requirements

### Merge PDF

- Accept two or more valid PDFs.
- Reorder files.
- Remove files from queue.
- Preserve selected order.
- Show total output page count.

### Split PDF

- Accept one PDF.
- Split by ranges such as `1-3, 5, 8-10`.
- Support split every page.
- Validate ranges against page count.
- Produce separate PDFs.
- Offer ZIP for multiple results.

### Organize PDF

- Render local page thumbnails.
- Drag to reorder pages.
- Rotate selected page.
- Delete page.
- Duplicate page.
- Export the resulting PDF.

### Extract and delete pages

- Select pages from thumbnails or a range field.
- Export selected pages as a new PDF.
- For delete, prevent creating a zero-page PDF.
- Show resulting page count.

### Rotate PDF

- Rotate all pages or selected pages.
- Support 90°, 180°, and 270° clockwise rotation.

### Images to PDF

- Accept JPG, JPEG, PNG, and supported WebP.
- Support multiple images.
- Reorder and remove images.
- Page sizes: Original, A4, Letter.
- Orientation: Portrait, Landscape, Auto.
- Optional margin setting.
- Handle transparent images with documented background behavior.

### PDF to Images

- Output JPG, PNG, or WebP where browser encoding supports it.
- Select all pages or a range.
- Provide scale/DPI presets.
- Preview one page before a large export.
- Download one image or a ZIP multiple images.
- Warn about memory use for high scale or many pages.

### Compress PDF

- Provide only compression presets that have real, defined behavior.
- Show original size, result size, and percentage reduction.
- Preserve text and vectors where possible.
- Warn if a fallback rasterizes pages or removes interactive content.
- Do not claim success if the output is larger or invalid.

### Remove PDF Metadata

- Remove supported title, author, subject, keywords, software, and date fields.
- Show fields found and removed where possible.
- Explain that this does not remove visible content or every possible hidden object.

### Watermark PDF

- Text watermark for v1.
- Configure text, opacity, size, color, angle, and position.
- Apply to all or selected pages.
- Preview at least one page.

### Add Page Numbers

- Choose common positions.
- Choose starting number.
- Apply to all or selected pages.
- Keep the format simple and predictable.

### PDF to Text

- Extract selectable text page by page using PDF.js.
- Allow copy and TXT download.
- Explain that scanned PDFs require OCR, which is not in v1.

### DOCX to PDF beta

- Must remain browser-only to preserve the product promise.
- Support only tested document structures.
- Label Beta.
- Warn about tables, fonts, headers, footers, page breaks, equations, and floating objects.
- Never silently send DOCX files to a remote conversion API.

## Privacy and security

- No file bytes through fetch, XHR, WebSocket, form submission, or third-party SDK.
- No file contents in analytics or error reports.
- No automatic upload on file selection.
- Do not persist documents in localStorage, IndexedDB, or Cache Storage by default.
- Do not expose contents in URL parameters or fragments.
- Avoid session recording and third-party tracking in v1.
- Self-host fonts and critical assets where practical.

### Privacy verification

For each tool:

1. Open DevTools Network.
2. Clear requests.
3. Select a test file.
4. Run the operation.
5. Confirm no file-sized request or document data leaves the browser.
6. Repeat offline after the app has loaded.

## Technical architecture

### Stack

- React
- TypeScript
- Vite
- Tailwind CSS if it matches the codebase
- `pdf-lib`
- `pdfjs-dist`
- `jszip`
- Web Workers
- Service Worker / PWA caching
- Static hosting, preferably Cloudflare Pages

### Browser APIs

- File API
- Blob and Object URL APIs
- Canvas API
- `createImageBitmap`
- Web Workers
- Optional `OffscreenCanvas`
- Optional File System Access API with a download fallback

### Suggested structure

```text
src/
  components/
  data/
    pdfTools.ts
  pages/
  tools/
    mergePdf/
    splitPdf/
    organizePdf/
    extractPdfPages/
    deletePdfPages/
    rotatePdf/
    imagesToPdf/
    pdfToImages/
    compressPdf/
    removePdfMetadata/
    watermarkPdf/
    addPageNumbers/
    pdfToText/
  lib/
    pdf/
    image/
    files/
    zip/
    validation/
  workers/
```

### Tool metadata

```ts
type ToolDefinition = {
  slug: string;
  name: string;
  description: string;
  category: ToolCategory;
  icon: string;
  status: "available" | "beta" | "coming-soon";
  accepts: string[];
  route: string;
};
```

Do not create a general workflow engine until multiple tools actually need one.

## Performance

- Lazy-load heavy PDF engines per tool.
- Use Web Workers for CPU-heavy operations.
- Render page thumbnails progressively.
- Show progress for multi-page and multi-file operations.
- Support cancellation where practical.
- Use transferable ArrayBuffers where safe.
- Show a clear memory-limit error instead of silently failing.

## Accessibility

- Keyboard support for all tools.
- Visible button fallback for every dropzone.
- Semantic links and buttons.
- Visible focus states.
- Status must not rely on color alone.
- Announce progress and errors appropriately.
- Labels for page thumbnails and selected state.
- Touch-friendly controls.

## Error messages

- `This file is not a valid PDF.`
- `This PDF is password-protected. Remove the password or use another file.`
- `Select at least two PDF files to merge.`
- `Choose at least one page.`
- `The selected page range is outside this document.`
- `This file is too large for this browser to process safely.`
- `Your browser could not decode this image format.`
- `Something went wrong while creating the PDF. Your original file was not changed.`

## Testing

- Unit tests for PDF page operations.
- Integration tests for upload, processing, and download.
- Search and category filtering.
- Keyboard navigation.
- Privacy network audit.
- Offline smoke test.

Test fixtures must include one-page PDFs, multi-page PDFs, rotated pages, different page sizes, invalid/encrypted PDFs, non-sequential selections, JPG, PNG, WebP, transparent PNG, and large images.

## Success criteria

- At least 8 core tools work in production.
- Zero file-content uploads in network audit.
- At least 95% success on supported fixtures.
- Common searches return expected tools.
- A user can complete a workflow without an account.
- No critical keyboard-accessibility issues.
- Invalid files produce readable errors.

## First implementation slice

1. Homepage catalog with tool metadata.
2. Merge PDF route.
3. Shared dropzone, queue, progress, result, and download components.
4. Local-only network audit.
5. Unit and browser tests for Merge PDF.
6. Reuse the structure for Split PDF, Images to PDF, and PDF to Images.

