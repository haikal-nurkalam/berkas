export type ToolCategory =
  | "workflows"
  | "organize-pdf"
  | "convert-pdf"
  | "optimize-pdf"
  | "edit-pdf"
  | "pdf-security";

export type ToolStatus = "available" | "beta" | "coming-soon";

export type ToolIcon =
  | "merge"
  | "split"
  | "compress"
  | "organize"
  | "extract"
  | "delete"
  | "rotate"
  | "image"
  | "text"
  | "excel"
  | "csv"
  | "code"
  | "metadata"
  | "watermark"
  | "numbers"
  | "docx";

export type ToolDefinition = {
  slug: string;
  name: string;
  description: string;
  category: ToolCategory;
  icon: ToolIcon;
  status: ToolStatus;
  accepts: string[];
  route: string;
  featured: boolean;
};

export type CategoryFilter = {
  id: "all" | ToolCategory;
  label: string;
};

export const CATEGORY_FILTERS: CategoryFilter[] = [
  { id: "all", label: "All" },
  { id: "workflows", label: "Workflows" },
  { id: "organize-pdf", label: "Organize PDF" },
  { id: "convert-pdf", label: "Convert PDF" },
  { id: "optimize-pdf", label: "Optimize PDF" },
  { id: "edit-pdf", label: "Edit PDF" },
  { id: "pdf-security", label: "PDF Security" },
];

const PDF = [".pdf", "application/pdf"];
const IMAGES = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  "image/jpeg",
  "image/png",
  "image/webp",
];

// Status flips to "available" (or "beta") only when the tool actually ships.
export const PDF_TOOLS: ToolDefinition[] = [
  {
    slug: "merge-pdf",
    name: "Merge PDF",
    description:
      "Combine two or more PDF files into one document in the order you choose.",
    category: "workflows",
    icon: "merge",
    status: "available",
    accepts: PDF,
    route: "/tools/merge-pdf",
    featured: true,
  },
  {
    slug: "split-pdf",
    name: "Split PDF",
    description:
      "Split a PDF into separate files by page range or one file per page.",
    category: "workflows",
    icon: "split",
    status: "available",
    accepts: PDF,
    route: "/tools/split-pdf",
    featured: true,
  },
  {
    slug: "compress-pdf",
    name: "Compress PDF",
    description:
      "Reduce PDF file size and see the before and after size before you download.",
    category: "optimize-pdf",
    icon: "compress",
    status: "available",
    accepts: PDF,
    route: "/tools/compress-pdf",
    featured: true,
  },
  {
    slug: "organize-pdf",
    name: "Organize PDF",
    description:
      "Reorder, rotate, duplicate, and delete pages to build the PDF you want.",
    category: "organize-pdf",
    icon: "organize",
    status: "available",
    accepts: PDF,
    route: "/tools/organize-pdf",
    featured: false,
  },
  {
    slug: "extract-pdf-pages",
    name: "Extract PDF Pages",
    description: "Pick the pages you need and save them as a new PDF.",
    category: "organize-pdf",
    icon: "extract",
    status: "available",
    accepts: PDF,
    route: "/tools/extract-pdf-pages",
    featured: false,
  },
  {
    slug: "delete-pdf-pages",
    name: "Delete PDF Pages",
    description:
      "Remove unwanted pages from a PDF and keep the rest in order.",
    category: "organize-pdf",
    icon: "delete",
    status: "available",
    accepts: PDF,
    route: "/tools/delete-pdf-pages",
    featured: false,
  },
  {
    slug: "rotate-pdf",
    name: "Rotate PDF",
    description:
      "Rotate all pages or selected pages by 90, 180, or 270 degrees.",
    category: "organize-pdf",
    icon: "rotate",
    status: "available",
    accepts: PDF,
    route: "/tools/rotate-pdf",
    featured: false,
  },
  {
    slug: "images-to-pdf",
    name: "Images to PDF",
    description:
      "Turn JPG, PNG, and WebP images into one PDF with page size and margin options.",
    category: "convert-pdf",
    icon: "image",
    status: "available",
    accepts: IMAGES,
    route: "/tools/images-to-pdf",
    featured: false,
  },
  {
    slug: "pdf-to-images",
    name: "PDF to Images",
    description:
      "Convert PDF pages into JPG, PNG, or WebP images at the scale you choose.",
    category: "convert-pdf",
    icon: "image",
    status: "available",
    accepts: PDF,
    route: "/tools/pdf-to-images",
    featured: true,
  },
  {
    slug: "pdf-to-jpg",
    name: "PDF to JPG",
    description: "Convert each PDF page into a JPG image.",
    category: "convert-pdf",
    icon: "image",
    status: "coming-soon",
    accepts: PDF,
    route: "/tools/pdf-to-jpg",
    featured: false,
  },
  {
    slug: "pdf-to-png",
    name: "PDF to PNG",
    description: "Convert each PDF page into a PNG image.",
    category: "convert-pdf",
    icon: "image",
    status: "coming-soon",
    accepts: PDF,
    route: "/tools/pdf-to-png",
    featured: false,
  },
  {
    slug: "pdf-to-webp",
    name: "PDF to WebP",
    description:
      "Convert each PDF page into a WebP image where your browser supports it.",
    category: "convert-pdf",
    icon: "image",
    status: "coming-soon",
    accepts: PDF,
    route: "/tools/pdf-to-webp",
    featured: false,
  },
  {
    slug: "pdf-to-text",
    name: "PDF to Text",
    description:
      "Extract selectable text from a PDF into a plain text file. Scanned pages need OCR.",
    category: "convert-pdf",
    icon: "text",
    status: "available",
    accepts: PDF,
    route: "/tools/pdf-to-text",
    featured: false,
  },
  {
    slug: "pdf-to-excel",
    name: "PDF to Excel",
    description:
      "Extract a simple table from each PDF page into an Excel workbook. Scanned pages use local OCR.",
    category: "convert-pdf",
    icon: "excel",
    status: "beta",
    accepts: PDF,
    route: "/tools/pdf-to-excel",
    featured: false,
  },
  {
    slug: "pdf-to-csv",
    name: "PDF to CSV",
    description:
      "Extract a simple table from each PDF page into CSV files. Multiple pages are zipped.",
    category: "convert-pdf",
    icon: "csv",
    status: "beta",
    accepts: PDF,
    route: "/tools/pdf-to-csv",
    featured: false,
  },
  {
    slug: "html-to-pdf",
    name: "HTML to PDF",
    description:
      "Turn local HTML files or pasted HTML into a PDF in your browser, with documented layout limits.",
    category: "convert-pdf",
    icon: "code",
    status: "coming-soon",
    accepts: [".html", ".htm", "text/html"],
    route: "/tools/html-to-pdf",
    featured: false,
  },
  {
    slug: "docx-to-pdf",
    name: "DOCX to PDF",
    description:
      "Convert Word .docx files to PDF in your browser (Beta). Pages become images and layout may differ from Word.",
    category: "convert-pdf",
    icon: "docx",
    status: "beta",
    accepts: [
      ".docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    route: "/tools/docx-to-pdf",
    featured: false,
  },
  {
    slug: "remove-pdf-metadata",
    name: "Remove PDF Metadata",
    description:
      "Clear hidden document details like title, author, and keywords from a PDF.",
    category: "pdf-security",
    icon: "metadata",
    status: "available",
    accepts: PDF,
    route: "/tools/remove-pdf-metadata",
    featured: false,
  },
  {
    slug: "watermark-pdf",
    name: "Watermark PDF",
    description:
      "Stamp text watermarks on all or selected pages with control over opacity, size, and position.",
    category: "edit-pdf",
    icon: "watermark",
    status: "available",
    accepts: PDF,
    route: "/tools/watermark-pdf",
    featured: false,
  },
  {
    slug: "add-page-numbers",
    name: "Add Page Numbers",
    description:
      "Add simple page numbers to all or selected pages from any starting number.",
    category: "edit-pdf",
    icon: "numbers",
    status: "available",
    accepts: PDF,
    route: "/tools/add-page-numbers",
    featured: false,
  },
];
