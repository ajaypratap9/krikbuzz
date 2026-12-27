import type {
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchOverview,
  MatchScoreboard,
  PredictionBucket,
  PublicUser,
  RealCricketMatch,
  RealCricketMatchState,
  RealCricketPlayerProfile,
  RealCricketSeries,
} from '@krikbuzz/shared';

const API_BASE = import.meta.env.VITE_API_URL ?? '';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, message: string, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiResponseMeta {
  instanceId?: string | null;
}

async function requestJson<T>(
  path: string,
  opts: RequestInit & { token?: string | null; onMeta?: (meta: ApiResponseMeta) => void } = {},
): Promise<T> {
  const headers = new Headers(opts.headers);
  if (!headers.has('Content-Type') && opts.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (opts.token) {
    headers.set('Authorization', `Bearer ${opts.token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers,
  });

  const instanceId = res.headers.get('X-Instance-Id');
  opts.onMeta?.({ instanceId });

  const text = await res.text();
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      (body.error as string) || `Request failed (${res.status})`,
      body.code as string | undefined,
      body.details as Record<string, unknown> | undefined,
    );
  }

  return body as T;
}

export const api = {
  health: () => requestJson<{ status: string; instanceId: string; db: string; redis: string }>('/api/health'),

  signup: (payload: { email: string; password: string; name: string }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: (token: string) =>
    requestJson<{ user: PublicUser }>('/api/auth/me', { token }),

  listMatches: (onMeta?: (m: ApiResponseMeta) => void) =>
    requestJson<{ matches: MatchOverview[] }>('/api/matches', { onMeta }),

  createMatch: (
    token: string,
    payload: {
      id: string;
      title?: string;
      maxOvers?: number;
      venue?: string;
      teamAName?: string;
      teamAShort?: string;
      teamBName?: string;
      teamBShort?: string;
      externalMatchId?: string;
    },
  ) =>
    requestJson<{ match: MatchOverview }>('/api/matches', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    }),

  getMatchDetail: (matchId: string, onMeta?: (m: ApiResponseMeta) => void) =>
    requestJson<{
      match: MatchOverview;
      scoreboard: MatchScoreboard;
      inningsSummaries: InningsSummaryRecord[];
    }>(`/api/matches/${encodeURIComponent(matchId)}`, { onMeta }),

  getBallsSince: (matchId: string, since: number) =>
    requestJson<{ balls: BallEvent[] }>(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`),

  submitPrediction: (
    matchId: string,
    token: string,
    payload: { innings: 1 | 2; over: number; bucket: PredictionBucket },
  ) =>
    requestJson<{
      prediction: {
        id: string;
        innings: 1 | 2;
        over: number;
        bucket: PredictionBucket;
        pointsAwarded: number | null;
      };
    }>(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    }),

  getMyPredictions: (matchId: string, token: string) =>
    requestJson<{
      predictions: Array<{
        id: string;
        innings: 1 | 2;
        over: number;
        bucket: PredictionBucket;
        pointsAwarded: number | null;
      }>;
    }>(`/api/matches/${encodeURIComponent(matchId)}/predictions/me`, { token }),

  getLeaderboard: (matchId: string, token?: string | null) =>
    requestJson<{ leaderboard: LeaderboardEntry[]; currentUser: LeaderboardEntry | null }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
      { token },
    ),

  getChat: (matchId: string) =>
    requestJson<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(matchId)}/chat`),

  postChat: (matchId: string, token: string, text: string) =>
    requestJson<{ message: ChatMessage }>(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      token,
      body: JSON.stringify({ text }),
    }),

  askMatch: (matchId: string, question: string, token?: string | null) =>
    requestJson<{
      answer: string;
      grounded: boolean;
      supported: boolean;
      source: string;
      verifiedNumbers: string[];
      cached?: boolean;
    }>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      token,
      body: JSON.stringify({ question }),
      signal: AbortSignal.timeout(20000),
    }),

  simulate: (
    matchId: string,
    token: string,
    payload: {
      action: 'step' | 'step_over' | 'pause' | 'resume' | 'reset';
      runsOffBat?: number;
      extraType?: 'WD' | 'NB' | 'B' | 'LB' | null;
      extraRuns?: number;
      isWicket?: boolean;
      wicketType?: 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | 'hit_wicket' | 'retired_hurt';
    },
  ) =>
    requestJson<Record<string, unknown>>(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    }),

  // BigBallsData real cricket endpoints
  realSeries: (limit = 30) =>
    requestJson<{ series: RealCricketSeries[]; source: string }>(`/api/real/series?limit=${limit}`),

  realMatches: (params: { status?: 'live' | 'finished' | 'scheduled'; series?: string; league?: string; date?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.status) q.set('status', params.status);
    if (params.series) q.set('series', params.series);
    if (params.league) q.set('league', params.league);
    if (params.date) q.set('date', params.date);
    if (params.limit) q.set('limit', String(params.limit));
    return requestJson<{
      live: RealCricketMatch[];
      recentFinished: RealCricketMatch[];
      upcoming: RealCricketMatch[];
      matches: RealCricketMatch[];
      source: string;
    }>(`/api/real/matches?${q.toString()}`);
  },

  realMatchDetail: (id: string) =>
    requestJson<{
      match: RealCricketMatch | null;
      state: RealCricketMatchState | null;
      scorecard: {
        available: boolean;
        innings?: Array<{
          innings_number: number;
          batting: Array<{
            player_id: string;
            player_name: string | null;
            runs: number;
            balls: number;
            fours: number;
            sixes: number;
            strike_rate: string | null;
            dismissal_type: string | null;
          }>;
          bowling: Array<{
            player_id: string;
            player_name: string | null;
            overs: string;
            maidens: number;
            runs: number;
            wickets: number;
            economy: string | null;
            wides: number;
            no_balls: number;
          }>;
        }>;
      };
      h2h: Array<{
        match_id: string;
        date: string;
        home: string;
        away: string;
        home_score: number | null;
        away_score: number | null;
      }>;
      weather: {
        venue?: { name?: string | null };
        unavailable_reason?: string | null;
        note?: string | null;
        forecast?: unknown;
      } | null;
      source: string;
    }>(`/api/real/matches/${encodeURIComponent(id)}`),

  realPlayer: (id: string) =>
    requestJson<{ player: RealCricketPlayerProfile | null; source: string }>(
      `/api/real/players/${encodeURIComponent(id)}`,
    ),

  // Web Push endpoints
  pushVapidKey: () => requestJson<{ publicKey: string }>('/api/push/vapid-key', {
    cache: 'no-store', signal: AbortSignal.timeout(10000),
  }),
  pushStatus: (endpoint: string, auth: string) =>
    requestJson<{ matchId: string | null }>('/api/push/status', {
      method: 'POST', body: JSON.stringify({endpoint, auth}), signal: AbortSignal.timeout(10000),
    }),
  pushSubscribe: (matchId: string, subscription: PushSubscriptionJSON, token?: string | null) =>
    requestJson<{ ok: boolean }>('/api/push/subscribe', {
      method: 'POST',
      token,
      body: JSON.stringify({ matchId, subscription }),
      signal: AbortSignal.timeout(10000),
    }),
  pushUnsubscribe: (endpoint: string) =>
    requestJson<{ ok: boolean }>('/api/push/unsubscribe', {
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
      signal: AbortSignal.timeout(10000),
    }),
};

export function getWsBaseUrl(): string {
  const explicit = import.meta.env.VITE_WS_URL as string | undefined;
  if (explicit) return explicit;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}
