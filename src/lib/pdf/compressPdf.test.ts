import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
} from "pdf-lib";
import { PdfLoadError } from "./loadPdf";
import {
  COMPRESS_PRESETS,
  COMPRESS_FAILED_MESSAGE,
  CompressPdfError,
  DEFAULT_COMPRESSION_LEVEL,
  PRESET_OPTIONS,
  RASTER_WARNING_MESSAGE,
  compressPdf,
  compressPdfLossless,
  compressedFileName,
  getCompressMemoryWarning,
  getPresetSpec,
  isRasterPreset,
} from "./compressPdf";

async function makePdf(
  name = "doc.pdf",
  options: { metadata?: boolean; headerText?: string } = {},
): Promise<File> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const page = doc.addPage([300, 400]);
  if (options.headerText) {
    const font = await doc.embedFont("Helvetica");
    page.drawText(options.headerText, { x: 40, y: 340, size: 14, font });
  }
  if (options.metadata) {
    doc.setTitle("Private Title");
    doc.setAuthor("Jane Doe");
    doc.setSubject("Internal notes");
    doc.setKeywords(["secret", "draft"]);
    doc.setCreator("WriterApp");
    doc.setProducer("ProducerApp");
    doc.setCreationDate(new Date("2020-01-02T03:04:05Z"));
    doc.setModificationDate(new Date("2021-02-03T04:05:06Z"));
    doc.catalog.set(
      PDFName.of("Metadata"),
      doc.context.register(
        doc.context.stream(
          `<?xpacket?><x:xmpmeta>${"SecretXMP".repeat(2000)}</x:xmpmeta>`,
        ),
      ),
    );
  }
  const bytes = Uint8Array.from(await doc.save());
  return new File([bytes], name, { type: "application/pdf" });
}

async function pageContent(
  doc: PDFDocument,
  pageIndex: number,
): Promise<string> {
  const page = doc.getPages()[pageIndex];
  const contents = doc.context.lookup(page.node.Contents());
  const streams =
    contents instanceof PDFArray
      ? contents.asArray().map((ref) => doc.context.lookup(ref))
      : [contents];
  let text = "";
  for (const stream of streams) {
    if (stream instanceof PDFRawStream) {
      text += new TextDecoder("latin1").decode(
        decodePDFRawStream(stream).decode(),
      );
    }
  }
  return text;
}

describe("compress presets", () => {
  it("defines three compression levels from smallest to best quality", () => {
    expect(COMPRESS_PRESETS.map((preset) => preset.value)).toEqual([
      "raster-high",
      "raster-balanced",
      "raster-low",
    ]);
    expect(COMPRESS_PRESETS.map((preset) => preset.dpi)).toEqual([96, 150, 150]);
    expect(COMPRESS_PRESETS.map((preset) => preset.quality)).toEqual([
      0.7, 0.8, 0.9,
    ]);
    expect(DEFAULT_COMPRESSION_LEVEL).toBe("raster-balanced");
    expect(RASTER_WARNING_MESSAGE).toContain("Text is no longer selectable");
    expect(COMPRESS_FAILED_MESSAGE).toBe(
      "Something went wrong while creating the PDF. Your original file was not changed.",
    );
  });

  it("looks up the spec for a compression level", () => {
    expect(getPresetSpec("raster-high")).toMatchObject({ dpi: 96, quality: 0.7 });
    expect(getPresetSpec("raster-low")).toMatchObject({
      dpi: 150,
      quality: 0.9,
    });
  });

  it("lists the lossless option first, then the levels", () => {
    expect(PRESET_OPTIONS.map((option) => option.value)).toEqual([
      "lossless",
      "raster-high",
      "raster-balanced",
      "raster-low",
    ]);
    expect(PRESET_OPTIONS[0].label).toContain("lossless");
    for (const option of PRESET_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(0);
      expect(option.description.length).toBeGreaterThan(0);
    }
  });

  it("detects rasterize presets", () => {
    expect(isRasterPreset("lossless")).toBe(false);
    expect(isRasterPreset("raster-high")).toBe(true);
    expect(isRasterPreset("raster-balanced")).toBe(true);
    expect(isRasterPreset("raster-low")).toBe(true);
  });

  it("names the output from the input file", () => {
    expect(compressedFileName("REPORT.PDF")).toBe("REPORT-compressed.pdf");
    expect(compressedFileName("my report.pdf")).toBe(
      "my report-compressed.pdf",
    );
    expect(compressedFileName(".pdf")).toBe("document-compressed.pdf");
  });

  it("warns only for large rasterize jobs", () => {
    expect(getCompressMemoryWarning("lossless", 100)).toBeNull();
    expect(getCompressMemoryWarning("raster-balanced", 3)).toBeNull();
    expect(getCompressMemoryWarning("raster-high", 12)).toBeNull();
    expect(getCompressMemoryWarning("raster-high", 0)).toBeNull();

    const raster150 = getCompressMemoryWarning("raster-balanced", 12);
    expect(raster150).toContain("12 pages at 150 DPI");
    expect(raster150).toContain("may use a lot of memory");

    const raster96 = getCompressMemoryWarning("raster-high", 21);
    expect(raster96).toContain("21 pages at 96 DPI");
  });
});

describe("compressPdfLossless", () => {
  it("removes metadata, preserves text, and reports the size change", async () => {
    const file = await makePdf("REPORT.PDF", {
      metadata: true,
      headerText: "Hello",
    });
    const result = await compressPdf(file, "lossless");

    expect(result.fileName).toBe("REPORT-compressed.pdf");
    expect(result.pageCount).toBe(1);
    expect(result.originalSize).toBe(file.size);
    expect(result.size).toBeLessThan(file.size);
    expect(result.size).toBe(result.blob.size);
    expect(result.smaller).toBe(true);
    expect(result.reductionPercent).toBeGreaterThan(0);
    expect(result.textSelectable).toBe(true);
    expect(result.preset).toBe("lossless");
    expect(result.blob.type).toBe("application/pdf");

    const bytes = new Uint8Array(await result.blob.arrayBuffer());
    const raw = new TextDecoder("latin1").decode(bytes);
    expect(raw).not.toContain("Private Title");
    expect(raw).not.toContain("SecretXMP");
    expect(raw).not.toContain("ProducerApp");

    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(1);
    expect(await pageContent(doc, 0)).toContain("<48656C6C6F> Tj");
  });

  it("reports whether a PDF without metadata gets smaller", async () => {
    const file = await makePdf("plain.pdf", { headerText: "Hello" });
    const result = await compressPdfLossless(file);
    expect(result.fileName).toBe("plain-compressed.pdf");
    expect(result.originalSize).toBe(file.size);
    expect(result.preset).toBe("lossless");
    expect(result.textSelectable).toBe(true);
    expect(result.smaller).toBe(result.size < file.size);
    expect(result.reductionPercent).toBe(
      Math.round(((file.size - result.size) / file.size) * 100),
    );

    const doc = await PDFDocument.load(
      new Uint8Array(await result.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    expect(doc.getPageCount()).toBe(1);
  });

  it("reports progress and finishes on Done", async () => {
    const file = await makePdf("doc.pdf", { headerText: "Hello" });
    const events: { completed: number; total: number; label?: string }[] = [];
    await compressPdfLossless(file, (progress) => events.push(progress));
    expect(events[0].label).toContain("Reading");
    expect(events[events.length - 1].label).toBe("Done");
    expect(events.length).toBeGreaterThan(1);
  });

  it("rejects invalid and encrypted PDFs with PRD messages", async () => {
    const invalid = new File(["not a pdf"], "fake.pdf", {
      type: "application/pdf",
    });
    const invalidError = await compressPdfLossless(invalid).catch(
      (err) => err,
    );
    expect(invalidError).toBeInstanceOf(PdfLoadError);
    expect(invalidError.message).toBe("This file is not a valid PDF.");

    const source = await makePdf("locked-source.pdf");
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
    const lockedBytes = new Uint8Array(original.length + insert.length);
    lockedBytes.set(original.subarray(0, at), 0);
    lockedBytes.set(insert, at);
    lockedBytes.set(original.subarray(at), at + insert.length);
    const locked = new File([lockedBytes], "locked.pdf", {
      type: "application/pdf",
    });
    const lockedError = await compressPdfLossless(locked).catch((err) => err);
    expect(lockedError).toBeInstanceOf(PdfLoadError);
    expect(lockedError.code).toBe("encrypted");
  });

  it("exposes a typed error class for creation failures", () => {
    const error = new CompressPdfError(COMPRESS_FAILED_MESSAGE);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("CompressPdfError");
    expect(error.message).toBe(COMPRESS_FAILED_MESSAGE);
  });
});
