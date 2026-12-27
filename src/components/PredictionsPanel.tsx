import { FormEvent, useMemo, useState } from 'react';
import type { AuthUser, LeaderboardEntry, MatchSnapshot, PredictionRecord } from '../types';

interface PredictionsPanelProps {
  match: MatchSnapshot;
  user: AuthUser | null;
  token: string | null;
  leaderboard: LeaderboardEntry[];
  myPredictions: PredictionRecord[];
  onRequireAuth: () => void;
  onPredictionSubmitted: (record: PredictionRecord) => void;
}

const BUCKETS: Array<{ value: '0-5' | '6-10' | '11+'; label: string; desc: string }> = [
  { value: '0-5', label: '0–5 runs', desc: 'Quiet over' },
  { value: '6-10', label: '6–10 runs', desc: 'Steady scoring' },
  { value: '11+', label: '11+ runs', desc: 'Big over' },
];

export function PredictionsPanel({
  match,
  user,
  token,
  leaderboard,
  myPredictions,
  onRequireAuth,
  onPredictionSubmitted,
}: PredictionsPanelProps) {
  const defaultNextOver = Math.min(20, match.currentOver + 1);
  const [selectedOver, setSelectedOver] = useState<number>(defaultNextOver);
  const [bucket, setBucket] = useState<'0-5' | '6-10' | '11+'>('6-10');
  const [statusMessage, setStatusMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const upcomingOvers = useMemo(() => {
    const start = match.currentOver + 1;
    const list: number[] = [];
    for (let ov = start; ov <= Math.min(20, start + 4); ov += 1) {
      list.push(ov);
    }
    return list;
  }, [match.currentOver]);

  // Keep selected over valid when the live match advances
  const effectiveOver = upcomingOvers.includes(selectedOver)
    ? selectedOver
    : upcomingOvers[0] ?? 20;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/matches/${match.id}/predictions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          innings: match.innings,
          over: effectiveOver,
          bucket,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage({ kind: 'error', text: data.error || `Request failed (${res.status}).` });
        return;
      }
      onPredictionSubmitted(data.prediction);
      setStatusMessage({
        kind: 'success',
        text: `Locked in "${bucket}" for Innings ${match.innings}, Over ${effectiveOver}.`,
      });
    } catch {
      setStatusMessage({ kind: 'error', text: 'Unable to submit prediction right now.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Over Run Prediction</h2>
          <p className="mt-1 text-sm text-slate-500">
            Predict total runs for an upcoming over. Exact bucket earns 10 points; adjacent bucket earns 3 points.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div>
            <label htmlFor="prediction-over" className="block text-sm font-medium text-slate-700">
              Target over (Innings {match.innings})
            </label>
            {upcomingOvers.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {upcomingOvers.map((ov) => (
                  <button
                    key={ov}
                    type="button"
                    onClick={() => setSelectedOver(ov)}
                    className={`rounded-lg border px-3.5 py-2 text-sm font-medium font-mono-num transition-colors whitespace-nowrap ${
                      effectiveOver === ov
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Over {ov}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                Final over in progress. Next innings opens shortly.
              </p>
            )}
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-700">Run bucket</span>
            <div className="mt-2 grid grid-cols-3 gap-2.5">
              {BUCKETS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setBucket(item.value)}
                  className={`rounded-lg border px-3 py-3 text-left transition-colors ${
                    bucket === item.value
                      ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-mono-num text-sm font-semibold">{item.label}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{item.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {statusMessage && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-sm ${
                statusMessage.kind === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {statusMessage.text}
            </div>
          )}

          <div className="flex items-center justify-between gap-4">
            <span className="text-xs text-slate-500">
              One prediction allowed per user for each innings and over.
            </span>
            <button
              type="submit"
              disabled={submitting || upcomingOvers.length === 0}
              className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {user ? (submitting ? 'Submitting…' : 'Submit Prediction') : 'Sign in to Predict'}
            </button>
          </div>
        </form>

        <div className="mt-8 border-t border-slate-100 pt-5">
          <h3 className="text-sm font-semibold text-slate-900">Your Recent Picks</h3>
          {!user ? (
            <p className="mt-2 text-sm text-slate-500">
              Sign in to view your pending and scored over predictions.
            </p>
          ) : myPredictions.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No predictions submitted yet. Pick an upcoming over above to start scoring.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                    <th className="py-2 pr-3">Innings / Over</th>
                    <th className="py-2 pr-3">Pick</th>
                    <th className="py-2 pr-3">Outcome</th>
                    <th className="py-2 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {myPredictions.map((pred) => (
                    <tr key={pred.id} className="text-slate-700">
                      <td className="py-2.5 pr-3 font-mono-num">
                        Inn {pred.innings} · Ov {pred.over}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-num font-medium">{pred.bucket}</td>
                      <td className="py-2.5 pr-3">
                        {pred.scored ? (
                          <span className="text-slate-700">
                            {pred.actualRuns} runs ({pred.actualBucket})
                            {pred.exact ? ' · Exact' : pred.pointsAwarded > 0 ? ' · Adjacent' : ' · Miss'}
                          </span>
                        ) : (
                          <span className="text-slate-400">Pending</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-mono-num font-semibold text-slate-900">
                        {pred.scored ? `+${pred.pointsAwarded}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="font-display text-lg font-bold text-slate-900">Leaderboard</h2>
          <p className="mt-1 text-sm text-slate-500">
            Updates automatically as each over finishes.
          </p>
        </div>

        {leaderboard.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No scored predictions yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Place a pick on an upcoming over and wait for the 6th legal ball to appear here.
            </p>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-2">Rank</th>
                  <th className="py-2 pr-3">Player</th>
                  <th className="py-2 pr-3 text-right">Exact</th>
                  <th className="py-2 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaderboard.map((row, idx) => (
                  <tr
                    key={row.userId}
                    className={user && row.userId === user.id ? 'bg-emerald-50/50' : ''}
                  >
                    <td className="py-2.5 pr-2 font-mono-num text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{row.name}</td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-600">
                      {row.correctCount}
                    </td>
                    <td className="py-2.5 text-right font-mono-num font-semibold text-emerald-900">
                      {row.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
