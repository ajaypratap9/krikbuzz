import { askRequestSchema } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { optionalAuth } from '../auth/auth.guard.js';
import { askTheMatch } from './ai.service.js';

export async function aiRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/matches/:id/ask',
    { preHandler: [optionalAuth] },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const body = askRequestSchema.parse(request.body);
      const result = await askTheMatch(id, body.question);
      return reply.code(200).send(result);
    },
  );
}
