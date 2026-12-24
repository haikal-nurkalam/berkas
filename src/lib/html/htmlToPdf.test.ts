import { describe, expect, it } from "vitest";
import { getHtmlMarginPixels, getHtmlPagePixels, htmlFileName } from "./htmlToPdf";

describe("HTML to PDF helpers", () => {
  it("creates a PDF filename", () => {
    expect(htmlFileName("statement.HTML")).toBe("statement.pdf");
    expect(htmlFileName(".htm")).toBe("document.pdf");
  });

  it("returns page dimensions and margins", () => {
    expect(getHtmlPagePixels("a4", "portrait")).toEqual({ width: 794, height: 1123 });
    expect(getHtmlPagePixels("letter", "landscape")).toEqual({ width: 1056, height: 816 });
    expect([getHtmlMarginPixels("none"), getHtmlMarginPixels("small"), getHtmlMarginPixels("normal")]).toEqual([0, 24, 48]);
  });
});
