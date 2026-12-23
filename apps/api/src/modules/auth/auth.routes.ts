import { loginSchema, signupSchema } from '@krikbuzz/shared';
import type { FastifyInstance } from 'fastify';
import { requireAuth, requireRole } from './auth.guard.js';
import { getUserById, loginUser, signupUser } from './auth.service.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/signup', async (request, reply) => {
    const body = signupSchema.parse(request.body);
    const result = await signupUser(body);
    return reply.code(201).send(result);
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body = loginSchema.parse(request.body);
    const result = await loginUser(body);
    return reply.code(200).send(result);
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request, reply) => {
    const user = await getUserById(request.user!.id);
    if (!user) {
      return reply.code(401).send({ error: 'User not found' });
    }
    return reply.code(200).send({ user });
  });

  app.get(
    '/api/auth/admin-check',
    { preHandler: [requireAuth, requireRole('admin')] },
    async (request, reply) => {
      return reply.code(200).send({ ok: true, admin: request.user });
    },
  );
}
