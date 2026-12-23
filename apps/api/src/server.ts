import { env } from './config/env.js';
import { pool } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedUsers } from './db/seed.js';
import { buildApp } from './app.js';

async function main(): Promise<void> {
  await runMigrations();
  await seedUsers();

  const app = await buildApp();
  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Krikbuzz API (${env.INSTANCE_ID}) listening on http://${env.HOST}:${env.PORT}`);

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
