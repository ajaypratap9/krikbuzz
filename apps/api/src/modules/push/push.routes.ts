import { pushSubscribeSchema } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { optionalAuth } from '../auth/auth.guard.js';
import {
  deletePushSubscription,
  getOrCreateVapidKeys,
  getSubscribedMatch,
  savePushSubscription,
} from './push.service.js';

export async function pushRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/push/vapid-key', async (_request, reply) => {
    const keys = await getOrCreateVapidKeys();
    return reply.header('Cache-Control', 'no-store').code(200).send({ publicKey: keys.publicKey });
  });

  app.post('/api/push/status', async (request, reply) => {
    const { endpoint, auth } = z.object({
      endpoint: z.string().url(), auth: z.string().min(1),
    }).parse(request.body);
    return reply.header('Cache-Control', 'no-store').send({
      matchId: await getSubscribedMatch(endpoint, auth),
    });
  });

  app.post(
    '/api/push/subscribe',
    { preHandler: [optionalAuth] },
    async (request, reply) => {
      const body = pushSubscribeSchema.parse(request.body);
      await savePushSubscription({
        userId: request.user?.id ?? null,
        matchId: body.matchId,
        endpoint: body.subscription.endpoint,
        p256dh: body.subscription.keys.p256dh,
        auth: body.subscription.keys.auth,
      });
      return reply.code(201).send({ ok: true });
    },
  );

  app.delete('/api/push/unsubscribe', async (request, reply) => {
    const body = z.object({ endpoint: z.string().url() }).parse(request.body);
    await deletePushSubscription(body.endpoint);
    return reply.code(200).send({ ok: true });
  });
}
