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
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter h-full w-full max-w-sm border-l border-[#E4E4E7] bg-white p-5 shadow-2xl overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-3">
          <div className="flex items-center gap-2 text-[#D97706]">
            <ShieldCheck className="h-5 w-5" />
            <h2 className="font-head text-base font-bold text-[#111111]">Referee / Admin Console</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin drawer"
            className="rounded-full p-1.5 text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#111111]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#71717A]">
              Inject Exact Delivery
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2, 3, 4, 6].map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction({ action: 'step', runsOffBat: r }, `${r} runs`)}
                  className={`min-h-[42px] rounded-xl border font-mono-num text-xs font-bold transition ${
                    r === 6
                      ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#B45309] hover:bg-[#FDE68A]'
                      : r === 4
                        ? 'border-[#A7F3D0] bg-[#D1FAE5] text-[#047857] hover:bg-[#A7F3D0]'
                        : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#18181B] hover:bg-[#F4F4F5]'
                  }`}
                >
                  {r} {r === 4 ? 'FOUR' : r === 6 ? 'SIX' : 'RUN'}
                </button>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'step', extraType: 'WD', extraRuns: 1 }, 'Wide')}
                className="min-h-[42px] rounded-xl border border-[#A5F3FC] bg-[#CFFAFE] text-xs font-bold text-[#155E75] hover:bg-[#A5F3FC]"
              >
                WIDE
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction({ action: 'step', extraType: 'NB', extraRuns: 1, runsOffBat: 0 }, 'No-Ball')
                }
                className="min-h-[42px] rounded-xl border border-[#FCD34D] bg-[#FFFBEB] text-xs font-bold text-[#B45309] hover:bg-[#FEF3C7]"
              >
                NO-BALL
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction({ action: 'step', extraType: 'LB', extraRuns: 1 }, 'Leg-Bye')
                }
                className="min-h-[42px] rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] text-xs font-bold text-[#52525B] hover:bg-[#F4F4F5]"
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
                className="min-h-[44px] rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100"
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
                className="min-h-[44px] rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100"
              >
                WICKET (CAUGHT)
              </button>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#71717A]">
              Simulator Controls
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'step_over' }, 'Step Over')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] text-xs font-bold text-[#18181B] hover:bg-[#F4F4F5]"
              >
                <FastForward className="h-4 w-4 text-[#059669]" /> Step Over
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'step' }, 'Random Ball')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] text-xs font-bold text-[#18181B] hover:bg-[#F4F4F5]"
              >
                Random Ball
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'pause' }, 'Pause Auto-Loop')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] text-xs font-bold text-[#B45309] hover:bg-[#FEF3C7]"
              >
                <Pause className="h-4 w-4" /> Pause Loop
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: 'resume' }, 'Resume Auto-Loop')}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#A7F3D0] bg-[#D1FAE5] text-xs font-bold text-[#047857] hover:bg-[#A7F3D0]"
              >
                <Play className="h-4 w-4" /> Resume Loop
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: 'reset' }, 'Reset Match Cycle')}
              className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#18181B] text-xs font-semibold text-white hover:bg-[#27272A]"
            >
              <RotateCcw className="h-4 w-4" /> Reset Match Cycle
            </button>
          </div>

          {statusMsg && (
            <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-xs font-semibold text-[#047857]">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
