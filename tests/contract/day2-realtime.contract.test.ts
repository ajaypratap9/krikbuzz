import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { buildApp } from '../../apps/api/src/app.js';
import { pool } from '../../apps/api/src/db/index.js';
import { runMigrations } from '../../apps/api/src/db/migrate.js';
import { seedUsers } from '../../apps/api/src/db/seed.js';
import { ensureDemoMatchExists } from '../../apps/api/src/modules/matches/matches.service.js';
import { createConfiguredWsHub } from '../../apps/api/src/server.js';
import { closeRedis, redis } from '../../apps/api/src/redis/client.js';
import type { WsHub } from '../../apps/api/src/realtime/ws-hub.js';

describe('Day 2 Contract: Realtime WS Replay, Predictions, Rate-Limited Chat & Simulate RBAC', () => {
  let app: FastifyInstance;
  let wsHub: WsHub;
  let baseUrl = '';
  let wsBaseUrl = '';
  let adminToken = '';
  let fan1Token = '';
  let fan2Token = '';
  const testMatchId = `contract_${Date.now()}`;

  beforeAll(async () => {
    await runMigrations();
    await seedUsers();
    await ensureDemoMatchExists();

    wsHub = createConfiguredWsHub();
    app = await buildApp({ getHubStats: () => wsHub.getStats() });
    app.server.on('upgrade', (req, socket, head) => {
      wsHub.handleUpgrade(req, socket, head);
    });

    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    baseUrl = address;
    wsBaseUrl = address.replace('http://', 'ws://');

    const adminRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@12345' }),
    });
    adminToken = ((await adminRes.json()) as { token: string }).token;

    const fan1Res = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `predfan1_${Date.now()}@krikbuzz.live`,
        password: 'Password123',
        name: 'Predictor One',
      }),
    });
    fan1Token = ((await fan1Res.json()) as { token: string }).token;

    const fan2Res = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `predfan2_${Date.now()}@krikbuzz.live`,
        password: 'Password123',
        name: 'Predictor Two',
      }),
    });
    fan2Token = ((await fan2Res.json()) as { token: string }).token;

    // Create isolated match for deterministic contract verification
    const createRes = await fetch(`${baseUrl}/api/matches`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ id: testMatchId, title: 'Contract Test T20', maxOvers: 5 }),
    });
    expect(createRes.status).toBe(201);
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM matches WHERE id = $1`, [testMatchId]).catch(() => undefined);
    await wsHub.close();
    await app.close();
    await closeRedis();
    await pool.end();
  });

  it('GET /api/matches lists demo and created matches, and /simulate is admin-only', async () => {
    const res = await fetch(`${baseUrl}/api/matches`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { matches: Array<{ id: string }> };
    expect(body.matches.some((m) => m.id === 'demo')).toBe(true);
    expect(body.matches.some((m) => m.id === testMatchId)).toBe(true);

    const unauthSim = await fetch(`${baseUrl}/api/matches/${testMatchId}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'step' }),
    });
    expect(unauthSim.status).toBe(401);

    const fanSim = await fetch(`${baseUrl}/api/matches/${testMatchId}/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authorization: `Bearer ${fan1Token}`,
      },
      body: JSON.stringify({ action: 'step' }),
    });
    expect(fanSim.status).toBe(403);
  });

  it('enforces prediction locking (even on wide), prevents double predictions, scores 10/3/0, and replays missed WS balls in order', async () => {
    // 1. Fan 1 predicts Over 1 ("6-10") and Over 2 ("0-5") before Over 1 starts
    const p1 = await fetch(`${baseUrl}/api/matches/${testMatchId}/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    expect(p1.status).toBe(201);

    // Duplicate prediction for same over -> 409
    const dup = await fetch(`${baseUrl}/api/matches/${testMatchId}/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
    });
    expect(dup.status).toBe(409);

    // 2. Admin bowls a WIDE to start Over 1 (legalBalls stays 0, yet Over 1 is LOCKED!)
    const wideStep = await fetch(`${baseUrl}/api/matches/${testMatchId}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'step', extraType: 'WD' }),
    });
    expect(wideStep.status).toBe(200);

    // Fan 2 tries predicting Over 1 after the wide -> 409 locked!
    const lockedPred = await fetch(`${baseUrl}/api/matches/${testMatchId}/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    expect(lockedPred.status).toBe(409);

    // Fan 2 predicts Over 2 ("11+") while Over 1 is still in progress
    const p2 = await fetch(`${baseUrl}/api/matches/${testMatchId}/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '11+' }),
    });
    expect(p2.status).toBe(201);

    // Fan 1 predicts Over 2 ("0-5")
    const p1Over2 = await fetch(`${baseUrl}/api/matches/${testMatchId}/predictions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ innings: 1, over: 2, bucket: '0-5' }),
    });
    expect(p1Over2.status).toBe(201);

    // 3. Complete Over 1 with 6 legal deliveries: 4, 1, 1, 1, 0, 0 -> total over runs = 1(WD)+7 = 8 ("6-10" -> Fan 1 gets 10 pts!)
    const over1BatRuns = [4, 1, 1, 1, 0, 0];
    for (const r of over1BatRuns) {
      const s = await fetch(`${baseUrl}/api/matches/${testMatchId}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'step', runsOffBat: r }),
      });
      expect(s.status).toBe(200);
    }

    // Complete Over 2 with 6 legal deliveries totaling 7 runs ("6-10" -> Fan 1 "0-5" gets 3 pts, Fan 2 "11+" gets 3 pts!)
    const over2BatRuns = [4, 1, 1, 1, 0, 0];
    for (const r of over2BatRuns) {
      const s = await fetch(`${baseUrl}/api/matches/${testMatchId}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'step', runsOffBat: r }),
      });
      expect(s.status).toBe(200);
    }

    // Verify leaderboard points: Fan 1 = 10 + 3 = 13 pts, Fan 2 = 3 pts
    const lbRes = await fetch(`${baseUrl}/api/matches/${testMatchId}/leaderboard`);
    expect(lbRes.status).toBe(200);
    const lb = (await lbRes.json()) as {
      leaderboard: Array<{ name: string; points: number; exactHits: number; closeHits: number }>;
    };
    expect(lb.leaderboard[0]?.name).toBe('Predictor One');
    expect(lb.leaderboard[0]?.points).toBe(13);
    expect(lb.leaderboard[0]?.exactHits).toBe(1);
    expect(lb.leaderboard[0]?.closeHits).toBe(1);
    expect(lb.leaderboard[1]?.points).toBe(3);

    // 4. REST balls?since=8 check (13 total balls so far -> should return seq 9..13)
    const sinceRes = await fetch(`${baseUrl}/api/matches/${testMatchId}/balls?since=8`);
    expect(sinceRes.status).toBe(200);
    const sinceBody = (await sinceRes.json()) as { balls: Array<{ seq: number }> };
    expect(sinceBody.balls.map((b) => b.seq)).toEqual([9, 10, 11, 12, 13]);

    // 5. WebSocket reconnect replay test: connect with since=10, expect 11, 12, 13 then live 14 in strict order!
    const receivedSeqs: number[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=${testMatchId}&since=10`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`Timed out waiting for WS balls, got: ${JSON.stringify(receivedSeqs)}`));
      }, 5000);

      ws.on('message', async (raw) => {
        const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          receivedSeqs.push(msg.seq);
          if (receivedSeqs.length === 3) {
            // Replay finished (11,12,13), now trigger live ball 14!
            await fetch(`${baseUrl}/api/matches/${testMatchId}/simulate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminToken}` },
              body: JSON.stringify({ action: 'step', runsOffBat: 6 }),
            });
          } else if (receivedSeqs.length === 4) {
            clearTimeout(timer);
            ws.close();
            resolve();
          }
        }
      });
      ws.on('error', reject);
    });

    expect(receivedSeqs).toEqual([11, 12, 13, 14]);
  });

  it('enforces 5 msgs / 10s chat rate limit (429), blocks abuse (422), and broadcasts clean chat', async () => {
    await redis.del(`kb:rl:chat:${testMatchId}:test`);

    // Abusive message -> 422
    const abuse = await fetch(`${baseUrl}/api/matches/${testMatchId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ text: 'you are an asshole' }),
    });
    expect(abuse.status).toBe(422);

    // Note: the blocked attempt consumed 1 slot in the sliding window (protects LLM quota);
    // send 4 more clean messages -> total 5 allowed, then 6th within 10s -> 429!
    for (let i = 1; i <= 4; i++) {
      const ok = await fetch(`${baseUrl}/api/matches/${testMatchId}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan1Token}` },
        body: JSON.stringify({ text: `What a thriller shot #${i}!` }),
      });
      expect(ok.status).toBe(201);
    }

    const throttled = await fetch(`${baseUrl}/api/matches/${testMatchId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ text: 'Message 6 should be rate limited' }),
    });
    expect(throttled.status).toBe(429);
    expect(throttled.headers.get('retry-after')).toBeTruthy();
  });

  it('exposes BigBallsData real cricket series and matches endpoints safely', async () => {
    const [seriesRes, matchesRes] = await Promise.all([
      fetch(`${baseUrl}/api/real/series?limit=5`),
      fetch(`${baseUrl}/api/real/matches?limit=5`),
    ]);
    expect(seriesRes.status).toBe(200);
    expect(matchesRes.status).toBe(200);
  });
});
