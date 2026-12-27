import { simulateRequestSchema, type DeliveryInput } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../../utils/errors.js';
import { requireAuth, requireRole } from '../auth/auth.guard.js';
import {
  commitBall,
  createOrResetCustomMatch,
  getBallsSince,
  getMatchDetail,
  listMatches,
  resetMatchCycle,
} from './matches.service.js';
import { generateRealisticDelivery, setSimulatorPaused } from './simulator.js';

export async function matchesRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/matches',
    { preHandler: [requireAuth, requireRole('admin')] },
    async (request, reply) => {
      const body = z
        .object({
          id: z.string().trim().min(2).max(64).regex(/^[a-zA-Z0-9_-]+$/),
          title: z.string().trim().min(3).max(140).optional(),
          maxOvers: z.coerce.number().int().min(1).max(50).optional(),
          venue: z.string().trim().max(140).optional(),
          teamAName: z.string().trim().min(2).max(80).optional(),
          teamAShort: z.string().trim().min(2).max(6).optional(),
          teamBName: z.string().trim().min(2).max(80).optional(),
          teamBShort: z.string().trim().min(2).max(6).optional(),
          externalMatchId: z.string().trim().max(80).optional(),
        })
        .parse(request.body);
      const match = await createOrResetCustomMatch(body);
      return reply.code(201).send({ match });
    },
  );

  app.get('/api/matches', async (_request, reply) => {
    const list = await listMatches();
    return reply.code(200).send({ matches: list });
  });

  app.get('/api/matches/:id', async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const detail = await getMatchDetail(id);
    return reply.code(200).send(detail);
  });

  app.get('/api/matches/:id/balls', async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
    const query = z.object({ since: z.string().optional() }).parse(request.query);

    let sinceSeq = 0;
    if (query.since !== undefined && query.since !== '') {
      const parsed = Number(query.since);
      if (!Number.isInteger(parsed) || parsed < 0) {
        throw new AppError(400, 'Query parameter `since` must be a non-negative integer', 'invalid_since');
      }
      sinceSeq = parsed;
    }

    const ballList = await getBallsSince(id, sinceSeq);
    return reply.code(200).send({ balls: ballList });
  });

  app.post(
    '/api/matches/:id/simulate',
    { preHandler: [requireAuth, requireRole('admin')] },
    async (request, reply) => {
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params);
      const body = simulateRequestSchema.parse(request.body ?? {});

      if (body.action === 'pause') {
        await setSimulatorPaused(id, true);
        return reply.code(200).send({ ok: true, action: 'pause', matchId: id });
      }

      if (body.action === 'resume') {
        await setSimulatorPaused(id, false);
        return reply.code(200).send({ ok: true, action: 'resume', matchId: id });
      }

      if (body.action === 'reset') {
        const match = await resetMatchCycle(id);
        return reply.code(200).send({ ok: true, action: 'reset', match });
      }

      const detail = await getMatchDetail(id);

      if (body.action === 'step_over') {
        const activeInn = detail.scoreboard.innings[detail.scoreboard.currentInnings - 1];
        const remainingInOver = activeInn ? 6 - (activeInn.legalBalls % 6) : 6;
        const results = [];
        let legalAdvanced = 0;
        let safety = 0;
        while (legalAdvanced < remainingInOver && safety < 14) {
          safety += 1;
          const latest = await getMatchDetail(id);
          if (latest.scoreboard.status === 'completed') break;
          if (latest.scoreboard.status === 'innings_break' && results.length > 0) break;
          const delivery = generateRealisticDelivery(latest.scoreboard);
          const committed = await commitBall(id, delivery, { autoResetOnCompleted: false });
          results.push(committed.ball);
          if (committed.ball.isLegal) legalAdvanced += 1;
          if (committed.inningsEnded) break;
        }
        const updated = await getMatchDetail(id);
        return reply.code(200).send({
          ok: true,
          action: 'step_over',
          ballsSimulated: results.length,
          balls: results,
          scoreboard: updated.scoreboard,
        });
      }

      // Default: 'step' (supports explicit deterministic ball overrides for testing or realistic auto ball)
      const hasExplicitOverride =
        body.runs !== undefined ||
        body.runsOffBat !== undefined ||
        body.extraType !== undefined ||
        body.extraRuns !== undefined ||
        body.isWicket !== undefined;

      const delivery: DeliveryInput = hasExplicitOverride
        ? {
            runs: body.runs,
            runsOffBat: body.runsOffBat,
            extraType: body.extraType,
            extraRuns: body.extraRuns,
            isWicket: body.isWicket,
            wicketType: body.wicketType,
            dismissedRole: body.dismissedRole,
            fielderName: body.fielderName,
          }
        : generateRealisticDelivery(detail.scoreboard);

      const committed = await commitBall(id, delivery, { autoResetOnCompleted: true });
      return reply.code(200).send({
        ok: true,
        action: 'step',
        ball: committed.ball,
        scoreboard: committed.scoreboard,
        completedOver: committed.completedOver,
        inningsEnded: committed.inningsEnded,
      });
    },
  );
}
