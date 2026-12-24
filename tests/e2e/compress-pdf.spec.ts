import { expect, test, type Page } from "@playwright/test";
import { createCanvas } from "@napi-rs/canvas";
import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  StandardFonts,
  decodePDFRawStream,
} from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import { createMergeFixtures, removeMergeFixtures } from "./pdfFixtures";

type Fixtures = {
  dir: string;
  reportPdf: string;
  textPdf: string;
  scanPdf: string;
  manyPdf: string;
  fakePdf: string;
  lockedPdf: string;
};

let fixtures: Fixtures;

test.beforeAll(async () => {
  const base = await createMergeFixtures();

  const reportPdf = path.join(base.dir, "report.pdf");
  const report = await PDFDocument.create();
  const reportFont = await report.embedFont(StandardFonts.Helvetica);
  for (const label of ["Hello", "World"]) {
    const page = report.addPage([300, 400]);
    page.drawText(label, { x: 40, y: 340, size: 14, font: reportFont });
  }
  report.setTitle("Private Title");
  report.setAuthor("Jane Doe");
  report.setCreator("WriterApp");
  report.setProducer("ProducerApp");
  report.catalog.set(
    PDFName.of("Metadata"),
    report.context.register(
      report.context.stream(
        `<?xpacket?><x:xmpmeta>${"SecretXMP".repeat(2000)}</x:xmpmeta>`,
      ),
    ),
  );
  fs.writeFileSync(reportPdf, await report.save());

  const textPdf = path.join(base.dir, "text.pdf");
  const textDoc = await PDFDocument.create({ updateMetadata: false });
  const textFont = await textDoc.embedFont(StandardFonts.Helvetica);
  for (const label of ["Hello World", "Second page"]) {
    const page = textDoc.addPage([300, 400]);
    page.drawText(label, { x: 40, y: 340, size: 14, font: textFont });
  }
  fs.writeFileSync(textPdf, await textDoc.save());

  const scanPdf = path.join(base.dir, "scan.pdf");
  const canvas = createCanvas(1654, 2339);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f7f5ef";
  ctx.fillRect(0, 0, 1654, 2339);
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 60000; i += 1) {
    const shade = 200 + Math.floor(rand() * 55);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(rand() * 1654, rand() * 2339, 2 + rand() * 4, 2 + rand() * 4);
  }
  ctx.fillStyle = "#1f2937";
  ctx.font = "28px sans-serif";
  for (let i = 0; i < 45; i += 1) {
    ctx.fillText(
      `Scanned document line ${i + 1} with some text content for OCR testing.`,
      110,
      180 + i * 46,
    );
  }
  const jpeg = await canvas.encode("jpeg", 92);
  const scanDoc = await PDFDocument.create({ updateMetadata: false });
  const scanPage = scanDoc.addPage([595.28, 841.89]);
  const scanImage = await scanDoc.embedJpg(jpeg);
  scanPage.drawImage(scanImage, { x: 0, y: 0, width: 595.28, height: 841.89 });
  const scanFont = await scanDoc.embedFont(StandardFonts.Helvetica);
  scanPage.drawText("Original selectable text", {
    x: 40,
    y: 40,
    size: 12,
    font: scanFont,
  });
  fs.writeFileSync(scanPdf, await scanDoc.save());

  const manyPdf = path.join(base.dir, "many.pdf");
  const manyDoc = await PDFDocument.create({ updateMetadata: false });
  for (let index = 0; index < 12; index += 1) {
    manyDoc.addPage([595.28, 841.89]);
  }
  fs.writeFileSync(manyPdf, await manyDoc.save());

  fixtures = {
    dir: base.dir,
    reportPdf,
    textPdf,
    scanPdf,
    manyPdf,
    fakePdf: base.fakePdf,
    lockedPdf: base.lockedPdf,
  };
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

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

test("cleans metadata losslessly and downloads a smaller PDF", async ({
  page,
}) => {
  await page.goto("/tools/compress-pdf");
  await expect(
    page.getByRole("heading", { level: 1, name: "Compress PDF" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to compress"] li');
  const compressButton = page.getByRole("button", { name: "Compress PDF" });
  const lossless = page.getByRole("radio", {
    name: /Keep text, links, and forms/,
  });
  const balanced = page.getByRole("radio", { name: /Balanced/ });

  await expect(compressButton).toBeDisabled();
  await expect(balanced).toBeChecked();
  await expect(lossless).not.toBeChecked();
  await expect(page.getByRole("radio")).toHaveCount(4);
  await expect(
    page.getByText(/Rasterizing turns every page into a JPEG image/),
  ).toBeVisible();

  await lossless.check();
  await expect(lossless).toBeChecked();
  await expect(
    page.getByText(/Rasterizing turns every page into a JPEG image/),
  ).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(fixtures.reportPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("report.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 2 pages.")).toBeVisible();
  await expect(compressButton).toBeEnabled();

  await compressButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("report-compressed.pdf")).toBeVisible();
  await expect(
    page.getByText("Text remains selectable in this PDF."),
  ).toBeVisible();
  await expect(page.getByText(/% smaller/)).toBeVisible();
  await expect(page.getByText("2 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download report-compressed.pdf" })
      .click(),
  ]);
  expect(download.suggestedFilename()).toBe("report-compressed.pdf");
  const outputPath = await download.path();
  const outputBytes = fs.readFileSync(outputPath);
  expect(outputBytes.length).toBeLessThan(fs.statSync(fixtures.reportPdf).size);
  const raw = outputBytes.toString("latin1");
  expect(raw).not.toContain("Private Title");
  expect(raw).not.toContain("SecretXMP");
  expect(raw).not.toContain("WriterApp");
  const output = await PDFDocument.load(outputBytes, {
    updateMetadata: false,
  });
  expect(output.getPageCount()).toBe(2);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();
  await expect(compressButton).toBeDisabled();
  await expect(balanced).toBeChecked();
  await expect(
    page.getByRole("radio", { name: /Keep text, links, and forms/ }),
  ).not.toBeChecked();
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
});

test("rasterizes a scanned PDF to smaller JPEG pages and warns about lost text", async ({
  page,
}) => {
  await page.goto("/tools/compress-pdf");
  const queue = page.locator('ul[aria-label="PDF to compress"] li');
  const compressButton = page.getByRole("button", { name: "Compress PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.scanPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 1 page.")).toBeVisible();

  await page.getByRole("radio", { name: /High compression/ }).check();
  await expect(
    page.getByText(/Rasterizing turns every page into a JPEG image/),
  ).toBeVisible();
  await expect(
    page.getByText(/Text is no longer selectable/),
  ).toBeVisible();

  await compressButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("scan-compressed.pdf")).toBeVisible();
  await expect(
    page.getByText("Pages are JPEG images; text is no longer selectable."),
  ).toBeVisible();
  await expect(page.getByText(/% smaller/)).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download scan-compressed.pdf" })
      .click(),
  ]);
  expect(download.suggestedFilename()).toBe("scan-compressed.pdf");
  const outputBytes = fs.readFileSync(await download.path());
  expect(outputBytes.length).toBeLessThan(fs.statSync(fixtures.scanPdf).size);

  const output = await PDFDocument.load(outputBytes, {
    updateMetadata: false,
  });
  expect(output.getPageCount()).toBe(1);
  const content = await pageContent(output, 0);
  expect(content).not.toContain("Tj");
  expect(content).toContain("Do");
});

test("shows a no-smaller warning instead of success, and validates files", async ({
  page,
}) => {
  await page.goto("/tools/compress-pdf");
  const queue = page.locator('ul[aria-label="PDF to compress"] li');
  const compressButton = page.getByRole("button", { name: "Compress PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("This file is not a valid PDF.");
  await expect(compressButton).toBeDisabled();
  await expect(
    page.getByText("Remove or replace this file before compressing."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await expect(queue).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(compressButton).toBeDisabled();

  await page.getByRole("button", { name: "Remove locked.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.textPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 2 pages.")).toBeVisible();

  await page.getByRole("radio", { name: /High compression/ }).check();
  await compressButton.click();
  await expect(
    page.getByRole("heading", { name: "No smaller output" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "This preset did not make the file smaller. Your original file is unchanged, and the larger output was not kept.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Original size")).toBeVisible();
  await expect(page.getByText("Result size")).toBeVisible();
  await expect(page.getByText(/\d+% larger/)).toBeVisible();
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^Download / }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();
  await expect(
    page.getByRole("radio", { name: /Keep text, links, and forms/ }),
  ).not.toBeChecked();
  await expect(page.getByRole("radio", { name: /Balanced/ })).toBeChecked();

  await page.locator('input[type="file"]').setInputFiles(fixtures.manyPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await page.getByRole("radio", { name: /Balanced/ }).check();
  await expect(
    page.getByText(/This export is large: 12 pages at 150 DPI/),
  ).toBeVisible();
});
