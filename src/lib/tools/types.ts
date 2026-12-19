export type ToolProgress = {
  completed: number;
  total: number;
  label?: string;
};

export type ToolResult = {
  blob: Blob;
  fileName: string;
  pageCount?: number;
  size: number;
};
