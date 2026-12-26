import { FastForward, Pause, Play, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { api, ApiClientError } from '../lib/api';

interface Props {
  open: boolean;
  matchId: string;
  token: string;
  onClose: () => void;
}

export function AdminDrawer({ open, matchId, token, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  async function runAction(
    payload: Parameters<typeof api.simulate>[2],
    label: string,
  ) {
    setBusy(true);
    setStatusMsg(null);
    try {
      await api.simulate(matchId, token, payload);
      setStatusMsg(`Executed: ${label}`);
    } catch (err) {
      setStatusMsg(err instanceof ApiClientError ? err.message : 'Admin action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin match simulator controls"
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter h-full w-full max-w-sm border-l border-slate-800 bg-[#0F172A] p-5 shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-amber-300">
            <ShieldCheck className="h-5 w-5" />
            <h2 className="text-base font-bold text-white">Referee / Admin Console</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin drawer"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Inject Exact Delivery
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2, 3, 4, 6].map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction({ action: 'step', runsOffBat: r }, `${r} runs`)}
                  className={`min-h-[42px] rounded-xl border font-mono-num text-sm font-bold transition ${
                    r === 6
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                      : r === 4
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                        : 'border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800'
                  }`}
                >
                  {r} {r === 4 ? 'FOUR' : r === 6 ? 'SIX' : 'RUN'}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'step', extraType: 'WD', extraRuns: 1 }, 'Wide')}
                className="min-h-[42px] rounded-xl border border-sky-500/40 bg-sky-500/15 text-xs font-bold text-sky-300 hover:bg-sky-500/25"
              >
                WIDE
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction({ action: 'step', extraType: 'NB', extraRuns: 1, runsOffBat: 0 }, 'No-Ball')
                }
                className="min-h-[42px] rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
              >
                NO-BALL
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction({ action: 'step', extraType: 'LB', extraRuns: 1 }, 'Leg-Bye')
                }
                className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-slate-200 hover:bg-slate-800"
              >
                LEG-BYE
              </button>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    { action: 'step', isWicket: true, wicketType: 'bowled' },
                    'Wicket (Bowled)',
                  )
                }
                className="min-h-[44px] rounded-xl border border-red-500/50 bg-red-500/20 text-xs font-extrabold text-red-200 hover:bg-red-500/30"
              >
                WICKET (BOWLED)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    { action: 'step', isWicket: true, wicketType: 'caught' },
                    'Wicket (Caught)',
                  )
                }
                className="min-h-[44px] rounded-xl border border-red-500/50 bg-red-500/20 text-xs font-extrabold text-red-200 hover:bg-red-500/30"
              >
                WICKET (CAUGHT)
              </button>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Simulator Controls
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'step_over' }, 'Step Over')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white hover:bg-slate-800"
              >
                <FastForward className="h-4 w-4 text-emerald-400" /> Step Over
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'step' }, 'Random Ball')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-white hover:bg-slate-800"
              >
                Random Ball
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'pause' }, 'Pause Auto-Loop')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-amber-300 hover:bg-slate-800"
              >
                <Pause className="h-4 w-4" /> Pause Loop
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'resume' }, 'Resume Auto-Loop')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-bold text-emerald-300 hover:bg-slate-800"
              >
                <Play className="h-4 w-4" /> Resume Loop
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'reset' }, 'Reset Match Cycle')}
              className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-950/40 text-xs font-bold text-red-200 hover:bg-red-900/40"
            >
              <RotateCcw className="h-4 w-4" /> Reset Match Cycle
            </button>
          </div>

          {statusMsg && (
            <div className="rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-emerald-300">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
