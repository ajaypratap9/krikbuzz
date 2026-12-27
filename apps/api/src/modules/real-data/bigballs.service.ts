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
      { id: 'a25d8319-4636-52c2-89d4-7c1e881a6d02', name: 'JC Buttler', role: 'keeper' },
      { id: '44fd867b-d92a-5d99-a766-e7b89952024c', name: 'N Sindhu', role: 'batter' },
      { id: '61f81198-5d27-542f-ab94-88726ef6e596', name: 'Washington Sundar', role: 'allrounder' },
      { id: 'c5f76425-23e4-52d4-9210-88cf5a6ea84e', name: 'R Tewatia', role: 'allrounder' },
      { id: '124a2620-9f21-5122-be0c-b45844432ecc', name: 'JO Holder', role: 'allrounder' },
      { id: '63b7e7e8-0ddd-516c-9bae-b6d9d5040a96', name: 'Rashid Khan', role: 'bowler' },
      { id: '9841b2f1-c37f-5982-a9bb-27b9be41b1d7', name: 'Arshad Khan', role: 'bowler' },
      { id: '65cdf69b-7bcc-51d7-991b-fc70d6b17d19', name: 'Mohammed Siraj', role: 'bowler' },
      { id: '118560f4-a09a-5961-b1ab-b3c14f1ebd54', name: 'M Prasidh Krishna', role: 'bowler' },
    ],
    bowlingOrder: [
      { id: '65cdf69b-7bcc-51d7-991b-fc70d6b17d19', name: 'Mohammed Siraj', role: 'bowler' },
      { id: '18fcc22e-f0f4-5992-98f5-9b89eb239651', name: 'K Rabada', role: 'bowler' },
      { id: '118560f4-a09a-5961-b1ab-b3c14f1ebd54', name: 'M Prasidh Krishna', role: 'bowler' },
      { id: '63b7e7e8-0ddd-516c-9bae-b6d9d5040a96', name: 'Rashid Khan', role: 'bowler' },
      { id: '124a2620-9f21-5122-be0c-b45844432ecc', name: 'JO Holder', role: 'allrounder' },
      { id: '9841b2f1-c37f-5982-a9bb-27b9be41b1d7', name: 'Arshad Khan', role: 'bowler' },
    ],
  },
  away: {
    team: { id: 'rcb-ipl', name: 'Royal Challengers Bengaluru', shortName: 'RCB' },
    players: [
      { id: '6fa3913c-a8ce-5f66-b245-2044421c2d97', name: 'VR Iyer', role: 'batter' },
      { id: '66b9695d-d7ae-598e-a479-c5dbcb76bc39', name: 'V Kohli', role: 'batter' },
      { id: '0135c4cc-0c92-5362-975a-2c50cb286201', name: 'D Padikkal', role: 'batter' },
      { id: 'd2345e47-77e4-5649-9c17-9fe376737bbe', name: 'RM Patidar', role: 'batter' },
      { id: '9787896c-0247-5e54-bc8e-2bdef74dee52', name: 'KH Pandya', role: 'allrounder' },
      { id: '7c9a7fe4-2b07-5b79-b8d2-b70e2bfdaab7', name: 'TH David', role: 'batter' },
      { id: '236320c2-7038-525c-92e8-2a492268e4d5', name: 'JM Sharma', role: 'keeper' },
      { id: 'b71bfe7f-44ea-52ec-8374-f34c08198f26', name: 'B Kumar', role: 'bowler' },
      { id: '6f453e3b-07eb-5076-bb51-ef5e9d54e0ec', name: 'JA Duffy', role: 'bowler' },
      { id: '42908b75-5ba9-5c98-ac17-635c56643bdd', name: 'JR Hazlewood', role: 'bowler' },
      { id: 'ceb54020-762e-5a18-8e25-ecabcf0c0024', name: 'Rasikh Salam', role: 'bowler' },
    ],
    bowlingOrder: [
      { id: 'b71bfe7f-44ea-52ec-8374-f34c08198f26', name: 'B Kumar', role: 'bowler' },
      { id: '42908b75-5ba9-5c98-ac17-635c56643bdd', name: 'JR Hazlewood', role: 'bowler' },
      { id: '6f453e3b-07eb-5076-bb51-ef5e9d54e0ec', name: 'JA Duffy', role: 'bowler' },
      { id: 'ceb54020-762e-5a18-8e25-ecabcf0c0024', name: 'Rasikh Salam', role: 'bowler' },
      { id: '9787896c-0247-5e54-bc8e-2bdef74dee52', name: 'KH Pandya', role: 'allrounder' },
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

const CURATED_REAL_MATCHES: RealCricketMatch[] = [
  {
    id: DEFAULT_REAL_IPL_MATCH_ID,
    sport: 'cricket',
    league: 'IPL',
    home: { id: '9d51258d-a3e9-48c4-aade-d22ade66c301', name: 'Gujarat Titans', short_name: 'GT', logo_url: null },
    away: { id: '1c976a90-c8c8-4ae8-b700-2946e8fff088', name: 'Royal Challengers Bengaluru', short_name: 'RCB', logo_url: null },
    kickoff_utc: '2026-05-31T00:00:00.000Z',
    status: 'finished',
    score: { home: 155, away: 161 },
    linescore: { home: [155], away: [161] },
  },
  {
    id: '4ae721b8-63d8-4e55-9311-425d4571ca27',
    sport: 'cricket',
    league: 'T20I Cricket',
    home: { id: '3505e843-a9c2-48f4-882a-6c4549868bcb', name: 'India', short_name: 'IND', logo_url: null },
    away: { id: '36998bde-f272-48ee-a5e5-6a242ea4ed61', name: 'Sri Lanka', short_name: 'SL', logo_url: null },
    kickoff_utc: '2026-12-27T13:30:00.000Z',
    status: 'finished',
    score: { home: 259, away: 242 },
    linescore: { home: [259], away: [242] },
  },
  {
    id: 'fef8558a-b5a2-4d22-908d-0672e253c9a6',
    sport: 'cricket',
    league: 'Test Cricket',
    home: { id: '49fc21f4-95c3-439c-9332-94c41b4d132a', name: 'New Zealand', short_name: 'NZ', logo_url: null },
    away: { id: '474d067f-041f-4b45-9749-ee63cbb2b909', name: 'Australia', short_name: 'AUS', logo_url: null },
    kickoff_utc: '2026-12-26T11:30:00.000Z',
    status: 'live',
    score: { home: 109, away: 228 },
    linescore: { home: [109], away: [228] },
  },
];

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
    [
      { id: '0742154d-8633-449b-a5c1-6d3abd23c62a', name: 'IPL', match_count: 1260, first_match: '2008-04-18T00:00:00.000Z', latest_match: '2026-05-31T14:00:00.000Z' },
      { id: '60ab2443-e40d-4867-81a6-b68c215e26a5', name: 'T20I Cricket', match_count: 1631, first_match: '2010-06-04T00:00:00.000Z', latest_match: '2027-09-12T13:30:00.000Z' },
      { id: 'f9c523c8-5456-4923-959c-7ef12c5716f0', name: 'Test Cricket', match_count: 993, first_match: '2001-12-19T00:00:00.000Z', latest_match: '2027-07-29T10:00:00.000Z' },
    ],
  );
  return { series: res.data, source: res.source };
}

export async function getRealCricketMatches(params: {
  status?: 'live' | 'finished' | 'scheduled';
  date?: string;
  series?: string;
  league?: string;
  limit?: number;
}): Promise<{
  live: RealCricketMatch[];
  recentFinished: RealCricketMatch[];
  upcoming: RealCricketMatch[];
  matches: RealCricketMatch[];
  source: string;
}> {
  const limit = Math.min(30, Math.max(1, params.limit ?? 12));
  const cacheKey = `matches:${params.status ?? 'hub'}:${params.date ?? 'any'}:${params.series ?? 'all'}:${params.league ?? 'all'}:${limit}`;
  const ttl = params.status === 'live' || !params.status ? 90 : 600;

  const fallbackByFilter = CURATED_REAL_MATCHES.filter((m) => {
    if (params.status && m.status !== params.status) return false;
    if (params.league && m.league?.toLowerCase() !== params.league.toLowerCase()) return false;
    return true;
  });

  const res = await readThroughCache(
    cacheKey,
    ttl,
    async (client) => {
      if (params.status === 'live') {
        const list = await call(client, 'getMatches', {
          sport: 'cricket',
          status: 'live',
          limit,
        });
        const items = (list.data ?? []) as RealCricketMatch[];
        return {
          live: items,
          recentFinished: [],
          upcoming: [],
          matches: items,
        };
      }

      if (params.status) {
        const list = await call(client, 'getStoredMatches', {
          sport: 'cricket',
          status: params.status,
          sort: 'desc',
          limit,
        });
        const items = (list.data ?? []) as RealCricketMatch[];
        return {
          live: [],
          recentFinished: params.status === 'finished' ? items : [],
          upcoming: params.status === 'scheduled' ? items : [],
          matches: items,
        };
      }

      if (params.date || params.series || params.league) {
        let items: RealCricketMatch[] = [];
        if (params.date || params.series) {
          const list = await call(client, 'getCricketMatches', {
            date: params.date,
            series: params.series,
            limit,
          });
          items = (list.data ?? []) as RealCricketMatch[];
        }
        // Fallback to stored league query when /v1/cricket/matches?series=<uuid> returns empty (e.g. IPL)
        if (items.length === 0 && params.league) {
          const stored = await call(client, 'getStoredMatches', {
            sport: 'cricket',
            league: params.league,
            sort: 'desc',
            limit,
          });
          items = (stored.data ?? []) as RealCricketMatch[];
        }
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
    {
      live: fallbackByFilter.filter((m) => m.status === 'live'),
      recentFinished: fallbackByFilter.filter((m) => m.status === 'finished'),
      upcoming: fallbackByFilter.filter((m) => m.status === 'scheduled'),
      matches: fallbackByFilter,
    },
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
    {
      match: CURATED_REAL_MATCHES.find((m) => m.id === matchId) ?? null,
      state: null,
      scorecard: { available: false, innings: [] },
      h2h: [],
      weather: null,
    },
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
