import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../apps/api/src/app.js';
import { pool } from '../../apps/api/src/db/index.js';
import { runMigrations } from '../../apps/api/src/db/migrate.js';
import { seedUsers } from '../../apps/api/src/db/seed.js';

describe('Day 1 Contract: Health & Auth/RBAC', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    await runMigrations();
    await seedUsers();
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('GET /api/health returns status ok and db ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.db).toBe('ok');
  });

  it('enforces signup role=fan, rejects duplicate emails, and gates admin routes', async () => {
    const email = `contract_${Date.now()}@krikbuzz.live`;

    // Signup with sneaky role: "admin" must still assign role: "fan"
    const signup = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email, password: 'Password123', name: 'Contract Fan', role: 'admin' },
    });
    expect(signup.statusCode).toBe(201);
    const sBody = signup.json();
    expect(sBody.user.role).toBe('fan');
    expect(typeof sBody.token).toBe('string');

    // Duplicate email -> 409
    const dup = await app.inject({
      method: 'POST',
      url: '/api/auth/signup',
      payload: { email, password: 'Password123', name: 'Contract Fan' },
    });
    expect(dup.statusCode).toBe(409);

    // Fan token cannot access admin route -> 403
    const fanAdmin = await app.inject({
      method: 'GET',
      url: '/api/auth/admin-check',
      headers: { authorization: `Bearer ${sBody.token}` },
    });
    expect(fanAdmin.statusCode).toBe(403);

    // Unauthenticated request -> 401
    const unauth = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(unauth.statusCode).toBe(401);

    // Fan login works -> 200
    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password: 'Password123' },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().user.email).toBe(email);

    // Seeded admin login -> 200 & admin-check -> 200
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@krikbuzz.live', password: 'Admin@12345' },
    });
    expect(adminLogin.statusCode).toBe(200);
    const adminToken = adminLogin.json().token as string;
    expect(adminLogin.json().user.role).toBe('admin');

    const adminOk = await app.inject({
      method: 'GET',
      url: '/api/auth/admin-check',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminOk.statusCode).toBe(200);
  });
});
