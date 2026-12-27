import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { API_URL } from '../lib/config.js';

export function AuthModal({ open, onClose, onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body = mode === 'login' ? { email, password } : { name, email, password };
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Authentication failed (HTTP ${res.status}).`);
        return;
      }
      onAuthenticated(data.token, data.user);
      setPassword('');
      onClose();
    } catch {
      setError('Unable to reach authentication server.');
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(role) {
    setMode('login');
    setError('');
    if (role === 'admin') {
      setEmail('admin@krikbuzz.live');
      setPassword('Admin@123');
    } else {
      setEmail('fan@krikbuzz.live');
      setPassword('Fan@123');
    }
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kb-auth-title"
    >
      <div className="animate-kb-slide w-full max-w-md rounded-2xl border border-emerald-900 bg-[#0F1B15] p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="kb-auth-title" className="font-display text-lg font-bold text-white">
              {mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create fan account'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === 'login'
                ? 'Unlock over predictions and live moderated chat.'
                : 'New accounts are created with the fan role.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 transition hover:bg-emerald-950 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 flex gap-1 rounded-xl bg-[#08120D] p-1" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`min-h-[40px] flex-1 rounded-lg text-xs font-semibold transition ${
              mode === 'login' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className={`min-h-[40px] flex-1 rounded-lg text-xs font-semibold transition ${
              mode === 'signup' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label htmlFor="kb-name" className="block text-xs font-medium text-slate-300">
                Full name
              </label>
              <input
                id="kb-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Virat Fan"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-emerald-900 bg-[#08120D] px-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          )}

          <div>
            <label htmlFor="kb-email" className="block text-xs font-medium text-slate-300">
              Email
            </label>
            <input
              id="kb-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@krikbuzz.live"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-emerald-900 bg-[#08120D] px-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label htmlFor="kb-password" className="block text-xs font-medium text-slate-300">
              Password
            </label>
            <input
              id="kb-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-emerald-900 bg-[#08120D] px-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/40 bg-red-950/60 px-3 py-2 text-xs text-red-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[46px] w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-[#052e16] transition hover:bg-emerald-400 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-60"
          >
            {submitting ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-4 space-y-2 rounded-xl border border-emerald-950 bg-[#0A140F] p-3 text-xs">
          <div className="text-slate-400">
            Test fan: <span className="font-mono-num text-emerald-300">fan@krikbuzz.live</span> /{' '}
            <span className="font-mono-num text-emerald-300">Fan@123</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => fillDemo('fan')}
              className="flex-1 min-h-[34px] rounded-lg border border-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-950"
            >
              Fill Fan Login
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin')}
              className="flex-1 min-h-[34px] rounded-lg border border-emerald-900 px-2.5 py-1 text-[11px] font-semibold text-slate-300 transition hover:bg-emerald-950 hover:text-white"
            >
              Fill Admin Login
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
