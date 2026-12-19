export function isFileAccepted(file: File, accepts: string[]): boolean {
  if (accepts.length === 0) return true;

  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  return accepts.some((entry) => {
    const value = entry.trim().toLowerCase();
    if (!value) return false;
    if (value.startsWith(".")) return name.endsWith(value);
    if (value.endsWith("/*")) return type.startsWith(value.slice(0, -1));
    return type === value;
  });
}

export function splitAccepts(accepts: string[]): {
  extensions: string[];
  mimeTypes: string[];
} {
  const extensions: string[] = [];
  const mimeTypes: string[] = [];

  for (const entry of accepts) {
    const value = entry.trim();
    if (!value) continue;
    if (value.startsWith(".")) extensions.push(value);
    else mimeTypes.push(value);
  }

  return { extensions, mimeTypes };
}
