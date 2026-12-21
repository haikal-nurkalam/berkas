import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

let dir: string;
let tablePdf: string;
let blankPdf: string;

test.beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "berkas-pdf-to-excel-"));

  tablePdf = path.join(dir, "table.pdf");
  const table = await PDFDocument.create({ updateMetadata: false });
  const font = await table.embedFont(StandardFonts.Helvetica);
  const page = table.addPage([400, 300]);
  page.drawText("Model", { x: 40, y: 250, size: 12, font });
  page.drawText("Qty", { x: 150, y: 250, size: 12, font });
  page.drawText("Price", { x: 250, y: 250, size: 12, font });
  page.drawText("Apple", { x: 40, y: 230, size: 12, font });
  page.drawText("2", { x: 150, y: 230, size: 12, font });
  page.drawText("3.00", { x: 250, y: 230, size: 12, font });
  page.drawText("Banana", { x: 40, y: 210, size: 12, font });
  page.drawText("5", { x: 150, y: 210, size: 12, font });
  page.drawText("1.50", { x: 250, y: 210, size: 12, font });
  fs.writeFileSync(tablePdf, await table.save());

  blankPdf = path.join(dir, "blank.pdf");
  const blank = await PDFDocument.create({ updateMetadata: false });
  blank.addPage([400, 300]);
  fs.writeFileSync(blankPdf, await blank.save());
});

test.afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

test("extracts a simple table into a downloadable Excel workbook", async ({
  page,
}) => {
  const unexpectedRequests: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    const isLocal = url.startsWith("http://localhost:4173");
    const isSafe =
      (request.method() === "GET" || request.method() === "HEAD") &&
      request.postData() === null;
    if (!isLocal || !isSafe) {
      unexpectedRequests.push(`${request.method()} ${url}`);
    }
  });

  await page.goto("/tools/pdf-to-excel");
  await expect(
    page.getByRole("heading", { level: 1, name: "PDF to Excel" }),
  ).toBeVisible();
  await expect(page.getByText("Beta limitations")).toBeVisible();

  const convertButton = page.getByRole("button", {
    name: "Convert to Excel",
  });
  await expect(convertButton).toBeDisabled();

  await page.locator('input[type="file"]').setInputFiles(tablePdf);
  const queue = page.locator('ul[aria-label="PDF to extract tables"] li');
  await expect(queue).toHaveCount(1);
  await expect(queue).toContainText("table.pdf");
  await expect(queue).toContainText("Ready");
  await expect(convertButton).toBeEnabled();

  await convertButton.click();

  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("table.xlsx")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Spreadsheet preview" }),
  ).toBeVisible();
  await expect(page.getByRole("table").first()).toContainText("Model");
  await expect(page.getByRole("table").first()).toContainText("Apple");
  await expect(page.getByRole("table").first()).toContainText("1.50");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download table.xlsx" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("table.xlsx");

  const zip = await JSZip.loadAsync(fs.readFileSync(await download.path()));
  const sheet = await zip
    .file("xl/worksheets/sheet1.xml")!
    .async("string");
  expect(sheet).toContain("Model");
  expect(sheet).toContain("Apple");
  expect(sheet).toContain("3.00");
  expect(sheet).toContain("Banana");
  expect(unexpectedRequests).toEqual([]);
});

test("shows a clear error when a PDF has no selectable text", async ({
  page,
}) => {
  await page.goto("/tools/pdf-to-excel");
  await page.locator('input[type="file"]').setInputFiles(blankPdf);
  await expect(
    page.locator('ul[aria-label="PDF to extract tables"] li'),
  ).toContainText("Ready");

  await page.getByRole("button", { name: "Convert to Excel" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "No selectable text was found in this PDF. Scanned pages need OCR, which is not supported yet.",
  );
});
