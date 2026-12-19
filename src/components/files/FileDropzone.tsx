import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { isFileAccepted, splitAccepts } from "../../lib/files/accepts";

type FileDropzoneProps = {
  accepts: string[];
  multiple?: boolean;
  disabled?: boolean;
  onFilesSelected: (files: File[]) => void;
  onFilesRejected?: (files: File[]) => void;
};

type Skipped = {
  unsupported: number;
  extra: number;
};

const noSkipped: Skipped = { unsupported: 0, extra: 0 };

export default function FileDropzone({
  accepts,
  multiple = false,
  disabled = false,
  onFilesSelected,
  onFilesRejected,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [skipped, setSkipped] = useState<Skipped>(noSkipped);
  const hintId = useId();
  const formatsId = useId();

  const { extensions, mimeTypes } = splitAccepts(accepts);

  const openPicker = () => {
    if (!disabled) inputRef.current?.click();
  };

  const handleFiles = (files: File[]) => {
    if (files.length === 0) return;

    const candidates = multiple ? files : files.slice(0, 1);
    const extra = multiple ? [] : files.slice(1);
    const accepted: File[] = [];
    const unsupported: File[] = [];

    for (const file of candidates) {
      if (isFileAccepted(file, accepts)) accepted.push(file);
      else unsupported.push(file);
    }

    setSkipped({ unsupported: unsupported.length, extra: extra.length });
    if (accepted.length > 0) onFilesSelected(accepted);

    const rejected = [...unsupported, ...extra];
    if (rejected.length > 0) onFilesRejected?.(rejected);
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    // Reset so picking the same file again still fires a change event.
    event.target.value = "";
    handleFiles(files);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    setIsDragging(false);
    handleFiles(Array.from(event.dataTransfer.files));
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div
        onClick={openPicker}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
          disabled
            ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-60"
            : isDragging
              ? "cursor-pointer border-blue-600 bg-blue-50"
              : "cursor-pointer border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accepts.join(",")}
          multiple={multiple}
          disabled={disabled}
          onChange={handleInputChange}
          className="hidden"
          tabIndex={-1}
        />

        <span
          aria-hidden="true"
          className={`rounded-full p-3 ${
            isDragging
              ? "bg-blue-100 text-blue-700"
              : "bg-slate-100 text-slate-600"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-6"
          >
            <path d="M12 16V4" />
            <path d="m7 9 5-5 5 5" />
            <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
          </svg>
        </span>

        <p className="mt-4 text-base font-semibold text-slate-900">
          {isDragging ? "Drop files to select them" : "Drag and drop files here"}
        </p>
        <p className="mt-1 text-sm text-slate-600">or</p>

        <button
          type="button"
          disabled={disabled}
          aria-describedby={`${hintId} ${formatsId}`}
          onClick={(event) => {
            event.stopPropagation();
            openPicker();
          }}
          className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {multiple ? "Choose files" : "Choose a file"}
        </button>

        <p id={hintId} className="mt-4 text-xs text-slate-500">
          Files are read on your device and never uploaded.
        </p>
      </div>

      <div id={formatsId} className="mt-3 space-y-1 text-xs text-slate-500">
        {extensions.length > 0 && (
          <p>
            <span className="font-medium text-slate-700">
              Accepted extensions:
            </span>{" "}
            {extensions.join(", ")}
          </p>
        )}
        {mimeTypes.length > 0 && (
          <p>
            <span className="font-medium text-slate-700">MIME types:</span>{" "}
            {mimeTypes.join(", ")}
          </p>
        )}
      </div>

      {(skipped.unsupported > 0 || skipped.extra > 0) && (
        <div
          role="alert"
          className="mt-3 space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
        >
          {skipped.unsupported > 0 && (
            <p>
              {skipped.unsupported}{" "}
              {skipped.unsupported === 1 ? "file was" : "files were"} skipped
              because {skipped.unsupported === 1 ? "it is" : "they are"} not an
              accepted format for this tool.
            </p>
          )}
          {skipped.extra > 0 && (
            <p>
              Only one file can be selected at a time. Extra files were skipped.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
