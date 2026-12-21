import { expect, test } from "@playwright/test";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import { createMergeFixtures, removeMergeFixtures } from "./pdfFixtures";

type Fixtures = {
  dir: string;
  contentPdf: string;
  fakePdf: string;
  lockedPdf: string;
};

let fixtures: Fixtures;

test.beforeAll(async () => {
  const base = await createMergeFixtures();
  const contentPdf = path.join(base.dir, "content.pdf");
  const content = await PDFDocument.create();
  const red = content.addPage([200, 100]);
  red.drawRectangle({
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    color: rgb(1, 0, 0),
  });
  const blue = content.addPage([100, 200]);
  blue.drawRectangle({
    x: 0,
    y: 0,
    width: 100,
    height: 200,
    color: rgb(0, 0, 1),
  });
  const green = content.addPage([120, 80]);
  green.drawRectangle({
    x: 0,
    y: 0,
    width: 120,
    height: 80,
    color: rgb(0, 0.6, 0),
  });
  green.setRotation(degrees(90));
  fs.writeFileSync(contentPdf, await content.save());

  fixtures = {
    dir: base.dir,
    contentPdf,
    fakePdf: base.fakePdf,
    lockedPdf: base.lockedPdf,
  };
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

test("renders thumbnails, reorders, rotates, duplicates, deletes, and saves", async ({
  page,
}) => {
  await page.goto("/tools/organize-pdf");
  await expect(
    page.getByRole("heading", { level: 1, name: "Organize PDF" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to organize"] li');
  const cards = page.locator('ul[aria-label="Pages to organize"] li');
  const saveButton = page.getByRole("button", { name: "Save PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.contentPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("content.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 3 pages.")).toBeVisible();
  await expect(cards).toHaveCount(3);
  await expect(
    page.getByRole("img", { name: "Thumbnail of page 1" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Thumbnail of page 3" }),
  ).toBeVisible();

  const ratioOf = async (index: number) =>
    cards.nth(index).locator("canvas").evaluate((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return rect.width / rect.height;
    });

  // Page 1 is landscape (200x100); page 3 is portrait after its 90° rotation.
  expect(await ratioOf(0)).toBeGreaterThan(1);
  expect(await ratioOf(2)).toBeLessThan(1);

  // Rotate page 1 clockwise: the thumbnail turns portrait.
  await page.getByRole("button", { name: "Rotate page 1 clockwise" }).click();
  await expect(cards.nth(0)).toContainText("From page 1 · 90°");
  await expect.poll(() => ratioOf(0)).toBeLessThan(1);

  // Duplicate page 1, then delete the third card (source page 2).
  await page.getByRole("button", { name: "Duplicate page 1" }).click();
  await expect(cards).toHaveCount(4);
  await expect(page.getByText("Output will have 4 pages.")).toBeVisible();
  await page.getByRole("button", { name: "Delete page 3" }).click();
  await expect(cards).toHaveCount(3);

  // Move the last card left with the keyboard-friendly button.
  await page.getByRole("button", { name: "Move page 3 left" }).click();
  await expect(cards.nth(1)).toContainText("From page 3");

  // Drag the first card onto the last card.
  await cards.nth(0).dragTo(cards.nth(2));
  await expect(cards.nth(0)).toContainText("From page 3");
  await expect(cards.nth(1)).toContainText("From page 1 · 90°");
  await expect(cards.nth(2)).toContainText("From page 1 · 90°");

  await saveButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("content-organized.pdf")).toBeVisible();
  await expect(page.getByText("3 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("button", { name: "Download content-organized.pdf" })
      .click(),
  ]);
  expect(download.suggestedFilename()).toBe("content-organized.pdf");
  const output = await PDFDocument.load(fs.readFileSync(await download.path()));
  expect(output.getPageCount()).toBe(3);
  expect(output.getPages().map((pdfPage) => pdfPage.getSize().width)).toEqual([
    120, 200, 200,
  ]);
  expect(output.getPages().map((pdfPage) => pdfPage.getSize().height)).toEqual([
    80, 100, 100,
  ]);
  expect(
    output.getPages().map((pdfPage) => pdfPage.getRotation().angle),
  ).toEqual([90, 90, 90]);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
  await expect(saveButton).toBeDisabled();
});

test("shows readable errors for invalid and encrypted PDFs", async ({ page }) => {
  await page.goto("/tools/organize-pdf");

  const queue = page.locator('ul[aria-label="PDF to organize"] li');
  const cards = page.locator('ul[aria-label="Pages to organize"] li');
  const saveButton = page.getByRole("button", { name: "Save PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("This file is not a valid PDF.");
  await expect(saveButton).toBeDisabled();
  await expect(cards).toHaveCount(0);
  await expect(
    page.getByText("Remove or replace this file before organizing."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await expect(queue).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(saveButton).toBeDisabled();
  await expect(cards).toHaveCount(0);

  await page.getByRole("button", { name: "Remove locked.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.contentPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(cards).toHaveCount(3);
  await expect(saveButton).toBeEnabled();
});
