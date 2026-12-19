import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { PdfLoadError } from "./loadPdf";
import {
  PageRangeError,
  everyPageGroups,
  parsePageRanges,
} from "./pageRanges";
import { splitPdfFile } from "./splitPdf";
import type { ToolResult } from "../tools/types";

async function makePdfFile(name: string, pageWidths: number[]): Promise<File> {
  const doc = await PDFDocument.create();
  for (const width of pageWidths) doc.addPage([width, 400]);
  const bytes = Uint8Array.from(await doc.save());
  return new File([bytes], name, { type: "application/pdf" });
}

async function widthsOf(result: ToolResult): Promise<number[]> {
  const doc = await PDFDocument.load(await result.blob.arrayBuffer());
  return doc.getPages().map((page) => page.getSize().width);
}

describe("parsePageRanges", () => {
  it("parses ranges and single pages in order", () => {
    const groups = parsePageRanges("1-3, 5, 8-10", 10);

    expect(groups).toEqual([
      { pages: [1, 2, 3], label: "pages-1-3" },
      { pages: [5], label: "page-5" },
      { pages: [8, 9, 10], label: "pages-8-10" },
    ]);
  });

  it("tolerates spaces around commas and dashes", () => {
    expect(parsePageRanges(" 1 - 2 , 4 ", 5)).toEqual([
      { pages: [1, 2], label: "pages-1-2" },
      { pages: [4], label: "page-4" },
    ]);
  });

  it("rejects empty input with the page-selection message", () => {
    for (const input of ["", "   ", ",", " , "]) {
      const error = (() => {
        try {
          parsePageRanges(input, 5);
        } catch (err) {
          return err;
        }
      })();

      expect(error).toBeInstanceOf(PageRangeError);
      expect((error as PageRangeError).code).toBe("empty");
      expect((error as PageRangeError).message).toBe(
        "Choose at least one page.",
      );
    }
  });

  it("rejects malformed ranges", () => {
    for (const input of ["abc", "1-", "-2", "3-1", "1--2", "1.5", "+1"]) {
      const error = (() => {
        try {
          parsePageRanges(input, 5);
        } catch (err) {
          return err;
        }
      })();

      expect(error).toBeInstanceOf(PageRangeError);
      expect((error as PageRangeError).code).toBe("syntax");
      expect((error as PageRangeError).message).toBe(
        "Use page numbers like 1-3, 5, 8-10.",
      );
    }
  });

  it("rejects pages outside the document", () => {
    for (const input of ["0", "6", "1-6", "4-10"]) {
      const error = (() => {
        try {
          parsePageRanges(input, 5);
        } catch (err) {
          return err;
        }
      })();

      expect(error).toBeInstanceOf(PageRangeError);
      expect((error as PageRangeError).code).toBe("outOfBounds");
      expect((error as PageRangeError).message).toBe(
        "The selected page range is outside this document.",
      );
    }
  });
});

describe("everyPageGroups", () => {
  it("creates one single-page group per page", () => {
    expect(everyPageGroups(3)).toEqual([
      { pages: [1], label: "page-1" },
      { pages: [2], label: "page-2" },
      { pages: [3], label: "page-3" },
    ]);
  });
});

describe("splitPdfFile", () => {
  it("splits by ranges and preserves page content per output", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110, 120, 130, 140]);

    const results = await splitPdfFile(file, { mode: "ranges", ranges: "1-2, 4" });

    expect(results.map((result) => result.fileName)).toEqual([
      "doc-pages-1-2.pdf",
      "doc-page-4.pdf",
    ]);
    expect(results.map((result) => result.pageCount)).toEqual([2, 1]);
    expect(results.every((result) => result.size === result.blob.size)).toBe(
      true,
    );
    expect(results.every((result) => result.blob.type === "application/pdf")).toBe(
      true,
    );
    expect(await widthsOf(results[0])).toEqual([100, 110]);
    expect(await widthsOf(results[1])).toEqual([130]);
  });

  it("splits every page into its own PDF", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110, 120]);

    const results = await splitPdfFile(file, { mode: "every-page" });

    expect(results.map((result) => result.fileName)).toEqual([
      "doc-page-1.pdf",
      "doc-page-2.pdf",
      "doc-page-3.pdf",
    ]);
    expect(results.map((result) => result.pageCount)).toEqual([1, 1, 1]);
    expect(await widthsOf(results[0])).toEqual([100]);
    expect(await widthsOf(results[1])).toEqual([110]);
    expect(await widthsOf(results[2])).toEqual([120]);
  });

  it("makes duplicate range output names unique", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110]);

    const results = await splitPdfFile(file, { mode: "ranges", ranges: "1, 1" });

    expect(results.map((result) => result.fileName)).toEqual([
      "doc-page-1.pdf",
      "doc-page-1-2.pdf",
    ]);
  });

  it("strips a .pdf extension case-insensitively", async () => {
    const file = await makePdfFile("SCAN.PDF", [100, 110]);

    const results = await splitPdfFile(file, { mode: "ranges", ranges: "2" });

    expect(results[0].fileName).toBe("SCAN-page-2.pdf");
  });

  it("reports progress from load to done", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110, 120]);
    const updates: { completed: number; total: number; label?: string }[] = [];

    await splitPdfFile(
      file,
      { mode: "ranges", ranges: "1, 2, 3" },
      (progress) => updates.push(progress),
    );

    expect(updates[0]).toEqual({
      completed: 0,
      total: 0,
      label: "Reading doc.pdf…",
    });
    expect(updates.at(-1)).toEqual({ completed: 4, total: 4, label: "Done" });
    expect(updates.map((update) => update.completed)).toEqual([0, 1, 2, 3, 4]);
  });

  it("rejects a range outside the document", async () => {
    const file = await makePdfFile("doc.pdf", [100, 110]);

    await expect(
      splitPdfFile(file, { mode: "ranges", ranges: "1-5" }),
    ).rejects.toThrow("The selected page range is outside this document.");
  });

  it("rejects an invalid PDF", async () => {
    const invalid = new File(["not a pdf"], "fake.pdf", {
      type: "application/pdf",
    });

    const error = await splitPdfFile(invalid, {
      mode: "ranges",
      ranges: "1",
    }).catch((err) => err);

    expect(error).toBeInstanceOf(PdfLoadError);
    expect(error.code).toBe("invalid");
    expect(error.message).toBe("This file is not a valid PDF.");
  });
});
