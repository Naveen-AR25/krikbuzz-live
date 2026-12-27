import { CheckCircle2, Flame, Trophy, X } from 'lucide-react';

export function ToastBar({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed right-3 top-3 z-50 flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2 sm:right-5 sm:top-5"
    >
      {toasts.map((toast) => {
        const tone =
          toast.kind === 'wicket'
            ? 'border-red-500/60 bg-red-950/95 text-red-100'
            : toast.kind === 'six'
              ? 'border-emerald-400/60 bg-emerald-950/95 text-emerald-100'
              : toast.kind === 'four'
                ? 'border-blue-400/60 bg-slate-900/95 text-blue-100'
                : toast.kind === 'points'
                  ? 'border-amber-400/60 bg-[#1A2410]/95 text-amber-100'
                  : 'border-emerald-800/90 bg-[#0F1B15]/95 text-slate-100';

        const Icon =
          toast.kind === 'points'
            ? Trophy
            : toast.kind === 'wicket' || toast.kind === 'six' || toast.kind === 'four'
              ? Flame
              : CheckCircle2;

        return (
          <div
            key={toast.id}
            role="status"
            className={`animate-kb-slide pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-xl backdrop-blur-md ${tone}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0 opacity-90" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              {toast.title && (
                <p className="font-display text-xs font-bold tracking-wide">{toast.title}</p>
              )}
              <p className="text-xs leading-snug opacity-90">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 opacity-70 transition hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
