import { expect, test, type Page } from "@playwright/test";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  decodePDFRawStream,
  degrees,
} from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import { createMergeFixtures, removeMergeFixtures } from "./pdfFixtures";

type Fixtures = {
  dir: string;
  reportPdf: string;
  fakePdf: string;
  lockedPdf: string;
};

let fixtures: Fixtures;

test.beforeAll(async () => {
  const base = await createMergeFixtures();
  const reportPdf = path.join(base.dir, "report.pdf");
  const report = await PDFDocument.create({ updateMetadata: false });
  report.addPage([600, 800]);
  const second = report.addPage([610, 800]);
  second.setRotation(degrees(90));
  report.addPage([620, 800]);
  fs.writeFileSync(reportPdf, await report.save());
  fixtures = {
    dir: base.dir,
    reportPdf,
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

function pageOpacity(doc: PDFDocument, pageIndex: number): string | undefined {
  const page = doc.getPages()[pageIndex];
  const resources = page.node.Resources();
  if (!resources) return undefined;
  const ref = resources.get(PDFName.of("ExtGState"));
  if (!ref) return undefined;
  const states = doc.context.lookup(ref, PDFDict);
  for (const key of states.keys()) {
    const ca = states.lookup(key, PDFDict).get(PDFName.of("ca"));
    if (ca) return ca.toString();
  }
  return undefined;
}

function textMatrix(content: string): number[] | null {
  const match =
    /([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) Tm/.exec(
      content,
    );
  return match ? match.slice(1, 7).map(Number) : null;
}

async function countNonWhitePixels(page: Page): Promise<number> {
  return page
    .getByRole("img", { name: /Preview of page \d+ with watermark/ })
    .evaluate((canvas: HTMLCanvasElement) => {
      const context = canvas.getContext("2d");
      if (!context) return 0;
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let index = 0; index < data.length; index += 4) {
        if (data[index] < 250 || data[index + 1] < 250 || data[index + 2] < 250) {
          count += 1;
        }
      }
      return count;
    });
}

test("watermarks selected pages with preview, custom settings, and download", async ({
  page,
}) => {
  await page.goto("/tools/watermark-pdf");
  await expect(
    page.getByRole("heading", { level: 1, name: "Watermark PDF" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to watermark"] li');
  const watermarkButton = page.getByRole("button", { name: "Add watermark" });
  await expect(watermarkButton).toBeDisabled();

  await page.locator('input[type="file"]').setInputFiles(fixtures.reportPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("report.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 3 pages.")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Preview of page 1 with watermark" }),
  ).toBeVisible();
  await expect(
    page.getByText("Watermark will be added to 3 pages."),
  ).toBeVisible();
  await expect.poll(() => countNonWhitePixels(page)).toBeGreaterThan(0);
  await expect(watermarkButton).toBeEnabled();

  await page.getByLabel("Watermark text").fill("DRAFT COPY");
  await page.getByLabel("Position").selectOption("bottom-right");
  await page.getByLabel("Color").fill("#ff0000");
  await page.getByLabel("Opacity").fill("50");
  await page.getByLabel("Size").fill("24");
  await page.getByLabel("Angle").fill("0");
  await expect(page.getByText("50%")).toBeVisible();
  await expect(page.getByText("24 pt")).toBeVisible();
  await expect(page.getByText("0°")).toBeVisible();

  await page.getByRole("radio", { name: "Selected pages" }).check();
  await page.getByRole("textbox", { name: "Page range" }).fill("2-3");
  await expect(
    page.getByText("Watermark will be added to 2 pages."),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Preview of page 2 with watermark" }),
  ).toBeVisible();
  await expect(page.getByText("Page 2 of 3")).toBeVisible();

  await watermarkButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("report-watermarked.pdf")).toBeVisible();
  await expect(page.getByText("3 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download report-watermarked.pdf" })
      .click(),
  ]);
  expect(download.suggestedFilename()).toBe("report-watermarked.pdf");

  const doc = await PDFDocument.load(
    fs.readFileSync(await download.path()),
    { updateMetadata: false },
  );
  expect(doc.getPageCount()).toBe(3);
  expect(doc.getPages().map((pdfPage) => pdfPage.getRotation().angle)).toEqual([
    0, 90, 0,
  ]);

  const first = await pageContent(doc, 0);
  expect(first).not.toContain("Tj");
  expect(pageOpacity(doc, 0)).toBeUndefined();

  // Page 2 is rotated 90°, so the 0° visual watermark is 90° in page space.
  const second = await pageContent(doc, 1);
  expect(second).toContain("<445241465420434F5059> Tj");
  expect(second).toContain("1 0 0 rg");
  expect(pageOpacity(doc, 1)).toBe("0.5");
  const secondMatrix = textMatrix(second);
  expect(secondMatrix).not.toBeNull();
  expect(secondMatrix![0]).toBeCloseTo(0);
  expect(secondMatrix![1]).toBeCloseTo(1);
  expect(secondMatrix![2]).toBeCloseTo(-1);
  expect(secondMatrix![3]).toBeCloseTo(0);
  expect(secondMatrix![4]).toBeGreaterThan(305);
  expect(secondMatrix![5]).toBeGreaterThan(400);

  const third = await pageContent(doc, 2);
  expect(third).toContain("<445241465420434F5059> Tj");
  expect(third).toContain("1 0 0 rg");
  expect(pageOpacity(doc, 2)).toBe("0.5");
  const thirdMatrix = textMatrix(third);
  expect(thirdMatrix).not.toBeNull();
  expect(thirdMatrix![0]).toBeCloseTo(1);
  expect(thirdMatrix![1]).toBeCloseTo(0);
  expect(thirdMatrix![2]).toBeCloseTo(0);
  expect(thirdMatrix![3]).toBeCloseTo(1);
  expect(thirdMatrix![4]).toBeGreaterThan(310);
  expect(thirdMatrix![5]).toBeLessThan(100);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expect(watermarkButton).toBeDisabled();
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
});

test("validates text, page ranges, and invalid or encrypted PDFs", async ({
  page,
}) => {
  await page.goto("/tools/watermark-pdf");
  const queue = page.locator('ul[aria-label="PDF to watermark"] li');
  const watermarkButton = page.getByRole("button", { name: "Add watermark" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("This file is not a valid PDF.");
  await expect(watermarkButton).toBeDisabled();
  await expect(
    page.getByText("Remove or replace this file before watermarking."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await expect(queue).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(watermarkButton).toBeDisabled();

  await page.getByRole("button", { name: "Remove locked.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.reportPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1 with watermark" }),
  ).toBeVisible();

  const textInput = page.getByLabel("Watermark text");
  await textInput.fill("机密");
  await expect(page.getByRole("alert")).toHaveText(
    "This text contains characters the built-in font cannot show. Use Latin letters, numbers, and common punctuation.",
  );
  await expect(watermarkButton).toBeDisabled();

  await textInput.fill("   ");
  await expect(page.getByRole("alert")).toHaveText("Enter watermark text.");
  await expect(watermarkButton).toBeDisabled();

  await textInput.fill("OK");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(watermarkButton).toBeEnabled();

  await page.getByRole("radio", { name: "Selected pages" }).check();
  await watermarkButton.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Choose at least one page.",
  );

  const range = page.getByRole("textbox", { name: "Page range" });
  await range.fill("abc");
  await expect(page.getByRole("alert")).toHaveText(
    "Use page numbers like 1-3, 5, 8-10.",
  );

  await range.fill("9");
  await expect(page.getByRole("alert")).toHaveText(
    "The selected page range is outside this document.",
  );

  await range.fill("1, 3");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByText("Watermark will be added to 2 pages."),
  ).toBeVisible();
  await expect(watermarkButton).toBeEnabled();
});
