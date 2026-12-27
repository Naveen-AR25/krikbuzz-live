import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { getBallBadgeClasses } from '../lib/config.js';
import { OverRunChart } from './OverRunChart.jsx';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'boundaries', label: '4s & 6s' },
  { id: 'wickets', label: 'Wickets' },
  { id: 'extras', label: 'Extras' },
];

export function LiveFeedTab({
  balls,
  loading,
  error,
  onDismissError,
  onRetry,
  lastSeq,
  match,
  leaderboard,
  myPredictions,
  highlightedSeq,
  onJumpToPredict,
  onJumpToAsk,
}) {
  const [filter, setFilter] = useState('all');
  const [paused, setPaused] = useState(false);
  const [frozenBalls, setFrozenBalls] = useState([]);

  // Snapshot list when user pauses so the feed never jumps while reading
  function togglePause() {
    if (!paused) {
      setFrozenBalls(balls);
      setPaused(true);
    } else {
      setPaused(false);
      setFrozenBalls([]);
    }
  }

  // Smoothly scroll highlighted delivery into view when user clicks a Last-6-Balls badge
  useEffect(() => {
    if (!highlightedSeq) return;
    setFilter('all');
    setPaused(false);
    const el = document.getElementById(`ball-row-${highlightedSeq}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [highlightedSeq]);

  const sourceBalls = paused ? frozenBalls : balls;
  const queuedCount = paused ? Math.max(0, balls.length - frozenBalls.length) : 0;

  const filteredDescending = useMemo(() => {
    const rev = [...sourceBalls].reverse();
    if (filter === 'boundaries') return rev.filter((b) => b.event === '4' || b.event === '6');
    if (filter === 'wickets') return rev.filter((b) => b.isWicket || b.event === 'W');
    if (filter === 'extras') return rev.filter((b) => !b.isLegal || b.event === 'WD' || b.event === 'NB');
    return rev;
  }, [sourceBalls, filter]);

  const nextOver = match ? Math.min(20, match.currentOver + 1) : 2;
  const hasPickedNextOver =
    match && myPredictions.some((p) => p.innings === match.innings && p.over === nextOver);

  const boundaryCount = useMemo(
    () => balls.filter((b) => b.event === '4' || b.event === '6').length,
    [balls]
  );
  const wicketCount = useMemo(() => balls.filter((b) => b.isWicket).length, [balls]);

  return (
    <section aria-label="Ball-by-ball live commentary" className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-950/60 px-4 py-3 text-sm text-red-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
            <div>
              <p className="font-medium">{error}</p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-red-200 underline underline-offset-2 hover:text-white"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Retry sync
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss error message"
            className="rounded-lg p-1 text-red-300 transition hover:bg-red-900/50 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Desktop 2-column cockpit split */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left column: Interactive ball-by-ball stream */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15]">
            <div className="flex flex-col gap-3 border-b border-emerald-950/80 px-4 py-3 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-white sm:text-base">
                    Ball-by-Ball Commentary
                  </h2>
                  <p className="font-mono-num text-[11px] text-slate-400">
                    Seq #{lastSeq} · {boundaryCount} boundaries · {wicketCount} wickets
                  </p>
                </div>

                <button
                  type="button"
                  onClick={togglePause}
                  aria-pressed={paused}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                    paused
                      ? 'border-amber-500/60 bg-amber-950/50 text-amber-200 hover:bg-amber-900/50'
                      : 'border-emerald-900 bg-[#0A140F] text-emerald-200 hover:border-emerald-700'
                  }`}
                >
                  {paused ? (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
              </div>

              {/* Filter segmented control */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter commentary">
                {FILTERS.map((item) => {
                  const active = filter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        active
                          ? 'bg-emerald-500 text-[#052e16]'
                          : 'bg-[#0A140F] text-slate-300 ring-1 ring-emerald-950 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {queuedCount > 0 && (
              <button
                type="button"
                onClick={togglePause}
                className="flex w-full items-center justify-center gap-2 border-b border-emerald-800/70 bg-emerald-900/40 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-900/60"
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                {queuedCount} new {queuedCount === 1 ? 'ball' : 'balls'} arrived · Jump to latest
              </button>
            )}

            {loading && filteredDescending.length === 0 ? (
              <div className="space-y-3 p-4 sm:p-5" aria-busy="true" aria-label="Loading live feed">
                {[1, 2, 3, 4].map((row) => (
                  <div key={row} className="flex items-start gap-3.5 animate-pulse">
                    <div className="h-9 w-9 shrink-0 rounded-full bg-emerald-950/90" />
                    <div className="flex-1 space-y-2 py-1">
                      <div className="h-3.5 w-2/5 rounded bg-emerald-950/90" />
                      <div className="h-3 w-4/5 rounded bg-emerald-950/60" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredDescending.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="font-display text-base font-semibold text-slate-100">
                  {filter === 'all' ? 'Waiting for the next delivery' : 'No deliveries match this filter'}
                </p>
                <p className="mt-1.5 text-sm text-slate-400">
                  {filter === 'all'
                    ? 'As soon as the bowler runs in, live commentary streams straight into this feed.'
                    : 'Switch back to All deliveries to see every ball bowled so far.'}
                </p>
                <button
                  type="button"
                  onClick={() => (filter === 'all' ? onRetry() : setFilter('all'))}
                  className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-emerald-800 bg-emerald-950/70 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-900/70"
                >
                  {filter === 'all' ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Refresh feed
                    </>
                  ) : (
                    'Show all balls'
                  )}
                </button>
              </div>
            ) : (
              <ul
                className="max-h-[560px] divide-y divide-emerald-950/80 overflow-y-auto"
                aria-label="Deliveries list"
              >
                {filteredDescending.map((ball) => {
                  const isHighlighted = highlightedSeq === ball.seq;
                  return (
                    <li
                      id={`ball-row-${ball.seq}`}
                      key={ball.seq}
                      className={`animate-kb-slide flex items-start gap-3.5 px-4 py-3.5 transition-colors sm:px-5 sm:py-4 ${
                        isHighlighted
                          ? 'bg-emerald-500/15 ring-1 ring-inset ring-emerald-400/40'
                          : ball.aiEnhanced
                            ? 'animate-kb-ai'
                            : 'hover:bg-[#12221A]'
                      }`}
                    >
                      <div className="flex w-10 shrink-0 flex-col items-center gap-1">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-full border font-mono-num text-xs font-bold ${getBallBadgeClasses(
                            ball.event
                          )}`}
                        >
                          {ball.event}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-400">
                          {Math.max(0, ball.over - 1)}.{ball.ballInOver}
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-xs font-semibold text-emerald-200 sm:text-sm">
                            {ball.bowler} <span className="font-normal text-slate-400">to</span> {ball.batsman}
                          </p>
                          <span className="font-mono-num text-[11px] text-slate-400">
                            {ball.scorecard?.runs}/{ball.scorecard?.wickets}
                          </span>
                        </div>

                        <p className="mt-1 text-sm leading-relaxed text-slate-200">
                          {ball.commentary}
                        </p>

                        {ball.aiEnhanced && (
                          <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            AI commentary
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Right column: Workflow shortcuts, Over Chart, Batting/Bowling, Mini Leaderboard */}
        <div className="space-y-4 lg:col-span-5">
          {/* Quick Workflow Action Strip */}
          {match && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onJumpToPredict}
                className="flex flex-col items-start justify-between rounded-2xl border border-emerald-800/70 bg-gradient-to-br from-[#122B1E] to-[#0D1F16] p-3.5 text-left transition hover:border-emerald-500 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <div className="flex w-full items-center justify-between text-emerald-300">
                  <Trophy className="h-4 w-4" aria-hidden="true" />
                  <ArrowRight className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                </div>
                <div className="mt-2.5">
                  <p className="font-display text-sm font-bold text-white">
                    {hasPickedNextOver ? `Over ${nextOver} locked` : `Predict Over ${nextOver}`}
                  </p>
                  <p className="text-[11px] text-emerald-200/75">
                    {6 - (match.legalBallsInOver || 0)} balls left in Ov {match.currentOver}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={onJumpToAsk}
                className="flex flex-col items-start justify-between rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-3.5 text-left transition hover:border-emerald-700 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <div className="flex w-full items-center justify-between text-emerald-400">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <ArrowRight className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                </div>
                <div className="mt-2.5">
                  <p className="font-display text-sm font-bold text-white">Ask the Match</p>
                  <p className="text-[11px] text-slate-400">Grounded live stats Q&amp;A</p>
                </div>
              </button>
            </div>
          )}

          {/* Real Over-by-Over Runs Chart */}
          {match && (
            <OverRunChart
              balls={balls}
              currentInnings={match.innings}
              currentOver={match.currentOver}
            />
          )}

          {/* Compact Batting */}
          {match && match.batsmen?.length > 0 && (
            <div className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-4">
              <h3 className="font-display text-sm font-bold text-white">
                Batting · {match.battingTeam}
              </h3>
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-emerald-950 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-1.5 pr-2 font-medium">Batter</th>
                      <th className="py-1.5 px-2 text-right font-medium">R</th>
                      <th className="py-1.5 px-2 text-right font-medium">B</th>
                      <th className="py-1.5 pl-2 text-right font-medium">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-950/70">
                    {match.batsmen.map((bat) => (
                      <tr key={bat.name}>
                        <td className="py-2 pr-2 font-medium text-slate-100">
                          {bat.name}
                          {bat.dismissed && <span className="ml-1.5 text-[11px] text-red-400">out</span>}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num font-semibold text-white">
                          {bat.runs}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num text-slate-400">
                          {bat.balls}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono-num text-emerald-300">
                          {Number(bat.strikeRate).toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Compact Bowling */}
          {match && match.bowlers?.length > 0 && (
            <div className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-4">
              <h3 className="font-display text-sm font-bold text-white">
                Bowling · {match.bowlingTeam}
              </h3>
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-emerald-950 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-1.5 pr-2 font-medium">Bowler</th>
                      <th className="py-1.5 px-2 text-right font-medium">O</th>
                      <th className="py-1.5 px-2 text-right font-medium">R</th>
                      <th className="py-1.5 px-2 text-right font-medium">W</th>
                      <th className="py-1.5 pl-2 text-right font-medium">Eco</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-950/70">
                    {match.bowlers.map((bowl) => (
                      <tr key={bowl.name}>
                        <td className="py-2 pr-2 font-medium text-slate-100">{bowl.name}</td>
                        <td className="py-2 px-2 text-right font-mono-num text-slate-400">{bowl.overs}</td>
                        <td className="py-2 px-2 text-right font-mono-num text-slate-300">{bowl.runs}</td>
                        <td className="py-2 px-2 text-right font-mono-num font-semibold text-white">
                          {bowl.wickets}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono-num text-emerald-300">
                          {Number(bowl.economy).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Top 3 Leaderboard Snapshot */}
          {leaderboard?.length > 0 && (
            <div className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-white">Top Predictors</h3>
                <button
                  type="button"
                  onClick={onJumpToPredict}
                  className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                >
                  View all
                </button>
              </div>
              <ul className="mt-2.5 divide-y divide-emerald-950/70 text-xs">
                {leaderboard.slice(0, 3).map((row, idx) => (
                  <li key={row.userId} className="flex items-center justify-between py-2">
                    <span className="font-medium text-slate-200">
                      <span className="mr-2 font-mono-num text-slate-500">#{idx + 1}</span>
                      {row.name}
                    </span>
                    <span className="font-mono-num font-bold text-emerald-300">
                      {row.points} pts
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
