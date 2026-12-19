import { describe, expect, it } from "vitest";
import { PDFDocument, degrees } from "pdf-lib";
import { PdfLoadError } from "./loadPdf";
import {
  DELETE_ALL_MESSAGE,
  NO_PAGES_MESSAGE,
  applyRotation,
  deletePage,
  deletePages,
  duplicatePage,
  extractPages,
  formatPageRanges,
  initialPages,
  movePage,
  normalizeRotation,
  organizePdfFile,
  pagesFromRanges,
  rotatePage,
  type OrganizePage,
} from "./organizePdf";
import { PageRangeError } from "./pageRanges";

async function makePdfFile(name: string, pageWidths: number[]): Promise<File> {
  const doc = await PDFDocument.create();
  for (const width of pageWidths) doc.addPage([width, 400]);
  const bytes = Uint8Array.from(await doc.save());
  return new File([bytes], name, { type: "application/pdf" });
}

function ids(pages: OrganizePage[]): number[] {
  return pages.map((page) => page.sourcePage);
}

describe("page model helpers", () => {
  it("creates one entry per source page with unique ids", () => {
    const pages = initialPages(3);
    expect(pages.map((page) => page.sourcePage)).toEqual([1, 2, 3]);
    expect(pages.every((page) => page.rotation === 0)).toBe(true);
    expect(new Set(pages.map((page) => page.id)).size).toBe(3);
  });

  it("normalizes rotation angles", () => {
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(360)).toBe(0);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(-90)).toBe(270);
  });

  it("rotates only the matching page", () => {
    const pages = initialPages(2);
    const rotated = rotatePage(pages, pages[1].id);
    expect(rotated[0].rotation).toBe(0);
    expect(rotated[1].rotation).toBe(90);
    expect(rotatePage(rotated, pages[1].id, 270)[1].rotation).toBe(0);
    expect(rotatePage(rotated, pages[1].id, 180)[1].rotation).toBe(270);
  });

  it("duplicates a page right after itself with a new id", () => {
    const pages = initialPages(3);
    const copy = duplicatePage(pages, pages[0].id);
    expect(ids(copy)).toEqual([1, 1, 2, 3]);
    expect(copy[1].id).not.toBe(pages[0].id);
    expect(copy).toHaveLength(4);
  });

  it("deletes a page but never the last remaining page", () => {
    const pages = initialPages(2);
    expect(ids(deletePage(pages, pages[0].id))).toEqual([2]);
    const single = deletePage(pages, pages[0].id);
    expect(deletePage(single, single[0].id)).toHaveLength(1);
  });

  it("moves a page to a new index", () => {
    const pages = initialPages(4);
    expect(ids(movePage(pages, 0, 2))).toEqual([2, 3, 1, 4]);
    expect(ids(movePage(pages, 3, 0))).toEqual([4, 1, 2, 3]);
    expect(movePage(pages, 1, 1)).toBe(pages);
    expect(movePage(pages, -1, 1)).toBe(pages);
    expect(movePage(pages, 1, 9)).toBe(pages);
  });
});

describe("page selection helpers", () => {
  it("parses ranges into sorted unique page numbers", () => {
    expect(pagesFromRanges("1-3, 5, 8-10", 10)).toEqual([
      1, 2, 3, 5, 8, 9, 10,
    ]);
    expect(pagesFromRanges("3, 1-2, 3", 5)).toEqual([1, 2, 3]);
  });

  it("reuses the shared range errors", () => {
    const cases: [string, string][] = [
      ["", "Choose at least one page."],
      ["abc", "Use page numbers like 1-3, 5, 8-10."],
      ["1-9", "The selected page range is outside this document."],
    ];
    for (const [input, message] of cases) {
      const error = (() => {
        try {
          pagesFromRanges(input, 3);
        } catch (err) {
          return err;
        }
      })();
      expect(error).toBeInstanceOf(PageRangeError);
      expect((error as PageRangeError).message).toBe(message);
    }
  });

  it("formats page numbers back into compact ranges", () => {
    expect(formatPageRanges([])).toBe("");
    expect(formatPageRanges([3, 1, 2, 5])).toBe("1-3, 5");
    expect(formatPageRanges([1, 3, 5])).toBe("1, 3, 5");
    expect(formatPageRanges([2, 2, 4])).toBe("2, 4");
    expect(pagesFromRanges(formatPageRanges([1, 2, 3, 7, 9, 10]), 10)).toEqual([
      1, 2, 3, 7, 9, 10,
    ]);
  });

  it("extracts selected pages in document order", () => {
    const pages = extractPages(5, new Set([4, 2, 99]));
    expect(pages.map((page) => page.sourcePage)).toEqual([2, 4]);
    expect(pages.every((page) => page.rotation === 0)).toBe(true);
  });

  it("deletes selected pages and keeps the rest in order", () => {
    const pages = deletePages(5, new Set([2, 4]));
    expect(pages.map((page) => page.sourcePage)).toEqual([1, 3, 5]);
    expect(deletePages(3, new Set([1, 2, 3]))).toEqual([]);
    expect(DELETE_ALL_MESSAGE).toBe(
      "Keep at least one page. You cannot delete every page.",
    );
  });

  it("applies rotation to selected pages only", () => {
    const pages = initialPages(3);
    const rotated = applyRotation(pages, new Set([1, 3]), 180);
    expect(rotated.map((page) => page.rotation)).toEqual([180, 0, 180]);
    expect(applyRotation(pages, new Set([2]), 270)[1].rotation).toBe(270);
    expect(
      applyRotation(rotated, new Set([1]), 270)[0].rotation,
    ).toBe(90);
  });
});

describe("organizePdfFile", () => {
  it("reorders, duplicates, rotates, and deletes pages in the output", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110, 120]);
    const pages = initialPages(3);
    // Order: page 3, page 1 (rotated 90°), duplicate of page 1, page 2 deleted.
    const edited: OrganizePage[] = [
      { ...pages[2] },
      { ...pages[0], rotation: 90 },
      { ...pages[0], id: "dup", rotation: 180 },
    ];

    const result = await organizePdfFile(file, edited);

    expect(result.fileName).toBe("doc-organized.pdf");
    expect(result.pageCount).toBe(3);
    expect(result.size).toBe(result.blob.size);
    expect(result.blob.type).toBe("application/pdf");

    const output = await PDFDocument.load(await result.blob.arrayBuffer());
    expect(output.getPageCount()).toBe(3);
    expect(output.getPages().map((page) => page.getSize().width)).toEqual([
      120, 100, 100,
    ]);
    expect(output.getPages().map((page) => page.getRotation().angle)).toEqual([
      0, 90, 180,
    ]);
  });

  it("adds rotation on top of the source page rotation", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([100, 200]).setRotation(degrees(270));
    const file = new File([Uint8Array.from(await doc.save())], "rot.pdf", {
      type: "application/pdf",
    });
    const pages = initialPages(1);

    const result = await organizePdfFile(file, rotatePage(pages, pages[0].id));
    const output = await PDFDocument.load(await result.blob.arrayBuffer());
    expect(output.getPages()[0].getRotation().angle).toBe(0);
  });

  it("strips .pdf case-insensitively for the output name", async () => {
    const file = await makePdfFile("SCAN.PDF", [100]);
    const result = await organizePdfFile(file, initialPages(1));
    expect(result.fileName).toBe("SCAN-organized.pdf");
  });

  it("uses the requested output suffix", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110]);
    const extracted = await organizePdfFile(
      file,
      extractPages(2, new Set([2])),
      undefined,
      "extracted",
    );
    expect(extracted.fileName).toBe("doc-extracted.pdf");
    expect(extracted.pageCount).toBe(1);

    const deleted = await organizePdfFile(
      file,
      deletePages(2, new Set([1])),
      undefined,
      "deleted",
    );
    expect(deleted.fileName).toBe("doc-deleted.pdf");
    const output = await PDFDocument.load(await deleted.blob.arrayBuffer());
    expect(output.getPageCount()).toBe(1);
    expect(output.getPages()[0].getSize().width).toBe(110);

    const rotated = await organizePdfFile(
      file,
      applyRotation(initialPages(2), new Set([1]), 270),
      undefined,
      "rotated",
    );
    expect(rotated.fileName).toBe("doc-rotated.pdf");
    const rotatedDoc = await PDFDocument.load(await rotated.blob.arrayBuffer());
    expect(rotatedDoc.getPages().map((page) => page.getRotation().angle)).toEqual(
      [270, 0],
    );
  });

  it("reports progress and finishes with Done", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110]);
    const updates: { completed: number; total: number; label?: string }[] = [];

    await organizePdfFile(file, initialPages(2), (progress) =>
      updates.push(progress),
    );

    expect(updates[0]).toEqual({
      completed: 0,
      total: 4,
      label: "Reading doc.pdf…",
    });
    expect(updates.at(-1)).toEqual({ completed: 4, total: 4, label: "Done" });
    const completed = updates.map((update) => update.completed);
    expect(completed[0]).toBe(0);
    expect(completed.every((value, index) => index === 0 || value >= completed[index - 1])).toBe(
      true,
    );
    expect(updates.some((update) => update.label === "Saving PDF…")).toBe(true);
  });

  it("rejects an empty page list", async () => {
    const file = await makePdfFile("doc.pdf", [100]);
    await expect(organizePdfFile(file, [])).rejects.toThrow(NO_PAGES_MESSAGE);
  });

  it("rejects a source page outside the document", async () => {
    const file = await makePdfFile("doc.pdf", [100]);
    await expect(
      organizePdfFile(file, [
        { id: "x", sourcePage: 2, rotation: 0 },
      ]),
    ).rejects.toThrow(NO_PAGES_MESSAGE);
  });

  it("rejects an invalid PDF", async () => {
    const invalid = new File(["not a pdf"], "fake.pdf", {
      type: "application/pdf",
    });
    const error = await organizePdfFile(invalid, initialPages(1)).catch(
      (err) => err,
    );
    expect(error).toBeInstanceOf(PdfLoadError);
    expect(error.code).toBe("invalid");
    expect(error.message).toBe("This file is not a valid PDF.");
  });
});
