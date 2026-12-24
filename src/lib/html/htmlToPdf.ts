import { PDFDocument } from "pdf-lib";
import type { ToolProgress, ToolResult } from "../tools/types";

export const MAX_HTML_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_HTML_PAGES = 100;
export const HTML_TOO_LARGE_MESSAGE = "This HTML file is too large. Choose a file smaller than 10 MB.";
export const HTML_INVALID_MESSAGE = "This file does not contain a readable HTML document.";
export const HTML_FAILED_MESSAGE = "We could not create the PDF. Your original file was not changed.";

export type HtmlPageSize = "a4" | "letter";
export type HtmlOrientation = "portrait" | "landscape";
export type HtmlMargin = "none" | "small" | "normal";
export type HtmlToPdfOptions = {
  pageSize?: HtmlPageSize;
  orientation?: HtmlOrientation;
  margin?: HtmlMargin;
  onProgress?: (progress: ToolProgress) => void;
  onPageCount?: (count: number) => void;
};

export class HtmlToPdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HtmlToPdfError";
  }
}

export function htmlFileName(name: string): string {
  return `${name.replace(/\.html?$/i, "").trim() || "document"}.pdf`;
}

export function getHtmlPagePixels(
  size: HtmlPageSize,
  orientation: HtmlOrientation,
): { width: number; height: number } {
  const portrait = size === "letter" ? { width: 816, height: 1056 } : { width: 794, height: 1123 };
  return orientation === "landscape"
    ? { width: portrait.height, height: portrait.width }
    : portrait;
}

export function getHtmlMarginPixels(margin: HtmlMargin): number {
  if (margin === "none") return 0;
  return margin === "small" ? 24 : 48;
}

const BLOCKED_ELEMENTS = "script, iframe, frame, frameset, object, embed, form, input, button, textarea, select, link, base, meta[http-equiv]";
const URL_ATTRIBUTES = ["src", "href", "poster", "data", "action", "formaction", "srcset", "xlink:href"];
const SAFE_URL = /^(data:image\/(?:png|jpeg|jpg|gif|webp);|#)/i;
const EXTERNAL_CSS_URL = /url\(\s*(['"]?)(?!data:image\/(?:png|jpeg|jpg|gif|webp);)[^)]*\)/gi;

export function sanitizeHtmlDocument(doc: Document): void {
  doc.querySelectorAll(BLOCKED_ELEMENTS).forEach((node) => node.remove());
  doc.querySelectorAll("*").forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith("on")) element.removeAttribute(attribute.name);
    }
    for (const name of URL_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value !== null && (name === "srcset" || !SAFE_URL.test(value.trim()))) {
        element.removeAttribute(name);
      }
    }
    const style = element.getAttribute("style");
    if (style) element.setAttribute("style", style.replace(EXTERNAL_CSS_URL, "none"));
  });
  doc.querySelectorAll("style").forEach((style) => {
    style.textContent = (style.textContent ?? "")
      .replace(/@import[^;]+;?/gi, "")
      .replace(EXTERNAL_CSS_URL, "none");
  });
}

export function parseAndSanitizeHtml(source: string): Document {
  const doc = new DOMParser().parseFromString(source, "text/html");
  sanitizeHtmlDocument(doc);
  if (!doc.body || !doc.body.textContent?.trim()) throw new HtmlToPdfError(HTML_INVALID_MESSAGE);
  return doc;
}

export async function validateHtmlFile(file: File): Promise<void> {
  if (file.size > MAX_HTML_FILE_BYTES) throw new HtmlToPdfError(HTML_TOO_LARGE_MESSAGE);
  parseAndSanitizeHtml(await file.text());
}

function waitForLayout(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

type RenderedDocument = {
  host: HTMLElement;
  page: HTMLElement;
  flow: HTMLElement;
  pageCount: number;
  contentHeight: number;
  viewportHeight: number;
};

// Render the complete, sanitized body as normal browser flow. Each PDF page is
// a viewport onto that same flow. This works for nested blocks, multiple tables,
// lists, images, and mixed content without making assumptions about the markup.
async function renderDocumentFlow(
  source: Document,
  width: number,
  height: number,
  margin: number,
): Promise<RenderedDocument> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none;background:#fff;";
  const styles = Array.from(source.head.querySelectorAll("style")).map((node) => node.cloneNode(true));
  styles.forEach((node) => host.appendChild(node));
  document.body.appendChild(host);

  const viewportHeight = height - margin * 2;
  const contentWidth = width - margin * 2;
  const measure = document.createElement("div");
  measure.style.cssText = `box-sizing:border-box;width:${contentWidth}px;background:#fff;color:#000;font-family:Arial,sans-serif;`;
  measure.append(...Array.from(source.body.childNodes).map((node) => node.cloneNode(true)));
  host.appendChild(measure);
  await waitForLayout();
  const contentHeight = Math.max(1, Math.ceil(measure.getBoundingClientRect().height));
  const pageCount = Math.max(1, Math.ceil(contentHeight / viewportHeight));

  const page = document.createElement("section");
  page.dataset.htmlPdfPage = "true";
  page.style.cssText = `position:relative;box-sizing:border-box;width:${width}px;height:${height}px;padding:${margin}px;overflow:hidden;background:#fff;color:#000;font-family:Arial,sans-serif;`;
  const window = document.createElement("div");
  window.style.cssText = `position:relative;width:${contentWidth}px;height:${viewportHeight}px;overflow:hidden;`;
  const flow = document.createElement("div");
  flow.style.cssText = `position:absolute;left:0;top:0;box-sizing:border-box;width:${contentWidth}px;background:#fff;color:#000;font-family:Arial,sans-serif;`;
  flow.append(...Array.from(source.body.childNodes).map((node) => node.cloneNode(true)));
  window.appendChild(flow);
  page.appendChild(window);
  measure.remove();
  host.appendChild(page);
  await waitForLayout();
  return { host, page, flow, pageCount, contentHeight, viewportHeight };
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new HtmlToPdfError(HTML_FAILED_MESSAGE)),
    "image/jpeg",
    0.9,
  ));
}

export async function htmlToPdf(file: File, options: HtmlToPdfOptions = {}): Promise<ToolResult> {
  if (file.size > MAX_HTML_FILE_BYTES) throw new HtmlToPdfError(HTML_TOO_LARGE_MESSAGE);
  const pageSize = options.pageSize ?? "a4";
  const orientation = options.orientation ?? "portrait";
  const margin = getHtmlMarginPixels(options.margin ?? "normal");
  const dimensions = getHtmlPagePixels(pageSize, orientation);
  let host: HTMLElement | null = null;
  try {
    options.onProgress?.({ completed: 0, total: 0, label: "Preparing HTML…" });
    const parsed = parseAndSanitizeHtml(await file.text());
    const rendered = await renderDocumentFlow(parsed, dimensions.width, dimensions.height, margin);
    host = rendered.host;
    if (rendered.pageCount > MAX_HTML_PAGES) {
      throw new HtmlToPdfError(`This document has more than ${MAX_HTML_PAGES} pages. Use a smaller HTML file.`);
    }
    options.onPageCount?.(rendered.pageCount);
    const html2canvas = (await import("html2canvas")).default;
    const pdf = await PDFDocument.create();
    const total = rendered.pageCount + 1;
    const previousBodyStyle = document.body.getAttribute("style");
    document.body.style.backgroundColor = "#ffffff";
    document.body.style.color = "#000000";
    try {
      for (let index = 0; index < rendered.pageCount; index += 1) {
        options.onProgress?.({ completed: index, total, label: `Rendering page ${index + 1} of ${rendered.pageCount}…` });
        rendered.flow.style.transform = `translateY(-${index * rendered.viewportHeight}px)`;
        await waitForLayout();
        const canvas = await html2canvas(rendered.page, {
          scale: 1.5,
          backgroundColor: "#ffffff",
          logging: false,
          useCORS: false,
        });
        try {
          const image = await pdf.embedJpg(await (await canvasToJpeg(canvas)).arrayBuffer());
          const pdfPage = pdf.addPage([dimensions.width * 0.75, dimensions.height * 0.75]);
          pdfPage.drawImage(image, { x: 0, y: 0, width: pdfPage.getWidth(), height: pdfPage.getHeight() });
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }
    } finally {
      if (previousBodyStyle === null) document.body.removeAttribute("style");
      else document.body.setAttribute("style", previousBodyStyle);
    }
    options.onProgress?.({ completed: rendered.pageCount, total, label: "Saving PDF…" });
    const bytes = await pdf.save();
    const blob = new Blob([Uint8Array.from(bytes)], { type: "application/pdf" });
    options.onProgress?.({ completed: total, total, label: "Done" });
    return { blob, fileName: htmlFileName(file.name), pageCount: rendered.pageCount, size: blob.size };
  } catch (error) {
    if (error instanceof HtmlToPdfError) throw error;
    throw new HtmlToPdfError(HTML_FAILED_MESSAGE);
  } finally {
    host?.remove();
  }
}
