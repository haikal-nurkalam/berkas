import { describe, expect, it } from "vitest";
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
  degrees,
} from "pdf-lib";
import { PdfLoadError } from "./loadPdf";
import { NO_PAGES_MESSAGE } from "./organizePdf";
import { PageRangeError } from "./pageRanges";
import {
  PAGE_NUMBER_START_MESSAGE,
  PageNumberError,
  addPageNumbersFile,
  computePageNumberPlacement,
  measurePageNumberText,
  validateStartNumber,
  type AddPageNumbersOptions,
} from "./addPageNumbers";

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

const baseOptions: AddPageNumbersOptions = {
  position: "bottom-center",
  startNumber: 1,
  size: 12,
  color: "#000000",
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

function textMatrix(content: string): number[] | null {
  const match =
    /([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) Tm/.exec(
      content,
    );
  return match ? match.slice(1, 7).map(Number) : null;
}

describe("page number helpers", () => {
  it("validates the starting number", () => {
    expect(validateStartNumber(0)).toBeNull();
    expect(validateStartNumber(1)).toBeNull();
    expect(validateStartNumber(99999)).toBeNull();
    expect(validateStartNumber(-1)).toBe(PAGE_NUMBER_START_MESSAGE);
    expect(validateStartNumber(1.5)).toBe(PAGE_NUMBER_START_MESSAGE);
    expect(validateStartNumber(Number.NaN)).toBe(PAGE_NUMBER_START_MESSAGE);
    expect(validateStartNumber(100000)).toBe(PAGE_NUMBER_START_MESSAGE);
  });

  it("measures number text and rejects empty text", () => {
    const measured = measurePageNumberText("12", 12);
    expect(measured).not.toBeNull();
    expect(measured!.width).toBeGreaterThan(0);
    expect(measured!.height).toBeGreaterThan(0);
    expect(measured!.width).toBeGreaterThan(measured!.height);
    expect(measurePageNumberText("", 12)).toBeNull();
  });
});

describe("computePageNumberPlacement", () => {
  it("places numbers at bottom and top positions on an unrotated page", () => {
    const bottomCenter = computePageNumberPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 0,
      textWidth: 10,
      textHeight: 8,
      position: "bottom-center",
    });
    expect(bottomCenter.visualCenterX).toBe(150);
    expect(bottomCenter.visualCenterY).toBe(28);
    expect(bottomCenter.x).toBe(145);
    expect(bottomCenter.y).toBe(24);
    expect(bottomCenter.rotation).toBe(0);

    const topRight = computePageNumberPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 0,
      textWidth: 10,
      textHeight: 8,
      position: "top-right",
      margin: 20,
    });
    expect(topRight.visualCenterX).toBe(275);
    expect(topRight.visualCenterY).toBe(376);
    expect(topRight.x).toBe(270);
    expect(topRight.y).toBe(372);

    const bottomLeft = computePageNumberPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 0,
      textWidth: 10,
      textHeight: 8,
      position: "bottom-left",
      margin: 20,
    });
    expect(bottomLeft.x).toBe(20);
    expect(bottomLeft.y).toBe(20);
  });

  it("accounts for rotated pages", () => {
    const rotated90 = computePageNumberPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 90,
      textWidth: 10,
      textHeight: 8,
      position: "bottom-center",
    });
    expect(rotated90.visualWidth).toBe(400);
    expect(rotated90.visualHeight).toBe(300);
    expect(rotated90.visualCenterX).toBe(200);
    expect(rotated90.visualCenterY).toBe(28);
    expect(rotated90.rotation).toBe(90);
    expect(rotated90.x).toBeCloseTo(276);
    expect(rotated90.y).toBeCloseTo(195);

    const rotated180 = computePageNumberPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 180,
      textWidth: 10,
      textHeight: 8,
      position: "top-left",
    });
    expect(rotated180.rotation).toBe(180);
    expect(rotated180.x).toBeCloseTo(276);
    expect(rotated180.y).toBeCloseTo(32);

    const rotated270 = computePageNumberPlacement({
      pageWidth: 300,
      pageHeight: 400,
      pageRotation: 270,
      textWidth: 10,
      textHeight: 8,
      position: "bottom-right",
    });
    expect(rotated270.rotation).toBe(270);
    expect(rotated270.x).toBeCloseTo(24);
    expect(rotated270.y).toBeCloseTo(34);
  });
});

describe("addPageNumbersFile", () => {
  it("numbers every page from the starting number and names the output", async () => {
    const file = await makePdf("REPORT.PDF");
    const output = await addPageNumbersFile(file, baseOptions);

    expect(output.fileName).toBe("REPORT-numbered.pdf");
    expect(output.pageCount).toBe(2);
    expect(output.size).toBeGreaterThan(0);

    const doc = await PDFDocument.load(
      new Uint8Array(await output.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    expect(doc.getPageCount()).toBe(2);

    const first = await pageContent(doc, 0);
    expect(first).toContain("<31> Tj");
    const firstMatrix = textMatrix(first);
    expect(firstMatrix).not.toBeNull();
    expect(firstMatrix![0]).toBeCloseTo(1);
    expect(firstMatrix![1]).toBeCloseTo(0);
    expect(firstMatrix![2]).toBeCloseTo(0);
    expect(firstMatrix![3]).toBeCloseTo(1);
    const firstWidth = measurePageNumberText("1", 12)!.width;
    expect(firstMatrix![4]).toBeCloseTo((300 - firstWidth) / 2);
    expect(firstMatrix![5]).toBeCloseTo(24);

    const second = await pageContent(doc, 1);
    expect(second).toContain("<32> Tj");
    const secondWidth = measurePageNumberText("2", 12)!.width;
    expect(textMatrix(second)![4]).toBeCloseTo((320 - secondWidth) / 2);
  });

  it("numbers only selected pages in order from the starting number", async () => {
    const file = await makePdf("doc.pdf", [300, 320, 340]);
    const output = await addPageNumbersFile(file, {
      ...baseOptions,
      startNumber: 5,
      pages: [3, 2, 2],
    });
    expect(output.pageCount).toBe(3);

    const doc = await PDFDocument.load(
      new Uint8Array(await output.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    expect(await pageContent(doc, 0)).not.toContain("Tj");
    expect(await pageContent(doc, 1)).toContain("<35> Tj");
    expect(await pageContent(doc, 2)).toContain("<36> Tj");
  });

  it("applies position, color, size clamping, and keeps page rotation", async () => {
    const file = await makePdf("rotated.pdf", [300], 90);
    const output = await addPageNumbersFile(file, {
      ...baseOptions,
      position: "top-left",
      color: "#ff0000",
      size: 999,
      pages: [1],
    });

    const doc = await PDFDocument.load(
      new Uint8Array(await output.blob.arrayBuffer()),
      { updateMetadata: false },
    );
    expect(doc.getPages()[0].getRotation().angle).toBe(90);
    const content = await pageContent(doc, 0);
    expect(content).toContain("1 0 0 rg");
    expect(content).toContain("48 Tf");
    // 0° displayed number on a page rotated 90° is drawn at 90° in page space.
    const matrix = textMatrix(content);
    expect(matrix).not.toBeNull();
    expect(matrix![0]).toBeCloseTo(0);
    expect(matrix![1]).toBeCloseTo(1);
    expect(matrix![2]).toBeCloseTo(-1);
    expect(matrix![3]).toBeCloseTo(0);
  });

  it("reports progress", async () => {
    const file = await makePdf("doc.pdf");
    const events: { completed: number; total: number; label?: string }[] = [];
    await addPageNumbersFile(file, baseOptions, (progress) =>
      events.push(progress),
    );
    expect(events[0].label).toContain("Reading");
    expect(events[events.length - 1].label).toBe("Done");
    expect(events[events.length - 1].completed).toBe(
      events[events.length - 1].total,
    );
    expect(events[0].total).toBe(baseOptions.pages.length + 3);
  });

  it("rejects invalid start, missing pages, bad color, and out-of-bounds pages", async () => {
    const file = await makePdf();

    const badStart = await addPageNumbersFile(file, {
      ...baseOptions,
      startNumber: 1.5,
    }).catch((err) => err);
    expect(badStart).toBeInstanceOf(PageNumberError);
    expect(badStart.message).toBe(PAGE_NUMBER_START_MESSAGE);

    const noPages = await addPageNumbersFile(file, {
      ...baseOptions,
      pages: [],
    }).catch((err) => err);
    expect(noPages).toBeInstanceOf(PageNumberError);
    expect(noPages.message).toBe(NO_PAGES_MESSAGE);

    const badColor = await addPageNumbersFile(file, {
      ...baseOptions,
      color: "red",
    }).catch((err) => err);
    expect(badColor).toBeInstanceOf(PageNumberError);
    expect(badColor.message).toBe("Choose a valid color.");

    const outOfBounds = await addPageNumbersFile(file, {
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
    const invalidError = await addPageNumbersFile(invalid, baseOptions).catch(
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
    const lockedError = await addPageNumbersFile(locked, baseOptions).catch(
      (err) => err,
    );
    expect(lockedError).toBeInstanceOf(PdfLoadError);
    expect(lockedError.code).toBe("encrypted");
  });
});
