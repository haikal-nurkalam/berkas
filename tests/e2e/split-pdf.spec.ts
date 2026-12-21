import { expect, test } from "@playwright/test";
import JSZip from "jszip";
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

test("splits by page ranges and downloads individual files and a ZIP", async ({
  page,
}) => {
  await page.goto("/tools/split-pdf");
  await expect(
    page.getByRole("heading", { level: 1, name: "Split PDF" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to split"] li');
  const splitButton = page.getByRole("button", { name: "Split PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("b.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 3 pages.")).toBeVisible();

  await page.getByRole("textbox", { name: "Page ranges" }).fill("1-2, 3");
  await splitButton.click();

  await expect(page.getByText("Your files are ready")).toBeVisible();
  await expect(page.getByText("b-pages-1-2.pdf")).toBeVisible();
  await expect(page.getByText("b-page-3.pdf")).toBeVisible();

  const [singleDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download b-page-3.pdf" }).click(),
  ]);
  expect(singleDownload.suggestedFilename()).toBe("b-page-3.pdf");
  const singleDoc = await PDFDocument.load(
    fs.readFileSync(await singleDownload.path()),
  );
  expect(singleDoc.getPageCount()).toBe(1);
  expect(singleDoc.getPages()[0].getSize().width).toBe(420);

  const [zipDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download all (.zip)" }).click(),
  ]);
  expect(zipDownload.suggestedFilename()).toBe("b-split.zip");
  const zip = await JSZip.loadAsync(
    fs.readFileSync(await zipDownload.path()),
  );
  expect(Object.keys(zip.files).sort()).toEqual([
    "b-page-3.pdf",
    "b-pages-1-2.pdf",
  ]);
  const firstPart = await zip.file("b-pages-1-2.pdf")!.async("uint8array");
  const firstDoc = await PDFDocument.load(firstPart);
  expect(firstDoc.getPageCount()).toBe(2);
  expect(firstDoc.getPages().map((pdfPage) => pdfPage.getSize().width)).toEqual(
    [400, 410],
  );

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expect(page.getByText("Your files are ready")).toHaveCount(0);
  await expect(splitButton).toBeDisabled();
});

test("splits every page into its own PDF", async ({ page }) => {
  await page.goto("/tools/split-pdf");

  const queue = page.locator('ul[aria-label="PDF to split"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
  await expect(queue.nth(0)).toContainText("Ready");

  await page.getByRole("radio", { name: /Split every page/ }).check();
  await expect(
    page.getByText("This PDF will be saved as 3 separate files."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Split PDF" }).click();

  await expect(page.getByText("Your files are ready")).toBeVisible();
  await expect(page.getByText("b-page-1.pdf")).toBeVisible();
  await expect(page.getByText("b-page-2.pdf")).toBeVisible();
  await expect(page.getByText("b-page-3.pdf")).toBeVisible();
});

test("shows readable range errors and rejects encrypted PDFs", async ({
  page,
}) => {
  await page.goto("/tools/split-pdf");

  const queue = page.locator('ul[aria-label="PDF to split"] li');
  const splitButton = page.getByRole("button", { name: "Split PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
  await expect(queue.nth(0)).toContainText("Ready");

  await splitButton.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Choose at least one page.",
  );

  await page.getByRole("textbox", { name: "Page ranges" }).fill("1-5");
  await splitButton.click();
  await expect(page.getByRole("alert")).toHaveText(
    "The selected page range is outside this document.",
  );

  await page.getByRole("textbox", { name: "Page ranges" }).fill("abc");
  await splitButton.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Use page numbers like 1-3, 5, 8-10.",
  );

  await page.getByRole("textbox", { name: "Page ranges" }).fill("1-2, 3");
  await splitButton.click();
  await expect(page.getByText("Your files are ready")).toBeVisible();

  await page.goto("/tools/split-pdf");
  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue.nth(0)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(splitButton).toBeDisabled();
  await expect(
    page.getByText("Remove or replace this file before splitting."),
  ).toBeVisible();
});
