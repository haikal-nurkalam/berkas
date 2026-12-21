import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import { createMergeFixtures, removeMergeFixtures } from "./pdfFixtures";

type Fixtures = {
  dir: string;
  docPdf: string;
  fakePdf: string;
  lockedPdf: string;
};

let fixtures: Fixtures;

test.beforeAll(async () => {
  const base = await createMergeFixtures();
  const docPdf = path.join(base.dir, "doc.pdf");
  const doc = await PDFDocument.create();
  for (const width of [100, 110, 120, 130]) doc.addPage([width, 400]);
  fs.writeFileSync(docPdf, await doc.save());
  fixtures = {
    dir: base.dir,
    docPdf,
    fakePdf: base.fakePdf,
    lockedPdf: base.lockedPdf,
  };
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

async function widthsOf(page: Page, downloadPath: string): Promise<number[]> {
  const bytes = fs.readFileSync(downloadPath);
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((pdfPage) => pdfPage.getSize().width);
}

async function rotationsOf(
  page: Page,
  downloadPath: string,
): Promise<number[]> {
  const bytes = fs.readFileSync(downloadPath);
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((pdfPage) => pdfPage.getRotation().angle);
}

test("extracts pages by thumbnail click and range, then downloads a PDF", async ({
  page,
}) => {
  await page.goto("/tools/extract-pdf-pages");
  await expect(
    page.getByRole("heading", { level: 1, name: "Extract PDF Pages" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to extract from"] li');
  const extractButton = page.getByRole("button", { name: "Extract pages" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.docPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 4 pages.")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Thumbnail of page 1" }),
  ).toBeVisible();
  await expect(extractButton).toBeEnabled();

  const range = page.getByRole("textbox", { name: "Page range" });
  await range.fill("2, 4");
  await expect(page.getByText("Output will have 2 pages.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Select page 2" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Select page 3" }),
  ).toHaveAttribute("aria-pressed", "false");

  // Clicking a thumbnail updates the selection and the range field.
  await page.getByRole("button", { name: "Select page 1" }).click();
  await expect(range).toHaveValue("1-2, 4");
  await expect(page.getByText("Output will have 3 pages.")).toBeVisible();

  // Clicking again removes it from the selection.
  await page.getByRole("button", { name: "Select page 4" }).click();
  await expect(range).toHaveValue("1-2");
  await expect(page.getByText("Output will have 2 pages.")).toBeVisible();

  await range.fill("abc");
  await expect(page.getByRole("alert")).toHaveText(
    "Use page numbers like 1-3, 5, 8-10.",
  );

  await range.fill("1-9");
  await expect(page.getByRole("alert")).toHaveText(
    "The selected page range is outside this document.",
  );

  await range.fill("");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText("Output will have")).toHaveCount(0);
  await extractButton.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Choose at least one page.",
  );

  await range.fill("1-2");
  await extractButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("doc-extracted.pdf")).toBeVisible();
  await expect(page.getByText("2 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download doc-extracted.pdf" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("doc-extracted.pdf");
  expect(await widthsOf(page, await download.path())).toEqual([100, 110]);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expect(extractButton).toBeDisabled();
});

test("deletes selected pages and prevents deleting every page", async ({
  page,
}) => {
  await page.goto("/tools/delete-pdf-pages");
  await expect(
    page.getByRole("heading", { level: 1, name: "Delete PDF Pages" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to delete from"] li');
  const deleteButton = page.getByRole("button", { name: "Delete pages" });
  const range = page.getByRole("textbox", { name: "Page range" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.docPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Thumbnail of page 4" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Select page 2" }).click();
  await expect(page.getByText("Output will have 3 pages.")).toBeVisible();
  await expect(range).toHaveValue("2");

  await range.fill("1-4");
  await expect(page.getByText("Output will have 0 pages.")).toBeVisible();
  await expect(
    page.getByText("Keep at least one page. You cannot delete every page."),
  ).toBeVisible();
  await expect(deleteButton).toBeDisabled();

  await range.fill("2, 4");
  await expect(page.getByText("Output will have 2 pages.")).toBeVisible();
  await expect(deleteButton).toBeEnabled();

  await deleteButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("doc-deleted.pdf")).toBeVisible();
  await expect(page.getByText("2 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download doc-deleted.pdf" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("doc-deleted.pdf");
  expect(await widthsOf(page, await download.path())).toEqual([100, 120]);
});

test("rotates all pages or selected pages by 90, 180, or 270 degrees", async ({
  page,
}) => {
  await page.goto("/tools/rotate-pdf");
  await expect(
    page.getByRole("heading", { level: 1, name: "Rotate PDF" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to rotate"] li');
  const rotateButton = page.getByRole("button", { name: "Rotate PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.docPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 4 pages.")).toBeVisible();
  await expect(
    page.getByText(
      "Rotating 4 pages by 90° clockwise. Output will have 4 pages.",
    ),
  ).toBeVisible();

  await page.getByRole("radio", { name: "Selected pages" }).check();
  await expect(rotateButton).toBeEnabled();
  await rotateButton.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Choose at least one page.",
  );

  const range = page.getByRole("textbox", { name: "Page range" });
  await range.fill("2-3");
  await expect(page.getByText("Selected: 2-3")).toBeVisible();
  await page.getByRole("radio", { name: "270° clockwise" }).check();
  await expect(
    page.getByText(
      "Rotating 2 pages by 270° clockwise. Output will have 4 pages.",
    ),
  ).toBeVisible();

  await range.fill("9");
  await expect(page.getByRole("alert")).toHaveText(
    "The selected page range is outside this document.",
  );

  await range.fill("2-3");
  await rotateButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("doc-rotated.pdf")).toBeVisible();

  const [selectedDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download doc-rotated.pdf" }).click(),
  ]);
  expect(await rotationsOf(page, await selectedDownload.path())).toEqual([
    0, 270, 270, 0,
  ]);

  // Second pass: rotate every page by 180 degrees.
  await page.getByRole("button", { name: "Process another file" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.docPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await page.getByRole("radio", { name: "180°" }).check();
  await rotateButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  const [allDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download doc-rotated.pdf" }).click(),
  ]);
  expect(await rotationsOf(page, await allDownload.path())).toEqual([
    180, 180, 180, 180,
  ]);
});

test("shows readable errors for invalid and encrypted PDFs", async ({ page }) => {
  for (const route of [
    "/tools/extract-pdf-pages",
    "/tools/delete-pdf-pages",
    "/tools/rotate-pdf",
  ]) {
    await page.goto(route);
    const queue = page.locator("ul li").first();
    await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
    await expect(queue).toContainText("This file is not a valid PDF.");

    await page.getByRole("button", { name: "Remove fake.pdf" }).click();
    await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
    await expect(queue).toContainText(
      "This PDF is password-protected. Remove the password or use another file.",
    );
  }
});
