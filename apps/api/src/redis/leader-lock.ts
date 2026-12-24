import { redis } from './client.js';

const ACQUIRE_OR_RENEW_LUA = `
local key = KEYS[1]
local owner = ARGV[1]
local ttl = tonumber(ARGV[2])

local current = redis.call('GET', key)
if not current then
  redis.call('SET', key, owner, 'PX', ttl)
  return 1
end
if current == owner then
  redis.call('PEXPIRE', key, ttl)
  return 1
end
return 0
`;

const RELEASE_IF_OWNER_LUA = `
local key = KEYS[1]
local owner = ARGV[1]
if redis.call('GET', key) == owner then
  return redis.call('DEL', key)
end
return 0
`;

export async function acquireOrRenewLeaderLock(
  lockKey: string,
  ownerId: string,
  ttlMs = 6000,
): Promise<boolean> {
  const res = await redis.eval(ACQUIRE_OR_RENEW_LUA, 1, lockKey, ownerId, String(ttlMs));
  return Number(res) === 1;
}

export async function releaseLeaderLock(lockKey: string, ownerId: string): Promise<void> {
  await redis.eval(RELEASE_IF_OWNER_LUA, 1, lockKey, ownerId);
}
