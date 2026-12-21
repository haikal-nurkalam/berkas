import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import { createMergeFixtures, removeMergeFixtures } from "./pdfFixtures";

type Fixtures = {
  dir: string;
  contentPdf: string;
  largePdf: string;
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

  const largePdf = path.join(base.dir, "large.pdf");
  const large = await PDFDocument.create();
  large.addPage([2000, 2000]);
  fs.writeFileSync(largePdf, await large.save());

  fixtures = {
    dir: base.dir,
    contentPdf,
    largePdf,
    fakePdf: base.fakePdf,
    lockedPdf: base.lockedPdf,
  };
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

async function inspectImageBase64(
  page: Page,
  base64: string,
  mimeType: string,
): Promise<{ width: number; height: number; center: number[] }> {
  return page.evaluate(
    async ({ base64, mimeType }) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: mimeType }),
      );
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      const center = context.getImageData(
        Math.floor(bitmap.width / 2),
        Math.floor(bitmap.height / 2),
        1,
        1,
      ).data;
      const result = {
        width: bitmap.width,
        height: bitmap.height,
        center: Array.from(center),
      };
      bitmap.close();
      return result;
    },
    { base64, mimeType },
  );
}

async function inspectImageFile(
  page: Page,
  filePath: string,
  mimeType: string,
): Promise<{ width: number; height: number; center: number[] }> {
  return inspectImageBase64(
    page,
    fs.readFileSync(filePath).toString("base64"),
    mimeType,
  );
}

function expectColor(
  actual: number[],
  expected: [number, number, number],
  tolerance = 0,
): void {
  for (let index = 0; index < 3; index += 1) {
    expect(Math.abs(actual[index] - expected[index])).toBeLessThanOrEqual(
      tolerance,
    );
  }
  expect(actual[3]).toBe(255);
}

test("converts all pages to PNG with preview, individual download, and ZIP", async ({
  page,
}) => {
  await page.goto("/tools/pdf-to-images");
  await expect(
    page.getByRole("heading", { level: 1, name: "PDF to Images" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="PDF to convert"] li');
  const convertButton = page.getByRole("button", {
    name: "Convert to images",
  });

  await page.locator('input[type="file"]').setInputFiles(fixtures.contentPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("content.pdf");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(page.getByText("This PDF has 3 pages.")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Preview of page 1" }),
  ).toBeVisible();
  await expect(page.getByText("3 pages → PNG at 150 DPI.")).toBeVisible();

  await page.getByLabel("Resolution (DPI)").selectOption("72");
  await expect(page.getByText("3 pages → PNG at 72 DPI.")).toBeVisible();
  await convertButton.click();

  await expect(page.getByText("Your files are ready")).toBeVisible();
  await expect(page.getByText("content-page-1.png")).toBeVisible();
  await expect(page.getByText("content-page-2.png")).toBeVisible();
  await expect(page.getByText("content-page-3.png")).toBeVisible();

  const [singleDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download content-page-1.png" }).click(),
  ]);
  expect(singleDownload.suggestedFilename()).toBe("content-page-1.png");
  const first = await inspectImageFile(
    page,
    await singleDownload.path(),
    "image/png",
  );
  expect(first.width).toBe(200);
  expect(first.height).toBe(100);
  expectColor(first.center, [255, 0, 0]);

  const [zipDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download all (.zip)" }).click(),
  ]);
  expect(zipDownload.suggestedFilename()).toBe("content-images.zip");
  const zip = await JSZip.loadAsync(fs.readFileSync(await zipDownload.path()));
  expect(Object.keys(zip.files).sort()).toEqual([
    "content-page-1.png",
    "content-page-2.png",
    "content-page-3.png",
  ]);
  const thirdBytes = await zip.file("content-page-3.png")!.async("nodebuffer");
  const third = await inspectImageBase64(
    page,
    thirdBytes.toString("base64"),
    "image/png",
  );
  expect(third.width).toBe(80);
  expect(third.height).toBe(120);
  expectColor(third.center, [0, 153, 0]);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expect(page.getByText("Your files are ready")).toHaveCount(0);
  await expect(convertButton).toBeDisabled();
});

test("converts a page range to JPG at 150 DPI and keeps rotation", async ({
  page,
}) => {
  await page.goto("/tools/pdf-to-images");

  const queue = page.locator('ul[aria-label="PDF to convert"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.contentPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1" }),
  ).toBeVisible();

  await page.getByLabel("Format").selectOption("jpg");
  await page.getByLabel("Resolution (DPI)").selectOption("150");
  await page.getByRole("radio", { name: "Page range" }).check();
  await page.getByRole("textbox", { name: "Page range" }).fill("2-3");
  await expect(page.getByText("2 pages → JPG at 150 DPI.")).toBeVisible();

  await page.getByRole("button", { name: "Preview page 2" }).click();
  await expect(
    page.getByRole("img", { name: "Preview of page 2" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Convert to images" }).click();
  await expect(page.getByText("Your files are ready")).toBeVisible();
  await expect(page.getByText("content-page-2.jpg")).toBeVisible();
  await expect(page.getByText("content-page-3.jpg")).toBeVisible();
  await expect(page.getByText("content-page-1.jpg")).toHaveCount(0);

  const [download2] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download content-page-2.jpg" }).click(),
  ]);
  const second = await inspectImageFile(
    page,
    await download2.path(),
    "image/jpeg",
  );
  expect(second.width).toBe(208);
  expect(second.height).toBe(416);
  expectColor(second.center, [0, 0, 255], 40);

  const [download3] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download content-page-3.jpg" }).click(),
  ]);
  const third = await inspectImageFile(
    page,
    await download3.path(),
    "image/jpeg",
  );
  expect(third.width).toBe(166);
  expect(third.height).toBe(250);
  expectColor(third.center, [0, 153, 0], 40);
});

test("exports a single page as WebP when the browser supports it", async ({
  page,
}) => {
  await page.goto("/tools/pdf-to-images");

  const queue = page.locator('ul[aria-label="PDF to convert"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.contentPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1" }),
  ).toBeVisible();

  const webpOption = page.locator('#pdf-images-format option[value="webp"]');
  test.skip(await webpOption.isDisabled(), "Browser cannot encode WebP");

  await page.getByLabel("Format").selectOption("webp");
  await page.getByLabel("Resolution (DPI)").selectOption("72");
  await page.getByRole("radio", { name: "Page range" }).check();
  await page.getByRole("textbox", { name: "Page range" }).fill("1");
  await expect(page.getByText("1 page → WebP at 72 DPI.")).toBeVisible();
  await page.getByRole("button", { name: "Convert to images" }).click();

  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("content-page-1.webp")).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download content-page-1.webp" }).click(),
  ]);
  const downloadPath = await download.path();
  const bytes = fs.readFileSync(downloadPath);
  expect(bytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
  expect(bytes.subarray(8, 12).toString("latin1")).toBe("WEBP");
  const info = await inspectImageFile(page, downloadPath, "image/webp");
  expect(info.width).toBe(200);
  expect(info.height).toBe(100);
  expectColor(info.center, [255, 0, 0], 30);
});

test("shows readable errors for invalid files, encrypted PDFs, and bad ranges", async ({
  page,
}) => {
  await page.goto("/tools/pdf-to-images");

  const queue = page.locator('ul[aria-label="PDF to convert"] li');
  const convertButton = page.getByRole("button", {
    name: "Convert to images",
  });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("This file is not a valid PDF.");
  await expect(convertButton).toBeDisabled();
  await expect(
    page.getByText("Remove or replace this file before converting."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await expect(queue).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(convertButton).toBeDisabled();

  await page.getByRole("button", { name: "Remove locked.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.contentPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1" }),
  ).toBeVisible();

  await page.getByRole("radio", { name: "Page range" }).check();
  await expect(page.getByRole("alert")).toHaveText("Choose at least one page.");
  await expect(convertButton).toBeDisabled();

  await page.getByRole("textbox", { name: "Page range" }).fill("1-9");
  await expect(page.getByRole("alert")).toHaveText(
    "The selected page range is outside this document.",
  );
  await expect(convertButton).toBeDisabled();

  await page.getByRole("textbox", { name: "Page range" }).fill("abc");
  await expect(page.getByRole("alert")).toHaveText(
    "Use page numbers like 1-3, 5, 8-10.",
  );

  await page.getByRole("textbox", { name: "Page range" }).fill("1, 3");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(convertButton).toBeEnabled();
});

test("warns about memory use for high DPI and clears it at a lower DPI", async ({
  page,
}) => {
  await page.goto("/tools/pdf-to-images");

  const queue = page.locator('ul[aria-label="PDF to convert"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.largePdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1" }),
  ).toBeVisible();

  await expect(page.getByText(/This export is large/)).toHaveCount(0);
  await page.getByLabel("Resolution (DPI)").selectOption("300");
  await expect(page.getByText(/This export is large/)).toBeVisible();
  await expect(page.getByText(/may use a lot of memory/)).toBeVisible();
  await page.getByLabel("Resolution (DPI)").selectOption("72");
  await expect(page.getByText(/This export is large/)).toHaveCount(0);
});
