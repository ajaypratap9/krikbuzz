import { pool } from './index.js';

const MIGRATION_SQL = `
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS matches (
  id text PRIMARY KEY,
  title text NOT NULL,
  format text NOT NULL DEFAULT 't20',
  max_overs integer NOT NULL DEFAULT 20,
  cycle integer NOT NULL DEFAULT 1,
  last_seq integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'live',
  venue text,
  external_match_id text,
  team_a_json jsonb NOT NULL,
  team_b_json jsonb NOT NULL,
  rosters_json jsonb NOT NULL,
  scoreboard_json jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS balls (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle integer NOT NULL,
  seq integer NOT NULL,
  innings integer NOT NULL,
  over_no integer NOT NULL,
  ball_in_over integer NOT NULL,
  runs integer NOT NULL,
  runs_off_bat integer NOT NULL DEFAULT 0,
  extra_type text,
  extra_runs integer NOT NULL DEFAULT 0,
  is_legal boolean NOT NULL,
  is_wicket boolean NOT NULL DEFAULT false,
  wicket_type text,
  dismissed_batter_id text,
  dismissed_batter_name text,
  dismissal_text text,
  batsman_id text NOT NULL,
  batsman_name text NOT NULL,
  non_striker_id text,
  non_striker_name text,
  bowler_id text NOT NULL,
  bowler_name text NOT NULL,
  is_free_hit boolean NOT NULL DEFAULT false,
  label text NOT NULL,
  commentary text,
  scoreboard_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS balls_match_seq_uidx ON balls (match_id, seq);
CREATE INDEX IF NOT EXISTS balls_match_cycle_seq_idx ON balls (match_id, cycle, seq);
CREATE INDEX IF NOT EXISTS balls_match_cycle_inn_over_idx ON balls (match_id, cycle, innings, over_no);

CREATE TABLE IF NOT EXISTS predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle integer NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  innings integer NOT NULL,
  over_no integer NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  points_awarded integer,
  scored_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS predictions_unique_user_over_uidx
  ON predictions (match_id, cycle, user_id, innings, over_no);
CREATE INDEX IF NOT EXISTS predictions_leaderboard_idx
  ON predictions (match_id, cycle, points_awarded);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_name text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_match_created_idx ON chat_messages (match_id, created_at);

CREATE TABLE IF NOT EXISTS innings_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle integer NOT NULL,
  innings integer NOT NULL,
  summary text NOT NULL,
  highlights_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS innings_summary_uidx
  ON innings_summaries (match_id, cycle, innings);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  match_id text NOT NULL DEFAULT 'demo',
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS real_api_cache (
  cache_key text PRIMARY KEY,
  payload_json jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
`;

export async function runMigrations(): Promise<void> {
  await pool.query(MIGRATION_SQL);
}

const isCli = process.argv[1]?.endsWith('migrate.ts') || process.argv[1]?.endsWith('migrate.js');
if (isCli) {
  runMigrations()
    .then(() => {
      console.log('[migrate] Database schema applied successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[migrate] Failed:', err);
      process.exit(1);
    });
}
