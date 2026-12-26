import type { BallEvent } from '@krikbuzz/shared';
import { redis } from './client.js';

const MAX_CACHED_BALLS = 300;
const REPLAY_TTL_SECONDS = 3600;

function zsetKey(matchId: string): string {
  return `kb:replay:balls:${matchId}`;
}

function metaKey(matchId: string): string {
  return `kb:replay:meta:${matchId}`;
}

interface ReplayMeta {
  cycle: number;
  cycleStartSeq: number;
  minSeq: number;
  maxSeq: number;
}

export async function pushBallToReplayCache(matchId: string, ball: BallEvent): Promise<void> {
  const zk = zsetKey(matchId);
  const mk = metaKey(matchId);

  const rawMeta = await redis.get(mk);
  let meta: ReplayMeta | null = rawMeta ? (JSON.parse(rawMeta) as ReplayMeta) : null;

  if (!meta || meta.cycle !== ball.cycle) {
    await redis.del(zk);
    meta = {
      cycle: ball.cycle,
      cycleStartSeq: ball.seq,
      minSeq: ball.seq,
      maxSeq: ball.seq,
    };
  } else {
    meta.maxSeq = Math.max(meta.maxSeq, ball.seq);
  }

  // Replace any existing entry for this seq (e.g., when async AI commentary enriches it)
  await redis.zremrangebyscore(zk, ball.seq, ball.seq);
  await redis.zadd(zk, ball.seq, JSON.stringify(ball));
  const count = await redis.zcard(zk);
  if (count > MAX_CACHED_BALLS) {
    await redis.zremrangebyrank(zk, 0, count - MAX_CACHED_BALLS - 1);
    const lowest = await redis.zrange(zk, 0, 0, 'WITHSCORES');
    if (lowest[1]) {
      meta.minSeq = Number(lowest[1]);
    }
  }

  await redis.set(mk, JSON.stringify(meta), 'EX', REPLAY_TTL_SECONDS);
  await redis.expire(zk, REPLAY_TTL_SECONDS);
}

/**
 * Returns balls strictly after `sinceSeq` from Redis hot ring-buffer ONLY when
 * cache coverage is guaranteed without gaps; otherwise returns null so caller
 * reads directly from PostgreSQL.
 */
export async function getReplayBallsFromCache(
  matchId: string,
  cycle: number,
  sinceSeq: number,
): Promise<BallEvent[] | null> {
  const rawMeta = await redis.get(metaKey(matchId));
  if (!rawMeta) return null;

  const meta = JSON.parse(rawMeta) as ReplayMeta;
  if (meta.cycle !== cycle) return null;

  // Verify no balls between sinceSeq and meta.minSeq were evicted
  const coversRequestedWindow =
    sinceSeq >= meta.minSeq - 1 || meta.minSeq === meta.cycleStartSeq;
  if (!coversRequestedWindow) {
    return null;
  }

  const rawItems = await redis.zrangebyscore(zsetKey(matchId), `(${sinceSeq}`, '+inf');
  return rawItems.map((raw) => JSON.parse(raw) as BallEvent);
}

export async function clearReplayCache(matchId: string): Promise<void> {
  await redis.del(zsetKey(matchId), metaKey(matchId));
}
