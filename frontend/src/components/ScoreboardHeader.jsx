import { LogOut, Play, User, Wifi, WifiOff } from 'lucide-react';
import { getBallBadgeClasses } from '../lib/config.js';

export function ScoreboardHeader({
  match,
  balls,
  connectionStatus,
  user,
  onOpenAuth,
  onLogout,
  onSimulateBall,
  onSelectBall,
  simulating,
  simulateFeedback,
}) {
  const lastSixBalls = balls.slice(-6);
  const scorecard = match?.scorecard ?? { runs: 0, wickets: 0, overs: '0.0', runRate: 0 };
  const legalInOver = match?.legalBallsInOver ?? 0;

  const statusMeta =
    connectionStatus === 'live'
      ? { label: 'Live', text: 'text-emerald-300', Icon: Wifi }
      : connectionStatus === 'reconnecting'
        ? { label: 'Reconnecting', text: 'text-amber-300', Icon: Wifi }
        : { label: 'Offline', text: 'text-red-300', Icon: WifiOff };

  const StatusIcon = statusMeta.Icon;

  return (
    <header className="border-b border-emerald-950/90 bg-gradient-to-b from-[#0E2218] to-[#0B1912]">
      <div className="mx-auto max-w-6xl px-4 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-4">
        {/* Compact top utility bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="font-display text-base font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 sm:text-lg">
              Krikbuzz Live
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-red-600/20 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-red-300 ring-1 ring-red-500/40 whitespace-nowrap shrink-0"
              aria-label="Match is live"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
              LIVE
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={onSimulateBall}
                disabled={simulating}
                aria-label="Simulate next delivery"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-[#052e16] transition hover:bg-emerald-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-60 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{simulating ? 'Bowling…' : 'Simulate Ball'}</span>
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={onLogout}
                aria-label={`Sign out ${user.name}`}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-900/90 bg-[#0A1711] px-2.5 py-1.5 text-xs font-medium text-emerald-100 transition hover:border-emerald-700 hover:bg-[#10241A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap"
              >
                <span className="max-w-[92px] truncate sm:max-w-[140px]">{user.name}</span>
                <span className="hidden text-emerald-500 sm:inline">· {user.role}</span>
                <LogOut className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-700/70 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 whitespace-nowrap"
              >
                <User className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Match Title + Connection Indicator */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="truncate font-medium text-emerald-100/80">
            {match?.title || 'India vs Australia · T20 Showcase'}
            {match?.venue ? <span className="hidden text-slate-400 sm:inline"> · {match.venue}</span> : null}
          </p>
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${statusMeta.text}`}
            aria-label={`Connection status: ${statusMeta.label}`}
          >
            <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{statusMeta.label}</span>
          </div>
        </div>

        {/* Accessible Live Scoreboard Region */}
        <div
          aria-live="polite"
          aria-atomic="true"
          className="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-sm font-bold uppercase tracking-wider text-emerald-400">
                {match?.battingTeam || 'IND'}
              </span>
              <h1 className="font-mono-num text-4xl font-bold tracking-tight text-white sm:text-5xl">
                {scorecard.runs}/{scorecard.wickets}
              </h1>
              <span className="font-mono-num text-base font-medium text-emerald-100/75">
                ({scorecard.overs} ov)
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span className="font-mono-num">
                CR <strong className="font-semibold text-white">{Number(scorecard.runRate).toFixed(2)}</strong>
              </span>
              <span aria-hidden="true" className="text-emerald-900">·</span>
              <span>Innings {match?.innings || 1}</span>
              <span aria-hidden="true" className="text-emerald-900">·</span>
              <span className="font-mono-num text-emerald-300/90">
                Over {match?.currentOver || 1}: {legalInOver}/6
              </span>
              {match?.target ? (
                <>
                  <span aria-hidden="true" className="text-emerald-900">·</span>
                  <span className="font-medium text-emerald-300">
                    Need {Math.max(0, match.target - scorecard.runs)} off{' '}
                    {Math.max(0, 120 - (Math.floor(Number(scorecard.overs)) * 6 + legalInOver))}
                  </span>
                </>
              ) : null}
            </div>
          </div>

          {/* Interactive Last 6 balls pill badges */}
          <div className="flex flex-col gap-1.5 sm:items-end">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Last 6 balls <span className="hidden text-slate-500 sm:inline">· tap to inspect</span>
            </span>
            <div
              className="flex items-center gap-1.5"
              role="list"
              aria-label="Outcomes of the last six deliveries"
            >
              {lastSixBalls.length === 0 ? (
                <span className="text-xs text-slate-500">Waiting for first ball…</span>
              ) : (
                lastSixBalls.map((ball) => (
                  <button
                    key={ball.seq}
                    type="button"
                    role="listitem"
                    onClick={() => onSelectBall?.(ball.seq)}
                    title={`Inspect Ov ${Math.max(0, ball.over - 1)}.${ball.ballInOver}: ${ball.batsman} off ${ball.bowler}`}
                    className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-1.5 font-mono-num text-xs font-bold shadow-sm transition hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${getBallBadgeClasses(
                      ball.event
                    )}`}
                  >
                    {ball.event}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Subtle current-over progress bar */}
        <div
          className="mt-3.5 h-1 w-full overflow-hidden rounded-full bg-emerald-950"
          role="progressbar"
          aria-valuenow={legalInOver}
          aria-valuemin={0}
          aria-valuemax={6}
          aria-label={`Current over progress: ${legalInOver} of 6 legal balls`}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
            style={{ width: `${Math.min(100, (legalInOver / 6) * 100)}%` }}
          />
        </div>

        {simulateFeedback && (
          <p
            className={`mt-2 text-xs font-medium ${
              simulateFeedback.ok ? 'text-emerald-300' : 'text-red-300'
            }`}
            role="status"
          >
            {simulateFeedback.text}
          </p>
        )}
      </div>
    </header>
  );
}
