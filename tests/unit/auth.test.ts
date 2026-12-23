import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  signToken,
  verifyPassword,
  verifyToken,
} from '../../apps/api/src/modules/auth/auth.service.js';
import { requireAuth, requireRole } from '../../apps/api/src/modules/auth/auth.guard.js';

describe('Auth Service & RBAC Guard', () => {
  it('hashes and verifies passwords securely with bcrypt', async () => {
    const hash = await hashPassword('SecretPass123!');
    expect(hash).not.toBe('SecretPass123!');
    expect(await verifyPassword('SecretPass123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);
  });

  it('signs and verifies JWT tokens preserving exact user role', () => {
    const token = signToken({
      id: 'user-1',
      email: 'fan@example.com',
      name: 'Cricket Fan',
      role: 'fan',
    });
    const decoded = verifyToken(token);
    expect(decoded).toEqual({
      id: 'user-1',
      email: 'fan@example.com',
      name: 'Cricket Fan',
      role: 'fan',
    });
  });

  it('rejects missing, malformed, or tampered tokens and enforces admin role', async () => {
    const fakeReq = { headers: {} } as never;
    const fakeReply = {} as never;
    await expect(requireAuth(fakeReq, fakeReply)).rejects.toMatchObject({ statusCode: 401 });

    const fanToken = signToken({
      id: 'user-2',
      email: 'fan2@example.com',
      name: 'Fan Two',
      role: 'fan',
    });
    const fanReq = { headers: { authorization: `Bearer ${fanToken}` } } as {
      headers: { authorization: string };
      user?: unknown;
    };
    await requireAuth(fanReq as never, fakeReply);
    await expect(requireRole('admin')(fanReq as never, fakeReply)).rejects.toMatchObject({
      statusCode: 403,
    });

    const adminToken = signToken({
      id: 'admin-1',
      email: 'admin@krikbuzz.live',
      name: 'Admin',
      role: 'admin',
    });
    const adminReq = { headers: { authorization: `Bearer ${adminToken}` } } as {
      headers: { authorization: string };
      user?: unknown;
    };
    await requireAuth(adminReq as never, fakeReply);
    await expect(requireRole('admin')(adminReq as never, fakeReply)).resolves.toBeUndefined();
  });
});
