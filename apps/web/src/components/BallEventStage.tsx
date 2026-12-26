import type { BallEvent } from '@krikbuzz/shared';
import { useEffect, useState } from 'react';

interface Props {
  latestBall: BallEvent | null;
}

export function BallEventStage({ latestBall }: Props) {
  const [visibleSeq, setVisibleSeq] = useState<number | null>(null);

  useEffect(() => {
    if (!latestBall) return;
    const isHighlight =
      latestBall.isWicket ||
      latestBall.runsOffBat === 4 ||
      latestBall.runsOffBat === 6 ||
      latestBall.extraType === 'NB' ||
      latestBall.extraType === 'WD';
    if (!isHighlight) return;

    setVisibleSeq(latestBall.seq);
    const timer = window.setTimeout(() => {
      setVisibleSeq((curr) => (curr === latestBall.seq ? null : curr));
    }, 3200);
    return () => clearTimeout(timer);
  }, [latestBall]);

  if (!latestBall || visibleSeq !== latestBall.seq) {
    return null;
  }

  const isWicket = latestBall.isWicket;
  const isSix = !isWicket && latestBall.runsOffBat === 6;
  const isFour = !isWicket && latestBall.runsOffBat === 4;
  const isNoBall = !isWicket && latestBall.extraType === 'NB';
  const isWide = !isWicket && latestBall.extraType === 'WD';

  return (
    <div
      role="status"
      aria-live={isWicket ? 'assertive' : 'polite'}
      className="pointer-events-none relative overflow-hidden rounded-2xl border shadow-2xl"
    >
      {isWicket && (
        <div className="animate-wicket-shake flex items-center justify-between gap-4 border-red-500/50 bg-gradient-to-r from-red-950/90 via-rose-900/75 to-slate-900/95 px-5 py-3.5">
          <div className="flex items-center gap-3.5">
            <svg viewBox="0 0 48 48" className="h-11 w-11 shrink-0" aria-hidden="true">
              <rect x="14" y="14" width="4" height="26" rx="1.5" fill="#FCA5A5" className="animate-stump-left" />
              <rect x="22" y="14" width="4" height="26" rx="1.5" fill="#F87171" />
              <rect x="30" y="14" width="4" height="26" rx="1.5" fill="#FCA5A5" className="animate-stump-right" />
              <circle cx="24" cy="10" r="3" fill="#EF4444" />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-red-500 px-2 py-0.5 text-[11px] font-extrabold tracking-widest text-white">
                  WICKET!
                </span>
                <span className="font-mono-num text-xs text-red-200">
                  Over {latestBall.over - 1}.{latestBall.ballInOver}
                </span>
              </div>
              <p className="mt-1 text-sm font-bold text-white sm:text-base">
                {latestBall.dismissedBatterName ?? latestBall.batsmanName}{' '}
                <span className="font-normal text-red-200">({latestBall.dismissalText})</span>
              </p>
            </div>
          </div>
          <div className="hidden text-right sm:block">
            <span className="font-mono-num text-2xl font-black text-red-400">W</span>
          </div>
        </div>
      )}

      {isSix && (
        <div className="animate-six-shockwave flex items-center justify-between gap-4 border-amber-400/50 bg-gradient-to-r from-amber-950/90 via-orange-900/65 to-emerald-950/90 px-5 py-3.5">
          <div className="flex items-center gap-3.5">
            <svg viewBox="0 0 56 44" className="h-10 w-12 shrink-0" aria-hidden="true">
              <path
                d="M4 36 Q26 2 52 14"
                fill="none"
                stroke="#FBBF24"
                strokeWidth="3"
                strokeDasharray="4 3"
              />
              <circle cx="50" cy="14" r="5" fill="#F59E0B" />
              <circle cx="50" cy="14" r="9" stroke="#FDE68A" strokeWidth="1.5" opacity="0.5" />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-amber-400 px-2 py-0.5 text-[11px] font-black tracking-widest text-slate-950">
                  MAXIMUM 6!
                </span>
                <span className="font-mono-num text-xs text-amber-200">
                  {latestBall.batsmanName} off {latestBall.bowlerName}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-amber-50">
                Clean hit launched high into the stands!
              </p>
            </div>
          </div>
          <span className="font-mono-num text-3xl font-black text-amber-400">6</span>
        </div>
      )}

      {isFour && (
        <div className="animate-boundary-sweep flex items-center justify-between gap-4 border-emerald-400/50 bg-gradient-to-r from-emerald-950/90 via-teal-900/70 to-slate-900/95 px-5 py-3.5">
          <div className="flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 ring-1 ring-emerald-400/50">
              <span className="font-mono-num text-xl font-black text-emerald-300">4</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-emerald-500 px-2 py-0.5 text-[11px] font-black tracking-widest text-slate-950">
                  BOUNDARY FOUR
                </span>
                <span className="font-mono-num text-xs text-emerald-200">
                  Over {latestBall.over - 1}.{latestBall.ballInOver}
                </span>
              </div>
              <p className="mt-1 text-sm font-semibold text-emerald-50">
                {latestBall.batsmanName} pierces the infield off {latestBall.bowlerName}
              </p>
            </div>
          </div>
          <span className="font-mono-num text-2xl font-black text-emerald-400">+4</span>
        </div>
      )}

      {(isNoBall || isWide) && (
        <div className="animate-panel-enter flex items-center justify-between gap-4 border-amber-500/40 bg-slate-900/95 px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="rounded bg-amber-500/20 px-2.5 py-1 font-mono-num text-xs font-bold text-amber-300 ring-1 ring-amber-400/40">
              {isNoBall ? 'NO BALL • FREE HIT NEXT' : 'WIDE BALL'}
            </span>
            <p className="text-sm text-slate-200">
              {latestBall.bowlerName} to {latestBall.batsmanName} ({latestBall.label})
            </p>
          </div>
          <span className="font-mono-num text-sm font-bold text-amber-300">+{latestBall.runs}</span>
        </div>
      )}
    </div>
  );
}
