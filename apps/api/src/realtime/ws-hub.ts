import type { IncomingMessage } from 'node:http';
import type { BallEvent, MatchOverview, WSServerMessage } from '@krikbuzz/shared';
import { WebSocket, WebSocketServer } from 'ws';
import { env } from '../config/env.js';
import { redisSub } from '../redis/client.js';
import { MATCH_CHANNEL_PREFIX, matchChannel } from './events.js';

const MAX_BACKPRESSURE_BYTES = 512 * 1024;
const HEARTBEAT_INTERVAL_MS = 20_000;

export interface ClientSession {
  ws: WebSocket;
  matchId: string;
  state: 'REPLAYING' | 'LIVE';
  lastSentSeq: number;
  liveBuffer: WSServerMessage[];
  isAlive: boolean;
}

export interface WsHubDependencies {
  matchExists: (matchId: string) => Promise<boolean>;
  getBallsSince: (matchId: string, sinceSeq: number) => Promise<BallEvent[]>;
  getSnapshot: (matchId: string) => Promise<Extract<WSServerMessage, { type: 'snapshot' }> | null>;
}

/**
 * Pure deterministic helper that drains `liveBuffer` after historical replay,
 * sorting buffered balls by `seq ASC`, skipping duplicates (`seq <= lastSentSeq`),
 * and returning ordered events ready to transmit before switching to LIVE.
 */
export function drainReplayBuffer(
  liveBuffer: WSServerMessage[],
  initialLastSentSeq: number,
): { orderedToEmit: WSServerMessage[]; nextLastSentSeq: number } {
  let lastSentSeq = initialLastSentSeq;
  const orderedToEmit: WSServerMessage[] = [];
  let pendingBalls: Array<Extract<WSServerMessage, { type: 'ball' }>> = [];
  let pendingOthers: WSServerMessage[] = [];

  const flushSegment = () => {
    pendingBalls.sort((a, b) => a.seq - b.seq);
    for (const b of pendingBalls) {
      if (b.seq > lastSentSeq) {
        orderedToEmit.push(b);
        lastSentSeq = b.seq;
      }
    }
    for (const other of pendingOthers) {
      orderedToEmit.push(other);
    }
    pendingBalls = [];
    pendingOthers = [];
  };

  for (const msg of liveBuffer) {
    if (msg.type === 'match_reset') {
      flushSegment();
      orderedToEmit.push(msg);
    } else if (msg.type === 'ball') {
      pendingBalls.push(msg);
    } else {
      pendingOthers.push(msg);
    }
  }
  flushSegment();

  return { orderedToEmit, nextLastSentSeq: lastSentSeq };
}

export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly rooms = new Map<string, Set<ClientSession>>();
  private readonly subscribePromises = new Map<string, Promise<void>>();
  private readonly deps: WsHubDependencies;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private closed = false;

  constructor(deps: WsHubDependencies) {
    this.deps = deps;
    this.wss = new WebSocketServer({ noServer: true });
    this.setupRedisSubscriber();
    this.startHeartbeat();
  }

  private setupRedisSubscriber(): void {
    redisSub.on('message', (channel: string, rawPayload: string) => {
      if (!channel.startsWith(MATCH_CHANNEL_PREFIX)) return;
      const matchId = channel.slice(MATCH_CHANNEL_PREFIX.length);
      this.broadcastSerializedToRoom(matchId, rawPayload);
    });
  }

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      for (const [matchId, sessions] of this.rooms.entries()) {
        for (const session of sessions) {
          if (!session.isAlive) {
            session.ws.terminate();
            this.removeSession(matchId, session);
            continue;
          }
          session.isAlive = false;
          if (session.ws.readyState === WebSocket.OPEN) {
            session.ws.ping();
          }
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref();
  }

  handleUpgrade(request: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer): void {
    const url = new URL(request.url ?? '/ws', 'http://localhost');
    if (url.pathname !== '/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    this.wss.handleUpgrade(request, socket, head, (ws) => {
      void this.onConnection(ws, url);
    });
  }

  private async ensureChannelSubscribed(matchId: string): Promise<void> {
    const ch = matchChannel(matchId);
    let pending = this.subscribePromises.get(ch);
    if (!pending) {
      pending = redisSub.subscribe(ch).then(() => undefined);
      this.subscribePromises.set(ch, pending);
    }
    await pending;
  }

  private async maybeUnsubscribeChannel(matchId: string): Promise<void> {
    const sessions = this.rooms.get(matchId);
    if (!sessions || sessions.size === 0) {
      this.rooms.delete(matchId);
      const ch = matchChannel(matchId);
      const pending = this.subscribePromises.get(ch);
      if (pending) {
        await pending.catch(() => undefined);
        // Re-check room occupancy after subscribe settled to prevent race with new joiners
        const currentSessions = this.rooms.get(matchId);
        if (!currentSessions || currentSessions.size === 0) {
          this.subscribePromises.delete(ch);
          await redisSub.unsubscribe(ch).catch(() => undefined);
        }
      }
    }
  }

  private removeSession(matchId: string, session: ClientSession): void {
    const sessions = this.rooms.get(matchId);
    if (!sessions) return;
    sessions.delete(session);
    if (sessions.size === 0) {
      void this.maybeUnsubscribeChannel(matchId);
    }
  }

  private async onConnection(ws: WebSocket, url: URL): Promise<void> {
    const matchId = (url.searchParams.get('matchId') ?? 'demo').trim();
    const sinceParam = url.searchParams.get('since');

    let sinceSeq: number | undefined;
    if (sinceParam !== null && sinceParam.trim() !== '') {
      const parsed = Number(sinceParam);
      if (!Number.isInteger(parsed) || parsed < 0) {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid since sequence parameter' }));
        ws.close(1008, 'Invalid since');
        return;
      }
      sinceSeq = parsed;
    }

    const exists = await this.deps.matchExists(matchId);
    if (!exists) {
      ws.send(JSON.stringify({ type: 'error', message: `Match ${matchId} not found` }));
      ws.close(1008, 'Match not found');
      return;
    }

    const session: ClientSession = {
      ws,
      matchId,
      state: 'REPLAYING',
      lastSentSeq: sinceSeq ?? -1,
      liveBuffer: [],
      isAlive: true,
    };

    if (!this.rooms.has(matchId)) {
      this.rooms.set(matchId, new Set());
    }
    this.rooms.get(matchId)!.add(session);

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as { type?: string };
        if (msg.type === 'ping' && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    ws.on('close', () => {
      this.removeSession(matchId, session);
    });

    ws.on('error', () => {
      this.removeSession(matchId, session);
    });

    try {
      // Phase 1: Subscribe to Redis Pub/Sub BEFORE historical query so zero balls
      // are missed in the overlap window between DB read and LIVE handoff.
      await this.ensureChannelSubscribed(matchId);

      // Phase 2: Historical replay or initial snapshot
      if (sinceSeq !== undefined) {
        const missed = await this.deps.getBallsSince(matchId, sinceSeq);
        for (const ball of missed) {
          if (ws.readyState !== WebSocket.OPEN) return;
          const ballPayload: Extract<WSServerMessage, { type: 'ball' }> = {
            type: 'ball',
            ...ball,
          };
          ws.send(JSON.stringify(ballPayload));
          session.lastSentSeq = Math.max(session.lastSentSeq, ball.seq);
        }
      } else {
        const snapshot = await this.deps.getSnapshot(matchId);
        if (snapshot && ws.readyState === WebSocket.OPEN) {
          snapshot.instanceId = env.INSTANCE_ID;
          ws.send(JSON.stringify(snapshot));
          session.lastSentSeq = Math.max(session.lastSentSeq, snapshot.match.lastSeq);
        }
      }

      // Phase 3: Drain & deduplicate buffered live messages before entering LIVE mode
      const { orderedToEmit, nextLastSentSeq } = drainReplayBuffer(
        session.liveBuffer,
        session.lastSentSeq,
      );
      session.liveBuffer = [];
      session.lastSentSeq = nextLastSentSeq;

      for (const item of orderedToEmit) {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify(item));
      }

      session.state = 'LIVE';
    } catch (err) {
      if (!this.closed) {
        console.error('[ws-hub] connection setup error:', err);
      }
      ws.close(1011, 'Replay initialization failed');
      this.removeSession(matchId, session);
    }
  }

  private broadcastSerializedToRoom(matchId: string, rawPayload: string): void {
    const sessions = this.rooms.get(matchId);
    if (!sessions || sessions.size === 0) return;

    let parsed: WSServerMessage | null = null;
    try {
      parsed = JSON.parse(rawPayload) as WSServerMessage;
    } catch {
      return;
    }

    for (const session of sessions) {
      if (session.ws.readyState !== WebSocket.OPEN) {
        this.removeSession(matchId, session);
        continue;
      }

      if (session.state === 'REPLAYING') {
        session.liveBuffer.push(parsed);
        continue;
      }

      if (parsed.type === 'ball') {
        if (parsed.seq <= session.lastSentSeq) {
          continue;
        }
        session.lastSentSeq = parsed.seq;
      }

      if (session.ws.bufferedAmount > MAX_BACKPRESSURE_BYTES) {
        session.ws.close(1013, 'Slow consumer backpressure limit exceeded');
        this.removeSession(matchId, session);
        continue;
      }

      session.ws.send(rawPayload);
    }
  }

  getStats(): { instanceId: string; totalConnections: number; rooms: Record<string, number> } {
    const rooms: Record<string, number> = {};
    let totalConnections = 0;
    for (const [matchId, sessions] of this.rooms.entries()) {
      rooms[matchId] = sessions.size;
      totalConnections += sessions.size;
    }
    return {
      instanceId: env.INSTANCE_ID,
      totalConnections,
      rooms,
    };
  }

  async close(): Promise<void> {
    this.closed = true;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    for (const sessions of this.rooms.values()) {
      for (const s of sessions) {
        s.ws.close(1001, 'Server shutting down');
      }
    }
    this.rooms.clear();
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}

export type { MatchOverview };
