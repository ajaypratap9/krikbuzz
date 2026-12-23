export type UserRole = 'fan' | 'admin';
export type ExtraType = 'WD' | 'NB' | 'B' | 'LB';
export type WicketType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run_out'
  | 'stumped'
  | 'hit_wicket'
  | 'retired_hurt';
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type MatchFormat = 't10' | 't20' | 'odi';
export type MatchStatus = 'scheduled' | 'live' | 'innings_break' | 'completed';

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface TeamInfo {
  id: string;
  name: string;
  shortName: string;
  logoUrl?: string | null;
}

export interface PlayerRef {
  id: string;
  name: string;
  role?: 'batter' | 'bowler' | 'allrounder' | 'keeper';
}

export interface TeamRoster {
  team: TeamInfo;
  players: PlayerRef[];
  bowlingOrder: PlayerRef[];
}

export interface BatterInningsStats {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string | null;
  order: number;
}

export interface BowlerInningsStats {
  playerId: string;
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  dots: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overText: string;
  batterId: string;
  batterName: string;
  dismissalText: string;
}

export interface OverSummary {
  innings: 1 | 2;
  overNumber: number;
  runs: number;
  wickets: number;
  balls: string[];
  bowlerName: string;
}

export interface ExtrasBreakdown {
  total: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
}

export interface InningsScorecard {
  inningsNumber: 1 | 2;
  battingTeam: TeamInfo;
  bowlingTeam: TeamInfo;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: ExtrasBreakdown;
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  lastBowlerId: string | null;
  freeHit: boolean;
  currentOverBowlerRuns: number;
  currentOverRuns: number;
  currentOverWickets: number;
  currentOverBalls: string[];
  batters: BatterInningsStats[];
  bowlers: BowlerInningsStats[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
  isCompleted: boolean;
}

export interface ActiveSummarySnapshot {
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  battingTeamName: string;
  battingTeamShort: string;
  bowlingTeamName: string;
  bowlingTeamShort: string;
  striker: BatterInningsStats | null;
  nonStriker: BatterInningsStats | null;
  bowler: BowlerInningsStats | null;
  recentBalls: string[];
  freeHit: boolean;
}

export interface MatchScoreboard {
  matchId: string;
  cycle: number;
  title: string;
  venue: string | null;
  format: MatchFormat;
  maxOvers: number;
  status: MatchStatus;
  currentInnings: 1 | 2;
  currentOver: number;
  predictableInnings: 1 | 2;
  predictableOver: number;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  winProbability: {
    home: number;
    away: number;
  };
  innings: InningsScorecard[];
  activeSummary: ActiveSummarySnapshot;
}

export interface DeliveryInput {
  runs?: number;
  runsOffBat?: number;
  extraType?: ExtraType | null;
  extraRuns?: number;
  isWicket?: boolean;
  wicketType?: WicketType;
  dismissedRole?: 'striker' | 'nonStriker';
  fielderName?: string;
}

export interface BallEvent {
  seq: number;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  runs: number;
  runsOffBat: number;
  extraType: ExtraType | null;
  extraRuns: number;
  isLegal: boolean;
  isWicket: boolean;
  wicketType: WicketType | null;
  dismissedBatterId: string | null;
  dismissedBatterName: string | null;
  dismissalText: string | null;
  batsmanId: string;
  batsmanName: string;
  nonStrikerId: string | null;
  nonStrikerName: string | null;
  bowlerId: string;
  bowlerName: string;
  isFreeHit: boolean;
  label: string;
  commentary: string | null;
  scoreboard: MatchScoreboard;
  createdAt: string;
}

export interface MatchOverview {
  id: string;
  title: string;
  format: MatchFormat;
  maxOvers: number;
  cycle: number;
  lastSeq: number;
  status: MatchStatus;
  teamA: TeamInfo;
  teamB: TeamInfo;
  venue: string | null;
  scoreboard: MatchScoreboard;
  updatedAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  summary: string;
  highlights: string[];
  createdAt: string;
}

export type WSServerMessage =
  | {
      type: 'snapshot';
      match: MatchOverview;
      scoreboard: MatchScoreboard;
      recentBalls: BallEvent[];
      recentChat: ChatMessage[];
      leaderboard: LeaderboardEntry[];
      inningsSummaries: InningsSummaryRecord[];
      instanceId?: string;
    }
  | ({
      type: 'ball';
    } & BallEvent)
  | {
      type: 'commentary';
      seq: number;
      matchId: string;
      commentary: string;
    }
  | {
      type: 'chat';
      matchId: string;
      message: ChatMessage;
    }
  | {
      type: 'prediction_scored';
      matchId: string;
      innings: 1 | 2;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucket;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      leaderboard: LeaderboardEntry[];
    }
  | {
      type: 'innings_summary';
      matchId: string;
      innings: 1 | 2;
      summary: string;
      highlights: string[];
    }
  | {
      type: 'match_reset';
      matchId: string;
      cycle: number;
      match: MatchOverview;
      scoreboard: MatchScoreboard;
    }
  | {
      type: 'pong';
      ts: number;
    };

// BigBallsData canonical cricket integration shapes
export interface RealCricketSeries {
  id: string;
  name: string;
  match_count: number;
  first_match: string | null;
  latest_match: string | null;
}

export interface RealCricketMatch {
  id: string;
  sport: string;
  league: string | null;
  home: { id: string | null; name: string | null; short_name: string | null; logo_url: string | null };
  away: { id: string | null; name: string | null; short_name: string | null; logo_url: string | null };
  kickoff_utc: string;
  status: string;
  score: { home: number | null; away: number | null } | null;
  linescore?: { home?: number[]; away?: number[] } | null;
}

export interface RealCricketMatchState {
  match_id: string;
  live: boolean;
  match_status: string;
  available: boolean;
  state: {
    innings_number: number;
    batting_team: { id: string; name: string | null } | null;
    overs_bowled: number;
    runs_scored: number;
    wickets_fallen: number;
    current_run_rate: number | null;
    target: number | null;
    required_run_rate: number | null;
    recorded_at: string;
  } | null;
}

export interface RealCricketPlayerProfile {
  id: string;
  name: string;
  career: {
    matches: number;
    first_match: string | null;
    last_match: string | null;
    formats: string[];
  };
  batting: Record<string, unknown>;
  bowling: Record<string, unknown>;
  by_format: Array<{
    format: string;
    batting: Record<string, unknown>;
    bowling: Record<string, unknown>;
  }>;
}
