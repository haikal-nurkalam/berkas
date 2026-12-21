import { expect, test } from "@playwright/test";
import { PDFDocument, PDFName } from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import { createMergeFixtures, removeMergeFixtures } from "./pdfFixtures";

type Fixtures = {
  dir: string;
  metadataPdf: string;
  cleanPdf: string;
  fakePdf: string;
  lockedPdf: string;
};

let fixtures: Fixtures;

test.beforeAll(async () => {
  const base = await createMergeFixtures();

  const metadataPdf = path.join(base.dir, "report.pdf");
  const withMetadata = await PDFDocument.create();
  withMetadata.addPage([200, 400]);
  withMetadata.addPage([210, 400]);
  withMetadata.setTitle("Private Title");
  withMetadata.setAuthor("Jane Doe");
  withMetadata.setSubject("Internal notes");
  withMetadata.setKeywords(["secret", "draft"]);
  withMetadata.setCreator("WriterApp");
  withMetadata.setProducer("ProducerApp");
  withMetadata.setCreationDate(new Date("2020-01-02T03:04:05Z"));
  withMetadata.setModificationDate(new Date("2021-02-03T04:05:06Z"));
  withMetadata.catalog.set(
    PDFName.of("Metadata"),
    withMetadata.context.register(
      withMetadata.context.stream("<x:xmpmeta>XMP-SECRET-MARKER</x:xmpmeta>"),
    ),
  );
  fs.writeFileSync(metadataPdf, await withMetadata.save());

  const cleanPdf = path.join(base.dir, "plain.pdf");
  const noMetadata = await PDFDocument.create({ updateMetadata: false });
  noMetadata.addPage([150, 400]);
  fs.writeFileSync(cleanPdf, await noMetadata.save());

  fixtures = {
    dir: base.dir,
    metadataPdf,
    cleanPdf,
    fakePdf: base.fakePdf,
    lockedPdf: base.lockedPdf,
  };
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

test("shows found metadata, removes it, and downloads a clean PDF", async ({
  page,
}) => {
  await page.goto("/tools/remove-pdf-metadata");
  await expect(
    page.getByRole("heading", { level: 1, name: "Remove PDF Metadata" }),
  ).toBeVisible();

  const cleanButton = page.getByRole("button", { name: "Remove metadata" });
  await expect(cleanButton).toBeDisabled();

  await page.locator('input[type="file"]').setInputFiles(fixtures.metadataPdf);
  await expect(
    page.locator('ul[aria-label="PDF to clean"] li').first(),
  ).toContainText("Ready");

  const found = page.getByRole("region", { name: "Metadata found" });
  await expect(found).toBeVisible();
  for (const value of [
    "Private Title",
    "Jane Doe",
    "Internal notes",
    "secret draft",
    "WriterApp",
    "ProducerApp",
    "2020-01-02 03:04:05 UTC",
    "2021-02-03 04:05:06 UTC",
  ]) {
    await expect(found.getByText(value)).toBeVisible();
  }
  await expect(
    found.getByText("XMP metadata packet: present"),
  ).toBeVisible();
  await expect(cleanButton).toBeEnabled();

  await cleanButton.click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("report-clean.pdf")).toBeVisible();
  await expect(page.getByText("2 pages")).toBeVisible();

  const removed = page.getByRole("region", {
    name: "Removed from this copy",
  });
  await expect(removed.getByText("Private Title")).toBeVisible();
  await expect(
    removed.getByText("XMP metadata packet: removed"),
  ).toBeVisible();
  await expect(
    removed.getByText(/Visible page content is not changed/),
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download report-clean.pdf" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("report-clean.pdf");
  const bytes = fs.readFileSync(await download.path());
  const raw = bytes.toString("latin1");
  expect(raw).not.toContain("Private Title");
  expect(raw).not.toContain("Jane Doe");
  expect(raw).not.toContain("XMP-SECRET-MARKER");
  expect(raw).not.toContain("ProducerApp");

  const cleaned = await PDFDocument.load(bytes, { updateMetadata: false });
  expect(cleaned.getPageCount()).toBe(2);
  expect(cleaned.getPages().map((pdfPage) => pdfPage.getSize().width)).toEqual([
    200, 210,
  ]);
  // Check the trailer before calling getters: pdf-lib getters create an empty
  // Info dictionary when one is missing.
  expect(cleaned.context.trailerInfo.Info).toBeUndefined();
  expect(cleaned.catalog.get(PDFName.of("Metadata"))).toBeUndefined();
  expect(cleaned.getTitle()).toBeUndefined();
  expect(cleaned.getAuthor()).toBeUndefined();
  expect(cleaned.getSubject()).toBeUndefined();
  expect(cleaned.getKeywords()).toBeUndefined();
  expect(cleaned.getCreator()).toBeUndefined();
  expect(cleaned.getProducer()).toBeUndefined();
  expect(cleaned.getCreationDate()).toBeUndefined();
  expect(cleaned.getModificationDate()).toBeUndefined();

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expect(cleanButton).toBeDisabled();
});

test("handles a PDF without metadata and explains the limitation", async ({
  page,
}) => {
  await page.goto("/tools/remove-pdf-metadata");
  await page.locator('input[type="file"]').setInputFiles(fixtures.cleanPdf);

  const found = page.getByRole("region", { name: "Metadata found" });
  await expect(
    found.getByText("No supported metadata fields were found in this PDF."),
  ).toBeVisible();
  await expect(
    found.getByText(/not every possible hidden object is removed/),
  ).toBeVisible();

  await page.getByRole("button", { name: "Remove metadata" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  await expect(page.getByText("plain-clean.pdf")).toBeVisible();
  await expect(
    page.getByText(/No supported metadata fields were found in this PDF/),
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download plain-clean.pdf" }).click(),
  ]);
  const cleaned = await PDFDocument.load(
    fs.readFileSync(await download.path()),
    { updateMetadata: false },
  );
  expect(cleaned.getPageCount()).toBe(1);
  expect(cleaned.context.trailerInfo.Info).toBeUndefined();
});

test("shows readable errors for invalid and encrypted PDFs", async ({ page }) => {
  await page.goto("/tools/remove-pdf-metadata");
  const queue = page.locator('ul[aria-label="PDF to clean"] li').first();
  const cleanButton = page.getByRole("button", { name: "Remove metadata" });

  await page.locator('input[type="file"]').setInputFiles(fixtures.fakePdf);
  await expect(queue).toContainText("This file is not a valid PDF.");
  await expect(cleanButton).toBeDisabled();

  await page.getByRole("button", { name: "Remove fake.pdf" }).click();
  await page.locator('input[type="file"]').setInputFiles(fixtures.lockedPdf);
  await expect(queue).toContainText(
    "This PDF is password-protected. Remove the password or use another file.",
  );
  await expect(cleanButton).toBeDisabled();
});
