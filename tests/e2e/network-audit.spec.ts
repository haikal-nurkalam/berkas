import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import fs from "node:fs";
import path from "node:path";
import {
  createMergeFixtures,
  removeMergeFixtures,
  type MergeFixtures,
} from "./pdfFixtures";
import { REMOTE_LINK_URL, createRemoteLinkedDocx } from "./docxFixtures";

const MARKER = "PRIV-MARKER-7f3c9a";

let fixtures: MergeFixtures;
let tablePdf: string;
let pixelPng: string;

type RecordedRequest = {
  url: string;
  method: string;
  resourceType: string;
  postData: string | null;
};

type Audit = {
  requests: RecordedRequest[];
  websockets: string[];
};

async function startAudit(page: Page): Promise<Audit> {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];
  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));
  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });
  return { requests, websockets };
}

function expectSameOriginReads(requests: RecordedRequest[], origin: string) {
  for (const request of requests) {
    if (/^(blob|data):/.test(request.url)) continue;
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }
}

async function expectNoLeaks(
  page: Page,
  audit: Audit,
  options: { allowAssetReads?: boolean } = {},
) {
  const afterInteraction = audit.requests.filter((request) => {
    if (/^(blob|data):/.test(request.url)) return false;
    if (/\/favicon\.svg$/.test(request.url)) return false;
    if (!options.allowAssetReads) return true;
    const url = new URL(request.url);
    return !(
      url.origin === new URL(page.url()).origin &&
      url.pathname.startsWith("/assets/") &&
      ["GET", "HEAD"].includes(request.method) &&
      request.postData === null
    );
  });
  expect(afterInteraction).toEqual([]);
  expect(audit.websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);
  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
}

test.beforeAll(async () => {
  fixtures = await createMergeFixtures({ marker: MARKER });

  tablePdf = path.join(fixtures.dir, "table.pdf");
  const table = await PDFDocument.create({ updateMetadata: false });
  const font = await table.embedFont(StandardFonts.Helvetica);
  const tablePage = table.addPage([400, 300]);
  tablePage.drawText("Model", { x: 40, y: 250, size: 12, font });
  tablePage.drawText("Qty", { x: 150, y: 250, size: 12, font });
  tablePage.drawText("Apple", { x: 40, y: 230, size: 12, font });
  tablePage.drawText("2", { x: 150, y: 230, size: 12, font });
  fs.writeFileSync(
    tablePdf,
    Buffer.concat([
      Buffer.from(await table.save()),
      Buffer.from(`\n%${MARKER}\n`, "latin1"),
    ]),
  );

  pixelPng = path.join(fixtures.dir, "pixel.png");
  fs.writeFileSync(
    pixelPng,
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    ),
  );
});

test.afterAll(() => {
  removeMergeFixtures(fixtures.dir);
});

test("Merge PDF sends no file data and makes no requests after load", async ({
  page,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  await page.goto("/tools/merge-pdf");
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();

  // App load only: same-origin GETs for static assets, no bodies, no marker.
  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }

  // Sanity check: the marker is really in the uploaded file bytes.
  expect(fs.readFileSync(fixtures.aPdf).includes(MARKER)).toBe(true);
  expect(fs.readFileSync(fixtures.bPdf).includes(MARKER)).toBe(true);

  requests.length = 0;

  const queue = page.locator('ul[aria-label="Files to merge"] li');
  await page
    .locator('input[type="file"]')
    .setInputFiles([fixtures.aPdf, fixtures.bPdf]);
  await expect(queue).toHaveCount(2);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(queue.nth(1)).toContainText("Ready");

  await page.getByRole("button", { name: "Merge PDF" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download a-merged.pdf" }).click(),
  ]);
  const output = await PDFDocument.load(fs.readFileSync(await download.path()));
  expect(output.getPageCount()).toBe(5);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();

  // Select → validate → merge → download → reset must not touch the network.
  // The browser can fetch the static favicon late; it carries no file data.
  const afterInteraction = requests.filter(
    (request) =>
      !/^(blob|data):/.test(request.url) &&
      !/\/favicon\.svg$/.test(request.url),
  );
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  // PRD: do not persist documents in localStorage, IndexedDB, or Cache Storage.
  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("PDF to Images sends no file data and works offline after the preview loads", async ({
  page,
  context,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  await page.goto("/tools/pdf-to-images");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();

  // Sanity check: the marker is really in the uploaded file bytes.
  expect(fs.readFileSync(fixtures.aPdf).includes(MARKER)).toBe(true);

  const queue = page.locator('ul[aria-label="PDF to convert"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.aPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1" }),
  ).toBeVisible();

  // Route chunk, pdf.js chunks, and worker assets are all same-origin GETs
  // with no request body and no file marker.
  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }

  requests.length = 0;

  await page.getByLabel("Resolution (DPI)").selectOption("72");
  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: "Convert to images" }).click();
    await expect(page.getByText("Your files are ready")).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download a-page-1.png" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("a-page-1.png");
    const bytes = fs.readFileSync(await download.path());
    expect(
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    ).toBe(true);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();

  // The browser can fetch the static favicon late; it carries no file data.
  const afterInteraction = requests.filter(
    (request) =>
      !/^(blob|data):/.test(request.url) &&
      !/\/favicon\.svg$/.test(request.url),
  );
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("Merge PDF works offline after the page has loaded", async ({
  page,
  context,
}) => {
  await page.goto("/tools/merge-pdf");
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();

  await context.setOffline(true);
  try {
    const queue = page.locator('ul[aria-label="Files to merge"] li');
    await page
      .locator('input[type="file"]')
      .setInputFiles([fixtures.aPdf, fixtures.bPdf]);
    await expect(queue).toHaveCount(2);
    await expect(queue.nth(0)).toContainText("Ready");
    await expect(queue.nth(1)).toContainText("Ready");

    await page.getByRole("button", { name: "Merge PDF" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    await expect(page.getByText("5 pages")).toBeVisible();

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download a-merged.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
    );
    expect(output.getPageCount()).toBe(5);
  } finally {
    await context.setOffline(false);
  }
});

test("Remove PDF Metadata sends no file data and works offline after load", async ({
  page,
  context,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  await page.goto("/tools/remove-pdf-metadata");
  await expect(
    page.getByRole("button", { name: "Remove metadata" }),
  ).toBeVisible();

  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }

  requests.length = 0;
  expect(fs.readFileSync(fixtures.aPdf).includes(MARKER)).toBe(true);

  await page.locator('input[type="file"]').setInputFiles(fixtures.aPdf);
  await expect(
    page.locator('ul[aria-label="PDF to clean"] li').first(),
  ).toContainText("Ready");

  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: "Remove metadata" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download a-clean.pdf" }).click(),
    ]);
    const bytes = fs.readFileSync(await download.path());
    expect(bytes.includes(Buffer.from(MARKER))).toBe(false);
    const cleaned = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(cleaned.getPageCount()).toBe(2);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Remove metadata" }),
  ).toBeVisible();

  // The browser can fetch the static favicon late; it carries no file data.
  const afterInteraction = requests.filter(
    (request) =>
      !/^(blob|data):/.test(request.url) &&
      !/\/favicon\.svg$/.test(request.url),
  );
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("Watermark PDF sends no file data and works offline after the preview loads", async ({
  page,
  context,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  await page.goto("/tools/watermark-pdf");
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }

  expect(fs.readFileSync(fixtures.aPdf).includes(MARKER)).toBe(true);

  await page.locator('input[type="file"]').setInputFiles(fixtures.aPdf);
  await expect(
    page.locator('ul[aria-label="PDF to watermark"] li').first(),
  ).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1 with watermark" }),
  ).toBeVisible();

  // Route chunk, pdf.js chunks, and worker assets are all same-origin GETs
  // with no request body and no file marker.
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }
  requests.length = 0;

  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: "Add watermark" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("button", { name: "Download a-watermarked.pdf" })
        .click(),
    ]);
    expect(download.suggestedFilename()).toBe("a-watermarked.pdf");
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
      { updateMetadata: false },
    );
    expect(output.getPageCount()).toBe(2);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  // The browser can fetch the static favicon late; it carries no file data.
  const afterInteraction = requests.filter(
    (request) =>
      !/^(blob|data):/.test(request.url) &&
      !/\/favicon\.svg$/.test(request.url),
  );
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("Add Page Numbers sends no file data and works offline after the preview loads", async ({
  page,
  context,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  await page.goto("/tools/add-page-numbers");
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }

  expect(fs.readFileSync(fixtures.aPdf).includes(MARKER)).toBe(true);

  await page.locator('input[type="file"]').setInputFiles(fixtures.aPdf);
  await expect(
    page.locator('ul[aria-label="PDF to number"] li').first(),
  ).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Preview of page 1 with page number" }),
  ).toBeVisible();

  // Route chunk, pdf.js chunks, and worker assets are all same-origin GETs
  // with no request body and no file marker.
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }
  requests.length = 0;

  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: "Add page numbers" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("button", { name: "Download a-numbered.pdf" })
        .click(),
    ]);
    expect(download.suggestedFilename()).toBe("a-numbered.pdf");
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
      { updateMetadata: false },
    );
    expect(output.getPageCount()).toBe(2);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  // The browser can fetch the static favicon late; it carries no file data.
  const afterInteraction = requests.filter(
    (request) =>
      !/^(blob|data):/.test(request.url) &&
      !/\/favicon\.svg$/.test(request.url),
  );
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("PDF to Text sends no file data and works offline after PDF.js loads", async ({
  page,
  context,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  const textDoc = await PDFDocument.create({ updateMetadata: false });
  const font = await textDoc.embedFont(StandardFonts.Helvetica);
  const textPage = textDoc.addPage([300, 400]);
  textPage.drawText("Hello privacy", { x: 30, y: 340, size: 14, font });
  const textBytes = Buffer.from(await textDoc.save());
  const textPdf = path.join(fixtures.dir, "text.pdf");
  fs.writeFileSync(
    textPdf,
    Buffer.concat([textBytes, Buffer.from(`\n%${MARKER}\n`, "latin1")]),
  );

  await page.goto("/tools/pdf-to-text");
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }

  expect(fs.readFileSync(textPdf).includes(MARKER)).toBe(true);

  const queue = page.locator('ul[aria-label="PDF to extract text"] li');
  const extractButton = page.getByRole("button", { name: "Extract text" });

  await page.locator('input[type="file"]').setInputFiles(textPdf);
  await expect(queue.first()).toContainText("Ready");

  // Route chunk, pdf.js chunks, and worker assets are all same-origin GETs
  // with no request body and no file marker.
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }
  requests.length = 0;

  await context.setOffline(true);
  try {
    await extractButton.click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    await expect(page.getByText("text.txt")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download text.txt" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("text.txt");
    expect(fs.readFileSync(await download.path(), "utf8")).toContain(
      "Hello privacy",
    );
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  // The browser can fetch the static favicon late; it carries no file data.
  const afterInteraction = requests.filter(
    (request) =>
      !/^(blob|data):/.test(request.url) &&
      !/\/favicon\.svg$/.test(request.url),
  );
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("Compress PDF sends no file data, works offline for lossless cleanup, and only loads local assets for rasterize", async ({
  page,
  context,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  const compressDoc = await PDFDocument.create();
  const font = await compressDoc.embedFont(StandardFonts.Helvetica);
  const compressPage = compressDoc.addPage([300, 400]);
  compressPage.drawText("Compress me", { x: 30, y: 340, size: 14, font });
  compressDoc.setTitle("Secret title");
  compressDoc.catalog.set(
    PDFName.of("Metadata"),
    compressDoc.context.register(
      compressDoc.context.stream(`<?xpacket?>${"X".repeat(20000)}`),
    ),
  );
  const compressBytes = Buffer.from(await compressDoc.save());
  const compressPdf = path.join(fixtures.dir, "compress.pdf");
  fs.writeFileSync(
    compressPdf,
    Buffer.concat([compressBytes, Buffer.from(`\n%${MARKER}\n`, "latin1")]),
  );

  await page.goto("/tools/compress-pdf");
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  const origin = new URL(page.url()).origin;
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }
  requests.length = 0;

  expect(fs.readFileSync(compressPdf).includes(MARKER)).toBe(true);

  const queue = page.locator('ul[aria-label="PDF to compress"] li');
  const compressButton = page.getByRole("button", { name: "Compress PDF" });

  await page
    .getByRole("radio", { name: /Keep text, links, and forms/ })
    .check();

  await context.setOffline(true);
  try {
    await page.locator('input[type="file"]').setInputFiles(compressPdf);
    await expect(queue.first()).toContainText("Ready");
    await compressButton.click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("button", { name: "Download compress-compressed.pdf" })
        .click(),
    ]);
    expect(download.suggestedFilename()).toBe("compress-compressed.pdf");
    const outputBytes = fs.readFileSync(await download.path());
    expect(outputBytes.length).toBeLessThan(
      fs.statSync(compressPdf).size,
    );
    const output = await PDFDocument.load(outputBytes, {
      updateMetadata: false,
    });
    expect(output.getPageCount()).toBe(1);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  // Rasterizing loads the bundled pdf.js assets on first use; they are
  // same-origin GETs with no request body and no file marker.
  await page.locator('input[type="file"]').setInputFiles(fixtures.aPdf);
  await expect(queue.first()).toContainText("Ready");
  await page.getByRole("radio", { name: /Balanced/ }).check();
  requests.length = 0;
  await compressButton.click();
  await expect(
    page.getByRole("heading", { name: "No smaller output" }),
  ).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
    expect(request.url).not.toContain(MARKER);
  }
  requests.length = 0;

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(
    page.getByRole("button", { name: "Choose a file" }),
  ).toBeVisible();

  // The browser can fetch the static favicon late; it carries no file data.
  const afterInteraction = requests.filter(
    (request) =>
      !/^(blob|data):/.test(request.url) &&
      !/\/favicon\.svg$/.test(request.url),
  );
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("DOCX to PDF sends no file data, strips remote content, and works offline after assets load", async ({
  page,
  context,
}) => {
  const requests: RecordedRequest[] = [];
  const websockets: string[] = [];
  const origin = new URL("http://localhost:4173").origin;

  page.on("request", (request) => {
    requests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      postData: request.postData(),
    });
  });
  page.on("websocket", (socket) => websockets.push(socket.url()));

  await page.addInitScript(() => {
    const auditWindow = window as unknown as { __beacons: unknown[] };
    auditWindow.__beacons = [];
    const original = navigator.sendBeacon?.bind(navigator);
    if (original) {
      navigator.sendBeacon = (url, data) => {
        auditWindow.__beacons.push({
          url: String(url),
          size: data instanceof Blob ? data.size : String(data ?? "").length,
        });
        return original(url, data);
      };
    }
  });

  const remoteDocx = path.join(fixtures.dir, "remote-linked.docx");
  fs.writeFileSync(remoteDocx, await createRemoteLinkedDocx());

  await page.goto("/tools/docx-to-pdf");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();

  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
  }
  requests.length = 0;

  const queue = page.locator('ul[aria-label="DOCX to convert"] li');
  await page.locator('input[type="file"]').setInputFiles(remoteDocx);
  await expect(queue.first()).toContainText("Ready");
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible({
    timeout: 20_000,
  });

  // First conversion loads the lazy chunks as same-origin GETs with no body.
  // Remote URLs embedded in the DOCX must never be requested.
  expect(requests.length).toBeGreaterThan(0);
  for (const request of requests) {
    expect(new URL(request.url).origin).toBe(origin);
    expect(["GET", "HEAD"]).toContain(request.method);
    expect(request.postData).toBeNull();
  }
  expect(requests.some((request) => request.url.includes(REMOTE_LINK_URL))).toBe(
    false,
  );
  expect(
    requests.some((request) => new URL(request.url).hostname === "127.0.0.1"),
  ).toBe(false);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download remote-linked.pdf" }).click(),
  ]);
  const first = await PDFDocument.load(fs.readFileSync(await download.path()), {
    updateMetadata: false,
  });
  expect(first.getPageCount()).toBe(1);

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();

  // All chunks are loaded now: converting again offline must still work.
  requests.length = 0;
  await context.setOffline(true);
  try {
    await page.locator('input[type="file"]').setInputFiles(remoteDocx);
    await expect(queue.first()).toContainText("Ready");
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible({
      timeout: 20_000,
    });
    const [offlineDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download remote-linked.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await offlineDownload.path()),
      { updateMetadata: false },
    );
    expect(output.getPageCount()).toBe(1);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();

  // html2canvas clones the page into a capture iframe, so the browser
  // re-requests the app's own static assets. Those are same-origin GETs with
  // no body; nothing else may leave the page.
  const afterInteraction = requests.filter((request) => {
    if (/^(blob|data):/.test(request.url)) return false;
    if (/\/favicon\.svg$/.test(request.url)) return false;
    const url = new URL(request.url);
    return !(
      url.origin === origin &&
      url.pathname.startsWith("/assets/") &&
      ["GET", "HEAD"].includes(request.method) &&
      request.postData === null
    );
  });
  expect(afterInteraction).toEqual([]);
  expect(websockets).toEqual([]);
  expect(
    await page.evaluate(
      () => (window as unknown as { __beacons: unknown[] }).__beacons,
    ),
  ).toEqual([]);

  const storage = await page.evaluate(async () => ({
    localStorage: localStorage.length,
    sessionStorage: sessionStorage.length,
    indexedDB: (await indexedDB.databases()).map((db) => db.name),
    caches: await caches.keys(),
  }));
  expect(storage).toEqual({
    localStorage: 0,
    sessionStorage: 0,
    indexedDB: [],
    caches: [],
  });
});

test("Split PDF sends no file data and works offline after load", async ({
  page,
  context,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/split-pdf");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  const origin = new URL(page.url()).origin;
  expect(audit.requests.length).toBeGreaterThan(0);
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  const queue = page.locator('ul[aria-label="PDF to split"] li');
  await context.setOffline(true);
  try {
    await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
    await expect(queue.nth(0)).toContainText("Ready");
    await page.getByRole("textbox", { name: "Page ranges" }).fill("1-2, 3");
    await page.getByRole("button", { name: "Split PDF" }).click();
    await expect(page.getByText("Your files are ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download b-page-3.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
    );
    expect(output.getPageCount()).toBe(1);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expectNoLeaks(page, audit);
});

test("Images to PDF sends no file data and works offline after load", async ({
  page,
  context,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/images-to-pdf");
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();
  const origin = new URL(page.url()).origin;
  expect(audit.requests.length).toBeGreaterThan(0);
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  const queue = page.locator('ul[aria-label="Images to include"] li');
  await context.setOffline(true);
  try {
    await page.locator('input[type="file"]').setInputFiles(pixelPng);
    await expect(queue.nth(0)).toContainText("Ready");
    await page.getByRole("button", { name: "Convert to PDF" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download pixel.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
    );
    expect(output.getPageCount()).toBe(1);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose files" })).toBeVisible();
  await expectNoLeaks(page, audit);
});

test("Organize PDF sends no file data and saves offline after thumbnails load", async ({
  page,
  context,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/organize-pdf");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  const origin = new URL(page.url()).origin;
  expect(audit.requests.length).toBeGreaterThan(0);
  expectSameOriginReads(audit.requests, origin);

  const queue = page.locator('ul[aria-label="PDF to organize"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Thumbnail of page 1" }),
  ).toBeVisible();
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: "Rotate page 1 clockwise" }).click();
    await page.getByRole("button", { name: "Save PDF" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download b-organized.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
    );
    expect(output.getPageCount()).toBe(3);
    expect(output.getPages()[0].getRotation().angle).toBe(90);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expectNoLeaks(page, audit);
});

test("Extract PDF Pages sends no file data and extracts offline", async ({
  page,
  context,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/extract-pdf-pages");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  const origin = new URL(page.url()).origin;

  const queue = page.locator('ul[aria-label="PDF to extract from"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Thumbnail of page 1" }),
  ).toBeVisible();
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  await context.setOffline(true);
  try {
    await page.getByRole("textbox", { name: "Page range" }).fill("1-2");
    await page.getByRole("button", { name: "Extract pages" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download b-extracted.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
    );
    expect(output.getPageCount()).toBe(2);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expectNoLeaks(page, audit);
});

test("Delete PDF Pages sends no file data and deletes offline", async ({
  page,
  context,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/delete-pdf-pages");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  const origin = new URL(page.url()).origin;

  const queue = page.locator('ul[aria-label="PDF to delete from"] li');
  await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
  await expect(queue.nth(0)).toContainText("Ready");
  await expect(
    page.getByRole("img", { name: "Thumbnail of page 1" }),
  ).toBeVisible();
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  await context.setOffline(true);
  try {
    await page.getByRole("textbox", { name: "Page range" }).fill("2");
    await page.getByRole("button", { name: "Delete pages" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download b-deleted.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
    );
    expect(output.getPageCount()).toBe(2);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expectNoLeaks(page, audit);
});

test("Rotate PDF sends no file data and rotates offline", async ({
  page,
  context,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/rotate-pdf");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  const origin = new URL(page.url()).origin;
  expect(audit.requests.length).toBeGreaterThan(0);
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  const queue = page.locator('ul[aria-label="PDF to rotate"] li');
  await context.setOffline(true);
  try {
    await page.locator('input[type="file"]').setInputFiles(fixtures.bPdf);
    await expect(queue.nth(0)).toContainText("Ready");
    await page.getByRole("button", { name: "Rotate PDF" }).click();
    await expect(page.getByText("Your file is ready")).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download b-rotated.pdf" }).click(),
    ]);
    const output = await PDFDocument.load(
      fs.readFileSync(await download.path()),
    );
    expect(output.getPages().map((item) => item.getRotation().angle)).toEqual([
      90, 90, 90,
    ]);
  } finally {
    await context.setOffline(false);
  }

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expectNoLeaks(page, audit);
});

test("PDF to Excel sends no file data and only loads local assets", async ({
  page,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/pdf-to-excel");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  const origin = new URL(page.url()).origin;
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  const queue = page.locator('ul[aria-label="PDF to extract tables"] li');
  await page.locator('input[type="file"]').setInputFiles(tablePdf);
  await expect(queue).toContainText("Ready");
  expectSameOriginReads(audit.requests, origin);

  await page.getByRole("button", { name: "Convert to Excel" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  expectSameOriginReads(audit.requests, origin);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download table.xlsx" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("table.xlsx");

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expectNoLeaks(page, audit, { allowAssetReads: true });
});

test("PDF to CSV sends no file data and only loads local assets", async ({
  page,
}) => {
  const audit = await startAudit(page);
  await page.goto("/tools/pdf-to-csv");
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  const origin = new URL(page.url()).origin;
  expectSameOriginReads(audit.requests, origin);
  audit.requests.length = 0;

  const queue = page.locator('ul[aria-label="PDF to extract tables"] li');
  await page.locator('input[type="file"]').setInputFiles(tablePdf);
  await expect(queue).toContainText("Ready");
  expectSameOriginReads(audit.requests, origin);

  await page.getByRole("button", { name: "Convert to CSV" }).click();
  await expect(page.getByText("Your file is ready")).toBeVisible();
  expectSameOriginReads(audit.requests, origin);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download table.csv" }).click(),
  ]);
  expect(fs.readFileSync(await download.path(), "utf8")).toContain("Apple");

  await page.getByRole("button", { name: "Process another file" }).click();
  await expect(page.getByRole("button", { name: "Choose a file" })).toBeVisible();
  await expectNoLeaks(page, audit, { allowAssetReads: true });
});
