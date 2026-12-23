import type { PublicUser, UserRole } from '@krikbuzz/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AppError } from '../../utils/errors.js';
import { verifyToken } from './auth.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: PublicUser;
  }
}

function extractBearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = extractBearerToken(request);
  if (!token) {
    throw new AppError(401, 'Authorization Bearer token required', 'unauthorized');
  }
  request.user = verifyToken(token);
}

export async function optionalAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const token = extractBearerToken(request);
  if (!token) return;
  try {
    request.user = verifyToken(token);
  } catch {
    request.user = undefined;
  }
}

export function requireRole(role: UserRole) {
  return async function checkRole(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
    if (!request.user) {
      throw new AppError(401, 'Authentication required', 'unauthorized');
    }
    if (request.user.role !== role) {
      throw new AppError(403, `Forbidden: ${role} role required`, 'forbidden');
    }
  };
}
