import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load monorepo root .env when running locally outside Docker
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  INSTANCE_ID: z.string().default(process.env.HOSTNAME || 'api-1'),
  SERVE_WEB: z.string().optional().default(''),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://krikbuzz:krikbuzz_dev@localhost:5432/krikbuzz'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(16).default('dev_super_secret_change_me_at_least_32_chars'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ADMIN_EMAIL: z.string().email().default('admin@krikbuzz.live'),
  ADMIN_PASSWORD: z.string().min(6).default('Admin@12345'),
  ADMIN_NAME: z.string().default('Match Referee Admin'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL_FAST: z.string().default('llama-3.1-8b-instant'),
  GROQ_MODEL_SMART: z.string().default('llama-3.3-70b-versatile'),
  BIGBALLSDATA_API_KEY: z.string().optional().default(''),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().default('mailto:admin@krikbuzz.live'),
  CORS_ORIGIN: z.string().default('*'),
});

export const env = envSchema.parse(process.env);
