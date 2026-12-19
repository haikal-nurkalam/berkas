import { useId } from "react";
import type { ToolProgress } from "../../lib/tools/types";

type ToolProgressProps = {
  progress: ToolProgress;
};

export default function ToolProgress({ progress }: ToolProgressProps) {
  const labelId = useId();
  const { completed, total } = progress;
  const indeterminate = !Number.isFinite(total) || total <= 0;
  const safeCompleted = indeterminate
    ? 0
    : Math.min(Math.max(completed, 0), total);
  const percent = indeterminate
    ? 0
    : Math.round((safeCompleted / total) * 100);
  const label = progress.label ?? "Processing…";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p id={labelId} className="text-sm font-medium text-slate-900">
          {label}
        </p>
        {!indeterminate && (
          <p className="shrink-0 text-sm tabular-nums text-slate-600">
            {safeCompleted} of {total} · {percent}%
          </p>
        )}
      </div>

      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={indeterminate ? undefined : 0}
        aria-valuemax={indeterminate ? undefined : total}
        aria-valuenow={indeterminate ? undefined : safeCompleted}
        aria-valuetext={
          indeterminate
            ? undefined
            : `${safeCompleted} of ${total}, ${percent}%`
        }
        className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={`h-full rounded-full bg-blue-600 transition-[width] duration-200 ${
            indeterminate ? "w-1/3 animate-pulse" : ""
          }`}
          style={indeterminate ? undefined : { width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
