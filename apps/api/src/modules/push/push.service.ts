import type { BallEvent } from '@krikbuzz/shared';
import { eq } from 'drizzle-orm';
import webpush from 'web-push';
import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { pushSubscriptions } from '../../db/schema.js';
import { redis } from '../../redis/client.js';

const VAPID_REDIS_KEY = 'kb:vapid:keys';

interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
}

let cachedVapidKeys: VapidKeyPair | null = null;

export async function getOrCreateVapidKeys(): Promise<VapidKeyPair> {
  if (cachedVapidKeys) return cachedVapidKeys;

  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    cachedVapidKeys = {
      publicKey: env.VAPID_PUBLIC_KEY,
      privateKey: env.VAPID_PRIVATE_KEY,
    };
    webpush.setVapidDetails(env.VAPID_SUBJECT, cachedVapidKeys.publicKey, cachedVapidKeys.privateKey);
    return cachedVapidKeys;
  }

  try {
    const raw = await redis.get(VAPID_REDIS_KEY);
    if (raw) {
      cachedVapidKeys = JSON.parse(raw) as VapidKeyPair;
      webpush.setVapidDetails(
        env.VAPID_SUBJECT,
        cachedVapidKeys.publicKey,
        cachedVapidKeys.privateKey,
      );
      return cachedVapidKeys;
    }
  } catch {
    // Generate fresh keys below
  }

  const generated = webpush.generateVAPIDKeys();
  cachedVapidKeys = generated;
  await redis.set(VAPID_REDIS_KEY, JSON.stringify(generated)).catch(() => undefined);
  webpush.setVapidDetails(env.VAPID_SUBJECT, generated.publicKey, generated.privateKey);
  return generated;
}

export async function savePushSubscription(params: {
  userId: string | null;
  matchId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}): Promise<void> {
  await db
    .insert(pushSubscriptions)
    .values({
      userId: params.userId,
      matchId: params.matchId,
      endpoint: params.endpoint,
      p256dh: params.p256dh,
      auth: params.auth,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId: params.userId,
        matchId: params.matchId,
        p256dh: params.p256dh,
        auth: params.auth,
      },
    });
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export async function sendWicketPushNotifications(ball: BallEvent): Promise<void> {
  if (!ball.isWicket) return;

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.matchId, ball.matchId));

  if (subs.length === 0) return;

  await getOrCreateVapidKeys();
  const active = ball.scoreboard.activeSummary;
  const payload = JSON.stringify({
    type: 'wicket',
    title: `WICKET! ${ball.dismissedBatterName ?? ball.batsmanName} OUT`,
    body: `${ball.dismissalText ?? 'Wicket!'} • ${active.battingTeamShort} ${active.runs}/${active.wickets} (${active.overs} ov)`,
    matchId: ball.matchId,
    seq: ball.seq,
    url: `/?match=${encodeURIComponent(ball.matchId)}`,
  });

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          { TTL: 60 },
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db
            .delete(pushSubscriptions)
            .where(eq(pushSubscriptions.endpoint, sub.endpoint))
            .catch(() => undefined);
        }
      }
    }),
  );
}
