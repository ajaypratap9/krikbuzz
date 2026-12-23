import type { PublicUser } from '@krikbuzz/shared';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { AppError } from '../../utils/errors.js';

interface JwtPayloadShape {
  sub: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(user: PublicUser): string {
  const payload: JwtPayloadShape = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): PublicUser {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayloadShape;
    if (!decoded?.sub || !decoded?.email || (decoded.role !== 'fan' && decoded.role !== 'admin')) {
      throw new AppError(401, 'Invalid authentication token', 'invalid_token');
    }
    return {
      id: decoded.sub,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(401, 'Invalid or expired authentication token', 'invalid_token');
  }
}

export async function signupUser(input: {
  email: string;
  password: string;
  name: string;
}): Promise<{ token: string; user: PublicUser }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing) {
    throw new AppError(409, 'An account with this email already exists', 'email_exists');
  }

  const passwordHash = await hashPassword(input.password);
  const [created] = await db
    .insert(users)
    .values({
      email: normalizedEmail,
      passwordHash,
      name: input.name.trim(),
      // Never accept role from signup payload — strictly enforce 'fan' server-side
      role: 'fan',
    })
    .returning({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
    });

  if (!created) {
    throw new AppError(500, 'Failed to create user account', 'signup_failed');
  }

  const publicUser: PublicUser = {
    id: created.id,
    email: created.email,
    name: created.name,
    role: created.role,
  };
  return { token: signToken(publicUser), user: publicUser };
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: PublicUser }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const [row] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (!row) {
    throw new AppError(401, 'Invalid email or password', 'invalid_credentials');
  }

  const valid = await verifyPassword(input.password, row.passwordHash);
  if (!valid) {
    throw new AppError(401, 'Invalid email or password', 'invalid_credentials');
  }

  const publicUser: PublicUser = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
  return { token: signToken(publicUser), user: publicUser };
}

export async function getUserById(id: string): Promise<PublicUser | null> {
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
    })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  return row ?? null;
}
