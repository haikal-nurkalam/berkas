import { formatFileSize } from "../../lib/files/format";
import type {
  FileValidationStatus,
  QueueFile,
} from "../../lib/files/queue";

type FileQueueProps = {
  items: QueueFile[];
  label?: string;
  onRemove?: (id: string) => void;
  onMove?: (id: string, direction: "up" | "down") => void;
};

const statusStyle: Record<
  FileValidationStatus,
  { label: string; className: string }
> = {
  pending: { label: "Queued", className: "bg-slate-100 text-slate-700" },
  validating: { label: "Checking…", className: "bg-blue-50 text-blue-800" },
  valid: { label: "Ready", className: "bg-emerald-50 text-emerald-800" },
  invalid: { label: "Needs attention", className: "bg-red-50 text-red-800" },
};

function StatusIcon({ status }: { status: FileValidationStatus }) {
  if (status === "valid") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="size-3.5"
      >
        <path d="m5 12 4 4 10-10" />
      </svg>
    );
  }

  if (status === "invalid") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="size-3.5"
      >
        <path d="M12 8v5" />
        <path d="M12 16.5h.01" />
        <circle cx="12" cy="12" r="9" />
      </svg>
    );
  }

  if (status === "validating") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
        className="size-3.5 animate-spin"
      >
        <path d="M12 3a9 9 0 1 0 9 9" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-3.5"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function ActionIcon({ name }: { name: "up" | "down" | "remove" }) {
  if (name === "remove") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="size-4"
      >
        <path d="M6 6l12 12" />
        <path d="M18 6 6 18" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-4"
    >
      <path d={name === "up" ? "m6 14 6-6 6 6" : "m6 10 6 6 6-6"} />
    </svg>
  );
}

export default function FileQueue({
  items,
  label = "Selected files",
  onRemove,
  onMove,
}: FileQueueProps) {
  if (items.length === 0) return null;

  return (
    <ul aria-label={label} className="space-y-2">
      {items.map((item, index) => {
        const style = statusStyle[item.status];

        return (
          <li
            key={item.id}
            className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <span
                aria-hidden="true"
                className="mt-0.5 shrink-0 rounded-md bg-slate-100 p-2 text-slate-600"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="size-5"
                >
                  <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                  <path d="M14 3v5h5" />
                </svg>
              </span>

              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-sm font-medium text-slate-900"
                  title={item.file.name}
                >
                  {item.file.name}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span>{formatFileSize(item.file.size)}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${style.className}`}
                  >
                    <StatusIcon status={item.status} />
                    {style.label}
                  </span>
                </div>
                {item.status === "invalid" && item.message && (
                  <p className="mt-1.5 text-sm text-red-700">{item.message}</p>
                )}
              </div>
            </div>

            {(onMove || onRemove) && (
              <div className="flex shrink-0 items-center gap-1 self-end sm:self-center">
                {onMove && (
                  <>
                    <button
                      type="button"
                      onClick={() => onMove(item.id, "up")}
                      disabled={index === 0}
                      aria-label={`Move ${item.file.name} up`}
                      className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ActionIcon name="up" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMove(item.id, "down")}
                      disabled={index === items.length - 1}
                      aria-label={`Move ${item.file.name} down`}
                      className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ActionIcon name="down" />
                    </button>
                  </>
                )}
                {onRemove && (
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${item.file.name}`}
                    className="rounded-md p-2 text-slate-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <ActionIcon name="remove" />
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
