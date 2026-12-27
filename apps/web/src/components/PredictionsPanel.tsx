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
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-5 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-3 py-0.5 text-[11px] font-bold text-[#92400E]">
                <Lock className="h-3 w-3" />
                Locks on Over Start • 10 pts Exact • 3 pts Adjacent
              </span>
              <h2 className="font-head mt-2.5 text-lg font-bold text-[#111111]">
                {isMatchEnded
                  ? 'Match Completed'
                  : `Predict Innings ${targetInnings} • Over ${targetOver}`}
              </h2>
              <p className="mt-0.5 text-xs text-[#71717A]">
                One prediction per over. Locks immediately on the first ball (including wides/no-balls).
              </p>
            </div>
          </div>

          {lastOverScoredBanner && (
            <div className="mt-3 rounded-xl border border-[#A7F3D0] bg-[#D1FAE5] px-3.5 py-2 text-xs text-[#047857]">
              Over {lastOverScoredBanner.over} (Inn {lastOverScoredBanner.innings}) finished with{' '}
              <strong className="font-mono-num">{lastOverScoredBanner.actualRuns} runs</strong> (Bucket{' '}
              <strong>{lastOverScoredBanner.actualBucket}</strong>). Leaderboard updated!
            </div>
          )}

          {!user ? (
            <div className="mt-4 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-5 text-center">
              <p className="text-sm text-[#52525B]">Sign in to predict over runs and climb the leaderboard.</p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="mt-3 min-h-[42px] rounded-2xl bg-[#18181B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#27272A] shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1)] transition"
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
                    className={`min-h-[72px] rounded-2xl border p-3.5 text-left transition ${
                      chosen
                        ? 'border-[#18181B] bg-[#18181B] text-white shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1)]'
                        : disabled
                          ? 'border-[#E4E4E7] bg-[#F4F4F5] text-[#A1A1AA] cursor-not-allowed'
                          : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] hover:border-[#059669] hover:bg-[#ECFDF5]'
                    }`}
                  >
                    <div className="font-mono-num text-sm font-bold">{b.label}</div>
                    <div className={`mt-0.5 text-[11px] ${chosen ? 'text-zinc-300' : 'text-[#71717A]'}`}>
                      {b.hint}
                    </div>
                    {chosen && (
                      <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-[#6EE7B7]">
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
              className={`mt-3 text-xs font-semibold ${
                feedback.type === 'ok' ? 'text-[#059669]' : 'text-red-600'
              }`}
            >
              {feedback.msg}
            </p>
          )}
        </div>

        {/* My Picks History */}
        {user && (
          <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
              Your Predictions (This Cycle)
            </h3>
            {myPreds.length === 0 ? (
              <p className="mt-3 text-xs text-[#71717A]">No predictions submitted yet in this cycle.</p>
            ) : (
              <div className="mt-3 space-y-2 max-h-60 overflow-y-auto">
                {[...myPreds].reverse().map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-xs"
                  >
                    <span className="text-[#52525B]">
                      Inn {p.innings} • Over <strong className="font-mono-num text-[#111111]">{p.over}</strong> • Pick{' '}
                      <strong className="text-[#059669]">{p.bucket}</strong>
                    </span>
                    <span className="font-mono-num font-bold">
                      {p.pointsAwarded === null ? (
                        <span className="text-[#D97706]">Pending</span>
                      ) : (
                        <span className={p.pointsAwarded > 0 ? 'text-[#059669]' : 'text-[#A1A1AA]'}>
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
      <div className="lg:col-span-6 rounded-2xl border border-[#E4E4E7] bg-white p-5 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#D97706]" />
            <h2 className="font-head text-base font-bold text-[#111111]">Live Fan Leaderboard</h2>
          </div>
          <span className="font-mono-num text-xs text-[#71717A]">{leaderboard.length} players</span>
        </div>

        {leaderboard.length === 0 ? (
          <div className="py-12 text-center text-sm text-[#71717A]">
            No scored predictions yet — submit a pick for the upcoming over!
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                <tr>
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2">Fan</th>
                  <th className="py-2 text-right">Exact</th>
                  <th className="py-2 text-right">Close</th>
                  <th className="py-2 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {leaderboard.map((entry) => {
                  const isMe = user?.id === entry.userId;
                  return (
                    <tr
                      key={entry.userId}
                      className={isMe ? 'bg-[#ECFDF5] font-semibold' : 'hover:bg-[#FAFAFA]'}
                    >
                      <td className="font-mono-num py-2.5 pr-2 text-[#71717A]">{entry.rank}</td>
                      <td className="py-2.5 text-[#18181B]">
                        {entry.name} {isMe && <span className="text-xs text-[#059669]">(You)</span>}
                      </td>
                      <td className="font-mono-num py-2.5 text-right text-[#059669]">
                        {entry.exactHits}
                      </td>
                      <td className="font-mono-num py-2.5 text-right text-[#D97706]">
                        {entry.closeHits}
                      </td>
                      <td className="font-mono-num py-2.5 text-right font-bold text-[#111111]">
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
