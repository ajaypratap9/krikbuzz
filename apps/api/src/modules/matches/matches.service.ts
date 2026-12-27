import {
  applyDelivery,
  bucketForRuns,
  createInitialScoreboard,
  scorePrediction,
  type BallEvent,
  type DeliveryInput,
  type ExtraType,
  type InningsSummaryRecord,
  type LeaderboardEntry,
  type MatchOverview,
  type MatchScoreboard,
  type PredictionBucket,
  type TeamInfo,
  type TeamRoster,
  type WicketType,
} from '@krikbuzz/shared';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { balls, inningsSummaries, matches, predictions, users } from '../../db/schema.js';
import { publishMatchEvent } from '../../realtime/events.js';
import { clearReplayCache, getReplayBallsFromCache, pushBallToReplayCache } from '../../redis/replay-cache.js';
import { AppError } from '../../utils/errors.js';
import { getDemoRostersFromRealData } from '../real-data/bigballs.service.js';

export interface MatchLifecycleHooks {
  onBallCommitted?: (ball: BallEvent) => void;
  onInningsEnded?: (matchId: string, cycle: number, innings: 1 | 2) => void;
}

let lifecycleHooks: MatchLifecycleHooks = {};

export function registerMatchLifecycleHooks(hooks: MatchLifecycleHooks): void {
  lifecycleHooks = hooks;
}

function rowToBallEvent(row: typeof balls.$inferSelect): BallEvent {
  return {
    seq: row.seq,
    matchId: row.matchId,
    cycle: row.cycle,
    innings: row.innings as 1 | 2,
    over: row.overNo,
    ballInOver: row.ballInOver,
    runs: row.runs,
    runsOffBat: row.runsOffBat,
    extraType: (row.extraType as ExtraType | null) ?? null,
    extraRuns: row.extraRuns,
    isLegal: row.isLegal,
    isWicket: row.isWicket,
    wicketType: (row.wicketType as WicketType | null) ?? null,
    dismissedBatterId: row.dismissedBatterId,
    dismissedBatterName: row.dismissedBatterName,
    dismissalText: row.dismissalText,
    batsmanId: row.batsmanId,
    batsmanName: row.batsmanName,
    nonStrikerId: row.nonStrikerId,
    nonStrikerName: row.nonStrikerName,
    bowlerId: row.bowlerId,
    bowlerName: row.bowlerName,
    isFreeHit: row.isFreeHit,
    label: row.label,
    commentary: row.commentary,
    scoreboard: row.scoreboardJson,
    createdAt: row.createdAt.toISOString(),
  };
}

function rowToMatchOverview(row: typeof matches.$inferSelect): MatchOverview {
  return {
    id: row.id,
    title: row.title,
    format: row.format as MatchOverview['format'],
    maxOvers: row.maxOvers,
    cycle: row.cycle,
    lastSeq: row.lastSeq,
    status: row.status as MatchOverview['status'],
    teamA: row.teamAJson,
    teamB: row.teamBJson,
    venue: row.venue,
    scoreboard: row.scoreboardJson,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensureDemoMatchExists(): Promise<MatchOverview> {
  const [existing] = await db.select().from(matches).where(eq(matches.id, 'demo')).limit(1);
  if (existing) {
    return rowToMatchOverview(existing);
  }

  const seed = await getDemoRostersFromRealData();
  const initialBoard = createInitialScoreboard({
    matchId: 'demo',
    cycle: 1,
    title: seed.title,
    venue: seed.venue,
    format: 't20',
    maxOvers: 20,
    homeRoster: seed.home,
    awayRoster: seed.away,
  });

  const [created] = await db
    .insert(matches)
    .values({
      id: 'demo',
      title: seed.title,
      format: 't20',
      maxOvers: 20,
      cycle: 1,
      lastSeq: 0,
      status: 'live',
      venue: seed.venue,
      externalMatchId: seed.externalMatchId,
      teamAJson: seed.home.team,
      teamBJson: seed.away.team,
      rostersJson: { home: seed.home, away: seed.away },
      scoreboardJson: initialBoard,
      updatedAt: new Date(),
    })
    .onConflictDoNothing({ target: matches.id })
    .returning();

  if (created) {
    return rowToMatchOverview(created);
  }

  const [retry] = await db.select().from(matches).where(eq(matches.id, 'demo')).limit(1);
  return rowToMatchOverview(retry!);
}

export async function matchExists(matchId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  return Boolean(row);
}

export async function listMatches(): Promise<MatchOverview[]> {
  await ensureDemoMatchExists();
  const rows = await db.select().from(matches).orderBy(asc(matches.id));
  const list = rows.map(rowToMatchOverview);
  // Always keep 'demo' first for predictable UX and automated test discovery
  list.sort((a, b) => (a.id === 'demo' ? -1 : b.id === 'demo' ? 1 : a.id.localeCompare(b.id)));
  return list;
}

export async function getMatchDetail(matchId: string): Promise<{
  match: MatchOverview;
  scoreboard: MatchScoreboard;
  inningsSummaries: InningsSummaryRecord[];
}> {
  const [row] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!row) {
    throw new AppError(404, `Match '${matchId}' not found`, 'match_not_found');
  }

  const summaryRows = await db
    .select()
    .from(inningsSummaries)
    .where(and(eq(inningsSummaries.matchId, matchId), eq(inningsSummaries.cycle, row.cycle)))
    .orderBy(asc(inningsSummaries.innings));

  const overview = rowToMatchOverview(row);
  return {
    match: overview,
    scoreboard: overview.scoreboard,
    inningsSummaries: summaryRows.map((s) => ({
      matchId: s.matchId,
      cycle: s.cycle,
      innings: s.innings as 1 | 2,
      summary: s.summary,
      highlights: s.highlightsJson,
      createdAt: s.createdAt.toISOString(),
    })),
  };
}

export async function getBallsSince(matchId: string, sinceSeq: number): Promise<BallEvent[]> {
  const [matchRow] = await db
    .select({ id: matches.id, cycle: matches.cycle })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!matchRow) {
    throw new AppError(404, `Match '${matchId}' not found`, 'match_not_found');
  }

  const cached = await getReplayBallsFromCache(matchId, matchRow.cycle, sinceSeq).catch(() => null);
  if (cached !== null) {
    return cached;
  }

  const rows = await db
    .select()
    .from(balls)
    .where(and(eq(balls.matchId, matchId), eq(balls.cycle, matchRow.cycle), gt(balls.seq, sinceSeq)))
    .orderBy(asc(balls.seq));

  return rows.map(rowToBallEvent);
}

export async function getMatchLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const [matchRow] = await db
    .select({ id: matches.id, cycle: matches.cycle })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!matchRow) {
    throw new AppError(404, `Match '${matchId}' not found`, 'match_not_found');
  }

  const rows = await db
    .select({
      userId: predictions.userId,
      name: users.name,
      points: sql<number>`COALESCE(SUM(${predictions.pointsAwarded}), 0)::int`,
      exactHits: sql<number>`COUNT(*) FILTER (WHERE ${predictions.pointsAwarded} = 10)::int`,
      closeHits: sql<number>`COUNT(*) FILTER (WHERE ${predictions.pointsAwarded} = 3)::int`,
      totalPredictions: sql<number>`COUNT(*)::int`,
    })
    .from(predictions)
    .innerJoin(users, eq(predictions.userId, users.id))
    .where(and(eq(predictions.matchId, matchId), eq(predictions.cycle, matchRow.cycle)))
    .groupBy(predictions.userId, users.name);

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.exactHits !== a.exactHits) return b.exactHits - a.exactHits;
    if (a.totalPredictions !== b.totalPredictions) return a.totalPredictions - b.totalPredictions;
    return a.name.localeCompare(b.name);
  });

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.userId,
    name: r.name,
    points: Number(r.points),
    exactHits: Number(r.exactHits),
    closeHits: Number(r.closeHits),
    totalPredictions: Number(r.totalPredictions),
  }));
}

export async function commitBall(
  matchId: string,
  input: DeliveryInput,
  options: { autoResetOnCompleted?: boolean } = {},
): Promise<{
  ball: BallEvent;
  scoreboard: MatchScoreboard;
  completedOver: { innings: 1 | 2; overNumber: number; runs: number } | null;
  inningsEnded: 1 | 2 | null;
  didReset: boolean;
}> {
  const txResult = await db.transaction(async (tx) => {
    const locked = await tx.execute<{
      id: string;
      title: string;
      format: string;
      max_overs: number;
      cycle: number;
      last_seq: number;
      status: string;
      venue: string | null;
      team_a_json: TeamInfo;
      team_b_json: TeamInfo;
      rosters_json: { home: TeamRoster; away: TeamRoster };
      scoreboard_json: MatchScoreboard;
      updated_at: Date;
    }>(sql`SELECT * FROM matches WHERE id = ${matchId} FOR UPDATE`);

    const row = locked.rows[0];
    if (!row) {
      throw new AppError(404, `Match '${matchId}' not found`, 'match_not_found');
    }

    let currentCycle = row.cycle;
    let currentBoard = row.scoreboard_json;
    let didReset = false;
    let resetOverview: MatchOverview | null = null;

    if (currentBoard.status === 'completed') {
      if (!options.autoResetOnCompleted) {
        throw new AppError(409, 'Match is already completed; reset before simulating more balls', 'match_completed');
      }
      currentCycle += 1;
      currentBoard = createInitialScoreboard({
        matchId: row.id,
        cycle: currentCycle,
        title: row.title,
        venue: row.venue,
        format: row.format as MatchOverview['format'],
        maxOvers: row.max_overs,
        homeRoster: row.rosters_json.home,
        awayRoster: row.rosters_json.away,
      });
      didReset = true;
      resetOverview = {
        id: row.id,
        title: row.title,
        format: row.format as MatchOverview['format'],
        maxOvers: row.max_overs,
        cycle: currentCycle,
        lastSeq: row.last_seq,
        status: currentBoard.status,
        teamA: row.team_a_json,
        teamB: row.team_b_json,
        venue: row.venue,
        scoreboard: currentBoard,
        updatedAt: new Date().toISOString(),
      };
    }

    const applied = applyDelivery(currentBoard, input, row.rosters_json);
    const nextSeq = row.last_seq + 1;

    const [insertedBall] = await tx
      .insert(balls)
      .values({
        matchId: row.id,
        cycle: currentCycle,
        seq: nextSeq,
        innings: applied.ball.innings,
        overNo: applied.ball.over,
        ballInOver: applied.ball.ballInOver,
        runs: applied.ball.runs,
        runsOffBat: applied.ball.runsOffBat,
        extraType: applied.ball.extraType,
        extraRuns: applied.ball.extraRuns,
        isLegal: applied.ball.isLegal,
        isWicket: applied.ball.isWicket,
        wicketType: applied.ball.wicketType,
        dismissedBatterId: applied.ball.dismissedBatterId,
        dismissedBatterName: applied.ball.dismissedBatterName,
        dismissalText: applied.ball.dismissalText,
        batsmanId: applied.ball.batsmanId,
        batsmanName: applied.ball.batsmanName,
        nonStrikerId: applied.ball.nonStrikerId,
        nonStrikerName: applied.ball.nonStrikerName,
        bowlerId: applied.ball.bowlerId,
        bowlerName: applied.ball.bowlerName,
        isFreeHit: applied.ball.isFreeHit,
        label: applied.ball.label,
        commentary: null,
        scoreboardJson: applied.scoreboard,
      })
      .returning();

    await tx
      .update(matches)
      .set({
        cycle: currentCycle,
        lastSeq: nextSeq,
        status: applied.scoreboard.status,
        scoreboardJson: applied.scoreboard,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, row.id));

    let scoredOverInfo: {
      innings: 1 | 2;
      over: number;
      actualRuns: number;
      actualBucket: PredictionBucket;
      scoredCount: number;
    } | null = null;

    if (applied.completedOver) {
      const { innings, overNumber, runs } = applied.completedOver;
      const p0 = scorePrediction('0-5', runs);
      const p1 = scorePrediction('6-10', runs);
      const p2 = scorePrediction('11+', runs);
      const now = new Date();

      const scoredRows = await tx
        .update(predictions)
        .set({
          pointsAwarded: sql`CASE ${predictions.bucket}
            WHEN '0-5' THEN ${p0}::int
            WHEN '6-10' THEN ${p1}::int
            ELSE ${p2}::int
          END`,
          scoredAt: now,
        })
        .where(
          and(
            eq(predictions.matchId, row.id),
            eq(predictions.cycle, currentCycle),
            eq(predictions.innings, innings),
            eq(predictions.overNo, overNumber),
            sql`${predictions.scoredAt} IS NULL`,
          ),
        )
        .returning({ id: predictions.id });

      scoredOverInfo = {
        innings,
        over: overNumber,
        actualRuns: runs,
        actualBucket: bucketForRuns(runs),
        scoredCount: scoredRows.length,
      };
    }

    return {
      ballEvent: rowToBallEvent(insertedBall!),
      scoreboard: applied.scoreboard,
      completedOver: applied.completedOver,
      inningsEnded: applied.inningsEnded,
      scoredOverInfo,
      didReset,
      resetOverview,
      cycle: currentCycle,
    };
  });

  if (txResult.didReset && txResult.resetOverview) {
    await clearReplayCache(matchId).catch(() => undefined);
    await publishMatchEvent(matchId, {
      type: 'match_reset',
      matchId,
      cycle: txResult.cycle,
      match: txResult.resetOverview,
      scoreboard: txResult.resetOverview.scoreboard,
    }).catch(() => undefined);
  }

  await pushBallToReplayCache(matchId, txResult.ballEvent).catch(() => undefined);

  await publishMatchEvent(matchId, {
    type: 'ball',
    ...txResult.ballEvent,
  }).catch(() => undefined);

  if (txResult.scoredOverInfo) {
    await publishMatchEvent(matchId, {
      type: 'prediction_scored',
      matchId,
      innings: txResult.scoredOverInfo.innings,
      over: txResult.scoredOverInfo.over,
      actualRuns: txResult.scoredOverInfo.actualRuns,
      actualBucket: txResult.scoredOverInfo.actualBucket,
    }).catch(() => undefined);

    if (txResult.scoredOverInfo.scoredCount > 0) {
      const leaderboard = await getMatchLeaderboard(matchId);
      await publishMatchEvent(matchId, {
        type: 'leaderboard',
        matchId,
        leaderboard,
      }).catch(() => undefined);
    }
  }

  // Non-blocking async hooks (AI commentary, Web Push on wicket, Innings Summary)
  if (lifecycleHooks.onBallCommitted) {
    queueMicrotask(() => lifecycleHooks.onBallCommitted?.(txResult.ballEvent));
  }
  if (txResult.inningsEnded && lifecycleHooks.onInningsEnded) {
    const endedInn = txResult.inningsEnded;
    queueMicrotask(() => lifecycleHooks.onInningsEnded?.(matchId, txResult.cycle, endedInn));
  }

  return {
    ball: txResult.ballEvent,
    scoreboard: txResult.scoreboard,
    completedOver: txResult.completedOver,
    inningsEnded: txResult.inningsEnded,
    didReset: txResult.didReset,
  };
}

export async function resetMatchCycle(matchId: string): Promise<MatchOverview> {
  const overview = await db.transaction(async (tx) => {
    const locked = await tx.execute<{
      id: string;
      title: string;
      format: string;
      max_overs: number;
      cycle: number;
      last_seq: number;
      venue: string | null;
      team_a_json: TeamInfo;
      team_b_json: TeamInfo;
      rosters_json: { home: TeamRoster; away: TeamRoster };
    }>(sql`SELECT * FROM matches WHERE id = ${matchId} FOR UPDATE`);

    const row = locked.rows[0];
    if (!row) {
      throw new AppError(404, `Match '${matchId}' not found`, 'match_not_found');
    }

    const nextCycle = row.cycle + 1;
    const freshBoard = createInitialScoreboard({
      matchId: row.id,
      cycle: nextCycle,
      title: row.title,
      venue: row.venue,
      format: row.format as MatchOverview['format'],
      maxOvers: row.max_overs,
      homeRoster: row.rosters_json.home,
      awayRoster: row.rosters_json.away,
    });

    const [updated] = await tx
      .update(matches)
      .set({
        cycle: nextCycle,
        status: freshBoard.status,
        scoreboardJson: freshBoard,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, row.id))
      .returning();

    return rowToMatchOverview(updated!);
  });

  await clearReplayCache(matchId).catch(() => undefined);
  await publishMatchEvent(matchId, {
    type: 'match_reset',
    matchId,
    cycle: overview.cycle,
    match: overview,
    scoreboard: overview.scoreboard,
  }).catch(() => undefined);

  return overview;
}

export async function createOrResetCustomMatch(params: {
  id: string;
  title?: string;
  maxOvers?: number;
  venue?: string;
  teamAName?: string;
  teamAShort?: string;
  teamBName?: string;
  teamBShort?: string;
  externalMatchId?: string;
}): Promise<MatchOverview> {
  const [existing] = await db.select().from(matches).where(eq(matches.id, params.id)).limit(1);
  if (existing) {
    return resetMatchCycle(params.id);
  }
  const seed = await getDemoRostersFromRealData();
  const maxOvers = params.maxOvers ?? 20;

  const homeRoster: TeamRoster = params.teamAName
    ? {
        team: {
          id: `${params.id}-home`,
          name: params.teamAName,
          shortName: (params.teamAShort || params.teamAName.slice(0, 3)).toUpperCase(),
        },
        players: seed.home.players,
        bowlingOrder: seed.home.bowlingOrder,
      }
    : seed.home;

  const awayRoster: TeamRoster = params.teamBName
    ? {
        team: {
          id: `${params.id}-away`,
          name: params.teamBName,
          shortName: (params.teamBShort || params.teamBName.slice(0, 3)).toUpperCase(),
        },
        players: seed.away.players,
        bowlingOrder: seed.away.bowlingOrder,
      }
    : seed.away;

  const matchTitle = params.title ?? `${homeRoster.team.name} vs ${awayRoster.team.name}`;
  const board = createInitialScoreboard({
    matchId: params.id,
    cycle: 1,
    title: matchTitle,
    venue: params.venue ?? seed.venue,
    format: maxOvers <= 10 ? 't10' : 't20',
    maxOvers,
    homeRoster,
    awayRoster,
  });

  const [created] = await db
    .insert(matches)
    .values({
      id: params.id,
      title: matchTitle,
      format: maxOvers <= 10 ? 't10' : 't20',
      maxOvers,
      cycle: 1,
      lastSeq: 0,
      status: 'live',
      venue: params.venue ?? seed.venue,
      externalMatchId: params.externalMatchId ?? seed.externalMatchId,
      teamAJson: homeRoster.team,
      teamBJson: awayRoster.team,
      rostersJson: { home: homeRoster, away: awayRoster },
      scoreboardJson: board,
      updatedAt: new Date(),
    })
    .returning();

  return rowToMatchOverview(created!);
}
