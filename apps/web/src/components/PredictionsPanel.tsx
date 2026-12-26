import type { LeaderboardEntry, MatchScoreboard, PredictionBucket, PublicUser } from '@krikbuzz/shared';
import { Lock, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiClientError } from '../lib/api';

interface Props {
  matchId: string;
  scoreboard: MatchScoreboard;
  leaderboard: LeaderboardEntry[];
  user: PublicUser | null;
  token: string | null;
  lastOverScoredBanner: { innings: 1 | 2; over: number; actualRuns: number; actualBucket: string } | null;
  onOpenAuth: () => void;
}

interface MyPrediction {
  id: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0 – 5 Runs', hint: 'Tight / Wicket over' },
  { value: '6-10', label: '6 – 10 Runs', hint: 'Balanced rotation' },
  { value: '11+', label: '11+ Runs', hint: 'Big hitting over' },
];

export function PredictionsPanel({
  matchId,
  scoreboard,
  leaderboard,
  user,
  token,
  lastOverScoredBanner,
  onOpenAuth,
}: Props) {
  const [myPreds, setMyPreds] = useState<MyPrediction[]>([]);
  const [submitting, setSubmitting] = useState<PredictionBucket | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const targetInnings = scoreboard.predictableInnings;
  const targetOver = scoreboard.predictableOver;

  useEffect(() => {
    if (!token) {
      setMyPreds([]);
      return;
    }
    api
      .getMyPredictions(matchId, token)
      .then((res) => setMyPreds(res.predictions))
      .catch(() => undefined);
  }, [matchId, token, scoreboard.cycle, lastOverScoredBanner]);

  const existingForTarget = myPreds.find(
    (p) => p.innings === targetInnings && p.over === targetOver,
  );
  const isMatchEnded = scoreboard.status === 'completed';

  async function handlePredict(bucket: PredictionBucket) {
    if (!token) {
      onOpenAuth();
      return;
    }
    setSubmitting(bucket);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(matchId, token, {
        innings: targetInnings,
        over: targetOver,
        bucket,
      });
      setMyPreds((prev) => [...prev, res.prediction]);
      setFeedback({
        type: 'ok',
        msg: `Locked "${bucket}" for Innings ${targetInnings}, Over ${targetOver}!`,
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Could not submit prediction';
      setFeedback({ type: 'err', msg });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="animate-panel-enter grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Prediction Card + My History */}
      <div className="lg:col-span-6 space-y-4">
        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/65 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                <Lock className="h-3 w-3" />
                Locks on Over Start • 10 pts Exact • 3 pts Adjacent
              </span>
              <h2 className="mt-2 text-base font-bold text-white">
                {isMatchEnded
                  ? 'Match Completed'
                  : `Predict Innings ${targetInnings} • Over ${targetOver}`}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {isMatchEnded
                  ? 'New cycle starts automatically in seconds.'
                  : 'One prediction per over. Locks immediately on the very first ball (including wides/no-balls).'}
              </p>
            </div>
          </div>

          {lastOverScoredBanner && (
            <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
              Over {lastOverScoredBanner.over} (Inn {lastOverScoredBanner.innings}) finished with{' '}
              <strong className="font-mono-num">{lastOverScoredBanner.actualRuns} runs</strong> (Bucket{' '}
              <strong>{lastOverScoredBanner.actualBucket}</strong>). Leaderboard updated!
            </div>
          )}

          {!user ? (
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-center">
              <p className="text-sm text-slate-300">Sign in to predict over runs and climb the leaderboard.</p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="mt-3 min-h-[40px] rounded-xl bg-emerald-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition"
              >
                Sign In / Quick Demo Login
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {BUCKETS.map((b) => {
                const chosen = existingForTarget?.bucket === b.value;
                const disabled = Boolean(existingForTarget) || isMatchEnded || submitting !== null;
                return (
                  <button
                    key={b.value}
                    type="button"
                    disabled={disabled}
                    onClick={() => void handlePredict(b.value)}
                    className={`min-h-[68px] rounded-xl border p-3 text-left transition ${
                      chosen
                        ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-lg shadow-emerald-500/10'
                        : disabled
                          ? 'border-slate-800 bg-slate-950/40 text-slate-500 cursor-not-allowed'
                          : 'border-slate-700/80 bg-slate-950/60 text-slate-100 hover:border-emerald-400/60 hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="font-mono-num text-sm font-extrabold">{b.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-400">{b.hint}</div>
                    {chosen && (
                      <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        Your Pick
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {feedback && (
            <p
              className={`mt-3 text-xs font-medium ${
                feedback.type === 'ok' ? 'text-emerald-300' : 'text-red-300'
              }`}
            >
              {feedback.msg}
            </p>
          )}
        </div>

        {/* My Picks History */}
        {user && (
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Your Predictions (This Cycle)
            </h3>
            {myPreds.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No predictions submitted yet in this cycle.</p>
            ) : (
              <div className="mt-3 space-y-2 max-h-60 overflow-y-auto">
                {[...myPreds].reverse().map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                  >
                    <span>
                      Inn {p.innings} • Over <strong className="font-mono-num">{p.over}</strong> • Pick{' '}
                      <strong className="text-emerald-300">{p.bucket}</strong>
                    </span>
                    <span className="font-mono-num font-bold">
                      {p.pointsAwarded === null ? (
                        <span className="text-amber-300">Pending</span>
                      ) : (
                        <span className={p.pointsAwarded > 0 ? 'text-emerald-300' : 'text-slate-500'}>
                          +{p.pointsAwarded} pts
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Live Leaderboard */}
      <div className="lg:col-span-6 rounded-2xl border border-slate-800/90 bg-slate-900/65 p-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h2 className="text-base font-bold text-white">Live Fan Leaderboard</h2>
          </div>
          <span className="font-mono-num text-xs text-slate-400">{leaderboard.length} players</span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No scored predictions yet — submit a pick for the upcoming over!
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2">Fan</th>
                  <th className="py-2 text-right">Exact</th>
                  <th className="py-2 text-right">Close</th>
                  <th className="py-2 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {leaderboard.map((entry) => {
                  const isMe = user?.id === entry.userId;
                  return (
                    <tr
                      key={entry.userId}
                      className={isMe ? 'bg-emerald-500/10 font-semibold' : 'hover:bg-slate-800/30'}
                    >
                      <td className="font-mono-num py-2.5 pr-2 text-slate-400">{entry.rank}</td>
                      <td className="py-2.5 text-slate-100">
                        {entry.name} {isMe && <span className="text-xs text-emerald-400">(You)</span>}
                      </td>
                      <td className="font-mono-num py-2.5 text-right text-emerald-300">
                        {entry.exactHits}
                      </td>
                      <td className="font-mono-num py-2.5 text-right text-amber-300">
                        {entry.closeHits}
                      </td>
                      <td className="font-mono-num py-2.5 text-right font-extrabold text-white">
                        {entry.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
