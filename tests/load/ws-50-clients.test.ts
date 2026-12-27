import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { pool } from '../../apps/api/src/db/index.js';

const API1_PORT = 4101;
const API2_PORT = 4102;
const API1_URL = `http://127.0.0.1:${API1_PORT}`;
const API2_URL = `http://127.0.0.1:${API2_PORT}`;
const WS1_URL = `ws://127.0.0.1:${API1_PORT}`;
const WS2_URL = `ws://127.0.0.1:${API2_PORT}`;

const SERVER_ENTRY = path.resolve(process.cwd(), 'apps/api/dist/server.js');

async function waitForHealth(url: string, expectedInstance: string): Promise<void> {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) {
        const body = (await res.json()) as { status: string; instanceId: string; db: string; redis: string };
        if (body.status === 'ok' && body.instanceId === expectedInstance && body.db === 'ok' && body.redis === 'ok') {
          return;
        }
      }
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${expectedInstance} health at ${url}`);
}

interface ClientTracker {
  id: number;
  url: string;
  ws: WebSocket;
  seqs: number[];
  arrivalBySeq: Map<number, number>;
  snapshotReceived: boolean;
}

function connectClient(id: number, baseWsUrl: string, matchId: string, since?: number): Promise<ClientTracker> {
  return new Promise((resolve, reject) => {
    const query = since !== undefined ? `&since=${since}` : '';
    const ws = new WebSocket(`${baseWsUrl}/ws?matchId=${encodeURIComponent(matchId)}${query}`);
    const tracker: ClientTracker = {
      id,
      url: baseWsUrl,
      ws,
      seqs: [],
      arrivalBySeq: new Map(),
      snapshotReceived: false,
    };

    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`Client #${id} timed out connecting to ${baseWsUrl}`));
    }, 8000);

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type: string; seq?: number };
      if (msg.type === 'snapshot') {
        tracker.snapshotReceived = true;
      } else if (msg.type === 'ball' && typeof msg.seq === 'number') {
        tracker.seqs.push(msg.seq);
        tracker.arrivalBySeq.set(msg.seq, performance.now());
      }
    });

    ws.on('open', () => {
      clearTimeout(timer);
      resolve(tracker);
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('Scale & Latency Benchmark: 50 Concurrent WS Clients across 2 API Instances (G1 + M3)', () => {
  let proc1: ChildProcess;
  let proc2: ChildProcess;
  let adminToken = '';
  const matchId = `load_${Date.now()}`;
  const activeSockets: WebSocket[] = [];

  beforeAll(async () => {
    proc1 = spawn('node', [SERVER_ENTRY], {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(API1_PORT),
        HOST: '127.0.0.1',
        INSTANCE_ID: 'api-1',
        DISABLE_SIMULATOR: '1',
      },
      stdio: 'pipe',
    });

    proc2 = spawn('node', [SERVER_ENTRY], {
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(API2_PORT),
        HOST: '127.0.0.1',
        INSTANCE_ID: 'api-2',
        DISABLE_SIMULATOR: '1',
      },
      stdio: 'pipe',
    });

    await Promise.all([
      waitForHealth(API1_URL, 'api-1'),
      waitForHealth(API2_URL, 'api-2'),
    ]);

    const loginRes = await fetch(`${API1_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@krikbuzz.live', password: 'Admin@12345' }),
    });
    expect(loginRes.status).toBe(200);
    adminToken = ((await loginRes.json()) as { token: string }).token;

    const createRes = await fetch(`${API1_URL}/api/matches`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ id: matchId, title: '50-Client Scale T20', maxOvers: 10 }),
    });
    expect(createRes.status).toBe(201);
  }, 30_000);

  afterAll(async () => {
    for (const s of activeSockets) {
      if (s.readyState === WebSocket.OPEN || s.readyState === WebSocket.CONNECTING) {
        s.close();
      }
    }
    proc1?.kill('SIGTERM');
    proc2?.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    await pool.query('DELETE FROM matches WHERE id = $1', [matchId]).catch(() => undefined);
    await pool.end();
  });

  it('fans out every ball to all 50 clients (25 on api-1 + 25 on api-2) in < 1000ms and replays missed balls seamlessly', async () => {
    // 1. Connect 50 concurrent WS clients split across api-1 and api-2
    const trackers = await Promise.all(
      Array.from({ length: 50 }, (_, idx) => {
        const target = idx < 25 ? WS1_URL : WS2_URL;
        return connectClient(idx + 1, target, matchId);
      }),
    );
    for (const t of trackers) activeSockets.push(t.ws);

    // Wait briefly for initial snapshots on all 50 clients
    for (let i = 0; i < 40; i++) {
      if (trackers.every((t) => t.snapshotReceived)) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(trackers.every((t) => t.snapshotReceived)).toBe(true);

    // 2. Emit 5 balls on api-1 and measure end-to-end fan-out latency across all 50 clients
    const latenciesMs: number[] = [];
    for (let seq = 1; seq <= 5; seq++) {
      const sentAt = performance.now();
      const simRes = await fetch(`${API1_URL}/api/matches/${matchId}/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'step', runsOffBat: seq % 2 === 0 ? 4 : 1 }),
      });
      expect(simRes.status).toBe(200);

      // Wait until all 50 clients receive `seq`
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        if (trackers.every((t) => t.arrivalBySeq.has(seq))) break;
        await new Promise((r) => setTimeout(r, 10));
      }

      for (const t of trackers) {
        const arrivedAt = t.arrivalBySeq.get(seq);
        expect(arrivedAt, `Client #${t.id} missing seq ${seq}`).toBeDefined();
        latenciesMs.push(arrivedAt! - sentAt);
      }
    }

    latenciesMs.sort((a, b) => a - b);
    const p50 = latenciesMs[Math.floor(latenciesMs.length * 0.5)]!;
    const p95 = latenciesMs[Math.floor(latenciesMs.length * 0.95)]!;
    const maxLat = latenciesMs[latenciesMs.length - 1]!;
    console.info(
      `[50-client WS benchmark] samples=${latenciesMs.length} p50=${p50.toFixed(1)}ms p95=${p95.toFixed(1)}ms max=${maxLat.toFixed(1)}ms`,
    );

    expect(maxLat).toBeLessThan(1000);
    for (const t of trackers) {
      expect(t.seqs).toEqual([1, 2, 3, 4, 5]);
    }

    // 3. Disconnect 10 clients (5 from api-1, 5 from api-2)
    const dropped = trackers.slice(20, 30);
    for (const d of dropped) {
      d.ws.close();
    }
    await new Promise((r) => setTimeout(r, 150));

    // Emit seq 6..9 while those 10 clients are offline
    for (const r of [1, 4, 6, 2]) {
      const simRes = await fetch(`${API1_URL}/api/matches/${matchId}/simulate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'step', runsOffBat: r }),
      });
      expect(simRes.status).toBe(200);
    }

    // 4. Reconnect the 10 dropped clients to the OPPOSITE hub instance with ?since=5
    const reconnected = await Promise.all(
      dropped.map((d) => {
        const oppositeWs = d.url === WS1_URL ? WS2_URL : WS1_URL;
        return connectClient(d.id, oppositeWs, matchId, 5);
      }),
    );
    for (const r of reconnected) activeSockets.push(r.ws);

    // Trigger live ball seq=10 immediately after reconnects initiate
    const sim10 = await fetch(`${API1_URL}/api/matches/${matchId}/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action: 'step', runsOffBat: 6 }),
    });
    expect(sim10.status).toBe(200);

    // Wait for all 10 reconnected clients to receive [6, 7, 8, 9, 10]
    const replayDeadline = Date.now() + 4000;
    while (Date.now() < replayDeadline) {
      if (reconnected.every((r) => r.seqs.length >= 5)) break;
      await new Promise((r) => setTimeout(r, 25));
    }

    for (const r of reconnected) {
      expect(r.seqs, `Reconnected client #${r.id} missed or duplicated balls`).toEqual([6, 7, 8, 9, 10]);
    }
  }, 30_000);
});
