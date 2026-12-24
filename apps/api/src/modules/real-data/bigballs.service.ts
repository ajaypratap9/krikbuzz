import { BigBallSportsClient } from '@bigballsdata/sdk';
import { call } from '@bigballsdata/sdk/ops';
import type {
  RealCricketMatch,
  RealCricketMatchState,
  RealCricketPlayerProfile,
  RealCricketSeries,
  TeamRoster,
} from '@krikbuzz/shared';
import { eq } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { realApiCache } from '../../db/schema.js';
import { redis } from '../../redis/client.js';

// Verified IPL 2026 Final (Gujarat Titans vs Royal Challengers Bengaluru) ID from BigBallsData
const DEFAULT_REAL_IPL_MATCH_ID = '47860818-0f2a-4f7f-8caa-29d500046965';

const CURATED_FALLBACK_ROSTERS: {
  title: string;
  venue: string;
  externalMatchId: string;
  home: TeamRoster;
  away: TeamRoster;
} = {
  title: 'Gujarat Titans vs Royal Challengers Bengaluru',
  venue: 'Narendra Modi Stadium, Ahmedabad',
  externalMatchId: DEFAULT_REAL_IPL_MATCH_ID,
  home: {
    team: { id: 'gt-ipl', name: 'Gujarat Titans', shortName: 'GT' },
    players: [
      { id: '3fba16f9-8882-5fba-9aad-b0c2c6fe1e85', name: 'B Sai Sudharsan', role: 'batter' },
      { id: '7267ff58-9ebd-525b-b466-d383e8b424d9', name: 'Shubman Gill', role: 'batter' },
      { id: 'gt-3', name: 'JC Buttler', role: 'keeper' },
      { id: 'gt-4', name: 'SE Rutherford', role: 'batter' },
      { id: 'gt-5', name: 'M Shahrukh Khan', role: 'allrounder' },
      { id: 'gt-6', name: 'R Tewatia', role: 'allrounder' },
      { id: 'gt-7', name: 'Rashid Khan', role: 'bowler' },
      { id: 'gt-8', name: 'R Sai Kishore', role: 'bowler' },
      { id: 'gt-9', name: 'Mohammed Siraj', role: 'bowler' },
      { id: 'gt-10', name: 'M Prasidh Krishna', role: 'bowler' },
      { id: 'gt-11', name: 'K Rabada', role: 'bowler' },
    ],
    bowlingOrder: [
      { id: 'gt-9', name: 'Mohammed Siraj', role: 'bowler' },
      { id: 'gt-11', name: 'K Rabada', role: 'bowler' },
      { id: 'gt-10', name: 'M Prasidh Krishna', role: 'bowler' },
      { id: 'gt-7', name: 'Rashid Khan', role: 'bowler' },
      { id: 'gt-8', name: 'R Sai Kishore', role: 'bowler' },
    ],
  },
  away: {
    team: { id: 'rcb-ipl', name: 'Royal Challengers Bengaluru', shortName: 'RCB' },
    players: [
      { id: 'rcb-1', name: 'PD Salt', role: 'keeper' },
      { id: 'rcb-2', name: 'V Kohli', role: 'batter' },
      { id: 'rcb-3', name: 'RM Patidar', role: 'batter' },
      { id: 'rcb-4', name: 'LS Livingstone', role: 'allrounder' },
      { id: 'rcb-5', name: 'JM Sharma', role: 'keeper' },
      { id: 'rcb-6', name: 'TH David', role: 'batter' },
      { id: 'rcb-7', name: 'KH Pandya', role: 'allrounder' },
      { id: 'b71bfe7f-44ea-52ec-8374-f34c08198f26', name: 'B Kumar', role: 'bowler' },
      { id: '6f453e3b-07eb-5076-bb51-ef5e9d54e0ec', name: 'JA Duffy', role: 'bowler' },
      { id: '42908b75-5ba9-5c98-ac17-635c56643bdd', name: 'JR Hazlewood', role: 'bowler' },
      { id: 'rcb-11', name: 'Yash Dayal', role: 'bowler' },
    ],
    bowlingOrder: [
      { id: 'b71bfe7f-44ea-52ec-8374-f34c08198f26', name: 'B Kumar', role: 'bowler' },
      { id: '42908b75-5ba9-5c98-ac17-635c56643bdd', name: 'JR Hazlewood', role: 'bowler' },
      { id: '6f453e3b-07eb-5076-bb51-ef5e9d54e0ec', name: 'JA Duffy', role: 'bowler' },
      { id: 'rcb-11', name: 'Yash Dayal', role: 'bowler' },
      { id: 'rcb-7', name: 'KH Pandya', role: 'allrounder' },
    ],
  },
};

function getClient(): BigBallSportsClient | null {
  if (!env.BIGBALLSDATA_API_KEY || env.BIGBALLSDATA_API_KEY.includes('your_api_key')) {
    return null;
  }
  return new BigBallSportsClient(env.BIGBALLSDATA_API_KEY, { timeoutMs: 8000 });
}

async function readThroughCache<T>(
  cacheKey: string,
  ttlSeconds: number,
  fetcher: (client: BigBallSportsClient) => Promise<T>,
  fallbackValue: T,
): Promise<{ data: T; cached: boolean; source: 'live-api' | 'redis-cache' | 'db-fallback' | 'curated-fallback' }> {
  const rKey = `kb:real:${cacheKey}`;
  try {
    const hit = await redis.get(rKey);
    if (hit) {
      return { data: JSON.parse(hit) as T, cached: true, source: 'redis-cache' };
    }
  } catch {
    // Proceed cleanly if Redis read fails
  }

  const client = getClient();
  if (client) {
    try {
      const fresh = await fetcher(client);
      await redis.set(rKey, JSON.stringify(fresh), 'EX', ttlSeconds).catch(() => undefined);
      await db
        .insert(realApiCache)
        .values({ cacheKey, payloadJson: fresh, fetchedAt: new Date() })
        .onConflictDoUpdate({
          target: realApiCache.cacheKey,
          set: { payloadJson: fresh, fetchedAt: new Date() },
        })
        .catch(() => undefined);
      return { data: fresh, cached: false, source: 'live-api' };
    } catch {
      // Fall through to DB backup
    }
  }

  try {
    const [row] = await db
      .select()
      .from(realApiCache)
      .where(eq(realApiCache.cacheKey, cacheKey))
      .limit(1);
    if (row) {
      return { data: row.payloadJson as T, cached: true, source: 'db-fallback' };
    }
  } catch {
    // Ignore DB fallback errors
  }

  return { data: fallbackValue, cached: false, source: 'curated-fallback' };
}

export async function getRealCricketSeries(limit = 30): Promise<{
  series: RealCricketSeries[];
  source: string;
}> {
  const safeLimit = Math.min(50, Math.max(1, limit));
  const res = await readThroughCache<RealCricketSeries[]>(
    `series:${safeLimit}`,
    900,
    async (client) => {
      const r = await call(client, 'getCricketSeries', { limit: safeLimit });
      return (r.data ?? []) as RealCricketSeries[];
    },
    [],
  );
  return { series: res.data, source: res.source };
}

export async function getRealCricketMatches(params: {
  status?: 'live' | 'finished' | 'scheduled';
  date?: string;
  series?: string;
  limit?: number;
}): Promise<{
  live: RealCricketMatch[];
  recentFinished: RealCricketMatch[];
  upcoming: RealCricketMatch[];
  matches: RealCricketMatch[];
  source: string;
}> {
  const limit = Math.min(30, Math.max(1, params.limit ?? 12));
  const cacheKey = `matches:${params.status ?? 'hub'}:${params.date ?? 'any'}:${params.series ?? 'all'}:${limit}`;
  const ttl = params.status === 'live' || !params.status ? 90 : 600;

  const res = await readThroughCache(
    cacheKey,
    ttl,
    async (client) => {
      if (params.status) {
        const list = await call(client, 'getStoredMatches', {
          sport: 'cricket',
          status: params.status,
          sort: 'desc',
          limit,
        });
        const items = (list.data ?? []) as RealCricketMatch[];
        return {
          live: params.status === 'live' ? items : [],
          recentFinished: params.status === 'finished' ? items : [],
          upcoming: params.status === 'scheduled' ? items : [],
          matches: items,
        };
      }

      if (params.date || params.series) {
        const list = await call(client, 'getCricketMatches', {
          date: params.date,
          series: params.series,
          limit,
        });
        const items = (list.data ?? []) as RealCricketMatch[];
        return {
          live: items.filter((m) => m.status === 'live'),
          recentFinished: items.filter((m) => m.status === 'finished'),
          upcoming: items.filter((m) => m.status === 'scheduled'),
          matches: items,
        };
      }

      const [liveRes, finRes, schedRes] = await Promise.allSettled([
        call(client, 'getMatches', { sport: 'cricket', status: 'live', limit: 10 }),
        call(client, 'getStoredMatches', { sport: 'cricket', status: 'finished', sort: 'desc', limit: 10 }),
        call(client, 'getStoredMatches', { sport: 'cricket', status: 'scheduled', limit: 8 }),
      ]);

      const live = liveRes.status === 'fulfilled' ? ((liveRes.value.data ?? []) as RealCricketMatch[]) : [];
      const recentFinished =
        finRes.status === 'fulfilled' ? ((finRes.value.data ?? []) as RealCricketMatch[]) : [];
      const upcoming =
        schedRes.status === 'fulfilled' ? ((schedRes.value.data ?? []) as RealCricketMatch[]) : [];

      return {
        live,
        recentFinished,
        upcoming,
        matches: [...live, ...recentFinished, ...upcoming],
      };
    },
    { live: [], recentFinished: [], upcoming: [], matches: [] },
  );

  return { ...res.data, source: res.source };
}

export async function getRealCricketMatchDetail(matchId: string): Promise<{
  match: RealCricketMatch | null;
  state: RealCricketMatchState | null;
  scorecard: unknown;
  h2h: unknown[];
  weather: unknown;
  source: string;
}> {
  const res = await readThroughCache(
    `match-detail:${matchId}`,
    120,
    async (client) => {
      const [detailRes, stateRes, scorecardRes, h2hRes, weatherRes] = await Promise.allSettled([
        call(client, 'getCricketMatchesById', { id: matchId }),
        client.cricket.matchState(matchId),
        client.cricket.scorecard(matchId),
        call(client, 'getStoredMatchesByIdH2h', { id: matchId, limit: 6 }),
        call(client, 'getMatchesByIdWeather', { id: matchId }),
      ]);

      const match =
        detailRes.status === 'fulfilled' ? ((detailRes.value.data as RealCricketMatch) ?? null) : null;
      const state: RealCricketMatchState | null =
        stateRes.status === 'fulfilled'
          ? {
              match_id: stateRes.value.data.match_id,
              live: stateRes.value.meta.live,
              match_status: stateRes.value.meta.match_status,
              available: stateRes.value.meta.available,
              state: stateRes.value.data.state,
            }
          : null;
      const scorecard =
        scorecardRes.status === 'fulfilled'
          ? {
              available:
                (scorecardRes.value.meta as { available?: boolean }).available ??
                (scorecardRes.value.data?.innings?.length ?? 0) > 0,
              ...scorecardRes.value.data,
            }
          : { available: false, innings: [] };
      const h2h = h2hRes.status === 'fulfilled' ? ((h2hRes.value.data as unknown[]) ?? []) : [];
      const weather = weatherRes.status === 'fulfilled' ? (weatherRes.value.data ?? null) : null;

      return { match, state, scorecard, h2h, weather };
    },
    { match: null, state: null, scorecard: { available: false, innings: [] }, h2h: [], weather: null },
  );

  return { ...res.data, source: res.source };
}

export async function getRealCricketPlayerProfile(playerId: string): Promise<{
  player: RealCricketPlayerProfile | null;
  source: string;
}> {
  const res = await readThroughCache<RealCricketPlayerProfile | null>(
    `player:${playerId}`,
    1800,
    async (client) => {
      const r = await call(client, 'getCricketPlayersById', { id: playerId });
      return (r.data as unknown as RealCricketPlayerProfile) ?? null;
    },
    null,
  );
  return { player: res.data, source: res.source };
}

/**
 * Hydrates the `demo` match with real BigBallsData squad rosters & player UUIDs
 * when an API key is configured, falling back instantaneously to curated IPL 2026
 * rosters (preserving real BigBallsData player UUIDs) when offline.
 */
export async function getDemoRostersFromRealData(): Promise<typeof CURATED_FALLBACK_ROSTERS> {
  const client = getClient();
  if (!client) return CURATED_FALLBACK_ROSTERS;

  try {
    const cached = await readThroughCache(
      `demo-rosters:${DEFAULT_REAL_IPL_MATCH_ID}`,
      3600,
      async (c) => {
        const sc = await c.cricket.scorecard(DEFAULT_REAL_IPL_MATCH_ID);
        const inn1 = sc.data?.innings?.[0];
        const inn2 = sc.data?.innings?.[1];
        if (!inn1 || !inn2 || inn1.batting.length < 2 || inn2.batting.length < 2) {
          return CURATED_FALLBACK_ROSTERS;
        }

        const gtBatters = inn1.batting.map((b) => ({
          id: b.player_id,
          name: b.player_name ?? 'GT Batter',
          role: 'batter' as const,
        }));
        const gtBowlers = inn2.bowling.map((b) => ({
          id: b.player_id,
          name: b.player_name ?? 'GT Bowler',
          role: 'bowler' as const,
        }));
        const gtAll = mergeUniquePlayers(gtBatters, gtBowlers, CURATED_FALLBACK_ROSTERS.home.players);

        const rcbBatters = inn2.batting.map((b) => ({
          id: b.player_id,
          name: b.player_name ?? 'RCB Batter',
          role: 'batter' as const,
        }));
        const rcbBowlers = inn1.bowling.map((b) => ({
          id: b.player_id,
          name: b.player_name ?? 'RCB Bowler',
          role: 'bowler' as const,
        }));
        const rcbAll = mergeUniquePlayers(rcbBatters, rcbBowlers, CURATED_FALLBACK_ROSTERS.away.players);

        return {
          title: CURATED_FALLBACK_ROSTERS.title,
          venue: CURATED_FALLBACK_ROSTERS.venue,
          externalMatchId: DEFAULT_REAL_IPL_MATCH_ID,
          home: {
            team: CURATED_FALLBACK_ROSTERS.home.team,
            players: gtAll.slice(0, 11),
            bowlingOrder: gtBowlers.length >= 4 ? gtBowlers : CURATED_FALLBACK_ROSTERS.home.bowlingOrder,
          },
          away: {
            team: CURATED_FALLBACK_ROSTERS.away.team,
            players: rcbAll.slice(0, 11),
            bowlingOrder: rcbBowlers.length >= 4 ? rcbBowlers : CURATED_FALLBACK_ROSTERS.away.bowlingOrder,
          },
        };
      },
      CURATED_FALLBACK_ROSTERS,
    );
    return cached.data;
  } catch {
    return CURATED_FALLBACK_ROSTERS;
  }
}

function mergeUniquePlayers<T extends { id: string }>(...lists: T[][]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
  }
  return out;
}
