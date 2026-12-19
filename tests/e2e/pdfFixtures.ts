import { PDFDocument } from "pdf-lib";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type MergeFixtures = {
  dir: string;
  aPdf: string;
  bPdf: string;
  fakePdf: string;
  lockedPdf: string;
};

async function writePdf(
  filePath: string,
  pageWidths: number[],
  marker?: string,
): Promise<void> {
  const doc = await PDFDocument.create();
  for (const width of pageWidths) doc.addPage([width, 400]);
  const bytes = Buffer.from(await doc.save());
  // A PDF comment keeps the marker in the raw bytes without affecting validity.
  const withMarker = marker
    ? Buffer.concat([bytes, Buffer.from(`\n%${marker}\n`, "latin1")])
    : bytes;
  fs.writeFileSync(filePath, withMarker);
}

export async function createMergeFixtures(
  options: { marker?: string } = {},
): Promise<MergeFixtures> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yoo-pdf-merge-"));
  const aPdf = path.join(dir, "a.pdf");
  const bPdf = path.join(dir, "b.pdf");
  const fakePdf = path.join(dir, "fake.pdf");
  const lockedPdf = path.join(dir, "locked.pdf");

  await writePdf(aPdf, [300, 310], options.marker);
  await writePdf(bPdf, [400, 410, 420], options.marker);
  fs.writeFileSync(fakePdf, "this is not a pdf");

  const lockedSource = path.join(dir, "locked-source.pdf");
  await writePdf(lockedSource, [300]);
  const lockedText = fs
    .readFileSync(lockedSource)
    .toString("latin1")
    .replace("/Root 2 0 R", "/Root 2 0 R /Encrypt 3 0 R");
  fs.writeFileSync(lockedPdf, Buffer.from(lockedText, "latin1"));
  fs.rmSync(lockedSource);

  return { dir, aPdf, bPdf, fakePdf, lockedPdf };
}

export function removeMergeFixtures(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true });
}
