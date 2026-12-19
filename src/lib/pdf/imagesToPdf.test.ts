import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  IMAGE_DECODE_FAILED_MESSAGE,
  NO_IMAGES_MESSAGE,
  computePageLayout,
  imagesToPdf,
  type ImagesToPdfOptions,
} from "./imagesToPdf";

const PT_PER_MM = 72 / 25.4;
const DEFAULT_OPTIONS: ImagesToPdfOptions = {
  pageSize: "original",
  orientation: "auto",
  marginMm: 0,
};

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

// Minimal RGBA PNG with a stored (uncompressed) zlib stream, no Node APIs.
function makePng(width: number, height: number): Uint8Array<ArrayBuffer> {
  const rowLength = width * 4 + 1;
  const raw = new Uint8Array(rowLength * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * rowLength;
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const pixel = row + 1 + x * 4;
      raw[pixel] = 120;
      raw[pixel + 1] = 160;
      raw[pixel + 2] = 220;
      raw[pixel + 3] = 255;
    }
  }

  const stream: number[] = [0x78, 0x01];
  const maxBlock = 65535;
  for (let offset = 0; offset < raw.length; offset += maxBlock) {
    const length = Math.min(maxBlock, raw.length - offset);
    const isFinal = offset + length >= raw.length ? 1 : 0;
    stream.push(
      isFinal,
      length & 0xff,
      (length >> 8) & 0xff,
      ~length & 0xff,
      (~length >> 8) & 0xff,
    );
    for (let i = 0; i < length; i += 1) stream.push(raw[offset + i]);
  }
  const checksum = adler32(raw);
  stream.push(
    (checksum >>> 24) & 0xff,
    (checksum >>> 16) & 0xff,
    (checksum >>> 8) & 0xff,
    checksum & 0xff,
  );

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width);
  ihdrView.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", Uint8Array.from(stream)),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of parts) {
    png.set(part, position);
    position += part.length;
  }
  return png;
}

function makePngFile(name: string, width: number, height: number): File {
  return new File([makePng(width, height)], name, { type: "image/png" });
}

describe("computePageLayout", () => {
  it("uses image size plus margins for Original", () => {
    const layout = computePageLayout(200, 100, {
      ...DEFAULT_OPTIONS,
      marginMm: 10,
    });
    const margin = 10 * PT_PER_MM;

    expect(layout.pageWidth).toBeCloseTo(200 + margin * 2);
    expect(layout.pageHeight).toBeCloseTo(100 + margin * 2);
    expect(layout.x).toBeCloseTo(margin);
    expect(layout.y).toBeCloseTo(margin);
    expect(layout.width).toBe(200);
    expect(layout.height).toBe(100);
  });

  it("ignores orientation for Original", () => {
    const portrait = computePageLayout(200, 100, {
      pageSize: "original",
      orientation: "portrait",
      marginMm: 0,
    });
    expect(portrait.pageWidth).toBe(200);
    expect(portrait.pageHeight).toBe(100);
  });

  it("fits a portrait image onto A4 with Auto orientation", () => {
    const layout = computePageLayout(100, 200, {
      pageSize: "a4",
      orientation: "auto",
      marginMm: 0,
    });

    expect(layout.pageWidth).toBeCloseTo(595.28);
    expect(layout.pageHeight).toBeCloseTo(841.89);
    expect(layout.height).toBeCloseTo(841.89);
    expect(layout.width).toBeCloseTo(420.945);
    expect(layout.x).toBeCloseTo((595.28 - 420.945) / 2);
    expect(layout.y).toBeCloseTo(0);
  });

  it("fits a landscape image onto A4 landscape with Auto orientation", () => {
    const layout = computePageLayout(200, 100, {
      pageSize: "a4",
      orientation: "auto",
      marginMm: 0,
    });

    expect(layout.pageWidth).toBeCloseTo(841.89);
    expect(layout.pageHeight).toBeCloseTo(595.28);
    expect(layout.width).toBeCloseTo(841.89);
    expect(layout.height).toBeCloseTo(420.945);
    expect(layout.x).toBeCloseTo(0);
    expect(layout.y).toBeCloseTo((595.28 - 420.945) / 2);
  });

  it("honors a forced orientation on Letter", () => {
    const layout = computePageLayout(200, 100, {
      pageSize: "letter",
      orientation: "portrait",
      marginMm: 0,
    });

    expect(layout.pageWidth).toBe(612);
    expect(layout.pageHeight).toBe(792);
    expect(layout.width).toBe(612);
    expect(layout.height).toBe(306);
    expect(layout.x).toBe(0);
    expect(layout.y).toBe(243);
  });

  it("clamps margin to 0..50 mm", () => {
    const clamped = computePageLayout(100, 100, {
      pageSize: "letter",
      orientation: "portrait",
      marginMm: 999,
    });
    const margin = 50 * PT_PER_MM;

    expect(clamped.width).toBeCloseTo(612 - margin * 2);
    expect(clamped.height).toBeCloseTo(612 - margin * 2);
    expect(clamped.x).toBeCloseTo(margin);
    expect(clamped.y).toBeCloseTo((792 - (612 - margin * 2)) / 2);

    const negative = computePageLayout(100, 100, {
      ...DEFAULT_OPTIONS,
      marginMm: -10,
    });
    expect(negative.pageWidth).toBe(100);
    expect(negative.pageHeight).toBe(100);
  });
});

describe("imagesToPdf", () => {
  it("creates a valid PDF from PNG images with page count and name", async () => {
    const file = makePngFile("photo.png", 200, 100);

    const result = await imagesToPdf([file], DEFAULT_OPTIONS);

    expect(result.fileName).toBe("photo.pdf");
    expect(result.pageCount).toBe(1);
    expect(result.size).toBe(result.blob.size);
    expect(result.blob.type).toBe("application/pdf");

    const output = await PDFDocument.load(await result.blob.arrayBuffer());
    expect(output.getPageCount()).toBe(1);
    const { width, height } = output.getPages()[0].getSize();
    expect(width).toBeCloseTo(200);
    expect(height).toBeCloseTo(100);
  });

  it("uses one page per image and Auto orientation per image", async () => {
    const wide = makePngFile("wide.png", 200, 100);
    const tall = makePngFile("tall.png", 100, 200);

    const result = await imagesToPdf([wide, tall], {
      pageSize: "a4",
      orientation: "auto",
      marginMm: 10,
    });

    expect(result.fileName).toBe("wide.pdf");
    expect(result.pageCount).toBe(2);
    const output = await PDFDocument.load(await result.blob.arrayBuffer());
    const sizes = output.getPages().map((page) => {
      const { width, height } = page.getSize();
      return [width, height];
    });
    expect(sizes[0][0]).toBeCloseTo(841.89);
    expect(sizes[0][1]).toBeCloseTo(595.28);
    expect(sizes[1][0]).toBeCloseTo(595.28);
    expect(sizes[1][1]).toBeCloseTo(841.89);
  });

  it("reports progress per image and the save step", async () => {
    const files = [
      makePngFile("a.png", 20, 20),
      makePngFile("b.png", 20, 20),
    ];
    const updates: { completed: number; total: number; label?: string }[] = [];

    await imagesToPdf(files, DEFAULT_OPTIONS, (progress) =>
      updates.push(progress),
    );

    expect(updates.map((update) => update.completed)).toEqual([0, 1, 2, 3]);
    expect(updates.every((update) => update.total === 3)).toBe(true);
    expect(updates[0].label).toBe("Adding a.png…");
    expect(updates.at(-1)).toEqual({ completed: 3, total: 3, label: "Done" });
  });

  it("rejects an empty image list", async () => {
    await expect(imagesToPdf([], DEFAULT_OPTIONS)).rejects.toThrow(
      NO_IMAGES_MESSAGE,
    );
  });

  it("reports an undecodable image in a non-browser environment", async () => {
    const fake = new File(["not an image"], "fake.webp", {
      type: "image/webp",
    });

    await expect(imagesToPdf([fake], DEFAULT_OPTIONS)).rejects.toThrow(
      IMAGE_DECODE_FAILED_MESSAGE,
    );
  });
});
