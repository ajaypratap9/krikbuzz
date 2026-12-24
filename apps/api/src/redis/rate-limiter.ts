import { randomUUID } from 'node:crypto';
import { redis } from './client.js';

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retryMs = window
  if oldest[2] then
    retryMs = math.max(1, (tonumber(oldest[2]) + window) - now)
  end
  return {0, 0, retryMs}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window + 1000)
return {1, limit - count - 1, 0}
`;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
  retryAfterSeconds: number;
}

/**
 * Atomic Redis Lua sliding-window log rate limiter.
 * Strictly enforces `limit` requests per `windowMs` across all API instances.
 */
export async function checkSlidingWindowRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const now = Date.now();
  const member = `${now}:${randomUUID()}`;

  const result = (await redis.eval(
    SLIDING_WINDOW_LUA,
    1,
    key,
    String(now),
    String(windowMs),
    String(limit),
    member,
  )) as [number, number, number];

  const allowed = Number(result[0]) === 1;
  const remaining = Math.max(0, Number(result[1] ?? 0));
  const retryAfterMs = Math.max(0, Number(result[2] ?? 0));
  return {
    allowed,
    remaining,
    retryAfterMs,
    retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
  };
}
