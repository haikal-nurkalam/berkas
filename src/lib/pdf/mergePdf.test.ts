import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { PdfLoadError } from "./loadPdf";
import { MERGE_ERROR_MESSAGES, mergePdfFiles } from "./mergePdf";

async function makePdf(pageSizes: [number, number][]): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.create();
  for (const [width, height] of pageSizes) doc.addPage([width, height]);
  return Uint8Array.from(await doc.save());
}

async function makePdfFile(
  name: string,
  pageSizes: [number, number][],
): Promise<File> {
  return new File([await makePdf(pageSizes)], name, {
    type: "application/pdf",
  });
}

async function makeEncryptedPdfFile(name: string): Promise<File> {
  const bytes = await makePdf([[300, 400]]);
  // Byte-preserving latin1 round-trip; adds /Encrypt to the xref stream dict.
  const text = String.fromCharCode(...bytes).replace(
    "/Root 2 0 R",
    "/Root 2 0 R /Encrypt 3 0 R",
  );
  const patched = Uint8Array.from(text, (char) => char.charCodeAt(0));
  return new File([patched], name, { type: "application/pdf" });
}

async function readOutput(result: { blob: Blob }) {
  return PDFDocument.load(await result.blob.arrayBuffer());
}

describe("mergePdfFiles", () => {
  it("merges PDFs in the given order and reports page count, size, and name", async () => {
    const first = await makePdfFile("report.pdf", [
      [300, 400],
      [310, 400],
    ]);
    const second = await makePdfFile("appendix.pdf", [[500, 600]]);

    const result = await mergePdfFiles([first, second]);

    expect(result.fileName).toBe("report-merged.pdf");
    expect(result.pageCount).toBe(3);
    expect(result.size).toBe(result.blob.size);
    expect(result.blob.type).toBe("application/pdf");

    const output = await readOutput(result);
    expect(output.getPageCount()).toBe(3);
    expect(
      output.getPages().map((page) => {
        const { width, height } = page.getSize();
        return [width, height];
      }),
    ).toEqual([
      [300, 400],
      [310, 400],
      [500, 600],
    ]);
  });

  it("preserves the caller's order, not the input names", async () => {
    const a = await makePdfFile("a.pdf", [[100, 100]]);
    const b = await makePdfFile("b.pdf", [[200, 200]]);

    const result = await mergePdfFiles([b, a]);

    expect(result.fileName).toBe("b-merged.pdf");
    const output = await readOutput(result);
    expect(output.getPages().map((page) => page.getSize().width)).toEqual([
      200, 100,
    ]);
  });

  it("strips a .pdf extension case-insensitively and falls back to document", async () => {
    const upper = await makePdfFile("SCAN.PDF", [[100, 100]]);
    const other = await makePdfFile("x.pdf", [[100, 100]]);
    expect((await mergePdfFiles([upper, other])).fileName).toBe(
      "SCAN-merged.pdf",
    );

    const noName = await makePdfFile(".pdf", [[100, 100]]);
    expect((await mergePdfFiles([noName, other])).fileName).toBe(
      "document-merged.pdf",
    );
  });

  it("reports progress for each file and the save step", async () => {
    const files = [
      await makePdfFile("one.pdf", [[100, 100]]),
      await makePdfFile("two.pdf", [[100, 100]]),
    ];
    const updates: { completed: number; total: number; label?: string }[] = [];

    await mergePdfFiles(files, (progress) => updates.push(progress));

    expect(updates[0]).toEqual({
      completed: 0,
      total: 3,
      label: "Reading one.pdf…",
    });
    expect(updates.at(-1)).toEqual({
      completed: 3,
      total: 3,
      label: "Done",
    });
    expect(updates.map((update) => update.completed)).toEqual([0, 1, 2, 3]);
  });

  it("rejects fewer than two files", async () => {
    const only = await makePdfFile("only.pdf", [[100, 100]]);

    await expect(mergePdfFiles([only])).rejects.toThrow(
      MERGE_ERROR_MESSAGES.notEnoughFiles,
    );
    await expect(mergePdfFiles([])).rejects.toThrow(
      "Select at least two PDF files to merge.",
    );
  });

  it("rejects an invalid PDF with the readable error", async () => {
    const valid = await makePdfFile("valid.pdf", [[100, 100]]);
    const invalid = new File(["not a pdf"], "fake.pdf", {
      type: "application/pdf",
    });

    const error = await mergePdfFiles([valid, invalid]).catch((err) => err);

    expect(error).toBeInstanceOf(PdfLoadError);
    expect(error.code).toBe("invalid");
    expect(error.message).toBe("This file is not a valid PDF.");
  });

  it("rejects an encrypted PDF with the password-protected error", async () => {
    const valid = await makePdfFile("valid.pdf", [[100, 100]]);
    const locked = await makeEncryptedPdfFile("locked.pdf");

    const error = await mergePdfFiles([valid, locked]).catch((err) => err);

    expect(error).toBeInstanceOf(PdfLoadError);
    expect(error.code).toBe("encrypted");
    expect(error.message).toBe(
      "This PDF is password-protected. Remove the password or use another file.",
    );
  });
});
