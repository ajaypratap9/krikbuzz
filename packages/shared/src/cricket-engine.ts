import type {
  ActiveSummarySnapshot,
  BallEvent,
  BatterInningsStats,
  BowlerInningsStats,
  DeliveryInput,
  ExtraType,
  InningsScorecard,
  MatchFormat,
  MatchScoreboard,
  PlayerRef,
  PredictionBucket,
  TeamRoster,
  WicketType,
} from './types.js';

const BUCKET_ORDER: readonly PredictionBucket[] = ['0-5', '6-10', '11+'];

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completed = Math.floor(safe / 6);
  const rem = safe % 6;
  return `${completed}.${rem}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function calculateStrikeRate(runs: number, balls: number): number {
  if (balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(2));
}

export function calculateEconomy(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = bucketForRuns(actualRuns);
  const diff = Math.abs(BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actualBucket));
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function isOverLockedForPrediction(
  params: {
    status: string;
    currentInnings: 1 | 2;
    currentInningsLegalBalls: number;
    startedOversInInnings: number[];
    maxOvers: number;
  },
  requestedInnings: number,
  requestedOver: number,
): { locked: boolean; reason?: string } {
  if (requestedOver < 1 || requestedOver > params.maxOvers) {
    return { locked: true, reason: `Over must be between 1 and ${params.maxOvers}` };
  }
  if (params.status === 'completed') {
    return { locked: true, reason: 'Match has already completed' };
  }
  if (requestedInnings < params.currentInnings) {
    return { locked: true, reason: `Innings ${requestedInnings} has already ended` };
  }
  if (requestedInnings === params.currentInnings) {
    if (params.status === 'innings_break') {
      return { locked: true, reason: `Innings ${requestedInnings} has already ended` };
    }
    const completedOvers = Math.floor(params.currentInningsLegalBalls / 6);
    if (requestedOver <= completedOvers) {
      return { locked: true, reason: `Over ${requestedOver} has already completed` };
    }
    if (params.startedOversInInnings.includes(requestedOver)) {
      return { locked: true, reason: `Over ${requestedOver} has already started` };
    }
  }
  return { locked: false };
}

export function createInitialInnings(
  inningsNumber: 1 | 2,
  battingRoster: TeamRoster,
  bowlingRoster: TeamRoster,
): InningsScorecard {
  const opener1 = battingRoster.players[0] ?? { id: 'bat-1', name: 'Batter 1' };
  const opener2 = battingRoster.players[1] ?? { id: 'bat-2', name: 'Batter 2' };
  const bowler1 = bowlingRoster.bowlingOrder[0] ?? bowlingRoster.players[bowlingRoster.players.length - 1] ?? {
    id: 'bowl-1',
    name: 'Bowler 1',
  };

  return {
    inningsNumber,
    battingTeam: battingRoster.team,
    bowlingTeam: bowlingRoster.team,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    extras: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    strikerId: opener1.id,
    nonStrikerId: opener2.id,
    currentBowlerId: bowler1.id,
    lastBowlerId: null,
    freeHit: false,
    currentOverBowlerRuns: 0,
    currentOverRuns: 0,
    currentOverWickets: 0,
    currentOverBalls: [],
    batters: [createBatterEntry(opener1, 1), createBatterEntry(opener2, 2)],
    bowlers: [createBowlerEntry(bowler1)],
    fallOfWickets: [],
    overSummaries: [],
    isCompleted: false,
  };
}

function createBatterEntry(player: PlayerRef, order: number): BatterInningsStats {
  return {
    playerId: player.id,
    name: player.name,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
    dismissalText: null,
    order,
  };
}

function createBowlerEntry(player: PlayerRef): BowlerInningsStats {
  return {
    playerId: player.id,
    name: player.name,
    legalBalls: 0,
    overs: '0.0',
    maidens: 0,
    runs: 0,
    wickets: 0,
    economy: 0,
    wides: 0,
    noBalls: 0,
    dots: 0,
  };
}

export function createInitialScoreboard(params: {
  matchId: string;
  cycle: number;
  title: string;
  venue?: string | null;
  format?: MatchFormat;
  maxOvers?: number;
  homeRoster: TeamRoster;
  awayRoster: TeamRoster;
}): MatchScoreboard {
  const maxOvers = params.maxOvers ?? 20;
  const inn1 = createInitialInnings(1, params.homeRoster, params.awayRoster);

  const board: MatchScoreboard = {
    matchId: params.matchId,
    cycle: params.cycle,
    title: params.title,
    venue: params.venue ?? null,
    format: params.format ?? 't20',
    maxOvers,
    status: 'live',
    currentInnings: 1,
    currentOver: 1,
    predictableInnings: 1,
    predictableOver: 1,
    target: null,
    requiredRuns: null,
    ballsRemaining: null,
    requiredRunRate: null,
    resultText: null,
    winProbability: { home: 50, away: 50 },
    innings: [inn1],
    activeSummary: buildActiveSummary(inn1),
  };

  return board;
}

function buildActiveSummary(inn: InningsScorecard): ActiveSummarySnapshot {
  const striker = inn.batters.find((b) => b.playerId === inn.strikerId) ?? null;
  const nonStriker = inn.batters.find((b) => b.playerId === inn.nonStrikerId) ?? null;
  const bowler = inn.bowlers.find((b) => b.playerId === inn.currentBowlerId) ?? null;
  return {
    runs: inn.runs,
    wickets: inn.wickets,
    overs: inn.overs,
    runRate: inn.runRate,
    battingTeamName: inn.battingTeam.name,
    battingTeamShort: inn.battingTeam.shortName,
    bowlingTeamName: inn.bowlingTeam.name,
    bowlingTeamShort: inn.bowlingTeam.shortName,
    striker,
    nonStriker,
    bowler,
    recentBalls: [...inn.currentOverBalls],
    freeHit: inn.freeHit,
  };
}

function computeWinProbability(board: MatchScoreboard, homeTeamId: string): { home: number; away: number } {
  if (board.status === 'completed') {
    const inn2 = board.innings[1];
    const inn1 = board.innings[0];
    if (!inn1 || !inn2) return { home: 50, away: 50 };
    if (board.target !== null && inn2.runs >= board.target) {
      return inn2.battingTeam.id === homeTeamId ? { home: 100, away: 0 } : { home: 0, away: 100 };
    }
    if (board.target !== null && inn2.runs === board.target - 1) {
      return { home: 50, away: 50 };
    }
    return inn1.battingTeam.id === homeTeamId ? { home: 100, away: 0 } : { home: 0, away: 100 };
  }

  const activeInn = board.innings[board.currentInnings - 1];
  if (!activeInn) return { home: 50, away: 50 };

  let battingProb = 50;
  if (board.currentInnings === 1) {
    const parRate = 8.2;
    const expectedRuns = (activeInn.legalBalls / 6) * parRate;
    const runDelta = activeInn.runs - expectedRuns;
    const wicketPenalty = activeInn.wickets * 3.8;
    const raw = 50 + runDelta * 0.9 - wicketPenalty + 8;
    battingProb = Math.min(92, Math.max(8, Math.round(raw)));
  } else if (board.target !== null) {
    const ballsRem = Math.max(1, board.maxOvers * 6 - activeInn.legalBalls);
    const reqRuns = Math.max(0, board.target - activeInn.runs);
    const rrr = (reqRuns * 6) / ballsRem;
    const wicketsInHand = 10 - activeInn.wickets;
    const difficulty = rrr - 8.5;
    const raw = 56 - difficulty * 5.2 + (wicketsInHand - 5) * 3.5;
    battingProb = Math.min(97, Math.max(3, Math.round(raw)));
  }

  const isHomeBatting = activeInn.battingTeam.id === homeTeamId;
  return isHomeBatting
    ? { home: battingProb, away: 100 - battingProb }
    : { home: 100 - battingProb, away: battingProb };
}

function formatDismissal(
  wicketType: WicketType,
  bowlerName: string,
  fielderName?: string,
): string {
  switch (wicketType) {
    case 'bowled':
      return `b ${bowlerName}`;
    case 'caught':
      return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
    case 'lbw':
      return `lbw b ${bowlerName}`;
    case 'stumped':
      return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
    case 'hit_wicket':
      return `hit wicket b ${bowlerName}`;
    case 'run_out':
      return fielderName ? `run out (${fielderName})` : 'run out';
    case 'retired_hurt':
      return 'retired hurt';
  }
}

function formatBallLabel(
  runsOffBat: number,
  extraType: ExtraType | null,
  extraRuns: number,
  isWicket: boolean,
  wicketType: WicketType | null,
): string {
  if (isWicket && wicketType !== 'retired_hurt') {
    if (extraType === 'WD') return `W+${extraRuns}WD`;
    if (extraType === 'NB') return `W+${runsOffBat + extraRuns}NB`;
    return runsOffBat > 0 ? `W+${runsOffBat}` : 'W';
  }
  if (extraType === 'WD') return extraRuns > 1 ? `${extraRuns}WD` : 'WD';
  if (extraType === 'NB') return runsOffBat > 0 ? `${runsOffBat}+NB` : 'NB';
  if (extraType === 'B') return `${extraRuns}B`;
  if (extraType === 'LB') return `${extraRuns}LB`;
  return String(runsOffBat);
}

function selectNextBowler(roster: TeamRoster, lastBowlerId: string | null, maxOvers: number, bowlers: BowlerInningsStats[]): PlayerRef {
  const maxSpellBalls = Math.max(6, Math.ceil(maxOvers / 5) * 6);
  const candidates = roster.bowlingOrder.length > 0 ? roster.bowlingOrder : roster.players;
  const eligible = candidates.filter((p) => {
    if (p.id === lastBowlerId) return false;
    const stats = bowlers.find((b) => b.playerId === p.id);
    return !stats || stats.legalBalls < maxSpellBalls;
  });
  if (eligible.length > 0) {
    // Rotate evenly by picking the eligible bowler with fewest balls bowled
    return [...eligible].sort((a, b) => {
      const ba = bowlers.find((x) => x.playerId === a.id)?.legalBalls ?? 0;
      const bb = bowlers.find((x) => x.playerId === b.id)?.legalBalls ?? 0;
      return ba - bb;
    })[0]!;
  }
  return candidates.find((p) => p.id !== lastBowlerId) ?? candidates[0]!;
}

export interface ApplyDeliveryResult {
  scoreboard: MatchScoreboard;
  ball: Omit<BallEvent, 'seq' | 'commentary' | 'createdAt'>;
  completedOver: { innings: 1 | 2; overNumber: number; runs: number } | null;
  inningsEnded: 1 | 2 | null;
}

export function applyDelivery(
  prevBoard: MatchScoreboard,
  input: DeliveryInput,
  rosters: { home: TeamRoster; away: TeamRoster },
): ApplyDeliveryResult {
  if (prevBoard.status === 'completed') {
    throw new Error('Cannot apply delivery: match is already completed');
  }

  const board = JSON.parse(JSON.stringify(prevBoard)) as MatchScoreboard;
  const homeTeamId = rosters.home.team.id;

  // Transition cleanly from innings_break -> innings 2 when first ball of 2nd innings arrives
  if (board.status === 'innings_break') {
    const inn1 = board.innings[0];
    if (!inn1) throw new Error('Missing innings 1 scorecard');
    const inn2 = createInitialInnings(2, rosters.away, rosters.home);
    board.innings.push(inn2);
    board.currentInnings = 2;
    board.currentOver = 1;
    board.status = 'live';
  } else if (board.status === 'scheduled') {
    board.status = 'live';
  }

  const inn = board.innings[board.currentInnings - 1];
  if (!inn) throw new Error(`Missing active innings ${board.currentInnings}`);

  const battingRoster = inn.battingTeam.id === rosters.home.team.id ? rosters.home : rosters.away;
  const bowlingRoster = inn.bowlingTeam.id === rosters.home.team.id ? rosters.home : rosters.away;

  const extraType: ExtraType | null = input.extraType ?? null;
  const isLegal = extraType !== 'WD' && extraType !== 'NB';

  let runsOffBat = 0;
  let extraRuns = 0;
  let crossedRuns = 0;

  if (extraType === 'WD') {
    extraRuns = Math.max(1, input.extraRuns ?? 1);
    runsOffBat = 0;
    crossedRuns = Math.max(0, extraRuns - 1);
  } else if (extraType === 'NB') {
    extraRuns = Math.max(1, input.extraRuns ?? 1);
    runsOffBat = Math.max(0, Math.min(6, input.runsOffBat ?? input.runs ?? 0));
    crossedRuns = runsOffBat + Math.max(0, extraRuns - 1);
  } else if (extraType === 'B' || extraType === 'LB') {
    extraRuns = Math.max(1, input.extraRuns ?? input.runs ?? 1);
    runsOffBat = 0;
    crossedRuns = extraRuns;
  } else {
    runsOffBat = Math.max(0, Math.min(6, input.runsOffBat ?? input.runs ?? 0));
    extraRuns = 0;
    crossedRuns = runsOffBat;
  }

  const totalRuns = runsOffBat + extraRuns;
  const wasFreeHit = inn.freeHit;

  // Enforce Free Hit dismissal rules
  let isWicket = Boolean(input.isWicket);
  let wicketType: WicketType | null = isWicket ? (input.wicketType ?? 'caught') : null;
  if (isWicket && wasFreeHit && wicketType !== 'run_out' && wicketType !== 'retired_hurt') {
    isWicket = false;
    wicketType = null;
  }
  // Wide allows stumped/run_out/hit_wicket/retired_hurt, not bowled/caught/lbw
  if (isWicket && extraType === 'WD' && (wicketType === 'bowled' || wicketType === 'caught' || wicketType === 'lbw')) {
    wicketType = 'stumped';
  }
  // No-ball only allows run_out/retired_hurt
  if (isWicket && extraType === 'NB' && wicketType !== 'run_out' && wicketType !== 'retired_hurt') {
    isWicket = false;
    wicketType = null;
  }

  const overNumber = Math.floor(inn.legalBalls / 6) + 1;
  const ballInOver = isLegal ? (inn.legalBalls % 6) + 1 : (inn.legalBalls % 6) + 1;

  // Ensure striker, nonStriker, and currentBowler entries exist
  let striker = inn.batters.find((b) => b.playerId === inn.strikerId);
  if (!striker) {
    const fallbackBat = battingRoster.players[0]!;
    striker = createBatterEntry(fallbackBat, inn.batters.length + 1);
    inn.batters.push(striker);
    inn.strikerId = striker.playerId;
  }
  let nonStriker = inn.batters.find((b) => b.playerId === inn.nonStrikerId) ?? null;
  let bowler = inn.bowlers.find((b) => b.playerId === inn.currentBowlerId);
  if (!bowler) {
    const fallbackBowl = bowlingRoster.bowlingOrder[0] ?? bowlingRoster.players[0]!;
    bowler = createBowlerEntry(fallbackBowl);
    inn.bowlers.push(bowler);
    inn.currentBowlerId = bowler.playerId;
  }

  const batterAtCreaseId = striker.playerId;
  const batterAtCreaseName = striker.name;
  const nonStrikerAtCreaseId = nonStriker?.playerId ?? null;
  const nonStrikerAtCreaseName = nonStriker?.name ?? null;
  const bowlerId = bowler.playerId;
  const bowlerName = bowler.name;

  // Update team totals & extras
  inn.runs += totalRuns;
  inn.currentOverRuns += totalRuns;
  if (extraType === 'WD') inn.extras.wides += extraRuns;
  if (extraType === 'NB') inn.extras.noBalls += extraRuns;
  if (extraType === 'B') inn.extras.byes += extraRuns;
  if (extraType === 'LB') inn.extras.legByes += extraRuns;
  inn.extras.total += extraRuns;

  // Update batter stats (wides don't count as balls faced)
  if (extraType !== 'WD') {
    striker.balls += 1;
  }
  striker.runs += runsOffBat;
  if (runsOffBat === 4) striker.fours += 1;
  if (runsOffBat === 6) striker.sixes += 1;
  striker.strikeRate = calculateStrikeRate(striker.runs, striker.balls);

  // Update bowler stats (byes & leg-byes do NOT count against bowler)
  const bowlerRunsThisBall = extraType === 'B' || extraType === 'LB' ? 0 : totalRuns;
  bowler.runs += bowlerRunsThisBall;
  inn.currentOverBowlerRuns += bowlerRunsThisBall;
  if (extraType === 'WD') bowler.wides += extraRuns;
  if (extraType === 'NB') bowler.noBalls += 1;
  if (isLegal) {
    inn.legalBalls += 1;
    bowler.legalBalls += 1;
    if (totalRuns === 0 && !isWicket) bowler.dots += 1;
  }
  bowler.overs = formatOvers(bowler.legalBalls);
  bowler.economy = calculateEconomy(bowler.runs, bowler.legalBalls);

  // Update Free Hit for next delivery
  if (extraType === 'NB') {
    inn.freeHit = true;
  } else if (isLegal) {
    inn.freeHit = false;
  }

  inn.overs = formatOvers(inn.legalBalls);
  inn.runRate = calculateRunRate(inn.runs, inn.legalBalls);

  const label = formatBallLabel(runsOffBat, extraType, extraRuns, isWicket, wicketType);
  inn.currentOverBalls.push(label);

  // Handle dismissal
  let dismissedBatterId: string | null = null;
  let dismissedBatterName: string | null = null;
  let dismissalText: string | null = null;

  if (isWicket && wicketType) {
    const fielder =
      input.fielderName ??
      bowlingRoster.players.find((p) => p.id !== bowler.playerId)?.name ??
      'Fielder';
    dismissalText = formatDismissal(wicketType, bowler.name, fielder);

    const outTarget =
      input.dismissedRole === 'nonStriker' && nonStriker ? nonStriker : striker;

    outTarget.isOut = wicketType !== 'retired_hurt';
    outTarget.dismissalText = dismissalText;
    dismissedBatterId = outTarget.playerId;
    dismissedBatterName = outTarget.name;

    if (wicketType !== 'retired_hurt') {
      inn.wickets += 1;
      inn.currentOverWickets += 1;
      if (wicketType !== 'run_out') {
        bowler.wickets += 1;
      }
      inn.fallOfWickets.push({
        wicketNumber: inn.wickets,
        score: inn.runs,
        overText: inn.overs,
        batterId: outTarget.playerId,
        batterName: outTarget.name,
        dismissalText,
      });
    }

    // Bring next batter if team isn't all out
    const usedIds = new Set(inn.batters.map((b) => b.playerId));
    const nextPlayer = battingRoster.players.find((p) => !usedIds.has(p.id)) ?? null;
    if (inn.wickets < 10 && nextPlayer) {
      const nextEntry = createBatterEntry(nextPlayer, inn.batters.length + 1);
      inn.batters.push(nextEntry);
      if (outTarget.playerId === inn.nonStrikerId) {
        inn.nonStrikerId = nextEntry.playerId;
      } else {
        inn.strikerId = nextEntry.playerId;
      }
    } else if (outTarget.playerId === inn.nonStrikerId) {
      inn.nonStrikerId = null;
    } else {
      inn.strikerId = null;
    }
  }

  // Strike rotation on odd crossed runs
  if (crossedRuns % 2 === 1 && inn.strikerId && inn.nonStrikerId) {
    [inn.strikerId, inn.nonStrikerId] = [inn.nonStrikerId, inn.strikerId];
  }

  // Check if over completed (6th legal ball)
  let completedOver: { innings: 1 | 2; overNumber: number; runs: number } | null = null;
  const overCompletedNow = isLegal && inn.legalBalls > 0 && inn.legalBalls % 6 === 0;

  if (overCompletedNow) {
    if (inn.currentOverBowlerRuns === 0) {
      bowler.maidens += 1;
    }
    completedOver = {
      innings: inn.inningsNumber,
      overNumber,
      runs: inn.currentOverRuns,
    };
    inn.overSummaries.push({
      innings: inn.inningsNumber,
      overNumber,
      runs: inn.currentOverRuns,
      wickets: inn.currentOverWickets,
      balls: [...inn.currentOverBalls],
      bowlerName: bowler.name,
    });
    inn.currentOverBalls = [];
    inn.currentOverRuns = 0;
    inn.currentOverWickets = 0;
    inn.currentOverBowlerRuns = 0;

    // End-of-over strike swap
    if (inn.strikerId && inn.nonStrikerId) {
      [inn.strikerId, inn.nonStrikerId] = [inn.nonStrikerId, inn.strikerId];
    }
  }

  // Check innings / match completion
  let inningsEnded: 1 | 2 | null = null;
  const maxBalls = board.maxOvers * 6;
  const targetChased = inn.inningsNumber === 2 && board.target !== null && inn.runs >= board.target;
  const cannotContinueBatting = !inn.strikerId || !inn.nonStrikerId;
  const allOutOrOversDone = inn.wickets >= 10 || cannotContinueBatting || inn.legalBalls >= maxBalls;

  if (targetChased || allOutOrOversDone) {
    inn.isCompleted = true;
    inningsEnded = inn.inningsNumber;

    // If innings ended mid-over, record partial over summary & mark completedOver for prediction scoring
    if (!overCompletedNow && inn.currentOverBalls.length > 0) {
      completedOver = {
        innings: inn.inningsNumber,
        overNumber,
        runs: inn.currentOverRuns,
      };
      inn.overSummaries.push({
        innings: inn.inningsNumber,
        overNumber,
        runs: inn.currentOverRuns,
        wickets: inn.currentOverWickets,
        balls: [...inn.currentOverBalls],
        bowlerName: bowler.name,
      });
    }

    if (inn.inningsNumber === 1) {
      board.target = inn.runs + 1;
      board.status = 'innings_break';
      board.requiredRuns = board.target;
      board.ballsRemaining = maxBalls;
      board.requiredRunRate = calculateRunRate(board.target, maxBalls);
    } else {
      board.status = 'completed';
      const target = board.target ?? inn.runs + 1;
      if (inn.runs >= target) {
        const wktsLeft = Math.max(1, 10 - inn.wickets);
        board.resultText = `${inn.battingTeam.shortName} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
        board.requiredRuns = 0;
      } else if (inn.runs === target - 1) {
        board.resultText = 'Match Tied';
        board.requiredRuns = 0;
      } else {
        const margin = target - 1 - inn.runs;
        board.resultText = `${inn.bowlingTeam.shortName} won by ${margin} run${margin === 1 ? '' : 's'}`;
        board.requiredRuns = margin;
      }
      board.ballsRemaining = Math.max(0, maxBalls - inn.legalBalls);
      board.requiredRunRate = 0;
    }
  } else {
    // Rotate bowler for next over if over completed and innings continues
    if (overCompletedNow) {
      inn.lastBowlerId = inn.currentBowlerId;
      const nextBowler = selectNextBowler(
        bowlingRoster,
        inn.lastBowlerId,
        board.maxOvers,
        inn.bowlers,
      );
      if (!inn.bowlers.some((b) => b.playerId === nextBowler.id)) {
        inn.bowlers.push(createBowlerEntry(nextBowler));
      }
      inn.currentBowlerId = nextBowler.id;
    }

    if (inn.inningsNumber === 2 && board.target !== null) {
      const req = Math.max(0, board.target - inn.runs);
      const remBalls = Math.max(0, maxBalls - inn.legalBalls);
      board.requiredRuns = req;
      board.ballsRemaining = remBalls;
      board.requiredRunRate = remBalls > 0 ? calculateRunRate(req, remBalls) : 0;
    }
  }

  // Compute currentOver & next predictable (innings, over)
  if (board.status === 'innings_break') {
    board.currentOver = overNumber;
    board.predictableInnings = 2;
    board.predictableOver = 1;
  } else if (board.status === 'completed') {
    board.currentOver = overNumber;
    board.predictableInnings = inn.inningsNumber;
    board.predictableOver = overNumber;
  } else {
    const activeOverNo = Math.min(board.maxOvers, Math.floor(inn.legalBalls / 6) + 1);
    board.currentOver = activeOverNo;
    board.predictableInnings = inn.inningsNumber;
    // Current over is predictable ONLY before any ball has been bowled in it
    if (inn.currentOverBalls.length === 0) {
      board.predictableOver = activeOverNo;
    } else if (activeOverNo < board.maxOvers) {
      board.predictableOver = activeOverNo + 1;
    } else if (inn.inningsNumber === 1) {
      board.predictableInnings = 2;
      board.predictableOver = 1;
    } else {
      board.predictableOver = board.maxOvers;
    }
  }

  board.winProbability = computeWinProbability(board, homeTeamId);
  board.activeSummary = buildActiveSummary(inn);

  return {
    scoreboard: board,
    ball: {
      matchId: board.matchId,
      cycle: board.cycle,
      innings: inn.inningsNumber,
      over: overNumber,
      ballInOver,
      runs: totalRuns,
      runsOffBat,
      extraType,
      extraRuns,
      isLegal,
      isWicket,
      wicketType,
      dismissedBatterId,
      dismissedBatterName,
      dismissalText,
      batsmanId: batterAtCreaseId,
      batsmanName: batterAtCreaseName,
      nonStrikerId: nonStrikerAtCreaseId,
      nonStrikerName: nonStrikerAtCreaseName,
      bowlerId,
      bowlerName,
      isFreeHit: wasFreeHit,
      label,
      scoreboard: board,
    },
    completedOver,
    inningsEnded,
  };
}
