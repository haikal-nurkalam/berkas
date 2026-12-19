# Berkas — Architecture Notes

## Core rule

The app is a static web application. User files are processed in memory inside the browser. There is no application API for uploading or transforming files.

## Technology choices

- React + TypeScript + Vite
- `pdf-lib` for PDF creation and page operations
- `pdfjs-dist` for parsing, rendering, preview, and text extraction
- `jszip` for multi-file downloads
- Web Workers for expensive processing
- Service Worker/PWA for caching app assets
- Static hosting such as Cloudflare Pages

## Processing flow

```text
File input
  -> local File object
  -> ArrayBuffer in browser memory
  -> tool processor or Worker
  -> Blob output
  -> local object URL
  -> user download
```

The file content must never enter a network request.

## Boundaries

### UI layer

Responsible for dropzones, queue state, tool settings, progress, errors, and downloads.

### Tool layer

Responsible for one user-facing operation. It validates input, calls library helpers, and returns a standard result.

### Library layer

Responsible for PDF loading, page selection parsing, Blob creation, file naming, ZIP creation, image decoding, and image encoding.

### Worker layer

Responsible for heavy operations that could block the UI. Keep worker messages serializable and report progress.

## Conventions

- Keep processors pure where practical.
- Do not put PDF processing inside React components.
- Do not add a backend for convenience.
- Prefer one shared implementation with options over duplicate format-specific implementations.
- Lazy-load heavy dependencies per route.
- Do not persist document bytes by default.

## Standard result

```ts
type ToolProgress = {
  completed: number;
  total: number;
  label?: string;
};

type ToolResult = {
  blob: Blob;
  fileName: string;
  pageCount?: number;
  size: number;
};
```

## Download rules

- Use object URLs for generated files.
- Revoke object URLs after download or reset.
- Use ZIP only when there are multiple output files.
- Generate output names locally from the input name and operation.

## Privacy rules

- No analytics payload may include file names or contents.
- No session replay.
- No third-party conversion API.
- Production network audit is required before release.

