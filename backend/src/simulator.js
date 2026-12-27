import { config } from './config.js';
import { generateBallCommentary } from './gemini.js';
import {
  bucketForRuns,
  computeLeaderboard,
  computeScorecard,
  scorePredictionBucket,
} from './scoring.js';
import {
  appendBall,
  getMatch,
  resetMatchInningsLoop,
  scheduleSave,
  updateBallCommentary,
} from './store.js';
import { broadcastToMatch } from './ws.js';

// Realistic weighted T20 delivery distribution
const DELIVERY_OUTCOMES = [
  { event: '0', runs: 0, isWicket: false, isLegal: true, weight: 28 },
  { event: '1', runs: 1, isWicket: false, isLegal: true, weight: 32 },
  { event: '2', runs: 2, isWicket: false, isLegal: true, weight: 12 },
  { event: '4', runs: 4, isWicket: false, isLegal: true, weight: 13 },
  { event: '6', runs: 6, isWicket: false, isLegal: true, weight: 6 },
  { event: 'W', runs: 0, isWicket: true, isLegal: true, weight: 4.5 },
  { event: 'WD', runs: 1, isWicket: false, isLegal: false, weight: 3 },
  { event: 'NB', runs: 1, isWicket: false, isLegal: false, weight: 1.5 },
];

const TOTAL_WEIGHT = DELIVERY_OUTCOMES.reduce((sum, item) => sum + item.weight, 0);

const FALLBACK_TEMPLATES = {
  '0': (bat, bowl) => `Good length from ${bowl}, ${bat} defends solidly with no run.`,
  '1': (bat, bowl) => `${bat} works ${bowl} into the gap for a brisk single.`,
  '2': (bat, bowl) => `Crisp placement from ${bat} off ${bowl}, easy pair taken.`,
  '4': (bat, bowl) => `FOUR! ${bat} threads ${bowl} through the covers to the rope.`,
  '6': (bat, bowl) => `SIX! ${bat} launches ${bowl} high over long-on into the stands!`,
  W: (bat, bowl) => `WICKET! ${bowl} strikes and sends ${bat} walking back!`,
  WD: (bat, bowl) => `Wide ball from ${bowl}, drifting outside the guideline. Extra run.`,
  NB: (bat, bowl) => `No-ball! ${bowl} oversteps the crease, giving ${bat} a free run.`,
};

let simulatorTimer = null;

function pickOutcome() {
  let roll = Math.random() * TOTAL_WEIGHT;
  for (const outcome of DELIVERY_OUTCOMES) {
    roll -= outcome.weight;
    if (roll <= 0) return outcome;
  }
  return DELIVERY_OUTCOMES[1];
}

function getBattingSquad(match) {
  return match.battingTeam === match.teamA.code ? match.teamA : match.teamB;
}

function getBowlingSquad(match) {
  return match.bowlingTeam === match.teamA.code ? match.teamA : match.teamB;
}

function scorePendingPredictionsForOver(match, innings, over) {
  const overBalls = match.balls.filter((b) => b.innings === innings && b.over === over);
  if (overBalls.length === 0) return 0;

  const runsInOver = overBalls.reduce((sum, b) => sum + b.runs, 0);
  const actualBucket = bucketForRuns(runsInOver);

  let scoredCount = 0;
  for (const pred of match.predictions) {
    if (pred.innings === innings && pred.over === over && !pred.scored) {
      const result = scorePredictionBucket(pred.bucket, actualBucket);
      pred.scored = true;
      pred.actualRuns = runsInOver;
      pred.actualBucket = actualBucket;
      pred.pointsAwarded = result.points;
      pred.exact = result.exact;
      pred.scoredAt = new Date().toISOString();
      scoredCount += 1;
    }
  }

  if (scoredCount > 0) {
    scheduleSave();
    broadcastToMatch(match.id, {
      type: 'over_complete',
      matchId: match.id,
      innings,
      over,
      runsInOver,
      actualBucket,
      scoredCount,
      leaderboard: computeLeaderboard(match),
    });
  }

  return scoredCount;
}

/**
 * Generates, stores, and broadcasts one realistic cricket delivery immediately.
 * Fires non-blocking Gemini commentary right after broadcast.
 */
export function simulateNextBall(matchId = config.demoMatchId) {
  const match = getMatch(matchId);
  if (!match) return null;

  const battingSquad = getBattingSquad(match);
  const bowlingSquad = getBowlingSquad(match);

  const batsman =
    battingSquad.batters[match.strikerIndex % battingSquad.batters.length];
  const bowler =
    bowlingSquad.bowlers[match.bowlerIndex % bowlingSquad.bowlers.length];

  const outcome = pickOutcome();
  const deliveryOver = match.currentOver;
  const deliveryBallInOver = outcome.isLegal
    ? match.legalBallsInOver + 1
    : match.legalBallsInOver;

  const seq = match.nextSeq;
  match.nextSeq += 1;

  const fallbackCommentary = FALLBACK_TEMPLATES[outcome.event](batsman, bowler);

  // Append provisional ball so computeScorecard reflects the delivery accurately
  const provisionalBall = {
    seq,
    matchId: match.id,
    innings: match.innings,
    over: deliveryOver,
    ballInOver: deliveryBallInOver,
    runs: outcome.runs,
    isWicket: outcome.isWicket,
    isLegal: outcome.isLegal,
    event: outcome.event,
    batsman,
    bowler,
    commentary: fallbackCommentary,
    scorecard: { runs: 0, wickets: 0, overs: '0.0', runRate: 0 },
    timestamp: new Date().toISOString(),
  };

  appendBall(match, provisionalBall);
  const scorecard = computeScorecard(match.balls, match.innings);
  provisionalBall.scorecard = scorecard;

  // 1. Broadcast ball IMMEDIATELY (never block on Gemini)
  broadcastToMatch(match.id, {
    type: 'ball',
    ...provisionalBall,
  });

  // 2. Non-blocking async AI commentary update (1.5s timeout fallback)
  const snapshotContext = {
    title: match.title,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
  };
  generateBallCommentary(provisionalBall, snapshotContext)
    .then((aiLine) => {
      if (!aiLine) return;
      const updated = updateBallCommentary(match.id, seq, aiLine);
      if (updated) {
        broadcastToMatch(match.id, {
          type: 'commentary',
          seq,
          matchId: match.id,
          commentary: aiLine,
        });
      }
    })
    .catch(() => {
      // Silently preserve fallback commentary so feed is never disrupted
    });

  // 3. Advance crease, strike rotation, over counter, and innings transitions
  if (outcome.isWicket) {
    match.strikerIndex = match.nextBatterIndex;
    match.nextBatterIndex += 1;
  } else if (outcome.runs % 2 === 1 && outcome.isLegal) {
    const prevStriker = match.strikerIndex;
    match.strikerIndex = match.nonStrikerIndex;
    match.nonStrikerIndex = prevStriker;
  }

  let overFinished = false;
  if (outcome.isLegal) {
    match.legalBallsInOver += 1;
    if (match.legalBallsInOver >= 6) {
      overFinished = true;
      match.legalBallsInOver = 0;
      match.currentOver += 1;
      match.bowlerIndex = (match.bowlerIndex + 1) % bowlingSquad.bowlers.length;
      // Rotate strike at end of over
      const prevStriker = match.strikerIndex;
      match.strikerIndex = match.nonStrikerIndex;
      match.nonStrikerIndex = prevStriker;
    }
  }

  if (overFinished) {
    scorePendingPredictionsForOver(match, match.innings, deliveryOver);
  }

  // Check innings completion conditions
  const oversComplete = match.currentOver > config.oversPerInnings;
  const allOut = scorecard.wickets >= config.maxWickets;
  const targetChased =
    match.innings === 2 && match.target !== null && scorecard.runs >= match.target;

  if (oversComplete || allOut || targetChased) {
    if (!overFinished) {
      scorePendingPredictionsForOver(match, match.innings, deliveryOver);
    }

    match.inningsSummaries[String(match.innings)] = {
      team: match.battingTeam,
      ...scorecard,
    };

    if (match.innings === 1) {
      // Transition seamlessly to 2nd innings chase
      match.target = scorecard.runs + 1;
      match.innings = 2;
      const oldBatting = match.battingTeam;
      match.battingTeam = match.bowlingTeam;
      match.bowlingTeam = oldBatting;
      match.strikerIndex = 0;
      match.nonStrikerIndex = 1;
      match.nextBatterIndex = 2;
      match.bowlerIndex = 0;
      match.legalBallsInOver = 0;
      match.currentOver = 1;
      match.lastResult = `Innings break: ${match.bowlingTeam} posted ${scorecard.runs}/${scorecard.wickets}. Target ${match.target}.`;
    } else {
      // End of match -> loop cleanly into a brand-new cycle so "demo" never dies
      const summary = targetChased
        ? `${match.battingTeam} won by ${config.maxWickets - scorecard.wickets} wickets!`
        : scorecard.runs === match.target - 1
          ? 'Match tied! Starting fresh showcase.'
          : `${match.bowlingTeam} won by ${match.target - 1 - scorecard.runs} runs!`;
      resetMatchInningsLoop(match, summary);
    }
  }

  scheduleSave();
  return provisionalBall;
}

export function startSimulator(matchId = config.demoMatchId) {
  if (simulatorTimer) return;
  const match = getMatch(matchId);
  // Seed initial opening balls if starting from completely blank DB so first visitors see action
  if (match && match.balls.length === 0) {
    simulateNextBall(matchId);
    simulateNextBall(matchId);
  }
  simulatorTimer = setInterval(() => {
    try {
      simulateNextBall(matchId);
    } catch (err) {
      console.error('[simulator] Failed to generate ball:', err.message);
    }
  }, config.simulationIntervalMs);
  if (typeof simulatorTimer.unref === 'function') {
    simulatorTimer.unref();
  }
}

export function stopSimulator() {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
}
