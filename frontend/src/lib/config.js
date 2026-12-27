const trimTrailingSlash = (value) => String(value || '').trim().replace(/\/+$/, '');

const envApiUrl = trimTrailingSlash(import.meta.env.VITE_API_URL);
const envWsUrl = trimTrailingSlash(import.meta.env.VITE_WS_URL);

/**
 * Resolves the REST backend base URL.
 * Uses VITE_API_URL when provided; otherwise falls back to current origin for same-host deployments.
 */
export const API_URL =
  envApiUrl ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3001');

/**
 * Resolves the WebSocket backend base URL.
 * Uses VITE_WS_URL when provided; otherwise derives ws:// or wss:// from the current origin.
 */
export const WS_URL =
  envWsUrl ||
  (typeof window !== 'undefined'
    ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`
    : 'ws://localhost:3001');

export const MATCH_ID = 'demo';

/**
 * Maps ball event codes to high-contrast colored pill badge classes.
 * Contract: 4=blue, 6=green, W=red, 0=gray.
 */
export function getBallBadgeClasses(event) {
  switch (event) {
    case '4':
      return 'bg-blue-600 text-white border-blue-400/50';
    case '6':
      return 'bg-emerald-600 text-white border-emerald-400/50';
    case 'W':
      return 'bg-red-600 text-white border-red-400/50';
    case '0':
      return 'bg-slate-700 text-slate-200 border-slate-600/80';
    case 'WD':
    case 'NB':
      return 'bg-amber-600/90 text-amber-50 border-amber-400/50';
    default:
      return 'bg-[#173024] text-emerald-100 border-emerald-800/80';
  }
}
