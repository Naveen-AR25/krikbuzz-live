export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface Scorecard {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
}

export interface BallEvent {
  type?: 'ball';
  seq: number;
  matchId: string;
  innings: number;
  over: number;
  ballInOver: number;
  runs: number;
  isWicket: boolean;
  isLegal: boolean;
  event: '0' | '1' | '2' | '4' | '6' | 'W' | 'WD' | 'NB';
  batsman: string;
  bowler: string;
  commentary: string;
  scorecard: Scorecard;
  timestamp: string;
  aiEnhanced?: boolean;
}

export interface BatsmanStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  dismissed: boolean;
  strikeRate: number;
}

export interface BowlerStat {
  name: string;
  overs: string;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface MatchSnapshot {
  id: string;
  title: string;
  format: string;
  venue: string;
  status: string;
  teams: {
    home: { code: string; name: string };
    away: { code: string; name: string };
  };
  battingTeam: string;
  bowlingTeam: string;
  innings: number;
  currentOver: number;
  legalBallsInOver: number;
  target: number | null;
  lastResult: string | null;
  inningsSummaries: Record<string, Scorecard & { team: string }>;
  scorecard: Scorecard;
  batsmen: BatsmanStat[];
  bowlers: BowlerStat[];
  latestSeq: number;
  cycleCount: number;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  points: number;
  correctCount: number;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  innings: number;
  over: number;
  bucket: '0-5' | '6-10' | '11+';
  scored: boolean;
  pointsAwarded: number;
  exact: boolean;
  actualRuns: number | null;
  actualBucket: string | null;
  createdAt: string;
}

export interface ChatMessage {
  type?: 'chat';
  id: string;
  userName: string;
  text: string;
  timestamp: string;
}

export type ActiveTab = 'live' | 'predictions' | 'chat' | 'ask';
