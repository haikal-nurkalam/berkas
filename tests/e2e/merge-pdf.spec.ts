import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import fs from "node:fs";
import {
  createMergeFixtures,
  removeMergeFixtures,
  type MergeFixtures,
} from "./pdfFixtures";

let fixtures: MergeFixtures;

test.beforeAll(async () => {
  fixtures = await createMergeFixtures();
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

test("merges PDFs in queue order and downloads a valid PDF", async ({
  page,
}) => {
  await page.goto("/tools/merge-pdf");
  await expect(
    page.getByRole("heading", { level: 1, name: "Merge PDF" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="Files to merge"] li');
  const mergeButton = page.getByRole("button", { name: "Merge PDF" });

  await page
    .locator('input[type="file"]')
    .setInputFiles([fixtures.aPdf, fixtures.bPdf]);
  await expect(queue).toHaveCount(2);
  await expect(queue.nth(0)).toContainText("a.pdf");
  await expect(queue.nth(1)).toContainText("b.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(queue.nth(1)).toContainText("Ready");

  await page.getByRole("button", { name: "Move b.pdf up" }).click();
  await expect(queue.nth(0)).toContainText("b.pdf");
  await expect(queue.nth(1)).toContainText("a.pdf");

  await mergeButton.click();

  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("b-merged.pdf")).toBeVisible();
  await expect(page.getByText("5 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download b-merged.pdf" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("b-merged.pdf");

  const downloadPath = await download.path();
  const output = await PDFDocument.load(fs.readFileSync(downloadPath));
  expect(output.getPageCount()).toBe(5);
  expect(output.getPages().map((pdfPage) => pdfPage.getSize().width)).toEqual([
    400, 410, 420, 300, 310,
  ]);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
  await expect(mergeButton).toBeDisabled();
});

test("shows readable errors for invalid and encrypted PDFs", async ({
  page,
}) => {
  await page.goto("/tools/merge-pdf");

  const queue = page.locator('ul[aria-label="Files to merge"] li');
  const mergeButton = page.getByRole("button", { name: "Merge PDF" });

  await page
    .locator('input[type="file"]')
    .setInputFiles([fixtures.aPdf, fixtures.fakePdf, fixtures.lockedPdf]);
  await expect(queue).toHaveCount(3);

  await expect(queue.nth(0)).toContainText("Ready");
  await expect(queue.nth(1)).toContainText("This file is not a valid PDF.");
  await expect(queue.nth(2)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );

  await expect(mergeButton).toBeDisabled();
  await expect(
    page.getByText("Remove or replace files that need attention before merging."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await page.getByRole("button", { name: "Remove locked.pdf" }).click();
  await expect(queue).toHaveCount(1);
  await expect(mergeButton).toBeDisabled();
  await expect(
    page.getByText("Select at least two PDF files to merge."),
  ).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles([fixtures.bPdf]);
  await expect(queue).toHaveCount(2);
  await expect(queue.nth(1)).toContainText("Ready");
  await expect(mergeButton).toBeEnabled();
});
