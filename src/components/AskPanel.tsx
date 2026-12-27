import { FormEvent, useState } from 'react';

interface AskPanelProps {
  matchId: string;
}

interface QAEntry {
  id: string;
  question: string;
  answer: string;
  isError?: boolean;
}

const SAMPLE_QUESTIONS = [
  'Who is the top run scorer so far?',
  'Which bowler has taken the most wickets?',
  'What is the current run rate and score?',
  'Who won the 2011 Cricket World Cup?',
];

export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QAEntry[]>([]);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed) return;

    setLoading(true);
    setQuestion('');

    try {
      const res = await fetch(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setHistory((prev) => [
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
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: data.answer,
        },
        ...prev,
      ]);
    } catch {
      setHistory((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: 'Could not reach the match Q&A endpoint.',
          isError: true,
        },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submitQuestion(question);
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6">
      <div className="border-b border-slate-100 pb-4">
        <h2 className="font-display text-lg font-bold text-slate-900">Grounded Match Q&A</h2>
        <p className="mt-1 text-sm text-slate-500">
          Answers are generated strictly from the stored match JSON snapshot (scorecard, batsmen, bowlers, recent balls). Out-of-scope questions are refused.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 flex gap-2.5">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={500}
          placeholder="Ask about scores, batting figures, bowling economy, or recent overs…"
          className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading ? 'Answering…' : 'Ask'}
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-2">
        {SAMPLE_QUESTIONS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={loading}
            onClick={() => void submitQuestion(sample)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          >
            {sample}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-4">
        {history.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 px-5 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">Ask a question about the live match</p>
            <p className="mt-1 text-xs text-slate-500">
              Try a grounded question above, or ask an off-match fact to verify strict refusal behavior.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <article
              key={item.id}
              className={`rounded-lg border p-4 ${
                item.isError
                  ? 'border-red-200 bg-red-50'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <p className="text-xs font-semibold text-slate-500">Question</p>
              <p className="mt-0.5 text-sm font-medium text-slate-900">{item.question}</p>
              <p className="mt-3 text-xs font-semibold text-slate-500">Answer</p>
              <p
                className={`mt-0.5 text-sm leading-relaxed ${
                  item.isError ? 'text-red-800' : 'text-slate-800'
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
