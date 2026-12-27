import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAdmin, requireAuth } from '../auth.js';
import { answerMatchQuestion, moderateChatMessage } from '../gemini.js';
import { checkChatRateLimit } from '../moderation.js';
import {
  computeBatsmenStats,
  computeBowlersStats,
  computeLeaderboard,
  computeScorecard,
  hasOverStarted,
  VALID_BUCKETS,
} from '../scoring.js';
import { simulateNextBall } from '../simulator.js';
import {
  addChatMessage,
  addPrediction,
  getBallsSince,
  getMatch,
  listMatches,
} from '../store.js';
import { broadcastToMatch } from '../ws.js';

const router = Router();
const MATCH_ID_REGEX = /^[a-zA-Z0-9_-]{1,40}$/;

function resolveMatchOr404(req, res) {
  const matchId = String(req.params.id || '').trim();
  if (!MATCH_ID_REGEX.test(matchId)) {
    res.status(400).json({ error: 'Invalid match id.' });
    return null;
  }
  const match = getMatch(matchId);
  if (!match) {
    res.status(404).json({ error: `Match "${matchId}" not found.` });
    return null;
  }
  return match;
}

// 3. GET /api/matches -> list of matches, always including active "demo"
router.get('/', (_req, res) => {
  return res.json(listMatches());
});

// Helper: GET /api/matches/:id -> detailed live snapshot
router.get('/:id', (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  const scorecard = computeScorecard(match.balls, match.innings);
  const batsmen = computeBatsmenStats(match.balls, match.innings);
  const bowlers = computeBowlersStats(match.balls, match.innings);

  return res.json({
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
    legalBallsInOver: match.legalBallsInOver,
    target: match.target,
    lastResult: match.lastResult,
    inningsSummaries: match.inningsSummaries,
    scorecard,
    batsmen,
    bowlers,
    latestSeq: match.balls.length > 0 ? match.balls[match.balls.length - 1].seq : 0,
    cycleCount: match.cycleCount || 1,
  });
});

// 4. GET /api/matches/:id/balls?since=<seq> -> { balls: [...] } sorted ascending by seq
router.get('/:id/balls', (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  const rawSince = req.query.since === undefined ? '0' : String(req.query.since);
  const since = Number.parseInt(rawSince, 10);
  if (!Number.isFinite(since) || since < 0) {
    return res.status(400).json({ error: 'Query parameter "since" must be a non-negative integer.' });
  }

  const balls = getBallsSince(match, since);
  return res.json({ balls });
});

// 6. POST /api/matches/:id/predictions (auth required)
router.post('/:id/predictions', requireAuth, (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  const innings = Number(req.body?.innings);
  const over = Number(req.body?.over);
  const bucket = typeof req.body?.bucket === 'string' ? req.body.bucket.trim() : '';

  if (!Number.isInteger(innings) || innings < 1 || innings > 2) {
    return res.status(400).json({ error: 'Field "innings" must be integer 1 or 2.' });
  }
  if (!Number.isInteger(over) || over < 1 || over > 20) {
    return res.status(400).json({ error: 'Field "over" must be an integer between 1 and 20.' });
  }
  if (!VALID_BUCKETS.includes(bucket)) {
    return res.status(400).json({ error: 'Field "bucket" must be one of "0-5", "6-10", or "11+".' });
  }

  if (hasOverStarted(match, innings, over)) {
    return res.status(400).json({
      error: `Predictions are closed for Innings ${innings}, Over ${over} because it has already started.`,
    });
  }

  const duplicate = match.predictions.find(
    (p) => p.userId === req.user.id && p.innings === innings && p.over === over
  );
  if (duplicate) {
    return res.status(409).json({
      error: `You have already submitted a prediction for Innings ${innings}, Over ${over}.`,
    });
  }

  const prediction = {
    id: `pred_${crypto.randomUUID().slice(0, 8)}`,
    matchId: match.id,
    userId: req.user.id,
    userName: req.user.name,
    innings,
    over,
    bucket,
    scored: false,
    pointsAwarded: 0,
    exact: false,
    actualRuns: null,
    actualBucket: null,
    createdAt: new Date().toISOString(),
  };

  addPrediction(match, prediction);
  return res.status(201).json({ prediction });
});

// Helper: GET /api/matches/:id/predictions/me (auth required)
router.get('/:id/predictions/me', requireAuth, (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  const mine = match.predictions
    .filter((p) => p.userId === req.user.id)
    .sort((a, b) => {
      if (b.innings !== a.innings) return b.innings - a.innings;
      return b.over - a.over;
    });

  return res.json({ predictions: mine });
});

// 7. GET /api/matches/:id/leaderboard -> sorted array of { userId, name, points, correctCount }
router.get('/:id/leaderboard', (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  return res.json(computeLeaderboard(match));
});

// Helper: GET /api/matches/:id/chat -> recent accepted chat history
router.get('/:id/chat', (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  return res.json({ messages: match.chat.slice(-80) });
});

// 8. POST /api/matches/:id/chat (auth required, 5 msgs / 10s, AI + regex moderation)
router.post('/:id/chat', requireAuth, async (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    return res.status(400).json({ error: 'Chat message text cannot be empty.' });
  }
  if (text.length > 400) {
    return res.status(400).json({ error: 'Chat message must be 400 characters or fewer.' });
  }

  const rate = checkChatRateLimit(req.user.id);
  if (!rate.allowed) {
    res.set('Retry-After', String(rate.retryAfterSeconds));
    return res.status(429).json({
      error: `Rate limit exceeded: max 5 messages per 10 seconds. Try again in ${rate.retryAfterSeconds}s.`,
    });
  }

  const verdict = await moderateChatMessage(text);
  if (!verdict.safe) {
    return res.status(422).json({
      error: verdict.reason || 'Message blocked by content moderation.',
      moderationSource: verdict.source,
    });
  }

  const chatMessage = {
    type: 'chat',
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    userName: req.user.name,
    text,
    timestamp: new Date().toISOString(),
  };

  addChatMessage(match, chatMessage);
  broadcastToMatch(match.id, chatMessage);

  return res.status(201).json(chatMessage);
});

// 9. POST /api/matches/:id/ask -> strictly grounded Q&A using ONLY stored match data JSON
router.post('/:id/ask', async (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question) {
    return res.status(400).json({ error: 'Please provide a non-empty question.' });
  }
  if (question.length > 500) {
    return res.status(400).json({ error: 'Question must be 500 characters or fewer.' });
  }

  const snapshot = {
    matchId: match.id,
    title: match.title,
    format: match.format,
    venue: match.venue,
    status: match.status,
    currentInnings: match.innings,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    target: match.target,
    inningsSummaries: match.inningsSummaries,
    scorecard: computeScorecard(match.balls, match.innings),
    batsmenStats: computeBatsmenStats(match.balls, match.innings),
    bowlersStats: computeBowlersStats(match.balls, match.innings),
    recentBalls: match.balls.slice(-24).map((b) => ({
      seq: b.seq,
      innings: b.innings,
      over: b.over,
      ballInOver: b.ballInOver,
      event: b.event,
      runs: b.runs,
      isWicket: b.isWicket,
      isLegal: b.isLegal,
      batsman: b.batsman,
      bowler: b.bowler,
      score: `${b.scorecard.runs}/${b.scorecard.wickets} (${b.scorecard.overs})`,
    })),
  };

  try {
    const answer = await answerMatchQuestion(question, snapshot);
    return res.json({ answer });
  } catch (err) {
    const status = err.statusCode === 503 ? 503 : 502;
    return res.status(status).json({
      error: err.message || 'Unable to answer question right now.',
    });
  }
});

// 10. POST /api/matches/:id/simulate -> admin role only (403 for fan)
router.post('/:id/simulate', requireAdmin, (req, res) => {
  const match = resolveMatchOr404(req, res);
  if (!match) return;

  const ball = simulateNextBall(match.id);
  return res.status(201).json({ ball });
});

export default router;
