import type {
  MatchScoreboard,
  TeamInfo,
  TeamRoster,
} from '@krikbuzz/shared';
import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role').$type<'fan' | 'admin'>().notNull().default('fan'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  format: text('format').notNull().default('t20'),
  maxOvers: integer('max_overs').notNull().default(20),
  cycle: integer('cycle').notNull().default(1),
  lastSeq: integer('last_seq').notNull().default(0),
  status: text('status').notNull().default('live'),
  venue: text('venue'),
  externalMatchId: text('external_match_id'),
  teamAJson: jsonb('team_a_json').$type<TeamInfo>().notNull(),
  teamBJson: jsonb('team_b_json').$type<TeamInfo>().notNull(),
  rostersJson: jsonb('rosters_json').$type<{ home: TeamRoster; away: TeamRoster }>().notNull(),
  scoreboardJson: jsonb('scoreboard_json').$type<MatchScoreboard>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const balls = pgTable(
  'balls',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    cycle: integer('cycle').notNull(),
    seq: integer('seq').notNull(),
    innings: integer('innings').notNull(),
    overNo: integer('over_no').notNull(),
    ballInOver: integer('ball_in_over').notNull(),
    runs: integer('runs').notNull(),
    runsOffBat: integer('runs_off_bat').notNull().default(0),
    extraType: text('extra_type'),
    extraRuns: integer('extra_runs').notNull().default(0),
    isLegal: boolean('is_legal').notNull(),
    isWicket: boolean('is_wicket').notNull().default(false),
    wicketType: text('wicket_type'),
    dismissedBatterId: text('dismissed_batter_id'),
    dismissedBatterName: text('dismissed_batter_name'),
    dismissalText: text('dismissal_text'),
    batsmanId: text('batsman_id').notNull(),
    batsmanName: text('batsman_name').notNull(),
    nonStrikerId: text('non_striker_id'),
    nonStrikerName: text('non_striker_name'),
    bowlerId: text('bowler_id').notNull(),
    bowlerName: text('bowler_name').notNull(),
    isFreeHit: boolean('is_free_hit').notNull().default(false),
    label: text('label').notNull(),
    commentary: text('commentary'),
    scoreboardJson: jsonb('scoreboard_json').$type<MatchScoreboard>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('balls_match_seq_uidx').on(t.matchId, t.seq),
    index('balls_match_cycle_seq_idx').on(t.matchId, t.cycle, t.seq),
    index('balls_match_cycle_inn_over_idx').on(t.matchId, t.cycle, t.innings, t.overNo),
  ],
);

export const predictions = pgTable(
  'predictions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    cycle: integer('cycle').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    innings: integer('innings').notNull(),
    overNo: integer('over_no').notNull(),
    bucket: text('bucket').$type<'0-5' | '6-10' | '11+'>().notNull(),
    pointsAwarded: integer('points_awarded'),
    scoredAt: timestamp('scored_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('predictions_unique_user_over_uidx').on(
      t.matchId,
      t.cycle,
      t.userId,
      t.innings,
      t.overNo,
    ),
    index('predictions_leaderboard_idx').on(t.matchId, t.cycle, t.pointsAwarded),
  ],
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userName: text('user_name').notNull(),
    text: text('text').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('chat_match_created_idx').on(t.matchId, t.createdAt)],
);

export const inningsSummaries = pgTable(
  'innings_summaries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    matchId: text('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    cycle: integer('cycle').notNull(),
    innings: integer('innings').notNull(),
    summary: text('summary').notNull(),
    highlightsJson: jsonb('highlights_json').$type<string[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('innings_summary_uidx').on(t.matchId, t.cycle, t.innings)],
);

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  matchId: text('match_id').notNull().default('demo'),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const realApiCache = pgTable('real_api_cache', {
  cacheKey: text('cache_key').primaryKey(),
  payloadJson: jsonb('payload_json').$type<unknown>().notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull(),
});
