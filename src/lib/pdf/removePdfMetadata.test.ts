import { describe, expect, it } from "vitest";
import { PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { PdfLoadError } from "./loadPdf";
import {
  inspectPdfMetadata,
  readPdfMetadata,
  removePdfMetadata,
} from "./removePdfMetadata";

async function makePdfWithMetadata(name = "doc.pdf"): Promise<File> {
  const doc = await PDFDocument.create();
  doc.addPage([100, 400]);
  doc.addPage([110, 400]);
  doc.setTitle("Secret Title");
  doc.setAuthor("Alice");
  doc.setSubject("Quarterly plan");
  doc.setKeywords(["alpha", "beta"]);
  doc.setCreator("CreatorApp");
  doc.setProducer("ProducerApp");
  doc.setCreationDate(new Date("2020-01-02T03:04:05Z"));
  doc.setModificationDate(new Date("2021-02-03T04:05:06Z"));
  doc.catalog.set(
    PDFName.of("Metadata"),
    doc.context.register(
      doc.context.stream("<?xpacket?><x:xmpmeta>SecretXMP</x:xmpmeta>"),
    ),
  );
  const bytes = Uint8Array.from(await doc.save());
  return new File([bytes], name, { type: "application/pdf" });
}

async function makeCleanPdf(name = "clean.pdf"): Promise<File> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.addPage([120, 400]);
  const bytes = Uint8Array.from(await doc.save());
  return new File([bytes], name, { type: "application/pdf" });
}

describe("readPdfMetadata", () => {
  it("reports supported fields and XMP presence", async () => {
    const file = await makePdfWithMetadata();
    const report = await inspectPdfMetadata(file);
    expect(report.hasXmp).toBe(true);
    expect(report.fields).toEqual([
      { key: "Title", label: "Title", value: "Secret Title" },
      { key: "Author", label: "Author", value: "Alice" },
      { key: "Subject", label: "Subject", value: "Quarterly plan" },
      { key: "Keywords", label: "Keywords", value: "alpha beta" },
      { key: "Creator", label: "Creator (software)", value: "CreatorApp" },
      { key: "Producer", label: "Producer (software)", value: "ProducerApp" },
      {
        key: "CreationDate",
        label: "Creation date",
        value: "2020-01-02 03:04:05 UTC",
      },
      {
        key: "ModDate",
        label: "Modification date",
        value: "2021-02-03 04:05:06 UTC",
      },
    ]);
  });

  it("reports no fields for a PDF without metadata", async () => {
    const file = await makeCleanPdf();
    const report = await inspectPdfMetadata(file);
    expect(report.fields).toEqual([]);
    expect(report.hasXmp).toBe(false);
  });

  it("ignores malformed values instead of throwing", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    const info = doc.context.lookup(doc.context.trailerInfo.Info);
    if (info instanceof PDFDict) {
      info.set(PDFName.of("Title"), doc.context.obj({ broken: true }));
    }
    const report = readPdfMetadata(doc);
    expect(report.fields.some((field) => field.key === "Title")).toBe(false);
  });
});

describe("removePdfMetadata", () => {
  it("removes Info fields and XMP while keeping pages", async () => {
    const file = await makePdfWithMetadata("SCAN.PDF");
    const output = await removePdfMetadata(file);

    expect(output.fileName).toBe("SCAN-clean.pdf");
    expect(output.pageCount).toBe(2);
    expect(output.removed.map((field) => field.key)).toEqual([
      "Title",
      "Author",
      "Subject",
      "Keywords",
      "Creator",
      "Producer",
      "CreationDate",
      "ModDate",
    ]);
    expect(output.removedXmp).toBe(true);

    const bytes = new Uint8Array(await output.blob.arrayBuffer());
    const raw = new TextDecoder("latin1").decode(bytes);
    expect(raw).not.toContain("Secret Title");
    expect(raw).not.toContain("Alice");
    expect(raw).not.toContain("SecretXMP");
    expect(raw).not.toContain("ProducerApp");

    const cleaned = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(cleaned.getPageCount()).toBe(2);
    expect(cleaned.getPages().map((page) => page.getSize().width)).toEqual([
      100, 110,
    ]);
    expect(cleaned.context.trailerInfo.Info).toBeUndefined();
    expect(cleaned.catalog.get(PDFName.of("Metadata"))).toBeUndefined();
    expect(readPdfMetadata(cleaned)).toEqual({ fields: [], hasXmp: false });
  });

  it("also clears custom Info keys", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.setTitle("Title");
    const info = doc.context.lookup(doc.context.trailerInfo.Info);
    if (info instanceof PDFDict) {
      info.set(PDFName.of("Company"), PDFString.of("AcmeCorp"));
    }
    const file = new File([Uint8Array.from(await doc.save())], "custom.pdf", {
      type: "application/pdf",
    });

    const output = await removePdfMetadata(file);
    const raw = new TextDecoder("latin1").decode(
      new Uint8Array(await output.blob.arrayBuffer()),
    );
    expect(raw).not.toContain("AcmeCorp");
    expect(raw).not.toContain("Title");
  });

  it("returns a valid clean copy when there is no metadata", async () => {
    const file = await makeCleanPdf("plain.pdf");
    const output = await removePdfMetadata(file);
    expect(output.fileName).toBe("plain-clean.pdf");
    expect(output.removed).toEqual([]);
    expect(output.removedXmp).toBe(false);
    const cleaned = await PDFDocument.load(
      new Uint8Array(await output.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    expect(cleaned.getPageCount()).toBe(1);
  });

  it("reports progress", async () => {
    const file = await makePdfWithMetadata();
    const labels: string[] = [];
    await removePdfMetadata(file, (progress) => {
      if (progress.label) labels.push(progress.label);
    });
    expect(labels[0]).toContain("Reading");
    expect(labels[labels.length - 1]).toBe("Done");
  });

  it("rejects invalid and encrypted PDFs with PRD messages", async () => {
    const invalid = new File(["not a pdf"], "fake.pdf", {
      type: "application/pdf",
    });
    const invalidError = await removePdfMetadata(invalid).catch((err) => err);
    expect(invalidError).toBeInstanceOf(PdfLoadError);
    expect(invalidError.message).toBe("This file is not a valid PDF.");

    const source = await makeCleanPdf("locked-source.pdf");
    const original = new Uint8Array(await source.arrayBuffer());
    const marker = new TextEncoder().encode("/Root 2 0 R");
    const insert = new TextEncoder().encode(" /Encrypt 3 0 R");
    let at = -1;
    for (let index = 0; index <= original.length - marker.length; index += 1) {
      if (marker.every((byte, offset) => original[index + offset] === byte)) {
        at = index + marker.length;
        break;
      }
    }
    expect(at).toBeGreaterThan(0);
    const lockedBytes = new Uint8Array(
      original.length + insert.length,
    );
    lockedBytes.set(original.subarray(0, at), 0);
    lockedBytes.set(insert, at);
    lockedBytes.set(original.subarray(at), at + insert.length);
    const locked = new File([lockedBytes], "locked.pdf", {
      type: "application/pdf",
    });
    const lockedError = await removePdfMetadata(locked).catch((err) => err);
    expect(lockedError).toBeInstanceOf(PdfLoadError);
    expect(lockedError.code).toBe("encrypted");
  });
});
