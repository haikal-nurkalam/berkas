import { describe, expect, it } from "vitest";
import { mapOcrWordsToItems } from "./ocr";

describe("mapOcrWordsToItems", () => {
  it("maps top-left pixel boxes into bottom-left PDF points", () => {
    const items = mapOcrWordsToItems(
      [
        {
          text: "Model",
          bbox: { x0: 100, y0: 200, x1: 220, y1: 240 },
        },
        {
          text: "   ",
          bbox: { x0: 0, y0: 0, x1: 50, y1: 20 },
        },
      ],
      2000,
      2,
    );

    expect(items).toEqual([
      { str: "Model", x: 50, y: 880, width: 60, height: 20 },
    ]);
  });
});
