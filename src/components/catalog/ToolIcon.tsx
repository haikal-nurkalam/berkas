import type { ToolIcon as ToolIconName } from "../../data/pdfTools";

const paths: Record<ToolIconName, string[]> = {
  merge: ["M8 4v5a3 3 0 0 0 3 3h8", "M8 20v-5a3 3 0 0 1 3-3h8", "m16 9 3 3-3 3"],
  split: [
    "M4 12h6l4-6h6",
    "M10 12l4 6h6",
    "m17 3 3 3-3 3",
    "m17 15 3 3-3 3",
  ],
  compress: ["M4 9h5V4", "M20 9h-5V4", "M4 15h5v5", "M20 15h-5v5"],
  organize: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
  extract: [
    "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z",
    "M14 3v5h5",
    "M9 13h6",
    "m13 11 2 2-2 2",
  ],
  delete: [
    "M4 7h16",
    "M9 7V4h6v3",
    "M6 7l1 13h10l1-13",
    "M10 11v5",
    "M14 11v5",
  ],
  rotate: ["M20 12a8 8 0 1 1-2.34-5.66", "M20 4v5h-5"],
  image: [
    "M4 5h16v14H4z",
    "M4 15l4-4 4 4 3-3 5 5",
    "M16 9.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0",
  ],
  text: ["M5 7h14", "M5 12h14", "M5 17h9"],
  excel: [
    "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z",
    "M14 3v5h5",
    "M8 13h8",
    "M8 17h8",
    "M12 13v4",
  ],
  csv: [
    "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z",
    "M14 3v5h5",
    "M8 13h8",
    "M8 17h5",
  ],
  code: ["m9 8-4 4 4 4", "m15 8 4 4-4 4", "m13 6-2 12"],
  metadata: ["M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z", "m9 12 2 2 4-4"],
  watermark: ["M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"],
  numbers: ["M9 4 7 20", "M17 4l-2 16", "M4 9h17", "M3 15h17"],
  docx: [
    "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z",
    "M14 3v5h5",
    "m8.5 13 1.5 6 2-4 2 4 1.5-6",
  ],
};

type ToolIconProps = {
  name: ToolIconName;
  className?: string;
};

export default function ToolIcon({ name, className }: ToolIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className ?? "size-5"}
    >
      {paths[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
