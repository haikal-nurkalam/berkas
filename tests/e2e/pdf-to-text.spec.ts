import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import { createMergeFixtures, removeMergeFixtures } from "./pdfFixtures";

type Fixtures = {
  dir: string;
  reportPdf: string;
  blankPdf: string;
  fakePdf: string;
  lockedPdf: string;
};

let fixtures: Fixtures;

const FULL_TEXT =
  "--- Page 1 ---\nHello World\nSecond line\n\n--- Page 2 ---\n\n--- Page 3 ---\nThird page\n";
const SELECTED_TEXT =
  "--- Page 1 ---\nHello World\nSecond line\n\n--- Page 3 ---\nThird page\n";

test.beforeAll(async () => {
  const base = await createMergeFixtures();

  const reportPdf = path.join(base.dir, "report.pdf");
  const report = await PDFDocument.create({ updateMetadata: false });
  const font = await report.embedFont(StandardFonts.Helvetica);
  const first = report.addPage([400, 400]);
  first.drawText("Hello World", { x: 40, y: 340, size: 14, font });
  first.drawText("Second line", { x: 40, y: 320, size: 14, font });
  report.addPage([400, 400]);
  const third = report.addPage([400, 400]);
  third.drawText("Third page", { x: 40, y: 340, size: 14, font });
  fs.writeFileSync(reportPdf, await report.save());

  const blankPdf = path.join(base.dir, "blank.pdf");
  const blank = await PDFDocument.create({ updateMetadata: false });
  blank.addPage([400, 400]);
  blank.addPage([400, 400]);
  fs.writeFileSync(blankPdf, await blank.save());

  fixtures = {
    dir: base.dir,
    reportPdf,
    blankPdf,
    fakePdf: base.fakePdf,
    lockedPdf: base.lockedPdf,
  };
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

test("extracts text from all pages, warns about empty pages, copies, and downloads TXT", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/tools/pdf-to-text");
  await expect(
    page.getByRole("heading", { level: 1, name: "PDF to Text" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to extract text"] li');
  const extractButton = page.getByRole("button", { name: "Extract text" });
  await expect(extractButton).toBeDisabled();

  await page.locator('input[type="file"]').setInputFiles(fixtures.reportPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("report.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 3 pages.")).toBeVisible();
  await expect(
    page.getByText("Text will be extracted from 3 pages."),
  ).toBeVisible();
  await expect(extractButton).toBeEnabled();

  await extractButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("report.txt")).toBeVisible();
  await expect(page.getByText("33 characters from 3 pages.")).toBeVisible();

  const textarea = page.getByRole("textbox", { name: "Extracted text" });
  await expect(textarea).toBeVisible();
  expect(await textarea.inputValue()).toBe(FULL_TEXT);

  await expect(
    page.getByText(
      "No selectable text was found on page 2. Scanned pages need OCR, which is not supported.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Copy text" }).click();
  await expect(page.getByText("Copied to clipboard.")).toBeVisible();
  const clipboardText = await page.evaluate(() =>
    navigator.clipboard.readText(),
  );
  // Windows clipboard normalizes line endings to CRLF.
  expect(clipboardText.replace(/\r\n/g, "\n")).toBe(FULL_TEXT);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download report.txt" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("report.txt");
  expect(fs.readFileSync(await download.path(), "utf8")).toBe(FULL_TEXT);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();
  await expect(extractButton).toBeDisabled();
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
});

test("extracts selected pages and validates ranges, invalid, encrypted, and scanned PDFs", async ({
  page,
}) => {
  await page.goto("/tools/pdf-to-text");
  const queue = page.locator('ul[aria-label="PDF to extract text"] li');
  const extractButton = page.getByRole("button", { name: "Extract text" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("This file is not a valid PDF.");
  await expect(extractButton).toBeDisabled();
  await expect(
    page.getByText("Remove or replace this file before extracting text."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await expect(queue).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(extractButton).toBeDisabled();

  await page.getByRole("button", { name: "Remove locked.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.blankPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await extractButton.click();
  await expect(page.getByRole("alert")).toHaveText(
    "No selectable text was found in this PDF. Scanned pages need OCR, which is not supported.",
  );
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
  await expect(extractButton).toBeEnabled();

  await page.getByRole("button", { name: "Remove blank.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.reportPdf);
  await expect(queue.nth(0)).toContainText("Ready");

  await page.getByRole("radio", { name: "Selected pages" }).check();
  await extractButton.click();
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
    page.getByText("Text will be extracted from 2 pages."),
  ).toBeVisible();
  await expect(extractButton).toBeEnabled();

  await extractButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("report.txt")).toBeVisible();
  const textarea = page.getByRole("textbox", { name: "Extracted text" });
  expect(await textarea.inputValue()).toBe(SELECTED_TEXT);
  await expect(
    page.getByText(/No selectable text was found on/),
  ).toHaveCount(0);
});
