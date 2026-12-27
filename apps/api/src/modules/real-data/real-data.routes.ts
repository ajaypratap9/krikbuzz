import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  getRealCricketMatchDetail,
  getRealCricketMatches,
  getRealCricketPlayerProfile,
  getRealCricketSeries,
} from './bigballs.service.js';

const realMatchesQuerySchema = z.object({
  status: z.enum(['live', 'finished', 'scheduled']).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  series: z.string().optional(),
  league: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(30).optional(),
});

export async function realDataRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/real/series', async (request, reply) => {
    const query = z.object({ limit: z.coerce.number().int().min(1).max(50).optional() }).parse(request.query);
    const data = await getRealCricketSeries(query.limit);
    return reply.code(200).send(data);
  });

  app.get('/api/real/matches', async (request, reply) => {
    const query = realMatchesQuerySchema.parse(request.query);
    const data = await getRealCricketMatches(query);
    return reply.code(200).send(data);
  });

  app.get('/api/real/matches/:id', async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const data = await getRealCricketMatchDetail(id);
    return reply.code(200).send(data);
  });

  app.get('/api/real/players/:id', async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const data = await getRealCricketPlayerProfile(id);
    return reply.code(200).send(data);
  });
}
