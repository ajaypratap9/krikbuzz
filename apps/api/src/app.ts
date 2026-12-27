import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { checkDbHealth } from './db/index.js';
import { aiRoutes } from './modules/ai/ai.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { chatRoutes } from './modules/chat/chat.routes.js';
import { matchesRoutes } from './modules/matches/matches.routes.js';
import { predictionsRoutes } from './modules/predictions/predictions.routes.js';
import { pushRoutes } from './modules/push/push.routes.js';
import { realDataRoutes } from './modules/real-data/real-data.routes.js';
import { checkRedisHealth } from './redis/client.js';
import { AppError } from './utils/errors.js';

export interface AppBuildOptions {
  getHubStats?: () => { instanceId: string; totalConnections: number; rooms: Record<string, number> };
}

export async function buildApp(options: AppBuildOptions = {}): Promise<FastifyInstance> {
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
    const [dbOk, redisOk] = await Promise.all([checkDbHealth(), checkRedisHealth()]);
    return reply.code(200).send({
      status: 'ok',
      instanceId: env.INSTANCE_ID,
      db: dbOk ? 'ok' : 'degraded',
      redis: redisOk ? 'ok' : 'degraded',
      ws: options.getHubStats ? options.getHubStats() : undefined,
      timestamp: new Date().toISOString(),
    });
  });

  await app.register(authRoutes);
  await app.register(matchesRoutes);
  await app.register(predictionsRoutes);
  await app.register(chatRoutes);
  await app.register(aiRoutes);
  await app.register(pushRoutes);
  await app.register(realDataRoutes);

  // Serve built React PWA when running as a unified container or SERVE_WEB=1
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const webDistDir = path.resolve(currentDir, '../../web/dist');
  const shouldServeWeb =
    env.SERVE_WEB === '1' || (env.NODE_ENV === 'production' && env.SERVE_WEB !== '0');

  if (shouldServeWeb && fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/') || request.url.startsWith('/ws')) {
        return reply.code(404).send({ error: 'Not found', code: 'not_found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}
