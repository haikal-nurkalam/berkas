// Compress PDF investigation benchmark (PDF-13). See COMPRESS_PDF.md.
// Run from the repo root: node scripts/compress-benchmark.mjs
// Uses pdfjs-dist's optional @napi-rs/canvas dependency for page rendering.
import {
  PDFDocument,
  PDFName,
  PDFRef,
  StandardFonts,
  rgb,
} from "pdf-lib";
import { createCanvas } from "@napi-rs/canvas";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { performance } from "node:perf_hooks";

const A4 = [595.28, 841.89];

function kb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function change(original, result) {
  const pct = ((original - result) / original) * 100;
  return `${pct >= 0 ? "-" : "+"}${Math.abs(pct).toFixed(1)}%`;
}

async function makeTextPdf() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const line =
    "The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs. 0123456789.";
  for (let p = 0; p < 10; p += 1) {
    const page = doc.addPage(A4);
    page.drawText(`Chapter ${p + 1}`, { x: 56, y: 780, size: 18, font: bold });
    for (let i = 0; i < 34; i += 1) {
      page.drawText(line, { x: 56, y: 750 - i * 19, size: 11, font });
    }
    page.drawRectangle({
      x: 56,
      y: 60,
      width: 480,
      height: 2,
      color: rgb(0.2, 0.2, 0.2),
    });
  }
  return Uint8Array.from(await doc.save());
}

async function makeVectorPdf() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let p = 0; p < 5; p += 1) {
    const page = doc.addPage(A4);
    page.drawText(`Vector page ${p + 1}`, { x: 40, y: 800, size: 14, font });
    for (let i = 0; i < 180; i += 1) {
      const x = 30 + ((i * 73 + p * 31) % 500);
      const y = 60 + ((i * 47 + p * 17) % 700);
      const w = 20 + ((i * 13) % 60);
      const h = 10 + ((i * 7) % 40);
      const color = rgb(
        ((i * 37) % 255) / 255,
        ((i * 53) % 255) / 255,
        ((i * 97) % 255) / 255,
      );
      if (i % 3 === 0) {
        page.drawRectangle({ x, y, width: w, height: h, color, opacity: 0.7 });
      } else if (i % 3 === 1) {
        page.drawEllipse({ x, y, xScale: w / 2, yScale: h / 2, color });
      } else {
        page.drawLine({
          start: { x, y },
          end: { x: x + w, y: y + h },
          thickness: 2,
          color,
        });
      }
    }
  }
  return Uint8Array.from(await doc.save());
}

async function makeScanPdf() {
  const W = 1654;
  const H = 2339;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f7f5ef";
  ctx.fillRect(0, 0, W, H);
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 60000; i += 1) {
    const x = rand() * W;
    const y = rand() * H;
    const shade = 200 + Math.floor(rand() * 55);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(x, y, 2 + rand() * 4, 2 + rand() * 4);
  }
  ctx.fillStyle = "#1f2937";
  ctx.font = "28px sans-serif";
  for (let i = 0; i < 45; i += 1) {
    ctx.fillText(
      `Scanned document line ${i + 1} with some text content for OCR testing.`,
      110,
      180 + i * 46,
    );
  }
  const jpeg = await canvas.encode("jpeg", 92);
  const doc = await PDFDocument.create({ updateMetadata: false });
  for (let p = 0; p < 5; p += 1) {
    const img = await doc.embedJpg(jpeg);
    const page = doc.addPage(A4);
    page.drawImage(img, { x: 0, y: 0, width: A4[0], height: A4[1] });
  }
  return Uint8Array.from(await doc.save());
}

async function makeMetadataPdf(baseBytes) {
  const doc = await PDFDocument.load(baseBytes, { updateMetadata: false });
  doc.setTitle("Quarterly report");
  doc.setAuthor("Jane Doe");
  doc.setSubject("Internal notes");
  doc.setKeywords(["alpha", "beta", "gamma"]);
  doc.setCreator("WriterApp");
  doc.setProducer("ProducerApp");
  doc.setCreationDate(new Date("2020-01-02T03:04:05Z"));
  doc.setModificationDate(new Date("2021-02-03T04:05:06Z"));
  const xmp = `<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/">${"<rdf:Description>padding</rdf:Description>".repeat(400)}</x:xmpmeta>`;
  doc.catalog.set(
    PDFName.of("Metadata"),
    doc.context.register(doc.context.stream(xmp)),
  );
  return Uint8Array.from(await doc.save());
}

async function lossless(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return Uint8Array.from(await doc.save({ useObjectStreams: true }));
}

async function losslessNoMeta(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const info = doc.context.trailerInfo.Info;
  if (info instanceof PDFRef) doc.context.delete(info);
  delete doc.context.trailerInfo.Info;
  const xmp = doc.catalog.get(PDFName.of("Metadata"));
  if (xmp instanceof PDFRef) doc.context.delete(xmp);
  doc.catalog.delete(PDFName.of("Metadata"));
  return Uint8Array.from(await doc.save({ useObjectStreams: true }));
}

async function openPdf(bytes) {
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });
  return { task, pdf: await task.promise };
}

async function textStats(bytes) {
  const { task, pdf } = await openPdf(bytes);
  let chars = 0;
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    for (const item of content.items) {
      if ("str" in item) chars += item.str.trim().length;
    }
    page.cleanup();
  }
  const pages = pdf.numPages;
  await task.destroy();
  return { pages, chars };
}

async function rasterize(bytes, dpi, quality) {
  const { task, pdf } = await openPdf(bytes);
  const out = await PDFDocument.create({ updateMetadata: false });
  const scale = dpi / 72;
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(
      Math.max(1, Math.floor(viewport.width)),
      Math.max(1, Math.floor(viewport.height)),
    );
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const jpeg = await canvas.encode("jpeg", quality);
    const img = await out.embedJpg(jpeg);
    const width = viewport.width / scale;
    const height = viewport.height / scale;
    const outPage = out.addPage([width, height]);
    outPage.drawImage(img, { x: 0, y: 0, width, height });
    page.cleanup();
  }
  await task.destroy();
  return Uint8Array.from(await out.save());
}

async function verify(label, bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const stats = await textStats(bytes);
  return {
    label,
    size: bytes.length,
    pages: doc.getPageCount(),
    textChars: stats.chars,
  };
}

async function makeMixedPdf() {
  const doc = await PDFDocument.create({ updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const photoCanvas = createCanvas(1600, 1200);
  const ctx = photoCanvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 1600, 1200);
  gradient.addColorStop(0, "#0ea5e9");
  gradient.addColorStop(0.5, "#f97316");
  gradient.addColorStop(1, "#1e293b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1600, 1200);
  let seed = 99;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 40000; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${rand() * 0.25})`;
    ctx.fillRect(rand() * 1600, rand() * 1200, 2 + rand() * 5, 2 + rand() * 5);
  }
  const jpeg = await photoCanvas.encode("jpeg", 90);
  for (let p = 0; p < 3; p += 1) {
    const page = doc.addPage(A4);
    const img = await doc.embedJpg(jpeg);
    page.drawImage(img, { x: 56, y: 380, width: 483, height: 362 });
    page.drawText(`Photo report page ${p + 1}`, {
      x: 56,
      y: 780,
      size: 18,
      font,
    });
    for (let i = 0; i < 16; i += 1) {
      page.drawText(
        "Caption text and notes stay selectable in the original document.",
        { x: 56, y: 340 - i * 17, size: 11, font },
      );
    }
  }
  return Uint8Array.from(await doc.save());
}

const fixtures = [
  ["text-10p", await makeTextPdf()],
  ["vector-5p", await makeVectorPdf()],
  ["scan-5p", await makeScanPdf()],
  ["mixed-3p", await makeMixedPdf()],
  ["metadata", await makeMetadataPdf(await makeTextPdf())],
];

for (const [name, bytes] of fixtures) {
  console.log(`\n=== ${name}: ${kb(bytes.length)} ===`);
  const rows = [];

  let t0 = performance.now();
  const ll = await lossless(bytes);
  rows.push({ ...(await verify("lossless", ll)), ms: performance.now() - t0 });

  t0 = performance.now();
  const llm = await losslessNoMeta(bytes);
  rows.push({
    ...(await verify("lossless+no-meta", llm)),
    ms: performance.now() - t0,
  });

  for (const [dpi, q] of [
    [150, 80],
    [96, 80],
    [150, 60],
    [96, 70],
    [200, 90],
    [200, 80],
    [150, 92],
    [150, 90],
    [150, 85],
  ]) {
    t0 = performance.now();
    const out = await rasterize(bytes, dpi, q);
    rows.push({
      ...(await verify(`raster ${dpi}dpi q${q}`, out)),
      ms: performance.now() - t0,
    });
  }

  for (const row of rows) {
    console.log(
      `${row.label.padEnd(20)} ${kb(row.size).padStart(10)}  ${change(bytes.length, row.size).padStart(7)}  pages=${row.pages}  textChars=${row.textChars}  ${row.ms.toFixed(0)}ms`,
    );
  }
}
