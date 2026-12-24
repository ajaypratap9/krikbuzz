import { chatRequestSchema, type ChatMessage } from '@krikbuzz/shared';
import { desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { chatMessages } from '../../db/schema.js';
import { publishMatchEvent } from '../../realtime/events.js';
import { checkSlidingWindowRateLimit } from '../../redis/rate-limiter.js';
import { AppError } from '../../utils/errors.js';
import { requireAuth } from '../auth/auth.guard.js';
import { matchExists } from '../matches/matches.service.js';
import { moderateChatMessage } from './moderation.js';

const CHAT_LIMIT = 5;
const CHAT_WINDOW_MS = 10_000;

export async function getRecentChatMessages(matchId: string, limit = 50): Promise<ChatMessage[]> {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.matchId, matchId))
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);

  return rows.reverse().map((r) => ({
    id: r.id,
    matchId: r.matchId,
    userId: r.userId,
    userName: r.userName,
    text: r.text,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function chatRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/matches/:id/chat', async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    if (!(await matchExists(id))) {
      throw new AppError(404, `Match '${id}' not found`, 'match_not_found');
    }
    const messages = await getRecentChatMessages(id, 50);
    return reply.code(200).send({ messages });
  });

  app.post('/api/matches/:id/chat', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const body = chatRequestSchema.parse(request.body);

    if (!(await matchExists(id))) {
      throw new AppError(404, `Match '${id}' not found`, 'match_not_found');
    }

    // 1. Atomic Redis Lua Sliding-Window Rate Limit BEFORE AI Moderation
    const rlKey = `kb:rl:chat:${id}:${request.user!.id}`;
    const rl = await checkSlidingWindowRateLimit(rlKey, CHAT_LIMIT, CHAT_WINDOW_MS);
    if (!rl.allowed) {
      void reply.header('Retry-After', String(rl.retryAfterSeconds));
      throw new AppError(
        429,
        `Rate limit exceeded: max ${CHAT_LIMIT} messages per 10 seconds`,
        'rate_limited',
        { retryAfterSeconds: rl.retryAfterSeconds },
      );
    }

    // 2. 2-Tier Cricket-Aware AI Moderation (HTTP 422 on abuse)
    const mod = await moderateChatMessage(body.text);
    if (!mod.allowed) {
      throw new AppError(422, mod.reason ?? 'Message blocked by moderation', 'moderation_blocked');
    }

    // 3. Persist & fan out via Redis Pub/Sub -> WS Hub
    const [inserted] = await db
      .insert(chatMessages)
      .values({
        matchId: id,
        userId: request.user!.id,
        userName: request.user!.name,
        text: body.text,
      })
      .returning();

    const message: ChatMessage = {
      id: inserted!.id,
      matchId: inserted!.matchId,
      userId: inserted!.userId,
      userName: inserted!.userName,
      text: inserted!.text,
      createdAt: inserted!.createdAt.toISOString(),
    };

    await publishMatchEvent(id, {
      type: 'chat',
      matchId: id,
      message,
    }).catch(() => undefined);

    return reply.code(201).send({ message });
  });
}
