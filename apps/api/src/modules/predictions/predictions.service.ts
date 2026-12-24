import { isOverLockedForPrediction, type PredictionBucket } from '@krikbuzz/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { balls, matches, predictions } from '../../db/schema.js';
import { AppError } from '../../utils/errors.js';

export interface PredictionRecord {
  id: string;
  matchId: string;
  cycle: number;
  userId: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  scoredAt: string | null;
  createdAt: string;
}

export async function submitPrediction(input: {
  matchId: string;
  userId: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
}): Promise<PredictionRecord> {
  return db.transaction(async (tx) => {
    const locked = await tx.execute<{
      id: string;
      cycle: number;
      max_overs: number;
      status: string;
      scoreboard_json: {
        currentInnings: 1 | 2;
        innings: Array<{ inningsNumber: number; legalBalls: number }>;
      };
    }>(sql`SELECT id, cycle, max_overs, status, scoreboard_json FROM matches WHERE id = ${input.matchId} FOR SHARE`);

    const matchRow = locked.rows[0];
    if (!matchRow) {
      throw new AppError(404, `Match '${input.matchId}' not found`, 'match_not_found');
    }

    const board = matchRow.scoreboard_json;
    const activeInn = board.innings.find((i) => i.inningsNumber === board.currentInnings);
    const currentInningsLegalBalls = activeInn?.legalBalls ?? 0;

    // Check every over that has already had at least one delivery (including wides/no-balls)
    const startedRows = await tx
      .selectDistinct({ overNo: balls.overNo })
      .from(balls)
      .where(
        and(
          eq(balls.matchId, input.matchId),
          eq(balls.cycle, matchRow.cycle),
          eq(balls.innings, input.innings),
        ),
      );

    const startedOversInInnings = startedRows.map((r) => r.overNo);

    const lockCheck = isOverLockedForPrediction(
      {
        status: matchRow.status,
        currentInnings: board.currentInnings,
        currentInningsLegalBalls,
        startedOversInInnings,
        maxOvers: matchRow.max_overs,
      },
      input.innings,
      input.over,
    );

    if (lockCheck.locked) {
      throw new AppError(409, lockCheck.reason ?? 'Over is locked for predictions', 'over_locked');
    }

    try {
      const [inserted] = await tx
        .insert(predictions)
        .values({
          matchId: input.matchId,
          cycle: matchRow.cycle,
          userId: input.userId,
          innings: input.innings,
          overNo: input.over,
          bucket: input.bucket,
        })
        .returning();

      return {
        id: inserted!.id,
        matchId: inserted!.matchId,
        cycle: inserted!.cycle,
        userId: inserted!.userId,
        innings: inserted!.innings as 1 | 2,
        over: inserted!.overNo,
        bucket: inserted!.bucket,
        pointsAwarded: inserted!.pointsAwarded,
        scoredAt: inserted!.scoredAt ? inserted!.scoredAt.toISOString() : null,
        createdAt: inserted!.createdAt.toISOString(),
      };
    } catch (err) {
      const pgErr = err as { code?: string };
      if (pgErr.code === '23505') {
        throw new AppError(
          409,
          `You have already submitted a prediction for innings ${input.innings}, over ${input.over}`,
          'duplicate_prediction',
        );
      }
      throw err;
    }
  });
}

export async function getUserPredictionsForMatch(
  matchId: string,
  userId: string,
): Promise<PredictionRecord[]> {
  const [matchRow] = await db
    .select({ id: matches.id, cycle: matches.cycle })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!matchRow) {
    throw new AppError(404, `Match '${matchId}' not found`, 'match_not_found');
  }

  const rows = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.matchId, matchId),
        eq(predictions.cycle, matchRow.cycle),
        eq(predictions.userId, userId),
      ),
    )
    .orderBy(asc(predictions.innings), asc(predictions.overNo));

  return rows.map((r) => ({
    id: r.id,
    matchId: r.matchId,
    cycle: r.cycle,
    userId: r.userId,
    innings: r.innings as 1 | 2,
    over: r.overNo,
    bucket: r.bucket,
    pointsAwarded: r.pointsAwarded,
    scoredAt: r.scoredAt ? r.scoredAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}
