import { PDFDocument } from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";

export const MAX_DOCX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_DOCX_PAGES = 100;
export const DOCX_MEMORY_WARNING_PAGES = 20;
export const DOCX_OVERFLOW_TOLERANCE_PX = 16;
export const DOCX_RENDER_SCALE = 2;
export const DOCX_JPEG_QUALITY = 0.85;
export const DOCX_PAGE_CLASS = "docx";

export const DOCX_OVERFLOW_MESSAGE =
  "This DOCX does not contain saved page breaks, so its pages cannot be laid out reliably in your browser. Open it in Word, save it again, or use another file.";
export const DOCX_TOO_LARGE_MESSAGE =
  "This file is too large for this browser to process safely.";
export const DOCX_INVALID_MESSAGE = "This file is not a valid DOCX document.";
export const DOCX_TOO_MANY_PAGES_MESSAGE = `This DOCX has more than ${MAX_DOCX_PAGES} pages. Split it into smaller files before converting.`;
export const DOCX_FAILED_MESSAGE =
  "Something went wrong while creating the PDF. Your original file was not changed.";

export class DocxToPdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocxToPdfError";
  }
}

export function docxFileName(inputName: string): string {
  const base = inputName.replace(/\.docx$/i, "").trim();
  return `${base || "document"}.pdf`;
}

export function cssPxToPt(px: number): number {
  return px * 0.75;
}

export function isPageOverflow(
  renderedHeightPx: number,
  configuredHeightPx: number,
  tolerance = DOCX_OVERFLOW_TOLERANCE_PX,
): boolean {
  if (!Number.isFinite(configuredHeightPx) || configuredHeightPx <= 0) {
    return true;
  }
  return renderedHeightPx > configuredHeightPx + tolerance;
}

export function getDocxMemoryWarning(pageCount: number): string | null {
  if (pageCount <= DOCX_MEMORY_WARNING_PAGES) return null;
  return `This document has ${pageCount} pages. Converting many pages at once uses a lot of memory. If the browser runs out of memory, split the document first.`;
}

export function getDocxSizeError(size: number): string | null {
  return size > MAX_DOCX_FILE_BYTES ? DOCX_TOO_LARGE_MESSAGE : null;
}

export async function validateDocxFile(file: File): Promise<void> {
  const sizeError = getDocxSizeError(file.size);
  if (sizeError) throw new DocxToPdfError(sizeError);

  try {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    if (!zip.file("word/document.xml")) throw new Error("missing document part");
  } catch {
    throw new DocxToPdfError(DOCX_INVALID_MESSAGE);
  }
}

const URL_ATTRS = ["src", "href", "xlink:href", "poster", "data", "srcset"];
const SAFE_URL = /^(data:|blob:|#)/i;
const BLOCKED_TAGS = "iframe, object, embed, script, link, base, form";
const EXTERNAL_CSS_URL = /url\(\s*(['"]?)(?!data:|blob:|#)[^)]*\)/gi;

// Strip every non-local URL from the rendered DOCX DOM before it reaches
// html2canvas, so linked content can never trigger a network request.
export function sanitizeRenderedDocx(root: ParentNode): void {
  root.querySelectorAll(BLOCKED_TAGS).forEach((element) => element.remove());

  root.querySelectorAll("*").forEach((element) => {
    for (const attr of URL_ATTRS) {
      const value = element.getAttribute(attr);
      if (value === null) continue;
      if (attr === "srcset" || !SAFE_URL.test(value.trim())) {
        element.removeAttribute(attr);
      }
    }
    const style = element.getAttribute("style");
    if (style && /url\(\s*(['"]?)(?!data:|blob:|#)/i.test(style)) {
      element.removeAttribute("style");
    }
  });

  root.querySelectorAll("style").forEach((element) => {
    element.textContent = (element.textContent ?? "")
      .replace(/@import[^;]+;?/gi, "")
      .replace(EXTERNAL_CSS_URL, "none");
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new DocxToPdfError(DOCX_FAILED_MESSAGE));
      },
      "image/jpeg",
      quality,
    );
  });
}

function resolveZipPath(path: string): string {
  const parts: string[] = [];
  for (const segment of path.replace(/^\/+/, "").split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") parts.pop();
    else parts.push(segment);
  }
  return parts.join("/");
}

const RELATIONSHIP_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

// Remove drawings that point at external or missing images before docx-preview
// renders them: docx-preview would assign a null src, which the browser turns
// into a same-origin request.
async function sanitizeDocxPackage(file: File): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const parser = new DOMParser();
  const serializer = new XMLSerializer();

  const imageRelsByPart = new Map<string, Map<string, boolean>>();
  for (const relsPath of Object.keys(zip.files)) {
    if (!relsPath.endsWith(".rels")) continue;
    const partPath = relsPath.replace(/_rels\/([^/]+)\.rels$/, "$1");
    if (!partPath || partPath === relsPath || partPath.endsWith("/")) continue;

    const relsFile = zip.file(relsPath);
    if (!relsFile) continue;
    const relsDoc = parser.parseFromString(
      await relsFile.async("string"),
      "application/xml",
    );
    const partDir = partPath.includes("/")
      ? partPath.slice(0, partPath.lastIndexOf("/") + 1)
      : "";
    const imageRels = new Map<string, boolean>();
    for (const rel of Array.from(
      relsDoc.getElementsByTagName("Relationship"),
    )) {
      const type = rel.getAttribute("Type") ?? "";
      if (!type.endsWith("/image")) continue;
      const id = rel.getAttribute("Id");
      if (!id) continue;
      const external = rel.getAttribute("TargetMode") === "External";
      const target = resolveZipPath(partDir + (rel.getAttribute("Target") ?? ""));
      imageRels.set(id, !external && Boolean(zip.file(target)));
    }
    if (imageRels.size > 0) imageRelsByPart.set(partPath, imageRels);
  }

  for (const [partPath, imageRels] of imageRelsByPart) {
    const partFile = zip.file(partPath);
    if (!partFile) continue;
    const partDoc = parser.parseFromString(
      await partFile.async("string"),
      "application/xml",
    );
    let changed = false;
    for (const element of Array.from(partDoc.getElementsByTagName("*"))) {
      const local = element.localName;
      if (local !== "drawing" && local !== "pict" && local !== "object") {
        continue;
      }
      const refs: string[] = [];
      for (const node of [element, ...Array.from(element.getElementsByTagName("*"))]) {
        for (const attr of Array.from(node.attributes)) {
          const isRelAttr =
            attr.namespaceURI === RELATIONSHIP_NS || attr.name.startsWith("r:");
          if (!isRelAttr) continue;
          const attrLocal = attr.localName || attr.name.replace(/^r:/, "");
          if (
            attrLocal === "embed" ||
            attrLocal === "link" ||
            (node.localName === "imagedata" && attrLocal === "id")
          ) {
            refs.push(attr.value);
          }
        }
      }
      if (refs.some((id) => imageRels.get(id) !== true)) {
        element.parentNode?.removeChild(element);
        changed = true;
      }
    }
    if (changed) {
      zip.file(partPath, serializer.serializeToString(partDoc));
    }
  }

  return zip.generateAsync({ type: "blob" });
}

export type DocxToPdfOptions = {
  onProgress?: (progress: ToolProgress) => void;
  onPageCount?: (pageCount: number) => void;
};

export async function docxToPdf(
  file: File,
  options: DocxToPdfOptions = {},
): Promise<ToolResult> {
  const { onProgress, onPageCount } = options;
  const sizeError = getDocxSizeError(file.size);
  if (sizeError) throw new DocxToPdfError(sizeError);

  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.style.cssText =
    "position:fixed;left:-100000px;top:0;width:max-content;pointer-events:none;";
  document.body.appendChild(container);

  try {
    onProgress?.({ completed: 0, total: 0, label: "Rendering document…" });
    const safeFile = await sanitizeDocxPackage(file);
    const { renderAsync } = await import("docx-preview");
    await renderAsync(safeFile, container, container, {
      inWrapper: true,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      useBase64URL: true,
      renderAltChunks: false,
      renderHeaders: true,
      renderFooters: true,
      renderComments: false,
      renderChanges: false,
      debug: false,
    });
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    sanitizeRenderedDocx(container);

    const pages = Array.from(
      container.querySelectorAll<HTMLElement>(`section.${DOCX_PAGE_CLASS}`),
    );
    if (pages.length === 0) throw new DocxToPdfError(DOCX_INVALID_MESSAGE);
    if (pages.length > MAX_DOCX_PAGES) {
      throw new DocxToPdfError(DOCX_TOO_MANY_PAGES_MESSAGE);
    }

    for (const page of pages) {
      const configuredHeight = Number.parseFloat(
        getComputedStyle(page).minHeight,
      );
      const renderedHeight = page.getBoundingClientRect().height;
      if (isPageOverflow(renderedHeight, configuredHeight)) {
        throw new DocxToPdfError(DOCX_OVERFLOW_MESSAGE);
      }
    }
    onPageCount?.(pages.length);

    const html2canvas = (await import("html2canvas")).default;
    const pdf = await PDFDocument.create();
    const total = pages.length + 1;

    // html2canvas 1.4.1 cannot parse the oklch colors Tailwind v4 puts on
    // body; plain rgb equivalents keep the page visually identical.
    const previousBodyStyle = document.body.getAttribute("style");
    document.body.style.backgroundColor = "#f8fafc";
    document.body.style.color = "#0f172a";
    try {
      for (let index = 0; index < pages.length; index += 1) {
        onProgress?.({
          completed: index,
          total,
          label: `Rendering page ${index + 1} of ${pages.length}…`,
        });
        const page = pages[index];
        const rect = page.getBoundingClientRect();
        const canvas = await html2canvas(page, {
          scale: DOCX_RENDER_SCALE,
          backgroundColor: "#ffffff",
          logging: false,
          useCORS: false,
        });
        try {
          const jpegBlob = await canvasToJpegBlob(canvas, DOCX_JPEG_QUALITY);
          const image = await pdf.embedJpg(await jpegBlob.arrayBuffer());
          const width = cssPxToPt(rect.width);
          const height = cssPxToPt(rect.height);
          const pdfPage = pdf.addPage([width, height]);
          pdfPage.drawImage(image, { x: 0, y: 0, width, height });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    } finally {
      if (previousBodyStyle === null) document.body.removeAttribute("style");
      else document.body.setAttribute("style", previousBodyStyle);
    }

    onProgress?.({ completed: pages.length, total, label: "Saving PDF…" });
    const bytes = await pdf.save();
    const check = await PDFDocument.load(bytes, { updateMetadata: false });
    if (check.getPageCount() !== pages.length) {
      throw new DocxToPdfError(DOCX_FAILED_MESSAGE);
    }
    const blob = new Blob([Uint8Array.from(bytes)], {
      type: "application/pdf",
    });
    onProgress?.({ completed: total, total, label: "Done" });
    return {
      blob,
      fileName: docxFileName(file.name),
      pageCount: pages.length,
      size: blob.size,
    };
  } catch (err) {
    if (err instanceof DocxToPdfError) throw err;
    throw new DocxToPdfError(DOCX_FAILED_MESSAGE);
  } finally {
    container.remove();
  }
}
