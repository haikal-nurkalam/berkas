import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createManyPagesDocx,
  createRemoteLinkedDocx,
  createSampleDocx,
  createSavedBreaksDocx,
  createUnpaginatedDocx,
} from "./docxFixtures";

type Fixtures = {
  dir: string;
  sample: string;
  savedBreaks: string;
  unpaginated: string;
  manyPages: string;
  tooManyPages: string;
  remoteLinked: string;
  fake: string;
};

let fixtures: Fixtures;

test.beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "yoo-docx-"));
  const write = async (name: string, bytes: Buffer) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes);
    return file;
  };

  fixtures = {
    dir,
    sample: await write("sample.docx", await createSampleDocx()),
    savedBreaks: await write("saved-breaks.docx", await createSavedBreaksDocx()),
    unpaginated: await write("long.docx", await createUnpaginatedDocx()),
    manyPages: await write("many.docx", await createManyPagesDocx(21)),
    tooManyPages: await write("too-many.docx", await createManyPagesDocx(101)),
    remoteLinked: await write(
      "remote-linked.docx",
      await createRemoteLinkedDocx(),
    ),
    fake: await write("fake.docx", Buffer.from("not a zip package")),
  };
});

test.afterAll(() => {
  fs.rmSync(fixtures.dir, { recursive: true, force: true });
});

test("converts a DOCX with formatting, table, image, header/footer, and explicit page break", async ({
  page,
}) => {
  await page.goto("/tools/docx-to-pdf");
  await expect(
    page.getByRole("heading", { name: "DOCX to PDF" }),
  ).toBeVisible();
  await expect(page.getByText("Beta", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Beta limitations — read before converting",
    }),
  ).toBeVisible();

  const queue = page.locator('ul[aria-label="DOCX to convert"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.sample);
  await expect(queue.first()).toContainText("Ready");
  await expect(page.getByText("Output: sample.pdf")).toBeVisible();

  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByText("Pages are JPEG images; text is not selectable."),
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download sample.pdf" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("sample.pdf");
  const bytes = fs.readFileSync(await download.path());
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
  expect(pdf.getPageCount()).toBe(2);
  const { width, height } = pdf.getPage(0).getSize();
  expect(width).toBeCloseTo(595.3, 1);
  expect(height).toBeCloseTo(841.9, 1);
  expect(Buffer.from(bytes).includes(Buffer.from("DCTDecode"))).toBe(true);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
});

test("honors saved page breaks and rejects documents without saved breaks", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto("/tools/docx-to-pdf");
  const queue = page.locator('ul[aria-label="DOCX to convert"] li');

  await page.locator('input[type="file"]').setInputFiles(fixtures.savedBreaks);
  await expect(queue.first()).toContainText("Ready");
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText("4 pages")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download saved-breaks.pdf" }).click(),
  ]);
  const pdf = await PDFDocument.load(fs.readFileSync(await download.path()), {
    updateMetadata: false,
  });
  expect(pdf.getPageCount()).toBe(4);

  await page.getByRole("button", { name: "Process another file" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.unpaginated);
  await expect(queue.first()).toContainText("Ready");
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "This DOCX does not contain saved page breaks, so its pages cannot be laid out reliably in your browser. Open it in Word, save it again, or use another file.",
  );
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
});

test("shows readable errors for invalid files and documents over the page cap", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto("/tools/docx-to-pdf");
  const queue = page.locator('ul[aria-label="DOCX to convert"] li');
  const convert = page.getByRole("button", { name: "Convert to PDF" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fake);
  await expect(queue.first()).toContainText("Needs attention");
  await expect(
    queue.first().getByText("This file is not a valid DOCX document."),
  ).toBeVisible();
  await expect(convert).toBeDisabled();

  await page.getByRole("button", { name: "Remove fake.docx" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.tooManyPages);
  await expect(queue.first()).toContainText("Ready");
  await convert.click();
  await expect(page.getByRole("alert")).toContainText(
    "This DOCX has more than 100 pages. Split it into smaller files before converting.",
  );
  await expect(page.getByText("Your file is ready")).toHaveCount(0);
});

test("warns about memory use above 20 pages and strips remote-linked content", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));

  await page.goto("/tools/docx-to-pdf");
  const queue = page.locator('ul[aria-label="DOCX to convert"] li');

  await page.locator('input[type="file"]').setInputFiles(fixtures.remoteLinked);
  await expect(queue.first()).toContainText("Ready");
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible({
    timeout: 20_000,
  });
  expect(requests.filter((url) => url.includes("127.0.0.1:9"))).toEqual([]);

  await page.getByRole("button", { name: "Process another file" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.manyPages);
  await expect(queue.first()).toContainText("Ready");
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByRole("status")).toContainText(
    "This document has 21 pages. Converting many pages at once uses a lot of memory.",
  );
  await expect(page.getByText("Your file is ready")).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText("21 pages")).toBeVisible();
});
