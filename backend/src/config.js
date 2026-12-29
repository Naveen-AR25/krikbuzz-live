import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '..');

// Load backend/.env first, falling back silently to root process.env
dotenv.config({ path: path.join(backendRoot, '.env') });
dotenv.config();

// Ephemeral cryptographically random secret prevents hardcoded defaults if JWT_SECRET is unset
const ephemeralSecret = crypto.randomBytes(32).toString('hex');

function parseOrigins(raw) {
  const defaults = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://krikbuzz-live-eight-iota.vercel.app/'
  ];
  if (process.env.APP_URL) {
    defaults.push(process.env.APP_URL.replace(/\/+$/, ''));
  }
  if (!raw || typeof raw !== 'string') {
    return new Set(defaults);
  }
  const extra = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set([...defaults, ...extra]);
}

const resolvedDataDir = path.resolve(
  process.env.DATA_DIR
    ? path.isAbsolute(process.env.DATA_DIR)
      ? process.env.DATA_DIR
      : path.resolve(backendRoot, process.env.DATA_DIR)
    : path.join(backendRoot, 'data')
);

const intervalMs = Number.parseInt(process.env.SIMULATION_INTERVAL_MS || '3000', 10);

export const config = {
  port: Number.parseInt(process.env.PORT || '3001', 10),
  jwtSecret: process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : ephemeralSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  allowedOrigins: parseOrigins(process.env.CORS_ORIGINS),
  dataDir: resolvedDataDir,
  dbFile: path.join(resolvedDataDir, 'db.json'),
  simulationIntervalMs: Number.isFinite(intervalMs) && intervalMs >= 500 ? intervalMs : 3000,
  demoMatchId: 'demo',
  oversPerInnings: 20,
  maxWickets: 10,
  maxBallsStoredPerMatch: 600,
  maxChatStoredPerMatch: 200,
  commentaryTimeoutMs: 1500,
  moderationTimeoutMs: 2500,
  askTimeoutMs: 12000,
  chatRateLimitMax: 5,
  chatRateLimitWindowMs: 10_000,
};
