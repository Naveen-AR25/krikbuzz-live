export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

const BUCKET_INDEX = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

/**
 * Formats legal ball count into standard cricket overs notation (e.g., 22 -> "3.4").
 */
export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const remainder = safeBalls % 6;
  return `${completedOvers}.${remainder}`;
}

/**
 * Computes scorecard totals accurately using legal balls only for overs & run rate.
 */
export function computeScorecard(balls, innings) {
  const inningsBalls = balls.filter((b) => b.innings === innings);
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const ball of inningsBalls) {
    runs += ball.runs;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegal) legalBalls += 1;
  }

  const oversDecimal = legalBalls / 6;
  const runRate = oversDecimal > 0 ? Number((runs / oversDecimal).toFixed(2)) : 0;

  return {
    runs,
    wickets,
    overs: formatOvers(legalBalls),
    runRate,
  };
}

/**
 * Computes per-batsman batting stats for a given innings from stored ball records.
 */
export function computeBatsmenStats(balls, innings) {
  const stats = new Map();

  for (const ball of balls) {
    if (ball.innings !== innings) continue;
    if (!stats.has(ball.batsman)) {
      stats.set(ball.batsman, {
        name: ball.batsman,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissed: false,
      });
    }
    const row = stats.get(ball.batsman);
    const batRuns = ball.event === 'WD' || ball.event === 'NB' ? Math.max(0, ball.runs - 1) : ball.runs;
    row.runs += batRuns;
    if (ball.event !== 'WD') {
      row.balls += 1;
    }
    if (ball.event === '4') row.fours += 1;
    if (ball.event === '6') row.sixes += 1;
    if (ball.isWicket) row.dismissed = true;
  }

  return Array.from(stats.values()).map((row) => ({
    ...row,
    strikeRate: row.balls > 0 ? Number(((row.runs / row.balls) * 100).toFixed(1)) : 0,
  }));
}

/**
 * Computes per-bowler bowling stats for a given innings from stored ball records.
 */
export function computeBowlersStats(balls, innings) {
  const stats = new Map();

  for (const ball of balls) {
    if (ball.innings !== innings) continue;
    if (!stats.has(ball.bowler)) {
      stats.set(ball.bowler, {
        name: ball.bowler,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      });
    }
    const row = stats.get(ball.bowler);
    row.runsConceded += ball.runs;
    if (ball.isLegal) row.legalBalls += 1;
    if (ball.isWicket) row.wickets += 1;
    if (ball.event === 'WD') row.wides += 1;
    if (ball.event === 'NB') row.noBalls += 1;
  }

  return Array.from(stats.values()).map((row) => {
    const oversDecimal = row.legalBalls / 6;
    return {
      name: row.name,
      overs: formatOvers(row.legalBalls),
      runs: row.runsConceded,
      wickets: row.wickets,
      wides: row.wides,
      noBalls: row.noBalls,
      economy: oversDecimal > 0 ? Number((row.runsConceded / oversDecimal).toFixed(2)) : 0,
    };
  });
}

/**
 * Maps total runs scored in an over to its prediction bucket.
 */
export function bucketForRuns(runsInOver) {
  if (runsInOver <= 5) return '0-5';
  if (runsInOver <= 10) return '6-10';
  return '11+';
}

/**
 * Scores a prediction against the actual over bucket:
 * - 10 points for exact match
 * - 3 points for adjacent bucket ("0-5" <-> "6-10" <-> "11+")
 * - 0 points otherwise
 */
export function scorePredictionBucket(predictedBucket, actualBucket) {
  const predIdx = BUCKET_INDEX[predictedBucket];
  const actualIdx = BUCKET_INDEX[actualBucket];
  if (predIdx === undefined || actualIdx === undefined) {
    return { points: 0, exact: false };
  }
  const distance = Math.abs(predIdx - actualIdx);
  if (distance === 0) return { points: 10, exact: true };
  if (distance === 1) return { points: 3, exact: false };
  return { points: 0, exact: false };
}

/**
 * Determines whether a given (innings, over) has already started in the match.
 * Overs are 1-indexed (over 1 = balls 0.1..0.6).
 */
export function hasOverStarted(match, innings, over) {
  if (innings < match.innings) return true;
  if (innings > match.innings) return false;
  return match.balls.some((b) => b.innings === innings && b.over === over);
}

/**
 * Returns sorted leaderboard rows for a match.
 */
export function computeLeaderboard(match) {
  const totals = new Map();

  for (const pred of match.predictions) {
    if (!pred.scored) continue;
    if (!totals.has(pred.userId)) {
      totals.set(pred.userId, {
        userId: pred.userId,
        name: pred.userName,
        points: 0,
        correctCount: 0,
      });
    }
    const row = totals.get(pred.userId);
    row.points += pred.pointsAwarded;
    if (pred.exact) row.correctCount += 1;
  }

  return Array.from(totals.values()).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.name.localeCompare(b.name);
  });
}
