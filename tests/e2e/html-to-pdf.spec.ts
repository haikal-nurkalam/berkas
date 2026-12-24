import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import fs from "node:fs";

test("converts local HTML without external requests", async ({ page }) => {
  test.setTimeout(60_000);
  const unexpected: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith("http://localhost:4173") && !url.startsWith("blob:http://localhost:4173")) unexpected.push(url);
  });
  await page.goto("/tools/html-to-pdf");
  await expect(page.getByRole("heading", { level: 1, name: "HTML to PDF" })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "sample.html",
    mimeType: "text/html",
    buffer: Buffer.from(`<html><head><style>body{font-family:Arial}table{width:100%;border-collapse:collapse}td,th{padding:12px;border:1px solid #ccc}.forced{break-before:page}</style></head><body><main><h1>DOCUMENT_START</h1><p>General static document with nested content.</p><div><section><table><tr><th>Date</th><th>Description</th><th>Amount</th></tr>${Array.from({ length: 70 }, (_, i) => `<tr><td>1 January 2026</td><td>Example transaction ${i + 1}${i === 34 ? " DOCUMENT_MIDDLE" : ""}</td><td>${i + 1}.00</td></tr>`).join("")}</table></section></div><ul><li>Nested list item</li><li>DOCUMENT_END</li></ul></main><img src="https://example.invalid/private.png"><script>fetch('https://example.invalid/leak')</script></body></html>`),
  });
  await expect(page.locator('ul[aria-label="HTML to convert"] li')).toContainText("Ready");
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible({ timeout: 60_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download sample.pdf" }).click(),
  ]);
  const pdf = await PDFDocument.load(await fs.promises.readFile(await download.path()));
  expect(pdf.getPageCount()).toBeGreaterThan(1);
  expect(unexpected).toEqual([]);
});
