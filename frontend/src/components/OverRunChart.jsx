import { useMemo, useState } from 'react';

/**
 * Interactive over-by-over runs bar chart built strictly from real stored ball records.
 * Color-coded to match prediction buckets: 0-5 (slate), 6-10 (blue), 11+ (emerald).
 */
export function OverRunChart({ balls, currentInnings, currentOver }) {
  const [hoveredOver, setHoveredOver] = useState(null);

  const overRows = useMemo(() => {
    const byOver = new Map();
    for (const ball of balls) {
      if (ball.innings !== currentInnings) continue;
      const existing = byOver.get(ball.over) || { over: ball.over, runs: 0, wickets: 0, balls: 0 };
      existing.runs += ball.runs || 0;
      if (ball.isWicket) existing.wickets += 1;
      if (ball.isLegal) existing.balls += 1;
      byOver.set(ball.over, existing);
    }
    return Array.from(byOver.values()).sort((a, b) => a.over - b.over).slice(-12);
  }, [balls, currentInnings]);

  if (overRows.length === 0) return null;

  const maxRuns = Math.max(12, ...overRows.map((row) => row.runs));
  const activeDetail =
    hoveredOver !== null
      ? overRows.find((r) => r.over === hoveredOver)
      : overRows[overRows.length - 1];

  return (
    <div className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-bold text-white">Runs by Over</h3>
          <p className="text-[11px] text-slate-400">
            Innings {currentInnings} · Tap or hover a bar to inspect
          </p>
        </div>
        {activeDetail && (
          <div className="font-mono-num text-xs text-emerald-200">
            Ov {activeDetail.over}: <strong className="text-white">{activeDetail.runs}</strong> runs
            {activeDetail.wickets > 0 ? (
              <span className="ml-1.5 text-red-400">· {activeDetail.wickets}W</span>
            ) : null}
          </div>
        )}
      </div>

      <div className="mt-4 flex h-28 items-end gap-1.5 sm:gap-2" role="img" aria-label="Over by over runs chart">
        {overRows.map((row) => {
          const heightPct = Math.max(10, Math.round((row.runs / maxRuns) * 100));
          const isCurrent = row.over === currentOver;
          const isSelected = activeDetail?.over === row.over;
          const barColor =
            row.runs >= 11
              ? 'bg-emerald-500'
              : row.runs >= 6
                ? 'bg-blue-500'
                : 'bg-slate-600';

          return (
            <button
              key={row.over}
              type="button"
              onMouseEnter={() => setHoveredOver(row.over)}
              onFocus={() => setHoveredOver(row.over)}
              onClick={() => setHoveredOver(row.over)}
              aria-label={`Over ${row.over}: ${row.runs} runs, ${row.wickets} wickets`}
              className="group flex h-full flex-1 flex-col items-center justify-end gap-1 focus-visible:outline-none"
            >
              <span className="font-mono-num text-[10px] text-slate-400 group-hover:text-white">
                {row.runs}
              </span>
              <div className="relative flex w-full max-w-[34px] flex-1 items-end">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-md transition-all duration-200 ${barColor} ${
                    isSelected ? 'opacity-100 ring-2 ring-white/40' : 'opacity-75 group-hover:opacity-100'
                  } ${isCurrent ? 'border-t-2 border-emerald-200' : ''}`}
                />
                {row.wickets > 0 && (
                  <span
                    className="absolute -top-2 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-red-500 ring-2 ring-[#0F1B15]"
                    aria-hidden="true"
                  />
                )}
              </div>
              <span
                className={`font-mono-num text-[10px] ${
                  isCurrent ? 'font-bold text-emerald-300' : 'text-slate-500'
                }`}
              >
                {row.over}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-slate-600" /> 0–5
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-blue-500" /> 6–10
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-emerald-500" /> 11+
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-red-500" /> Wicket
        </span>
      </div>
    </div>
  );
}
