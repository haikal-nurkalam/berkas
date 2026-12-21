import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";

let dir: string;
let tablePdf: string;
let scannedPdf: string;
let blankPdf: string;
let lockedPdf: string;

// Generated once from a small table PDF, encrypted with user password "secret".
const LOCKED_TABLE_PDF_BASE64 =
  "JVBERi0xLjMKJeLjz9MKMSAwIG9iago8PAovVHlwZSAvQ2F0YWxvZwovUGFnZXMgMiAwIFIKPj4KZW5kb2JqCjIgMCBvYmoKPDwKL1R5cGUgL1BhZ2VzCi9LaWRzIFsgMyAwIFIgXQovQ291bnQgMQo+PgplbmRvYmoKMyAwIG9iago8PAovVHlwZSAvUGFnZQovUGFyZW50IDIgMCBSCi9SZXNvdXJjZXMgPDwKL0ZvbnQgPDwKL0hlbHZldGljYS03MDk4NDgwNzg5IDQgMCBSCi9IZWx2ZXRpY2EtOTc0MjY4MjU2OCA0IDAgUgovSGVsdmV0aWNhLTIwMDA4MDU5ODYgNCAwIFIKL0hlbHZldGljYS05NzUwNDY5MjA3IDQgMCBSCi9IZWx2ZXRpY2EtNzU3MjUzMzY4NiA0IDAgUgovSGVsdmV0aWNhLTg0NTAxODAxMDcgNCAwIFIKL0hlbHZldGljYS04NjU5ODcxODc4IDQgMCBSCi9IZWx2ZXRpY2EtNTgyNDY2MjMzOCA0IDAgUgovSGVsdmV0aWNhLTE4NDg1MjQxNzUgNCAwIFIKPj4KL1hPYmplY3QgPDwKPj4KL0V4dEdTdGF0ZSA8PAo+Pgo+PgovTWVkaWFCb3ggWyAwIDAgNDAwIDMwMCBdCi9Bbm5vdHMgWyBdCi9Db250ZW50cyBbIDUgMCBSIF0KPj4KZW5kb2JqCjQgMCBvYmoKPDwKL1R5cGUgL0ZvbnQKL1N1YnR5cGUgL1R5cGUxCi9CYXNlRm9udCAvSGVsdmV0aWNhCi9FbmNvZGluZyAvV2luQW5zaUVuY29kaW5nCj4+CmVuZG9iago1IDAgb2JqCjw8Ci9GaWx0ZXIgL0ZsYXRlRGVjb2RlCi9MZW5ndGggMjMwCj4+CnN0cmVhbQppdIR1O3ZZ9o/00KmyOFkpMEHwKv7foGe2eiRE3Qs9yk2XA3JOD4+lQm3oUf43KrhMRAwiZ1nxDerSjRD/g2daYHQHGWG5ZmiEcwJc8YB1ioElkTqhKweKRlrdVCqtP0xttllHuFK4GRX8y/MB74mGg0YYV+3iMNaeKPutrgCZRQLscJYPi6/QLTEbFvwbOhq8V73LBEVJwDjIHBsVp7LB59L/vZ4511lOnH75mae2eAdT6onHtbg60kOIFwJfguGzjkL3d6NA6dfjfuDQv0myJPbq9aX7dhQ2izjP775R7YF0uRR3EQplbmRzdHJlYW0KZW5kb2JqCjYgMCBvYmoKPDwKL1YgMgovUiAzCi9MZW5ndGggMTI4Ci9QIDQyOTQ5NjcyOTIKL0ZpbHRlciAvU3RhbmRhcmQKL08gPGNhZTEyYTEzNzA2NDM3YjJhMTMzYTIwMjFjMmM3ZjFmMWIwNjkyZDg3MDY2ZWZkYmVmN2IxYjAwZTZjNjA3NTg+Ci9VIDxjNTljNzEzOTI2OWM1NTY4YTVhMWMxMDE2NmM1ZmRmMTI4YmY0ZTVlNGU3NThhNDE2NDAwNGU1NmZmZmEwMTA4Pgo+PgplbmRvYmoKeHJlZgowIDcKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDE1IDAwMDAwIG4gCjAwMDAwMDAwNjQgMDAwMDAgbiAKMDAwMDAwMDEyMyAwMDAwMCBuIAowMDAwMDAwNTQxIDAwMDAwIG4gCjAwMDAwMDA2MzggMDAwMDAgbiAKMDAwMDAwMDk0MCAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9TaXplIDcKL1Jvb3QgMSAwIFIKL0lEIFsgPDA0NTA2MjdmMGVkNDYyNTkzMzRmOGUwZDc4YWQ2OGExPiA8MDQ1MDYyN2YwZWQ0NjI1OTMzNGY4ZTBkNzhhZDY4YTE+IF0KL0VuY3J5cHQgNiAwIFIKPj4Kc3RhcnR4cmVmCjExNTUKJSVFT0YK";

function trackUnexpectedRequests(page: import("@playwright/test").Page) {
  const unexpectedRequests: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    const isLocal =
      url.startsWith("http://localhost:4173") ||
      url.startsWith("blob:http://localhost:4173") ||
      url.startsWith("data:");
    const isSafe =
      (request.method() === "GET" || request.method() === "HEAD") &&
      request.postData() === null;
    if (!isLocal || !isSafe) {
      unexpectedRequests.push(`${request.method()} ${url}`);
    }
  });
  return unexpectedRequests;
}

test.beforeAll(async ({ browser }) => {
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

  const fixtureContext = await browser.newContext({
    viewport: { width: 900, height: 600 },
    deviceScaleFactor: 1,
  });
  const fixturePage = await fixtureContext.newPage();
  await fixturePage.setContent(`
    <!doctype html>
    <html>
      <body style="margin:0;background:#ffffff;font-family:Arial,sans-serif;color:#111111;">
        <div style="padding:24px 32px;font-size:34px;">
          <table style="border-collapse:collapse;width:820px;">
            <tr>
              <th style="text-align:left;padding:10px 16px;border-bottom:3px solid #222;">Model</th>
              <th style="text-align:left;padding:10px 16px;border-bottom:3px solid #222;">Qty</th>
              <th style="text-align:left;padding:10px 16px;border-bottom:3px solid #222;">Price</th>
            </tr>
            <tr>
              <td style="padding:12px 16px;">Apple</td>
              <td style="padding:12px 16px;">2</td>
              <td style="padding:12px 16px;">3.00</td>
            </tr>
            <tr>
              <td style="padding:12px 16px;">Banana</td>
              <td style="padding:12px 16px;">5</td>
              <td style="padding:12px 16px;">1.50</td>
            </tr>
          </table>
        </div>
      </body>
    </html>
  `);
  const scannedPng = await fixturePage.screenshot({ type: "png" });
  await fixtureContext.close();

  scannedPdf = path.join(dir, "scanned-table.pdf");
  const scanned = await PDFDocument.create({ updateMetadata: false });
  const image = await scanned.embedPng(scannedPng);
  const scannedPage = scanned.addPage([600, 400]);
  scannedPage.drawImage(image, { x: 0, y: 0, width: 600, height: 400 });
  fs.writeFileSync(scannedPdf, await scanned.save());

  blankPdf = path.join(dir, "blank.pdf");
  const blank = await PDFDocument.create({ updateMetadata: false });
  blank.addPage([400, 300]);
  fs.writeFileSync(blankPdf, await blank.save());

  lockedPdf = path.join(dir, "locked-table.pdf");
  fs.writeFileSync(
    lockedPdf,
    Buffer.from(LOCKED_TABLE_PDF_BASE64, "base64"),
  );
});

test.afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

test("extracts a simple table into a downloadable Excel workbook", async ({
  page,
}) => {
  const unexpectedRequests = trackUnexpectedRequests(page);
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

test("extracts a visible table into CSV", async ({ page }) => {
  const unexpectedRequests = trackUnexpectedRequests(page);
  await page.goto("/tools/pdf-to-csv");
  await expect(
    page.getByRole("heading", { level: 1, name: "PDF to CSV" }),
  ).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles(tablePdf);
  await expect(
    page.locator('ul[aria-label="PDF to extract tables"] li'),
  ).toContainText("Ready");
  await page.getByRole("button", { name: "Convert to CSV" }).click();

  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("table.csv")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "CSV preview" }),
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download table.csv" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("table.csv");
  const raw = fs.readFileSync(await download.path());
  expect([...raw.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const content = raw.toString("utf8").replace(/^\uFEFF/, "");
  expect(content).toContain("Model,Qty,Price");
  expect(content).toContain("Apple,2,3.00");
  expect(content).toContain("Banana,5,1.50");
  expect(unexpectedRequests).toEqual([]);
});

test("uses local OCR for a scanned table without external requests", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const unexpectedRequests = trackUnexpectedRequests(page);
  await page.goto("/tools/pdf-to-excel");
  await page.locator('input[type="file"]').setInputFiles(scannedPdf);
  await expect(
    page.locator('ul[aria-label="PDF to extract tables"] li'),
  ).toContainText("Ready");

  await page.getByRole("button", { name: "Convert to Excel" }).click();

  await expect(page.getByText("Your file is ready")).toBeVisible({
    timeout: 50_000,
  });
  const preview = page.getByRole("table").first();
  await expect(preview).toContainText("Apple");
  await expect(preview).toContainText("Banana");
  expect(unexpectedRequests).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDb:
      typeof indexedDB.databases === "function"
        ? (await indexedDB.databases()).length
        : 0,
  }));
  expect(storage).toEqual({ localStorage: 0, sessionStorage: 0, indexedDb: 0 });
});

test("unlocks a password-protected PDF locally for Excel", async ({ page }) => {
  const unexpectedRequests = trackUnexpectedRequests(page);
  await page.goto("/tools/pdf-to-excel");
  await page.locator('input[type="file"]').setInputFiles(lockedPdf);

  const queue = page.locator('ul[aria-label="PDF to extract tables"] li');
  await expect(queue).toContainText(
    "This PDF is password-protected. Enter the password to continue.",
  );
  const passwordInput = page.getByLabel("PDF password");
  await expect(passwordInput).toBeVisible();
  await expect(passwordInput).toHaveAttribute("type", "password");
  await expect(
    page.getByRole("button", { name: "Unlock PDF" }),
  ).toBeDisabled();

  await passwordInput.fill("wrong");
  await page.getByRole("button", { name: "Unlock PDF" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "That password did not work. Check it and try again.",
  );
  await expect(queue).toContainText("Needs attention");

  await passwordInput.fill("secret");
  await page.getByRole("button", { name: "Unlock PDF" }).click();
  await expect(queue).toContainText("Ready");
  await expect(passwordInput).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Convert to Excel" }),
  ).toBeEnabled();

  await page.getByRole("button", { name: "Convert to Excel" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  const preview = page.getByRole("table").first();
  await expect(preview).toContainText("Model");
  await expect(preview).toContainText("Apple");
  await expect(preview).toContainText("1.50");
  expect(unexpectedRequests).toEqual([]);

  const storage = await page.evaluate(() => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    cookie: document.cookie,
  }));
  expect(storage).toEqual({ localStorage: 0, sessionStorage: 0, cookie: "" });
});

test("shows a clear error when a PDF has no readable text", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/tools/pdf-to-excel");
  await page.locator('input[type="file"]').setInputFiles(blankPdf);
  await expect(
    page.locator('ul[aria-label="PDF to extract tables"] li'),
  ).toContainText("Ready");

  await page.getByRole("button", { name: "Convert to Excel" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "No readable text was found in this PDF, even after OCR.",
    { timeout: 50_000 },
  );
});
