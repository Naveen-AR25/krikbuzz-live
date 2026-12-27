import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { hashPassword } from './auth.js';
import { computeScorecard } from './scoring.js';

export const DEFAULT_TEAMS = {
  demo: {
    id: 'demo',
    title: 'India vs Australia · T20 Showcase',
    format: 'T20',
    venue: 'Wankhede Stadium, Mumbai',
    teamA: {
      code: 'IND',
      name: 'India',
      batters: [
        'Rohit Sharma',
        'Yashasvi Jaiswal',
        'Virat Kohli',
        'Suryakumar Yadav',
        'Rishabh Pant',
        'Hardik Pandya',
        'Ravindra Jadeja',
        'Axar Patel',
        'Jasprit Bumrah',
        'Arshdeep Singh',
        'Kuldeep Yadav',
      ],
      bowlers: [
        'Jasprit Bumrah',
        'Arshdeep Singh',
        'Hardik Pandya',
        'Kuldeep Yadav',
        'Axar Patel',
        'Ravindra Jadeja',
      ],
    },
    teamB: {
      code: 'AUS',
      name: 'Australia',
      batters: [
        'Travis Head',
        'Mitchell Marsh',
        'Glenn Maxwell',
        'Marcus Stoinis',
        'Josh Inglis',
        'Tim David',
        'Matthew Wade',
        'Pat Cummins',
        'Mitchell Starc',
        'Adam Zampa',
        'Josh Hazlewood',
      ],
      bowlers: [
        'Mitchell Starc',
        'Josh Hazlewood',
        'Pat Cummins',
        'Adam Zampa',
        'Marcus Stoinis',
        'Glenn Maxwell',
      ],
    },
  },
};

function createEmptyMatch(template) {
  return {
    id: template.id,
    title: template.title,
    format: template.format,
    venue: template.venue,
    status: 'LIVE',
    teamA: template.teamA,
    teamB: template.teamB,
    innings: 1,
    target: null,
    battingTeam: template.teamA.code,
    bowlingTeam: template.teamB.code,
    inningsSummaries: {},
    nextSeq: 1,
    strikerIndex: 0,
    nonStrikerIndex: 1,
    nextBatterIndex: 2,
    bowlerIndex: 0,
    legalBallsInOver: 0,
    currentOver: 1,
    cycleCount: 1,
    lastResult: null,
    balls: [],
    predictions: [],
    chat: [],
  };
}

let state = {
  users: [],
  matches: {},
};

let saveTimer = null;
let initialized = false;

function ensureDataDirSafe() {
  if (!fs.existsSync(config.dataDir)) {
    fs.mkdirSync(config.dataDir, { recursive: true });
  }
}

function resolveDbPathSafe() {
  const base = path.resolve(config.dataDir);
  const resolved = path.resolve(config.dbFile);
  if (!resolved.startsWith(base + path.sep)) {
    throw new Error('Resolved database path escapes configured DATA_DIR.');
  }
  return resolved;
}

/**
 * Atomic JSON write (temp file -> rename) so restarts or crashes never corrupt db.json.
 */
export function saveNow() {
  try {
    ensureDataDirSafe();
    const dbPath = resolveDbPathSafe();
    const tmpPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, dbPath);
  } catch (err) {
    console.error('[store] Failed to persist db.json:', err.message);
  }
}

/**
 * Debounced auto-save so bursts of balls/chat/predictions flush swiftly without disk thrashing.
 */
export function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 400);
  if (typeof saveTimer.unref === 'function') {
    saveTimer.unref();
  }
}

function loadFromDisk() {
  try {
    const dbPath = resolveDbPathSafe();
    if (!fs.existsSync(dbPath)) return false;
    const raw = fs.readFileSync(dbPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return false;
    state = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      matches: parsed.matches && typeof parsed.matches === 'object' ? parsed.matches : {},
    };
    return true;
  } catch (err) {
    console.warn('[store] Could not read existing db.json, starting fresh:', err.message);
    return false;
  }
}

async function seedDefaultUsers() {
  const existingAdmin = state.users.find((u) => u.email.toLowerCase() === 'admin@krikbuzz.live');
  if (!existingAdmin) {
    state.users.push({
      id: 'user-admin-seed',
      email: 'admin@krikbuzz.live',
      name: 'Match Admin',
      role: 'admin',
      passwordHash: await hashPassword('Admin@123'),
      createdAt: new Date().toISOString(),
    });
  }

  const existingFan = state.users.find((u) => u.email.toLowerCase() === 'fan@krikbuzz.live');
  if (!existingFan) {
    state.users.push({
      id: 'user-fan-seed',
      email: 'fan@krikbuzz.live',
      name: 'Demo Fan',
      role: 'fan',
      passwordHash: await hashPassword('Fan@123'),
      createdAt: new Date().toISOString(),
    });
  }
}

function ensureDemoMatch() {
  if (!state.matches[config.demoMatchId]) {
    state.matches[config.demoMatchId] = createEmptyMatch(DEFAULT_TEAMS.demo);
  }
  const demo = state.matches[config.demoMatchId];
  // Guarantee expected properties exist if restoring older db.json snapshot
  demo.status = demo.status || 'LIVE';
  demo.innings = Number.isInteger(demo.innings) && demo.innings >= 1 ? demo.innings : 1;
  demo.balls = Array.isArray(demo.balls) ? demo.balls : [];
  demo.predictions = Array.isArray(demo.predictions) ? demo.predictions : [];
  demo.chat = Array.isArray(demo.chat) ? demo.chat : [];
  demo.inningsSummaries = demo.inningsSummaries && typeof demo.inningsSummaries === 'object' ? demo.inningsSummaries : {};
  if (!Number.isInteger(demo.nextSeq) || demo.nextSeq < 1) {
    const maxSeq = demo.balls.reduce((max, b) => Math.max(max, b.seq || 0), 0);
    demo.nextSeq = maxSeq + 1;
  }
}

export async function initStore() {
  if (initialized) return state;
  loadFromDisk();
  await seedDefaultUsers();
  ensureDemoMatch();
  initialized = true;
  saveNow();
  return state;
}

export function findUserByEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  return state.users.find((u) => u.email.toLowerCase() === normalized) || null;
}

export function findUserById(id) {
  return state.users.find((u) => u.id === id) || null;
}

export function createUser({ email, name, passwordHash, role = 'fan' }) {
  const user = {
    id: `usr_${crypto.randomUUID().slice(0, 8)}`,
    email: email.trim().toLowerCase(),
    name: name.trim(),
    role,
    passwordHash,
    createdAt: new Date().toISOString(),
  };
  state.users.push(user);
  scheduleSave();
  return user;
}

export function getMatch(matchId) {
  return state.matches[matchId] || null;
}

export function listMatches() {
  return Object.values(state.matches).map((match) => {
    const scorecard = computeScorecard(match.balls, match.innings);
    return {
      id: match.id,
      title: match.title,
      format: match.format,
      venue: match.venue,
      status: match.status,
      teams: {
        home: { code: match.teamA.code, name: match.teamA.name },
        away: { code: match.teamB.code, name: match.teamB.name },
      },
      battingTeam: match.battingTeam,
      bowlingTeam: match.bowlingTeam,
      innings: match.innings,
      currentOver: match.currentOver,
      target: match.target,
      scorecard,
      inningsSummaries: match.inningsSummaries,
      lastResult: match.lastResult,
      ballCount: match.balls.length,
      latestSeq: match.balls.length > 0 ? match.balls[match.balls.length - 1].seq : 0,
      cycleCount: match.cycleCount || 1,
    };
  });
}

export function getBallsSince(match, sinceSeq = 0) {
  return match.balls
    .filter((ball) => ball.seq > sinceSeq)
    .sort((a, b) => a.seq - b.seq);
}

export function appendBall(match, ball) {
  match.balls.push(ball);
  if (match.balls.length > config.maxBallsStoredPerMatch) {
    // Trim oldest balls from memory/disk while keeping monotonic seq intact
    match.balls.splice(0, match.balls.length - config.maxBallsStoredPerMatch);
  }
  scheduleSave();
}

export function updateBallCommentary(matchId, seq, commentary) {
  const match = state.matches[matchId];
  if (!match) return null;
  const ball = match.balls.find((b) => b.seq === seq);
  if (!ball) return null;
  ball.commentary = commentary;
  scheduleSave();
  return ball;
}

export function addPrediction(match, prediction) {
  match.predictions.push(prediction);
  scheduleSave();
}

export function addChatMessage(match, msg) {
  match.chat.push(msg);
  if (match.chat.length > config.maxChatStoredPerMatch) {
    match.chat.splice(0, match.chat.length - config.maxChatStoredPerMatch);
  }
  scheduleSave();
}

export function resetMatchInningsLoop(match, summaryNote) {
  // Preserve monotonic seq numbers so connected WebSocket clients never see duplicate/regressed seqs
  const preservedSeq = match.nextSeq;
  const preservedCycle = (match.cycleCount || 1) + 1;
  const preservedChat = match.chat.slice(-50);
  const preservedPredictions = match.predictions;

  match.innings = 1;
  match.target = null;
  match.battingTeam = match.teamA.code;
  match.bowlingTeam = match.teamB.code;
  match.inningsSummaries = {};
  match.strikerIndex = 0;
  match.nonStrikerIndex = 1;
  match.nextBatterIndex = 2;
  match.bowlerIndex = 0;
  match.legalBallsInOver = 0;
  match.currentOver = 1;
  match.cycleCount = preservedCycle;
  match.lastResult = summaryNote;
  match.balls = [];
  match.predictions = preservedPredictions.slice(-200);
  match.chat = preservedChat;
  match.nextSeq = preservedSeq;
  scheduleSave();
}
