export const RANGE_ERROR_MESSAGES = {
  empty: "Choose at least one page.",
  syntax: "Use page numbers like 1-3, 5, 8-10.",
  outOfBounds: "The selected page range is outside this document.",
} as const;

export type PageRangeErrorCode = keyof typeof RANGE_ERROR_MESSAGES;

export class PageRangeError extends Error {
  readonly code: PageRangeErrorCode;

  constructor(code: PageRangeErrorCode) {
    super(RANGE_ERROR_MESSAGES[code]);
    this.name = "PageRangeError";
    this.code = code;
  }
}

export type PageGroup = {
  pages: number[];
  label: string;
};

export function parsePageRanges(input: string, pageCount: number): PageGroup[] {
  const trimmed = input.trim();
  if (!trimmed) throw new PageRangeError("empty");

  const groups: PageGroup[] = [];

  for (const rawSegment of trimmed.split(",")) {
    const segment = rawSegment.trim();
    if (!segment) continue;

    let start: number;
    let end: number;
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(segment);

    if (rangeMatch) {
      start = Number(rangeMatch[1]);
      end = Number(rangeMatch[2]);
      if (start > end) throw new PageRangeError("syntax");
    } else if (/^\d+$/.test(segment)) {
      start = Number(segment);
      end = start;
    } else {
      throw new PageRangeError("syntax");
    }

    if (start < 1 || end > pageCount) {
      throw new PageRangeError("outOfBounds");
    }

    const pages: number[] = [];
    for (let page = start; page <= end; page += 1) pages.push(page);
    groups.push({
      pages,
      label: start === end ? `page-${start}` : `pages-${start}-${end}`,
    });
  }

  if (groups.length === 0) throw new PageRangeError("empty");
  return groups;
}

export function everyPageGroups(pageCount: number): PageGroup[] {
  return Array.from({ length: pageCount }, (_, index) => ({
    pages: [index + 1],
    label: `page-${index + 1}`,
  }));
}
