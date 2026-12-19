import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PT_PER_MM = 72 / 25.4;

let fixtureDir: string;
let landscapePng: string;
let portraitJpg: string;
let squareWebp: string;
let fakePng: string;

async function dataUrlToBuffer(dataUrl: string): Promise<Buffer> {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return Buffer.from(base64, "base64");
}

test.beforeAll(async ({ browser }) => {
  fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "yoo-pdf-images-"));
  landscapePng = path.join(fixtureDir, "landscape.png");
  portraitJpg = path.join(fixtureDir, "portrait.jpg");
  squareWebp = path.join(fixtureDir, "square.webp");
  fakePng = path.join(fixtureDir, "fake.png");

  const page = await browser.newPage();
  const images = await page.evaluate(() => {
    const make = (
      width: number,
      height: number,
      type: string,
      color: string,
      transparentHalf = false,
    ) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      context.fillStyle = color;
      context.fillRect(
        0,
        0,
        transparentHalf ? width / 2 : width,
        height,
      );
      return canvas.toDataURL(type);
    };
    return {
      png: make(200, 100, "image/png", "#3b82f6", true),
      jpg: make(100, 200, "image/jpeg", "#f97316"),
      webp: make(150, 150, "image/webp", "#22c55e"),
    };
  });
  await page.close();

  fs.writeFileSync(landscapePng, await dataUrlToBuffer(images.png));
  fs.writeFileSync(portraitJpg, await dataUrlToBuffer(images.jpg));
  fs.writeFileSync(squareWebp, await dataUrlToBuffer(images.webp));
  fs.writeFileSync(fakePng, "this is not an image");
});

test.afterAll(() => {
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

test("converts images to A4 pages with auto orientation and margin", async ({
  page,
}) => {
  await page.goto("/tools/images-to-pdf");
  await expect(
    page.getByRole("heading", { level: 1, name: "Images to PDF" }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="Images to include"] li');
  const convertButton = page.getByRole("button", { name: "Convert to PDF" });

  await page
    .locator('input[type="file"]')
    .setInputFiles([landscapePng, portraitJpg]);
  await expect(queue).toHaveCount(2);
  await expect(queue.nth(0)).toContainText("landscape.png");
  await expect(queue.nth(1)).toContainText("portrait.jpg");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(queue.nth(1)).toContainText("Ready");

  await page.getByLabel("Page size").selectOption("a4");
  await page.getByLabel("Margin (mm)").fill("10");
  await convertButton.click();

  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("landscape.pdf")).toBeVisible();
  await expect(page.getByText("2 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download landscape.pdf" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("landscape.pdf");
  const output = await PDFDocument.load(fs.readFileSync(await download.path()));
  expect(output.getPageCount()).toBe(2);
  const sizes = output.getPages().map((pdfPage) => {
    const { width, height } = pdfPage.getSize();
    return [width, height];
  });
  expect(sizes[0][0]).toBeCloseTo(841.89);
  expect(sizes[0][1]).toBeCloseTo(595.28);
  expect(sizes[1][0]).toBeCloseTo(595.28);
  expect(sizes[1][1]).toBeCloseTo(841.89);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();
  await expect(convertButton).toBeDisabled();
});

test("converts WebP and PNG with Original size, reorder, and margin", async ({
  page,
}) => {
  await page.goto("/tools/images-to-pdf");

  const queue = page.locator('ul[aria-label="Images to include"] li');
  await page
    .locator('input[type="file"]')
    .setInputFiles([squareWebp, landscapePng]);
  await expect(queue).toHaveCount(2);
  await expect(queue.nth(0)).toContainText("square.webp");
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(queue.nth(1)).toContainText("Ready");

  await expect(page.getByLabel("Orientation")).toBeDisabled();
  await page.getByRole("button", { name: "Move landscape.png up" }).click();
  await expect(queue.nth(0)).toContainText("landscape.png");

  await page.getByLabel("Margin (mm)").fill("10");
  await page.getByRole("button", { name: "Convert to PDF" }).click();

  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("landscape.pdf")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download landscape.pdf" }).click(),
  ]);
  const output = await PDFDocument.load(fs.readFileSync(await download.path()));
  expect(output.getPageCount()).toBe(2);
  const margin = 10 * PT_PER_MM;
  const sizes = output.getPages().map((pdfPage) => {
    const { width, height } = pdfPage.getSize();
    return [width, height];
  });
  expect(sizes[0][0]).toBeCloseTo(200 + margin * 2);
  expect(sizes[0][1]).toBeCloseTo(100 + margin * 2);
  expect(sizes[1][0]).toBeCloseTo(150 + margin * 2);
  expect(sizes[1][1]).toBeCloseTo(150 + margin * 2);
});

test("shows a readable error for an undecodable image", async ({ page }) => {
  await page.goto("/tools/images-to-pdf");

  const queue = page.locator('ul[aria-label="Images to include"] li');
  const convertButton = page.getByRole("button", { name: "Convert to PDF" });

  await page.locator('input[type="file"]').setInputFiles(fakePng);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText(
    "Your browser could not decode this image format.",
  );
  await expect(convertButton).toBeDisabled();
  await expect(
    page.getByText(
      "Remove or replace images that need attention before converting.",
    ),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove fake.png" }).click();
  await expect(queue).toHaveCount(0);
  await expect(
    page.getByText("Choose at least one image to convert."),
  ).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles(landscapePng);
  await expect(queue).toHaveCount(1);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(convertButton).toBeEnabled();
});
