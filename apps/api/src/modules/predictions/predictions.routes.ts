import { predictionRequestSchema } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { optionalAuth, requireAuth } from '../auth/auth.guard.js';
import { getMatchLeaderboard } from '../matches/matches.service.js';
import { getUserPredictionsForMatch, submitPrediction } from './predictions.service.js';

export async function predictionsRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/matches/:id/predictions',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const body = predictionRequestSchema.parse(request.body);
      const prediction = await submitPrediction({
        matchId: id,
        userId: request.user!.id,
        innings: body.innings as 1 | 2,
        over: body.over,
        bucket: body.bucket,
      });
      return reply.code(201).send({ prediction });
    },
  );

  app.get(
    '/api/matches/:id/predictions/me',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const list = await getUserPredictionsForMatch(id, request.user!.id);
      return reply.code(200).send({ predictions: list });
    },
  );

  app.get(
    '/api/matches/:id/leaderboard',
    { preHandler: [optionalAuth] },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const leaderboard = await getMatchLeaderboard(id);
      const currentUser = request.user
        ? leaderboard.find((entry) => entry.userId === request.user!.id) ?? null
        : null;
      return reply.code(200).send({ leaderboard, currentUser });
    },
  );
}
