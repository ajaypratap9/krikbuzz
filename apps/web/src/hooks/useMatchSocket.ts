import type {
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchOverview,
  MatchScoreboard,
  WSServerMessage,
} from '@krikbuzz/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getWsBaseUrl } from '../lib/api';
import { loadOfflineSnapshot, saveOfflineSnapshot } from '../lib/offline-db';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface LiveMatchState {
  loading: boolean;
  error: string | null;
  connectionState: ConnectionState;
  isOfflineCached: boolean;
  offlineSavedAt: string | null;
  instanceId: string | null;
  latencyMs: number | null;
  match: MatchOverview | null;
  scoreboard: MatchScoreboard | null;
  balls: BallEvent[];
  latestBall: BallEvent | null;
  chatMessages: ChatMessage[];
  leaderboard: LeaderboardEntry[];
  inningsSummaries: InningsSummaryRecord[];
  lastOverScoredBanner: { innings: 1 | 2; over: number; actualRuns: number; actualBucket: string } | null;
  lastSeq: number;
  reconnectNow: () => void;
}

export function useMatchSocket(matchId: string): LiveMatchState {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [isOfflineCached, setIsOfflineCached] = useState(false);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);
  const [instanceId, setInstanceId] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const [match, setMatch] = useState<MatchOverview | null>(null);
  const [scoreboard, setScoreboard] = useState<MatchScoreboard | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [latestBall, setLatestBall] = useState<BallEvent | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummaryRecord[]>([]);
  const [lastOverScoredBanner, setLastOverScoredBanner] = useState<{
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    actualBucket: string;
  } | null>(null);

  const lastSeqRef = useRef<number>(0);
  const currentCycleRef = useRef<number>(1);
  const hasConnectedOnceRef = useRef<boolean>(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const bootstrapRetryRef = useRef<number | null>(null);
  const pingSentAtRef = useRef<number>(0);
  const retryAttemptRef = useRef<number>(0);
  const [reconnectTrigger, setReconnectTrigger] = useState(0);

  const [lastSeqState, setLastSeqState] = useState(0);

  const persistSnapshot = useCallback(
    (
      nextMatch: MatchOverview | null,
      nextBoard: MatchScoreboard | null,
      nextBalls: BallEvent[],
      nextSummaries: InningsSummaryRecord[],
      seq: number,
    ) => {
      if (!nextMatch || !nextBoard) return;
      void saveOfflineSnapshot({
        matchId,
        match: nextMatch,
        scoreboard: nextBoard,
        balls: nextBalls.slice(-120),
        inningsSummaries: nextSummaries,
        lastSeq: seq,
        savedAt: new Date().toISOString(),
      });
    },
    [matchId],
  );

  useEffect(() => {
    setMatch(null);
    setScoreboard(null);
    setLatestBall(null);
    setBalls([]);
    setLastOverScoredBanner(null);
    setChatMessages([]);
    setLeaderboard([]);
    setInningsSummaries([]);
    setOfflineSavedAt(null);
    setIsOfflineCached(false);
  }, [matchId]);

  // Hydrate immediately from IndexedDB + REST detail on mount / match switch (with auto-retry on cold boot)
  useEffect(() => {
    let cancelled = false;
    lastSeqRef.current = 0;
    currentCycleRef.current = 1;
    hasConnectedOnceRef.current = false;
    setLastSeqState(0);
    setLoading(true);
    setError(null);

    async function bootstrap() {
      const offline = await loadOfflineSnapshot(matchId);
      if (!cancelled && offline) {
        setMatch(offline.match);
        setScoreboard(offline.scoreboard);
        setBalls(offline.balls);
        setInningsSummaries(offline.inningsSummaries);
        lastSeqRef.current = offline.lastSeq;
        currentCycleRef.current = offline.match.cycle;
        setLastSeqState(offline.lastSeq);
        setOfflineSavedAt(offline.savedAt);
        if (!navigator.onLine) {
          setIsOfflineCached(true);
          setConnectionState('offline');
          setLoading(false);
        }
      }

      try {
        const [detail, ballsRes, chatRes, lbRes] = await Promise.all([
          api.getMatchDetail(matchId, (m) => {
            if (m.instanceId && !cancelled) setInstanceId(m.instanceId);
          }),
          api.getBallsSince(matchId, 0),
          api.getChat(matchId),
          api.getLeaderboard(matchId),
        ]);

        if (cancelled) return;
        setMatch(detail.match);
        setScoreboard(detail.scoreboard);
        setInningsSummaries(detail.inningsSummaries);
        setBalls(ballsRes.balls);
        setChatMessages(chatRes.messages);
        setLeaderboard(lbRes.leaderboard);
        lastSeqRef.current = detail.match.lastSeq;
        currentCycleRef.current = detail.match.cycle;
        setLastSeqState(detail.match.lastSeq);
        setIsOfflineCached(false);
        setError(null);
        setLoading(false);

        persistSnapshot(
          detail.match,
          detail.scoreboard,
          ballsRes.balls,
          detail.inningsSummaries,
          detail.match.lastSeq,
        );
      } catch (err) {
        if (cancelled) return;
        if (offline) {
          setIsOfflineCached(true);
          setConnectionState('offline');
          setLoading(false);
        } else {
          setError(
            err instanceof Error
              ? `${err.message} — retrying live feed automatically...`
              : 'Connecting to live match server...',
          );
          setLoading(false);
          bootstrapRetryRef.current = window.setTimeout(() => {
            if (!cancelled) void bootstrap();
          }, 2500);
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
      if (bootstrapRetryRef.current) clearTimeout(bootstrapRetryRef.current);
    };
  }, [matchId, persistSnapshot, reconnectTrigger]);

  // Native WebSocket connection with automatic `since=<lastSeq>` catch-up & ping latency
  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      if (!navigator.onLine) {
        setConnectionState('offline');
        setIsOfflineCached(true);
        return;
      }

      const sinceQuery = hasConnectedOnceRef.current ? `&since=${lastSeqRef.current}` : '';
      setConnectionState(hasConnectedOnceRef.current ? 'reconnecting' : 'connecting');

      const ws = new WebSocket(`${getWsBaseUrl()}/ws?matchId=${encodeURIComponent(matchId)}${sinceQuery}`);
      wsRef.current = ws;

      let pingInterval: number | undefined;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        const wasReconnect = hasConnectedOnceRef.current;
        hasConnectedOnceRef.current = true;
        retryAttemptRef.current = 0;
        setConnectionState('live');
        setIsOfflineCached(false);
        setError(null);

        if (wasReconnect) {
          // Catch up on chat messages & leaderboard updates that occurred during offline drop
          void Promise.all([api.getChat(matchId), api.getLeaderboard(matchId)])
            .then(([chatRes, lbRes]) => {
              if (disposed) return;
              setChatMessages(chatRes.messages);
              setLeaderboard(lbRes.leaderboard);
            })
            .catch(() => undefined);
        }

        pingSentAtRef.current = performance.now();
        ws.send(JSON.stringify({ type: 'ping' }));
        pingInterval = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            pingSentAtRef.current = performance.now();
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 12_000);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(event.data as string) as WSServerMessage;

          if (msg.type === 'pong') {
            if (pingSentAtRef.current > 0) {
              setLatencyMs(Math.max(1, Math.round(performance.now() - pingSentAtRef.current)));
            }
            return;
          }

          if (msg.type === 'snapshot') {
            if (msg.instanceId) setInstanceId(msg.instanceId);
            currentCycleRef.current = msg.match.cycle;
            setMatch(msg.match);
            setScoreboard(msg.scoreboard);
            setChatMessages(msg.recentChat);
            setLeaderboard(msg.leaderboard);
            setInningsSummaries(msg.inningsSummaries);
            setBalls((prev) => {
              const map = new Map<number, BallEvent>();
              for (const b of prev) {
                if (b.matchId === matchId && b.cycle === msg.match.cycle) map.set(b.seq, b);
              }
              for (const b of msg.recentBalls) map.set(b.seq, b);
              return [...map.values()].sort((a, b) => a.seq - b.seq);
            });
            lastSeqRef.current = Math.max(lastSeqRef.current, msg.match.lastSeq);
            setLastSeqState(lastSeqRef.current);
            setLoading(false);
            return;
          }

          if (msg.type === 'ball') {
            if (msg.seq <= lastSeqRef.current) return;
            lastSeqRef.current = msg.seq;
            currentCycleRef.current = msg.cycle;
            setLastSeqState(msg.seq);
            setLatestBall(msg);
            setScoreboard(msg.scoreboard);
            setMatch((prev) =>
              prev
                ? {
                    ...prev,
                    cycle: msg.cycle,
                    lastSeq: msg.seq,
                    status: msg.scoreboard.status,
                    scoreboard: msg.scoreboard,
                    updatedAt: msg.createdAt,
                  }
                : prev,
            );
            setBalls((prev) => {
              const next = prev.filter((b) => b.matchId === matchId && b.cycle === msg.cycle && b.seq !== msg.seq);
              next.push(msg);
              next.sort((a, b) => a.seq - b.seq);
              return next.slice(-240);
            });
            return;
          }

          if (msg.type === 'commentary') {
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b)),
            );
            setLatestBall((prev) =>
              prev && prev.seq === msg.seq ? { ...prev, commentary: msg.commentary } : prev,
            );
            return;
          }

          if (msg.type === 'chat') {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === msg.message.id)) return prev;
              return [...prev, msg.message].slice(-100);
            });
            return;
          }

          if (msg.type === 'leaderboard') {
            setLeaderboard(msg.leaderboard);
            return;
          }

          if (msg.type === 'prediction_scored') {
            setLastOverScoredBanner({
              innings: msg.innings,
              over: msg.over,
              actualRuns: msg.actualRuns,
              actualBucket: msg.actualBucket,
            });
            return;
          }

          if (msg.type === 'innings_summary') {
            setInningsSummaries((prev) => {
              if (prev.some((s) => s.innings === msg.innings && s.summary === msg.summary)) return prev;
              return [
                ...prev.filter((s) => s.innings !== msg.innings),
                {
                  matchId: msg.matchId,
                  cycle: currentCycleRef.current,
                  innings: msg.innings,
                  summary: msg.summary,
                  highlights: msg.highlights,
                  createdAt: new Date().toISOString(),
                },
              ];
            });
            return;
          }

          if (msg.type === 'match_reset') {
            currentCycleRef.current = msg.cycle;
            setMatch(msg.match);
            setScoreboard(msg.scoreboard);
            setBalls([]);
            setLatestBall(null);
            setInningsSummaries([]);
            setLeaderboard([]);
            setLastOverScoredBanner(null);
          }
        } catch {
          // Ignore malformed JSON frames
        }
      };

      ws.onclose = () => {
        if (pingInterval) clearInterval(pingInterval);
        if (disposed) return;
        setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
        if (!navigator.onLine) setIsOfflineCached(true);

        const delay = Math.min(8000, 600 * 2 ** retryAttemptRef.current);
        retryAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };
    };

    const handleOnline = () => {
      setIsOfflineCached(false);
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
        connect();
      }
    };

    const handleOffline = () => {
      setConnectionState('offline');
      setIsOfflineCached(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [matchId, reconnectTrigger]);

  // Periodically snapshot to IndexedDB when live balls arrive
  useEffect(() => {
    if (match && scoreboard && lastSeqState > 0) {
      persistSnapshot(match, scoreboard, balls, inningsSummaries, lastSeqState);
    }
  }, [match, scoreboard, balls, inningsSummaries, lastSeqState, persistSnapshot]);

  const reconnectNow = useCallback(() => {
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    wsRef.current?.close();
    setReconnectTrigger((n) => n + 1);
  }, []);

  return {
    loading,
    error,
    connectionState,
    isOfflineCached,
    offlineSavedAt,
    instanceId,
    latencyMs,
    match,
    scoreboard,
    balls,
    latestBall,
    chatMessages,
    leaderboard,
    inningsSummaries,
    lastOverScoredBanner,
    lastSeq: lastSeqState,
    reconnectNow,
  };
}
