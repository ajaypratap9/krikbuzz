import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { checkDbHealth } from './db/index.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { AppError } from './utils/errors.js';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.NODE_ENV !== 'test',
    trustProxy: true,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  });

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('X-Instance-Id', env.INSTANCE_ID);
    return payload;
  });

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: err.issues[0]?.message ?? 'Validation error',
        code: 'validation_error',
        issues: err.issues,
      });
    }
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({
        error: err.message,
        code: err.code,
        details: err.details,
      });
    }
    app.log.error(err);
    const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
    const errMsg = err instanceof Error ? err.message : 'Request failed';
    return reply.code(statusCode).send({
      error: statusCode >= 500 ? 'Internal server error' : errMsg,
      code: 'internal_error',
    });
  });

  app.get('/api/health', async (_request, reply) => {
    const dbOk = await checkDbHealth();
    return reply.code(200).send({
      status: 'ok',
      instanceId: env.INSTANCE_ID,
      db: dbOk ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
    });
  });

  await app.register(authRoutes);

  return app;
}
