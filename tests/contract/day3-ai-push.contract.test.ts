import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { buildApp } from '../../apps/api/src/app.js';
import { pool } from '../../apps/api/src/db/index.js';
import { runMigrations } from '../../apps/api/src/db/migrate.js';
import { seedUsers } from '../../apps/api/src/db/seed.js';
import type { WsHub } from '../../apps/api/src/realtime/ws-hub.js';
import { closeRedis } from '../../apps/api/src/redis/client.js';
import { createConfiguredWsHub, wireMatchLifecycleHooks } from '../../apps/api/src/server.js';

describe('Day 3 Contract: Non-Blocking AI Commentary, Grounded Ask, G2 Innings Summary & Web Push', () => {
  let app: FastifyInstance;
  let wsHub: WsHub;
  let baseUrl = '';
  let wsBaseUrl = '';
  let adminToken = '';
  const matchId = `ai_contract_${Date.now()}`;

  beforeAll(async () => {
    await runMigrations();
    await seedUsers();
    wireMatchLifecycleHooks();

    wsHub = createConfiguredWsHub();
    app = await buildApp({ getHubStats: () => wsHub.getStats() });
    app.server.on('upgrade', (req, socket, head) => {
      wsHub.handleUpgrade(req, socket, head);
    });

    baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
    wsBaseUrl = baseUrl.replace('http://', 'ws://');

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@12345' }),
    });
    adminToken = ((await loginRes.json()) as { token: string }).token;

    const createRes = await fetch(`${baseUrl}/api/matches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ id: matchId, title: 'AI Grounding T20', maxOvers: 1 }),
    });
    expect(createRes.status).toBe(201);
  });

  afterAll(async () => {
    await pool.query('DELETE FROM matches WHERE id = $1', [matchId]).catch(() => undefined);
    await wsHub.close();
    await app.close();
    await closeRedis();
    await pool.end();
  });

  it('delivers ball immediately (<1s), emits async commentary + G2 3-highlight summary, and answers/refuses Ask the Match strictly from DB', async () => {
    let ballDeliveredAt = 0;
    let commentaryReceived: string | null = null;
    let summaryReceived: { innings: number; highlights: string[] } | null = null;

    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=${matchId}`);
    let resolveSnapshot: (() => void) | null = null;
    const snapshotReady = new Promise<void>((resolve) => {
      resolveSnapshot = resolve;
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as {
        type: string;
        seq?: number;
        commentary?: string;
        innings?: number;
        highlights?: string[];
      };
      if (msg.type === 'snapshot') {
        resolveSnapshot?.();
      }
      if (msg.type === 'ball' && msg.seq === 1) {
        ballDeliveredAt = Date.now();
      }
      if (msg.type === 'commentary' && msg.seq === 1 && msg.commentary) {
        commentaryReceived = msg.commentary;
      }
      if (msg.type === 'innings_summary' && msg.innings === 1 && msg.highlights) {
        summaryReceived = { innings: msg.innings, highlights: msg.highlights };
      }
    });

    await snapshotReady;

    // Simulate 6 balls to complete 1-over Innings 1 (4, 6, 1, 0, 2, 4 -> 17 runs, top scorer ~10+)
    const started = Date.now();
    for (const runsOffBat of [4, 6, 1, 0, 2, 4]) {
      const r = await fetch(`${baseUrl}/api/matches/${matchId}/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'step', runsOffBat }),
      });
      expect(r.status).toBe(200);
    }

    // Wait briefly for async commentary + innings summary hooks
    for (let i = 0; i < 40; i++) {
      if (commentaryReceived && summaryReceived) break;
      await new Promise((r) => setTimeout(r, 150));
    }

    ws.close();

    expect(ballDeliveredAt).toBeGreaterThan(0);
    expect(ballDeliveredAt - started).toBeLessThan(1000);
    expect(typeof commentaryReceived).toBe('string');
    expect(commentaryReceived!.length).toBeGreaterThan(8);
    expect(summaryReceived?.innings).toBe(1);
    expect(summaryReceived?.highlights.length).toBe(3);

    // Verify commentary persisted into /balls?since=0
    const ballsRes = await fetch(`${baseUrl}/api/matches/${matchId}/balls?since=0`);
    const ballsJson = (await ballsRes.json()) as { balls: Array<{ seq: number; commentary: string | null }> };
    expect(ballsJson.balls[0]?.commentary).toBeTruthy();

    // Verify G2 innings summary persisted in GET /api/matches/:id
    const detailRes = await fetch(`${baseUrl}/api/matches/${matchId}`);
    const detailJson = (await detailRes.json()) as {
      inningsSummaries: Array<{ innings: number; highlights: string[] }>;
    };
    expect(detailJson.inningsSummaries[0]?.highlights).toHaveLength(3);

    // Ask the Match — supported stat
    const askTop = await fetch(`${baseUrl}/api/matches/${matchId}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    expect(askTop.status).toBe(200);
    const topJson = (await askTop.json()) as { answer: string; grounded: boolean; supported: boolean };
    expect(topJson.grounded).toBe(true);
    expect(topJson.supported).toBe(true);
    expect(topJson.answer).toMatch(/Sudharsan|Gill/i);

    // Ask the Match — unrecorded metric MUST refuse cleanly
    const askSpeed = await fetch(`${baseUrl}/api/matches/${matchId}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'What was the fastest bowling speed in km/h?' }),
    });
    expect(askSpeed.status).toBe(200);
    const speedJson = (await askSpeed.json()) as { answer: string; grounded: boolean; supported: boolean };
    expect(speedJson.grounded).toBe(true);
    expect(speedJson.supported).toBe(false);
    expect(speedJson.answer.toLowerCase()).toContain('cannot');
  });

  it('serves VAPID public key and manages Web Push subscriptions', async () => {
    const keyRes = await fetch(`${baseUrl}/api/push/vapid-key`);
    expect(keyRes.status).toBe(200);
    const keyBody = (await keyRes.json()) as { publicKey: string };
    expect(keyBody.publicKey.length).toBeGreaterThan(20);

    const endpoint = `https://push.example.test/sub/${Date.now()}`;
    const subRes = await fetch(`${baseUrl}/api/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId,
        subscription: {
          endpoint,
          keys: { p256dh: 'test_p256dh_key', auth: 'test_auth_secret' },
        },
      }),
    });
    expect(subRes.status).toBe(201);

    const unsubRes = await fetch(`${baseUrl}/api/push/unsubscribe`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
    expect(unsubRes.status).toBe(200);
  });
});
