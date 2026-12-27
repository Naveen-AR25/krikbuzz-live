import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, Play, Trophy } from 'lucide-react';
import { API_URL, MATCH_ID } from '../lib/config.js';

const BUCKETS = [
  { value: '0-5', label: '0–5', hint: 'Tight over', badge: 'bg-slate-600' },
  { value: '6-10', label: '6–10', hint: 'Steady scoring', badge: 'bg-blue-500' },
  { value: '11+', label: '11+', hint: 'Big over', badge: 'bg-emerald-500' },
];

export function PredictTab({
  match,
  balls,
  user,
  token,
  leaderboard,
  myPredictions,
  onOpenAuth,
  onPredictionCreated,
  onJumpToLive,
  onSimulateBall,
  simulating,
}) {
  const currentOver = match?.currentOver || 1;
  const currentInnings = match?.innings || 1;
  const legalInOver = match?.legalBallsInOver || 0;
  const ballsLeftInOver = Math.max(0, 6 - legalInOver);

  const upcomingOvers = useMemo(() => {
    const start = currentOver + 1;
    const list = [];
    for (let ov = start; ov <= Math.min(20, start + 3); ov += 1) {
      list.push(ov);
    }
    return list;
  }, [currentOver]);

  // Real average runs per completed over to inform picks
  const recentAvgRuns = useMemo(() => {
    const totals = new Map();
    for (const ball of balls || []) {
      if (ball.innings !== currentInnings || ball.over >= currentOver) continue;
      totals.set(ball.over, (totals.get(ball.over) || 0) + (ball.runs || 0));
    }
    const vals = Array.from(totals.values());
    if (vals.length === 0) return null;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { count: vals.length, avg: Number(avg.toFixed(1)) };
  }, [balls, currentInnings, currentOver]);

  const [selectedOver, setSelectedOver] = useState(currentOver + 1);
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const effectiveOver = upcomingOvers.includes(selectedOver)
    ? selectedOver
    : upcomingOvers[0] ?? null;

  const existingPickForOver = effectiveOver
    ? myPredictions.find(
        (p) => p.innings === currentInnings && p.over === effectiveOver
      )
    : null;

  const isLocked = !effectiveOver || Boolean(existingPickForOver);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user || !token) {
      onOpenAuth();
      return;
    }
    if (!effectiveOver || isLocked) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_URL}/api/matches/${MATCH_ID}/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          innings: currentInnings,
          over: effectiveOver,
          bucket: selectedBucket,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ kind: 'error', text: data.error || `Prediction rejected (HTTP ${res.status}).` });
        return;
      }
      onPredictionCreated(data.prediction);
      setFeedback({
        kind: 'success',
        text: `Locked in "${selectedBucket}" runs for Innings ${currentInnings}, Over ${effectiveOver}.`,
      });
    } catch {
      setFeedback({ kind: 'error', text: 'Network error submitting prediction.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-label="Over predictions and leaderboard" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-4 sm:p-5 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-white">Predict Next Over Runs</h2>
            <p className="mt-1 text-xs text-slate-400">
              Exact bucket: <strong className="text-emerald-300">10 pts</strong> · Adjacent:{' '}
              <strong className="text-emerald-300">3 pts</strong>
            </p>
          </div>
          {existingPickForOver ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-950 px-3 py-1 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-700/60">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Locked: {existingPickForOver.bucket}
            </span>
          ) : (
            <span className="font-mono-num text-[11px] font-medium text-amber-300">
              {ballsLeftInOver} {ballsLeftInOver === 1 ? 'ball' : 'balls'} left in Ov {currentOver}
            </span>
          )}
        </div>

        {/* Helpful stats-backed hint */}
        {recentAvgRuns && (
          <div className="mt-3 rounded-xl border border-emerald-950 bg-[#0A140F] px-3.5 py-2 text-xs text-slate-300">
            Recent pacing: <strong className="font-mono-num text-white">{recentAvgRuns.avg} runs/over</strong>{' '}
            across {recentAvgRuns.count} completed {recentAvgRuns.count === 1 ? 'over' : 'overs'} in Innings{' '}
            {currentInnings}.
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-300">
              Choose upcoming over (Innings {currentInnings})
            </span>
            {upcomingOvers.length === 0 ? (
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Final over is underway. Next innings opens for predictions shortly.
              </div>
            ) : (
              <div className="mt-2 grid grid-cols-4 gap-2">
                {upcomingOvers.map((ov) => {
                  const picked = myPredictions.find(
                    (p) => p.innings === currentInnings && p.over === ov
                  );
                  const active = effectiveOver === ov;
                  return (
                    <button
                      key={ov}
                      type="button"
                      onClick={() => {
                        setSelectedOver(ov);
                        setFeedback(null);
                      }}
                      className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-semibold font-mono-num transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/20 text-white'
                          : 'border-emerald-950 bg-[#0A140F] text-slate-300 hover:border-emerald-800'
                      }`}
                    >
                      <span>Ov {ov}</span>
                      {picked ? (
                        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-300">
                          <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                          {picked.bucket}
                        </span>
                      ) : (
                        <span className="mt-0.5 text-[10px] font-normal text-slate-500">Open</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-300">Select run bucket</span>
            <div className="mt-2 grid grid-cols-3 gap-2.5">
              {BUCKETS.map((item) => {
                const active = selectedBucket === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    disabled={isLocked}
                    onClick={() => setSelectedBucket(item.value)}
                    className={`min-h-[64px] rounded-xl border px-3 py-2.5 text-left transition active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50 ${
                      active
                        ? 'border-emerald-400 bg-emerald-600/25 text-white ring-1 ring-emerald-400/30'
                        : 'border-emerald-950 bg-[#0A140F] text-slate-200 hover:border-emerald-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-sm font-bold">{item.label}</span>
                      <span className={`h-2 w-2 rounded-full ${item.badge}`} aria-hidden="true" />
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{item.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {feedback && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                feedback.kind === 'success'
                  ? 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200'
                  : 'border-red-500/40 bg-red-950/60 text-red-200'
              }`}
            >
              <span className="flex items-center gap-2">
                {feedback.kind === 'success' && (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                )}
                {feedback.text}
              </span>
              {feedback.kind === 'success' && onJumpToLive && (
                <button
                  type="button"
                  onClick={onJumpToLive}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-300 underline underline-offset-2 hover:text-white"
                >
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  Watch live
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={submitting || (Boolean(user) && isLocked)}
              className="min-h-[46px] flex-1 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-[#052e16] transition hover:bg-emerald-400 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:cursor-not-allowed disabled:bg-emerald-950 disabled:text-emerald-300/60"
            >
              {!user
                ? 'Sign In to Submit Prediction'
                : existingPickForOver
                  ? `Prediction Locked (${existingPickForOver.bucket})`
                  : submitting
                    ? 'Locking in…'
                    : `Lock "${selectedBucket}" for Over ${effectiveOver ?? ''}`}
            </button>

            {user?.role === 'admin' && onSimulateBall && (
              <button
                type="button"
                onClick={onSimulateBall}
                disabled={simulating}
                className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-emerald-700 bg-[#0A140F] px-3.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-950 disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                {simulating ? 'Bowling…' : 'Next Ball'}
              </button>
            )}
          </div>
        </form>

        {user && myPredictions.length > 0 && (
          <div className="mt-5 border-t border-emerald-950/80 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Your Recent Picks
            </h3>
            <ul className="mt-2.5 divide-y divide-emerald-950/60 text-xs">
              {myPredictions.slice(0, 6).map((pred) => (
                <li key={pred.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="font-mono-num text-slate-300">
                    Inn {pred.innings} · Ov {pred.over} ·{' '}
                    <strong className="text-white">{pred.bucket}</strong>
                  </span>
                  {pred.scored ? (
                    <span
                      className={`font-mono-num font-semibold ${
                        pred.pointsAwarded === 10
                          ? 'text-emerald-300'
                          : pred.pointsAwarded === 3
                            ? 'text-blue-300'
                            : 'text-slate-400'
                      }`}
                    >
                      +{pred.pointsAwarded} pts · {pred.actualRuns}r{' '}
                      {pred.exact ? '(Exact)' : pred.pointsAwarded > 0 ? '(Close)' : ''}
                    </span>
                  ) : (
                    <span className="font-mono-num text-amber-300/90">Pending</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Live Leaderboard right column on desktop / below on mobile */}
      <div className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-4 sm:p-5 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-white">Live Leaderboard</h2>
          </div>
          <span className="font-mono-num text-[11px] text-slate-400">
            {leaderboard.length} {leaderboard.length === 1 ? 'player' : 'players'}
          </span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-200">No scored predictions yet</p>
            <p className="mt-1 text-xs text-slate-400">
              Lock a pick for an upcoming over — points appear automatically after its 6th legal ball.
            </p>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-emerald-950 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-2 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Fan</th>
                  <th className="py-2 pr-3 text-right font-medium">Exact</th>
                  <th className="py-2 text-right font-medium">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-950/70">
                {leaderboard.map((row, index) => (
                  <tr
                    key={row.userId}
                    className={user?.id === row.userId ? 'bg-emerald-500/15' : ''}
                  >
                    <td className="py-2.5 pr-2 font-mono-num text-slate-400">{index + 1}</td>
                    <td className="py-2.5 pr-3 font-medium text-white">
                      {row.name}
                      {user?.id === row.userId && (
                        <span className="ml-1.5 text-[11px] font-normal text-emerald-300">(you)</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-300">
                      {row.correctCount}
                    </td>
                    <td className="py-2.5 text-right font-mono-num font-bold text-emerald-300">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
