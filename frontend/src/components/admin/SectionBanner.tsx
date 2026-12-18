"use client";

export interface SectionMessage {
  error: string | null;
  success: string | null;
}

interface SectionBannerProps {
  error: string | null;
  success: string | null;
  loadingLabel?: string | null;
  onRetry?: () => void;
}

export function SectionBanner({
  error,
  success,
  loadingLabel,
  onRetry,
}: SectionBannerProps) {
  if (!error && !success && !loadingLabel) return null;

  return (
    <div className="space-y-2">
      {loadingLabel && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-600"
        >
          <span
            aria-hidden="true"
            className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700"
          />
          {loadingLabel}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
        >
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={Boolean(loadingLabel)}
              className="rounded border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              Retry
            </button>
          )}
        </div>
      )}
      {success && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
        >
          {success}
        </div>
      )}
    </div>
  );
}
