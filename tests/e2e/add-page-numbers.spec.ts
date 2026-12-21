import { expect, test, type Page } from "@playwright/test";
import {
  PDFArray,
  PDFDocument,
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

function textMatrix(content: string): number[] | null {
  const match =
    /([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) ([-\d.e]+) Tm/.exec(
      content,
    );
  return match ? match.slice(1, 7).map(Number) : null;
}

async function countNonWhitePixels(page: Page): Promise<number> {
  return page
    .getByRole("img", { name: /Preview of page \d+ with page number/ })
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

test("adds page numbers to selected pages with preview, custom settings, and download", async ({
  page,
}) => {
  await page.goto("/tools/add-page-numbers");
  await expect(
    page.getByRole("heading", { level: 1, name: "Add Page Numbers" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to number"] li');
  const numberButton = page.getByRole("button", { name: "Add page numbers" });
  await expect(numberButton).toBeDisabled();

  await page.locator('input[type="file"]').setInputFiles(fixtures.reportPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("report.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 3 pages.")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Preview of page 1 with page number" }),
  ).toBeVisible();
  await expect(
    page.getByText("Page numbers will be added to 3 pages, starting at 1."),
  ).toBeVisible();
  await expect.poll(() => countNonWhitePixels(page)).toBeGreaterThan(0);
  await expect(numberButton).toBeEnabled();

  await page.getByLabel("Position").selectOption("top-left");
  await page.getByLabel("Color").fill("#ff0000");
  await page.getByLabel("Size").fill("24");
  await page.getByLabel("Starting number").fill("5");
  await expect(page.getByText("24 pt")).toBeVisible();
  await expect(
    page.getByText("Page numbers will be added to 3 pages, starting at 5."),
  ).toBeVisible();

  await page.getByRole("radio", { name: "Selected pages" }).check();
  await page.getByRole("textbox", { name: "Page range" }).fill("2-3");
  await expect(
    page.getByText("Page numbers will be added to 2 pages, starting at 5."),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Preview of page 2 with page number" }),
  ).toBeVisible();
  await expect(page.getByText("Page 2 of 3")).toBeVisible();

  await numberButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("report-numbered.pdf")).toBeVisible();
  await expect(page.getByText("3 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download report-numbered.pdf" })
      .click(),
  ]);
  expect(download.suggestedFilename()).toBe("report-numbered.pdf");

  const doc = await PDFDocument.load(fs.readFileSync(await download.path()), {
    updateMetadata: false,
  });
  expect(doc.getPageCount()).toBe(3);
  expect(doc.getPages().map((pdfPage) => pdfPage.getRotation().angle)).toEqual([
    0, 90, 0,
  ]);

  const first = await pageContent(doc, 0);
  expect(first).not.toContain("Tj");

  // Page 2 is rotated 90°, so the displayed top-left number is drawn at 90°
  // in page space, 24 pt from the displayed top and left edges.
  const second = await pageContent(doc, 1);
  expect(second).toContain("<35> Tj");
  expect(second).toContain("1 0 0 rg");
  expect(second).toContain("24 Tf");
  const secondMatrix = textMatrix(second);
  expect(secondMatrix).not.toBeNull();
  expect(secondMatrix![0]).toBeCloseTo(0);
  expect(secondMatrix![1]).toBeCloseTo(1);
  expect(secondMatrix![2]).toBeCloseTo(-1);
  expect(secondMatrix![3]).toBeCloseTo(0);
  expect(secondMatrix![4]).toBeGreaterThan(24);
  expect(secondMatrix![4]).toBeLessThan(60);
  expect(secondMatrix![5]).toBeCloseTo(24, 1);

  const third = await pageContent(doc, 2);
  expect(third).toContain("<36> Tj");
  expect(third).toContain("1 0 0 rg");
  expect(third).toContain("24 Tf");
  const thirdMatrix = textMatrix(third);
  expect(thirdMatrix).not.toBeNull();
  expect(thirdMatrix![0]).toBeCloseTo(1);
  expect(thirdMatrix![1]).toBeCloseTo(0);
  expect(thirdMatrix![2]).toBeCloseTo(0);
  expect(thirdMatrix![3]).toBeCloseTo(1);
  expect(thirdMatrix![4]).toBeCloseTo(24, 1);
  expect(thirdMatrix![5]).toBeGreaterThan(740);
  expect(thirdMatrix![5]).toBeLessThan(780);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expect(numberButton).toBeDisabled();
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
});

test("validates start number, page ranges, and invalid or encrypted PDFs", async ({
  page,
}) => {
  await page.goto("/tools/add-page-numbers");
  const queue = page.locator('ul[aria-label="PDF to number"] li');
  const numberButton = page.getByRole("button", { name: "Add page numbers" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("This file is not a valid PDF.");
  await expect(numberButton).toBeDisabled();
  await expect(
    page.getByText("Remove or replace this file before numbering."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await expect(queue).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(numberButton).toBeDisabled();

  await page.getByRole("button", { name: "Remove locked.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.reportPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1 with page number" }),
  ).toBeVisible();

  const startInput = page.getByLabel("Starting number");
  await startInput.fill("-1");
  await expect(page.getByRole("alert")).toHaveText(
    "Enter a whole starting number from 0 to 99999.",
  );
  await expect(numberButton).toBeDisabled();

  await startInput.fill("1.5");
  await expect(page.getByRole("alert")).toHaveText(
    "Enter a whole starting number from 0 to 99999.",
  );
  await expect(numberButton).toBeDisabled();

  await startInput.fill("3");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(numberButton).toBeEnabled();
  await expect(
    page.getByText("Page numbers will be added to 3 pages, starting at 3."),
  ).toBeVisible();

  await page.getByRole("radio", { name: "Selected pages" }).check();
  await numberButton.click();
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
    page.getByText("Page numbers will be added to 2 pages, starting at 3."),
  ).toBeVisible();
  await expect(numberButton).toBeEnabled();
});
