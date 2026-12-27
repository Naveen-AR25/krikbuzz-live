import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Send, ShieldAlert, Timer } from 'lucide-react';
import { API_URL, MATCH_ID } from '../lib/config.js';

const QUICK_REACTIONS = [
  'What a shot!',
  'Huge SIX!',
  'Need a wicket here',
  'Great bowling!',
  'Tight over!',
];

const WINDOW_MS = 10_000;
const MAX_MSGS = 5;

export function ChatTab({ messages, user, token, onOpenAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorInfo, setErrorInfo] = useState(null);
  const [recentSentTs, setRecentSentTs] = useState([]);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [showJumpBottom, setShowJumpBottom] = useState(false);

  const listRef = useRef(null);
  const endRef = useRef(null);

  // Tick every second only when there are active messages inside the 10s rate-limit window
  useEffect(() => {
    if (recentSentTs.length === 0) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowTs(current);
      setRecentSentTs((prev) => prev.filter((ts) => current - ts < WINDOW_MS));
    }, 500);
    return () => window.clearInterval(id);
  }, [recentSentTs.length]);

  useEffect(() => {
    if (!showJumpBottom) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, showJumpBottom]);

  function handleScroll() {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowJumpBottom(distanceFromBottom > 80);
  }

  const activeWindowCount = recentSentTs.filter((ts) => nowTs - ts < WINDOW_MS).length;
  const remaining = Math.max(0, MAX_MSGS - activeWindowCount);

  async function postMessage(rawText) {
    if (!user || !token) {
      onOpenAuth();
      return;
    }

    const trimmed = rawText.trim();
    if (!trimmed) return;

    setSending(true);
    setErrorInfo(null);

    try {
      const res = await fetch(`${API_URL}/api/matches/${MATCH_ID}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: trimmed }),
      });
      const data = await res.json();
      setRecentSentTs((prev) => [...prev.filter((ts) => Date.now() - ts < WINDOW_MS), Date.now()]);

      if (!res.ok) {
        if (res.status === 429) {
          setErrorInfo({
            status: 429,
            message:
              data.error ||
              'Slow down — rate limit reached (max 5 messages per 10 seconds).',
          });
        } else if (res.status === 422) {
          setErrorInfo({
            status: 422,
            message:
              data.error ||
              'Blocked by chat moderation for abusive or unsafe language.',
          });
        } else {
          setErrorInfo({
            status: res.status,
            message: data.error || `Could not post message (HTTP ${res.status}).`,
          });
        }
        return;
      }
      setText('');
      setShowJumpBottom(false);
    } catch {
      setErrorInfo({
        status: 0,
        message: 'Network error sending message. Please try again.',
      });
    } finally {
      setSending(false);
    }
  }

  function handleSend(e) {
    e.preventDefault();
    void postMessage(text);
  }

  return (
    <section
      aria-label="Realtime moderated fan chat"
      className="relative flex h-[560px] flex-col rounded-2xl border border-emerald-950/90 bg-[#0F1B15]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-950/80 px-4 py-3 sm:px-5">
        <div>
          <h2 className="font-display text-sm font-bold text-white sm:text-base">Fan Chat</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            AI-moderated live room · Max 5 messages / 10s
          </p>
        </div>
        {user && (
          <span
            className={`font-mono-num text-[11px] font-semibold ${
              remaining <= 1 ? 'text-amber-300' : 'text-emerald-300'
            }`}
            aria-label={`${remaining} of ${MAX_MSGS} messages available in current window`}
          >
            {remaining}/{MAX_MSGS} ready
          </span>
        )}
      </div>

      <div
        ref={listRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto px-4 py-3 sm:px-5"
        role="log"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="text-sm font-semibold text-slate-200">No messages yet</p>
            <p className="mt-1 text-xs text-slate-400">
              Tap a quick reaction below or type a message to kick off the chat.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {messages.map((msg) => {
              const isMine = user && msg.userName === user.name;
              return (
                <li
                  key={msg.id}
                  className={`animate-kb-slide rounded-xl border px-3.5 py-2.5 ${
                    isMine
                      ? 'border-emerald-700/60 bg-emerald-950/50'
                      : 'border-emerald-950/80 bg-[#0A140F]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-300">
                      {msg.userName}
                      {isMine ? <span className="ml-1 font-normal text-emerald-500">· you</span> : null}
                    </span>
                    <span className="font-mono-num text-[11px] text-slate-500">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-100">{msg.text}</p>
                </li>
              );
            })}
            <div ref={endRef} />
          </ul>
        )}
      </div>

      {showJumpBottom && (
        <button
          type="button"
          onClick={() => {
            setShowJumpBottom(false);
            endRef.current?.scrollIntoView({ behavior: 'smooth' });
          }}
          className="absolute bottom-[132px] left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-lg transition hover:bg-emerald-500"
        >
          <ArrowDown className="h-3 w-3" aria-hidden="true" />
          Latest messages
        </button>
      )}

      <div className="border-t border-emerald-950/80 p-3.5 sm:p-4">
        {/* 1-tap reaction chips */}
        <div
          className="mb-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5"
          role="group"
          aria-label="Quick chat reactions"
        >
          {QUICK_REACTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={sending}
              onClick={() => void postMessage(chip)}
              className="min-h-[32px] shrink-0 rounded-full border border-emerald-900/90 bg-[#0A140F] px-3 py-1 text-xs font-medium text-emerald-200 transition hover:border-emerald-600 hover:bg-emerald-950/70 active:scale-95 disabled:opacity-50"
            >
              {chip}
            </button>
          ))}
        </div>

        <form onSubmit={handleSend}>
          {errorInfo && (
            <div
              role="alert"
              className={`mb-2.5 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                errorInfo.status === 429
                  ? 'border-amber-500/40 bg-amber-950/50 text-amber-200'
                  : 'border-red-500/40 bg-red-950/60 text-red-200'
              }`}
            >
              {errorInfo.status === 429 ? (
                <Timer className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
              )}
              <span>
                {errorInfo.status ? <strong>HTTP {errorInfo.status}: </strong> : null}
                {errorInfo.message}
              </span>
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={400}
              aria-label="Write a fan chat message"
              placeholder={user ? 'React to the match…' : 'Sign in to join fan chat'}
              className="min-h-[44px] flex-1 rounded-xl border border-emerald-900 bg-[#08120D] px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <button
              type="submit"
              disabled={sending || (Boolean(user) && !text.trim())}
              aria-label={user ? 'Send chat message' : 'Sign in to chat'}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-[#052e16] transition hover:bg-emerald-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{user ? 'Send' : 'Sign In'}</span>
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
