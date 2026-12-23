import { env } from '../config/env.js';
import { hashPassword } from '../modules/auth/auth.service.js';
import { db } from './index.js';
import { runMigrations } from './migrate.js';
import { users } from './schema.js';

export async function seedUsers(): Promise<void> {
  const adminPasswordHash = await hashPassword(env.ADMIN_PASSWORD);
  await db
    .insert(users)
    .values({
      email: env.ADMIN_EMAIL.trim().toLowerCase(),
      passwordHash: adminPasswordHash,
      name: env.ADMIN_NAME,
      role: 'admin',
    })
    .onConflictDoNothing({ target: users.email });

  const fanPasswordHash = await hashPassword('Fan@12345');
  await db
    .insert(users)
    .values({
      email: 'fan@krikbuzz.live',
      passwordHash: fanPasswordHash,
      name: 'Demo Fan',
      role: 'fan',
    })
    .onConflictDoNothing({ target: users.email });
}

const isCli = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isCli) {
  runMigrations()
    .then(() => seedUsers())
    .then(() => {
      console.log('[seed] Users seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[seed] Failed:', err);
      process.exit(1);
    });
}
