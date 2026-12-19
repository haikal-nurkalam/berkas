import type { ToolResult } from "../tools/types";

// Revoking synchronously can cancel the download in some browsers.
const REVOKE_DELAY_MS = 10_000;

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

export async function downloadZip(
  files: ToolResult[],
  zipName: string,
): Promise<void> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const file of files) {
    zip.file(file.fileName, file.blob);
  }
  const blob = await zip.generateAsync({ type: "blob" });
  downloadBlob(blob, zipName);
}

// Positive means smaller output, negative means larger.
export function getSizeChangePercent(
  originalSize: number,
  resultSize: number,
): number | null {
  if (!Number.isFinite(originalSize) || originalSize <= 0) return null;
  return Math.round(((originalSize - resultSize) / originalSize) * 100);
}
