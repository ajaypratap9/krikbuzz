import { buildApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedUsers } from './db/seed.js';
import {
  generateInningsSummary,
  processBallCommittedSideEffects,
} from './modules/ai/ai.service.js';
import { getRecentChatMessages } from './modules/chat/chat.routes.js';
import {
  ensureDemoMatchExists,
  getBallsSince,
  getMatchDetail,
  getMatchLeaderboard,
  matchExists,
  registerMatchLifecycleHooks,
} from './modules/matches/matches.service.js';
import { DemoSimulatorLoop } from './modules/matches/simulator.js';
import { WsHub } from './realtime/ws-hub.js';
import { closeRedis } from './redis/client.js';

export function wireMatchLifecycleHooks(): void {
  registerMatchLifecycleHooks({
    onBallCommitted: (ball) => {
      void processBallCommittedSideEffects(ball);
    },
    onInningsEnded: (matchId, cycle, innings) => {
      void generateInningsSummary(matchId, cycle, innings);
    },
  });
}

export function createConfiguredWsHub(): WsHub {
  return new WsHub({
    matchExists,
    getBallsSince,
    getSnapshot: async (matchId) => {
      try {
        const [detail, recentChat, leaderboard] = await Promise.all([
          getMatchDetail(matchId),
          getRecentChatMessages(matchId, 40),
          getMatchLeaderboard(matchId),
        ]);
        const recentStartSeq = Math.max(0, detail.match.lastSeq - 30);
        const recentBalls = await getBallsSince(matchId, recentStartSeq);
        return {
          type: 'snapshot',
          match: detail.match,
          scoreboard: detail.scoreboard,
          recentBalls,
          recentChat,
          leaderboard,
          inningsSummaries: detail.inningsSummaries,
          instanceId: env.INSTANCE_ID,
        };
      } catch {
        return null;
      }
    },
  });
}

async function main(): Promise<void> {
  await runMigrations();
  await seedUsers();
  await ensureDemoMatchExists();
  wireMatchLifecycleHooks();

  const wsHub = createConfiguredWsHub();
  const app = await buildApp({
    getHubStats: () => wsHub.getStats(),
  });

  app.server.on('upgrade', (request, socket, head) => {
    wsHub.handleUpgrade(request, socket, head);
  });

  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Krikbuzz API (${env.INSTANCE_ID}) listening on http://${env.HOST}:${env.PORT}`);

  const simulator = new DemoSimulatorLoop();
  if (env.NODE_ENV !== 'test' && process.env.DISABLE_SIMULATOR !== '1') {
    await simulator.start();
    app.log.info(`[simulator] Demo match auto-loop active on ${env.INSTANCE_ID}`);
  }

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await simulator.stop();
    await wsHub.close();
    await app.close();
    await closeRedis();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

const isMain = process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js');
if (isMain) {
  main().catch((err) => {
    console.error('Fatal startup error:', err);
    process.exit(1);
  });
}
