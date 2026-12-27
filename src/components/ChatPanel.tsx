import { FormEvent, useEffect, useRef, useState } from 'react';
import type { AuthUser, ChatMessage } from '../types';

interface ChatPanelProps {
  matchId: string;
  user: AuthUser | null;
  token: string | null;
  messages: ChatMessage[];
  onRequireAuth: () => void;
}

export function ChatPanel({ matchId, user, token, messages, onRequireAuth }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ code?: number; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setFeedback(null);

    try {
      const res = await fetch(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          code: res.status,
          text: data.error || `Message rejected (HTTP ${res.status}).`,
        });
        return;
      }
      setText('');
    } catch {
      setFeedback({ text: 'Unable to send message. Check connection and try again.' });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-6 py-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Moderated Fan Chat</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Broadcast live over WebSocket. Rate limit: 5 messages per 10 seconds · Automated moderation blocks abuse (HTTP 422).
          </p>
        </div>
      </div>

      <div className="h-[360px] overflow-y-auto px-6 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center">
            <div>
              <p className="text-sm font-medium text-slate-700">No chat messages yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Sign in and cheer on the match to start the conversation.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((msg) => (
              <div key={msg.id} className="border-b border-slate-100 pb-3 last:border-b-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900">{msg.userName}</span>
                  <span className="font-mono-num text-xs text-slate-400">
                    {new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">{msg.text}</p>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <form onSubmit={handleSend} className="border-t border-slate-100 p-4">
        {feedback && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-800">
            {feedback.code ? `HTTP ${feedback.code}: ` : ''}
            {feedback.text}
          </div>
        )}
        <div className="flex gap-2.5">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={400}
            placeholder={
              user
                ? 'Share a reaction to the latest ball…'
                : 'Sign in to post in live fan chat'
            }
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15"
          />
          <button
            type="submit"
            disabled={sending || (Boolean(user) && !text.trim())}
            className="rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {user ? (sending ? 'Checking…' : 'Send') : 'Sign In'}
          </button>
        </div>
      </form>
    </section>
  );
}
