import { Redis } from 'ioredis';
import { env } from '../config/env.js';

function createClient(name: string): Redis {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    retryStrategy: (times: number) => Math.min(times * 100, 2000),
    lazyConnect: false,
  });

  client.on('error', (err: Error) => {
    if (env.NODE_ENV !== 'test') {
      console.error(`[redis:${name}] error:`, err.message);
    }
  });

  return client;
}

export const redis = createClient('cmd');
export const redisPub = createClient('pub');
export const redisSub = createClient('sub');

export async function checkRedisHealth(): Promise<boolean> {
  try {
    const res = await redis.ping();
    return res === 'PONG';
  } catch {
    return false;
  }
}

export async function closeRedis(): Promise<void> {
  await Promise.allSettled([redis.quit(), redisPub.quit(), redisSub.quit()]);
}
