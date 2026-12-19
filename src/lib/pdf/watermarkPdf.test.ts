import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
  degrees,
} from "pdf-lib";
import { PdfLoadError } from "./loadPdf";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import { PageRangeError } from "./pageRanges";
import {
  WATERMARK_EMPTY_MESSAGE,
  WATERMARK_UNSUPPORTED_MESSAGE,
  WatermarkError,
  computeWatermarkPlacement,
  measureWatermarkText,
  normalizeWatermarkText,
  validateWatermarkText,
  watermarkPdfFile,
  type WatermarkOptions,
} from "./watermarkPdf";

async function makePdf(
  name = "doc.pdf",
  widths: number[] = [300, 320],
  rotation = 0,
): Promise<File> {
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (const width of widths) {
    const page = doc.addPage([width, 400]);
    if (rotation) page.setRotation(degrees(rotation));
  }
  const bytes = Uint8Array.from(await doc.save());
  return new File([bytes], name, { type: "application/pdf" });
}

const baseOptions: WatermarkOptions = {
  text: "CONFIDENTIAL",
  opacity: 0.25,
  size: 48,
  color: "#64748b",
  angle: 45,
  position: "center",
  pages: [1, 2],
};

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

function pageOpacity(doc: PDFDocument, pageIndex: number): string | undefined {
  const page = doc.getPages()[pageIndex];
  const resources = page.node.Resources();
  if (!resources) return undefined;
  const ref = resources.get(PDFName.of("ExtGState"));
  if (!ref) return undefined;
  const states = doc.context.lookup(ref, PDFDict);
  for (const key of states.keys()) {
    const dict = states.lookup(key, PDFDict);
    const ca = dict.get(PDFName.of("ca"));
    if (ca) return ca.toString();
  }
  return undefined;
}

function textMatrix(content: string): number[] | null {
  const match =
    /([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) [-\d.e]+ [-\d.e]+ Tm/.exec(
      content,
    );
  return match ? match.slice(1, 5).map(Number) : null;
}

describe("watermark text helpers", () => {
  it("normalizes whitespace and trims", () => {
    expect(normalizeWatermarkText("  DRAFT\n copy  ")).toBe("DRAFT copy");
  });

  it("validates empty and unsupported text", () => {
    expect(validateWatermarkText("   ")).toBe(WATERMARK_EMPTY_MESSAGE);
    expect(validateWatermarkText("Hello 😀")).toBe(
      WATERMARK_UNSUPPORTED_MESSAGE,
    );
    expect(validateWatermarkText("机密")).toBe(WATERMARK_UNSUPPORTED_MESSAGE);
    expect(validateWatermarkText("Café — 2026 €")).toBeNull();
  });

  it("measures supported text and returns null for unsupported text", () => {
    const measured = measureWatermarkText("CONFIDENTIAL", 48);
    expect(measured).not.toBeNull();
    expect(measured!.width).toBeGreaterThan(0);
    expect(measured!.height).toBeGreaterThan(0);
    expect(measured!.width).toBeGreaterThan(measured!.height);
    expect(measureWatermarkText("", 48)).toBeNull();
    expect(measureWatermarkText("机密", 48)).toBeNull();
  });
});

describe("computeWatermarkPlacement", () => {
  it("centers horizontal text on an unrotated page", () => {
    const placement = computeWatermarkPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 0,
      textWidth: 120,
      textHeight: 30,
      angle: 0,
      position: "center",
    });
    expect(placement.visualCenterX).toBe(150);
    expect(placement.visualCenterY).toBe(200);
    expect(placement.x).toBe(90);
    expect(placement.y).toBe(185);
    expect(placement.rotation).toBe(0);
  });

  it("places corner watermarks inside the margin", () => {
    const topLeft = computeWatermarkPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 0,
      textWidth: 120,
      textHeight: 30,
      angle: 0,
      position: "top-left",
      margin: 20,
    });
    expect(topLeft.x).toBe(20);
    expect(topLeft.y).toBe(350);

    const bottomRight = computeWatermarkPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 0,
      textWidth: 120,
      textHeight: 30,
      angle: 0,
      position: "bottom-right",
      margin: 20,
    });
    expect(bottomRight.x).toBe(160);
    expect(bottomRight.y).toBe(20);
  });

  it("rotates the baseline around the text box center", () => {
    const placement = computeWatermarkPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 0,
      textWidth: 120,
      textHeight: 30,
      angle: 90,
      position: "center",
    });
    expect(placement.rotation).toBe(90);
    expect(placement.x).toBeCloseTo(165);
    expect(placement.y).toBeCloseTo(140);
  });

  it("accounts for a rotated page", () => {
    const placement = computeWatermarkPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 90,
      textWidth: 120,
      textHeight: 30,
      angle: 0,
      position: "top-left",
      margin: 20,
    });
    expect(placement.visualWidth).toBe(400);
    expect(placement.visualHeight).toBe(300);
    expect(placement.visualCenterX).toBe(80);
    expect(placement.visualCenterY).toBe(265);
    expect(placement.rotation).toBe(90);
    expect(placement.x).toBeCloseTo(50);
    expect(placement.y).toBeCloseTo(20);
  });

  it("keeps the visual angle and combines it with page rotation", () => {
    const placement = computeWatermarkPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 270,
      textWidth: 120,
      textHeight: 30,
      angle: 45,
      position: "center",
    });
    expect(placement.visualAngle).toBe(45);
    expect(placement.rotation).toBe(315);
  });
});

describe("watermarkPdfFile", () => {
  it("watermarks every selected page and names the output", async () => {
    const file = await makePdf("REPORT.PDF");
    const output = await watermarkPdfFile(file, baseOptions);

    expect(output.fileName).toBe("REPORT-watermarked.pdf");
    expect(output.pageCount).toBe(2);
    expect(output.size).toBeGreaterThan(0);

    const bytes = new Uint8Array(await output.blob.arrayBuffer());
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(2);
    for (const index of [0, 1]) {
      const content = await pageContent(doc, index);
      expect(content).toContain("<434F4E464944454E5449414C> Tj");
      expect(content).toContain("0.39215686274509803 0.4549019607843137 0.5450980392156862 rg");
      expect(pageOpacity(doc, index)).toBe("0.25");
    }
  });

  it("only draws on the selected pages", async () => {
    const file = await makePdf("doc.pdf", [300, 320, 340]);
    const output = await watermarkPdfFile(file, {
      ...baseOptions,
      pages: [2],
    });
    expect(output.pageCount).toBe(3);

    const doc = await PDFDocument.load(
      new Uint8Array(await output.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    expect(await pageContent(doc, 0)).not.toContain("Tj");
    expect(await pageContent(doc, 1)).toContain("<434F4E464944454E5449414C> Tj");
    expect(await pageContent(doc, 2)).not.toContain("Tj");
    expect(pageOpacity(doc, 0)).toBeUndefined();
    expect(pageOpacity(doc, 1)).toBe("0.25");
  });

  it("applies rotation, clamping, and keeps page rotation", async () => {
    const file = await makePdf("rotated.pdf", [300], 90);
    const output = await watermarkPdfFile(file, {
      ...baseOptions,
      angle: 90,
      opacity: 0,
      pages: [1],
    });

    const doc = await PDFDocument.load(
      new Uint8Array(await output.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    expect(doc.getPages()[0].getRotation().angle).toBe(90);
    const content = await pageContent(doc, 0);
    // 90° watermark on a page rotated 90° combines to 180°.
    const matrix = textMatrix(content);
    expect(matrix).not.toBeNull();
    expect(matrix![0]).toBeCloseTo(-1);
    expect(matrix![1]).toBeCloseTo(0);
    expect(matrix![2]).toBeCloseTo(0);
    expect(matrix![3]).toBeCloseTo(-1);
    expect(pageOpacity(doc, 0)).toBe("0.05");
  });

  it("writes the requested angle into the text matrix", async () => {
    const file = await makePdf("flat.pdf", [300]);
    const output = await watermarkPdfFile(file, {
      ...baseOptions,
      angle: 90,
      pages: [1],
    });
    const doc = await PDFDocument.load(
      new Uint8Array(await output.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    const matrix = textMatrix(await pageContent(doc, 0));
    expect(matrix).not.toBeNull();
    expect(matrix![0]).toBeCloseTo(0);
    expect(matrix![1]).toBeCloseTo(1);
    expect(matrix![2]).toBeCloseTo(-1);
    expect(matrix![3]).toBeCloseTo(0);
  });

  it("reports progress", async () => {
    const file = await makePdf("doc.pdf");
    const events: { completed: number; total: number; label?: string }[] = [];
    await watermarkPdfFile(file, baseOptions, (progress) => events.push(progress));
    expect(events[0].label).toContain("Reading");
    expect(events[events.length - 1].label).toBe("Done");
    expect(events[events.length - 1].completed).toBe(
      events[events.length - 1].total,
    );
    expect(events[0].total).toBe(baseOptions.pages.length + 3);
  });

  it("rejects empty, unsupported, and missing page input", async () => {
    const file = await makePdf();

    const empty = await watermarkPdfFile(file, {
      ...baseOptions,
      text: "   ",
    }).catch((err) => err);
    expect(empty).toBeInstanceOf(WatermarkError);
    expect(empty.message).toBe(WATERMARK_EMPTY_MESSAGE);

    const unsupported = await watermarkPdfFile(file, {
      ...baseOptions,
      text: "机密",
    }).catch((err) => err);
    expect(unsupported).toBeInstanceOf(WatermarkError);
    expect(unsupported.message).toBe(WATERMARK_UNSUPPORTED_MESSAGE);

    const noPages = await watermarkPdfFile(file, {
      ...baseOptions,
      pages: [],
    }).catch((err) => err);
    expect(noPages).toBeInstanceOf(WatermarkError);
    expect(noPages.message).toBe(NO_PAGES_MESSAGE);

    const badColor = await watermarkPdfFile(file, {
      ...baseOptions,
      color: "red",
    }).catch((err) => err);
    expect(badColor).toBeInstanceOf(WatermarkError);
    expect(badColor.message).toBe("Choose a valid color.");

    const outOfBounds = await watermarkPdfFile(file, {
      ...baseOptions,
      pages: [1, 9],
    }).catch((err) => err);
    expect(outOfBounds).toBeInstanceOf(PageRangeError);
    expect(outOfBounds.message).toBe(
      "The selected page range is outside this document.",
    );
  });

  it("rejects invalid and encrypted PDFs with PRD messages", async () => {
    const invalid = new File(["not a pdf"], "fake.pdf", {
      type: "application/pdf",
    });
    const invalidError = await watermarkPdfFile(invalid, baseOptions).catch(
      (err) => err,
    );
    expect(invalidError).toBeInstanceOf(PdfLoadError);
    expect(invalidError.message).toBe("This file is not a valid PDF.");

    const source = await makePdf("locked-source.pdf", [300]);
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
    const lockedError = await watermarkPdfFile(locked, baseOptions).catch(
      (err) => err,
    );
    expect(lockedError).toBeInstanceOf(PdfLoadError);
    expect(lockedError.code).toBe("encrypted");
  });
});
