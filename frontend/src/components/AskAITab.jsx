import { useMemo, useState } from 'react';
import { Check, Copy, Sparkles, Trash2 } from 'lucide-react';
import { API_URL, MATCH_ID } from '../lib/config.js';

export function AskAITab({ match }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState([]);
  const [copiedId, setCopiedId] = useState(null);

  const suggestionChips = useMemo(
    () => [
      'What is the current score?',
      'Who is the top scorer?',
      `How is ${match?.bowlingTeam || 'the bowling attack'} doing?`,
      'Who won the 2011 World Cup?',
    ],
    [match?.bowlingTeam]
  );

  async function askMatch(rawQuestion) {
    const trimmed = rawQuestion.trim();
    if (!trimmed) return;

    setLoading(true);
    setQuestion('');

    try {
      const res = await fetch(`${API_URL}/api/matches/${MATCH_ID}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setEntries((prev) => [
          {
            id: `${Date.now()}`,
            question: trimmed,
            answer: data.error || `Request failed (HTTP ${res.status}).`,
            isError: true,
          },
          ...prev,
        ]);
        return;
      }
      setEntries((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: data.answer,
          isError: false,
        },
        ...prev,
      ]);
    } catch {
      setEntries((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: 'Could not reach the AI Q&A endpoint. Check your backend connection.',
          isError: true,
        },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    void askMatch(question);
  }

  async function handleCopy(item) {
    try {
      await navigator.clipboard.writeText(item.answer);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <section
      aria-label="Ask AI about the live match"
      className="rounded-2xl border border-emerald-950/90 bg-[#0F1B15] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-bold text-white">Ask the Match</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Strictly grounded in live scorecard, batting, bowling, and recent ball data. Outside questions are refused.
            </p>
          </div>
        </div>
        {entries.length > 0 && (
          <button
            type="button"
            onClick={() => setEntries([])}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-950 bg-[#0A140F] px-2.5 py-1 text-xs font-medium text-slate-400 transition hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={500}
          aria-label="Ask a question about the match"
          placeholder="Ask about score, strike rate, wickets…"
          className="min-h-[44px] flex-1 rounded-xl border border-emerald-900 bg-[#08120D] px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="min-h-[44px] rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-[#052e16] transition hover:bg-emerald-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-50 whitespace-nowrap"
        >
          {loading ? 'Asking…' : 'Ask'}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick question suggestions">
        {suggestionChips.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={loading}
            onClick={() => void askMatch(chip)}
            className="min-h-[36px] rounded-full border border-emerald-800/80 bg-[#0A140F] px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:border-emerald-500 hover:bg-emerald-950/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-3" aria-live="polite">
        {loading && (
          <div className="animate-pulse rounded-xl border border-emerald-900/70 bg-[#0A140F] p-4">
            <div className="h-3 w-24 rounded bg-emerald-950" />
            <div className="mt-2.5 h-3.5 w-5/6 rounded bg-emerald-950/80" />
            <div className="mt-1.5 h-3.5 w-2/3 rounded bg-emerald-950/60" />
          </div>
        )}

        {entries.length === 0 && !loading ? (
          <div className="rounded-xl border border-dashed border-emerald-900/80 bg-[#0A140F]/70 px-4 py-10 text-center">
            <p className="text-sm font-medium text-slate-200">Tap a quick question above to start</p>
            <p className="mt-1 text-xs text-slate-400">
              Try &ldquo;Who won the 2011 World Cup?&rdquo; to verify strict match-data grounding.
            </p>
          </div>
        ) : (
          entries.map((item) => (
            <article
              key={item.id}
              className={`animate-kb-slide rounded-xl border p-4 ${
                item.isError
                  ? 'border-red-500/40 bg-red-950/50'
                  : 'border-emerald-900/80 bg-[#0A140F]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Question
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-white">{item.question}</p>
                </div>
                {!item.isError && (
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    aria-label="Copy answer"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-900 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-600 hover:text-white shrink-0"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                )}
              </div>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                Answer
              </p>
              <p
                className={`mt-0.5 text-sm leading-relaxed ${
                  item.isError ? 'text-red-200' : 'text-slate-200'
                }`}
              >
                {item.answer}
              </p>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
