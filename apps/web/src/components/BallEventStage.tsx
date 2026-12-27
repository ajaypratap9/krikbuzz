import type { BallEvent } from '@krikbuzz/shared';
import { Radio } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Props {
  latestBall: BallEvent | null;
}

export function BallEventStage({ latestBall }: Props) {
  const [highlightSeq, setHighlightSeq] = useState<number | null>(null);

  useEffect(() => {
    if (!latestBall) return;
    const isHighlight =
      latestBall.isWicket ||
      latestBall.runsOffBat === 4 ||
      latestBall.runsOffBat === 6 ||
      latestBall.extraType === 'NB' ||
      latestBall.extraType === 'WD';
    if (!isHighlight) {
      setHighlightSeq(null);
      return;
    }

    setHighlightSeq(latestBall.seq);
    const timer = window.setTimeout(() => {
      setHighlightSeq((curr) => (curr === latestBall.seq ? null : curr));
    }, 3200);
    return () => clearTimeout(timer);
  }, [latestBall]);

  if (!latestBall) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E4E4E7] bg-white px-4 py-3 text-xs text-[#71717A] shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <span className="inline-flex items-center gap-2 font-medium">
          <Radio className="h-3.5 w-3.5 text-[#059669] animate-pulse" />
          <span>Match Centre synced — awaiting next live delivery...</span>
        </span>
        <span className="font-mono-num text-[11px] text-[#A1A1AA]">2.5s cadence</span>
      </div>
    );
  }

  const showHighlight = highlightSeq === latestBall.seq;
  const isWicket = showHighlight && latestBall.isWicket;
  const isSix = showHighlight && !isWicket && latestBall.runsOffBat === 6;
  const isFour = showHighlight && !isWicket && latestBall.runsOffBat === 4;
  const isNoBall = showHighlight && !isWicket && latestBall.extraType === 'NB';
  const isWide = showHighlight && !isWicket && latestBall.extraType === 'WD';

  return (
    <div
      role="status"
      aria-live={isWicket ? 'assertive' : 'polite'}
      className="relative overflow-hidden rounded-2xl border border-[#E4E4E7] shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] transition-all duration-200"
    >
      {isWicket ? (
        <div className="animate-wicket-shake flex items-center justify-between gap-4 bg-red-50 px-5 py-3">
          <div className="flex items-center gap-3.5">
            <svg viewBox="0 0 48 48" className="h-10 w-10 shrink-0" aria-hidden="true">
              <rect x="14" y="14" width="4" height="26" rx="1.5" fill="#DC2626" className="animate-stump-left" />
              <rect x="22" y="14" width="4" height="26" rx="1.5" fill="#EF4444" />
              <rect x="30" y="14" width="4" height="26" rx="1.5" fill="#DC2626" className="animate-stump-right" />
              <circle cx="24" cy="10" r="3" fill="#B91C1C" />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-white">
                  WICKET!
                </span>
                <span className="font-mono-num text-xs font-medium text-red-700">
                  Over {latestBall.over - 1}.{latestBall.ballInOver}
                </span>
              </div>
              <p className="mt-0.5 text-sm font-bold text-[#111111]">
                {latestBall.dismissedBatterName ?? latestBall.batsmanName}{' '}
                <span className="font-normal text-red-700">({latestBall.dismissalText})</span>
              </p>
            </div>
          </div>
          <span className="hidden font-mono-num text-2xl font-bold text-red-600 sm:block">W</span>
        </div>
      ) : isSix ? (
        <div className="animate-six-shockwave flex items-center justify-between gap-4 bg-[#FFFBEB] px-5 py-3">
          <div className="flex items-center gap-3.5">
            <svg viewBox="0 0 56 44" className="h-9 w-11 shrink-0" aria-hidden="true">
              <path d="M4 36 Q26 2 52 14" fill="none" stroke="#D97706" strokeWidth="3" strokeDasharray="4 3" />
              <circle cx="50" cy="14" r="5" fill="#F97316" />
              <circle cx="50" cy="14" r="9" stroke="#FCD34D" strokeWidth="2" />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-[#B45309]">
                  MAXIMUM 6!
                </span>
                <span className="font-mono-num text-xs font-medium text-[#71717A]">
                  {latestBall.batsmanName} off {latestBall.bowlerName}
                </span>
              </div>
              <p className="mt-0.5 text-sm font-semibold text-[#18181B]">
                Clean strike launched high over the boundary!
              </p>
            </div>
          </div>
          <span className="font-mono-num text-3xl font-bold text-[#D97706]">6</span>
        </div>
      ) : isFour ? (
        <div className="animate-boundary-sweep flex items-center justify-between gap-4 bg-[#ECFDF5] px-5 py-3">
          <div className="flex items-center gap-3.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#A7F3D0] bg-[#D1FAE5]">
              <span className="font-mono-num text-lg font-bold text-[#047857]">4</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#059669] px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-white">
                  BOUNDARY FOUR
                </span>
                <span className="font-mono-num text-xs font-medium text-[#047857]">
                  Over {latestBall.over - 1}.{latestBall.ballInOver}
                </span>
              </div>
              <p className="mt-0.5 text-sm font-semibold text-[#18181B]">
                {latestBall.batsmanName} pierces the infield off {latestBall.bowlerName}
              </p>
            </div>
          </div>
          <span className="font-mono-num text-2xl font-bold text-[#059669]">+4</span>
        </div>
      ) : isNoBall || isWide ? (
        <div className="animate-panel-enter flex items-center justify-between gap-4 bg-[#ECFEFF] px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="rounded-full border border-[#A5F3FC] bg-[#CFFAFE] px-3 py-0.5 font-mono-num text-xs font-bold text-[#155E75]">
              {isNoBall ? 'NO BALL • FREE HIT NEXT' : 'WIDE BALL'}
            </span>
            <p className="text-sm font-medium text-[#18181B]">
              {latestBall.bowlerName} to {latestBall.batsmanName} ({latestBall.label})
            </p>
          </div>
          <span className="font-mono-num text-sm font-bold text-[#0891B2]">+{latestBall.runs}</span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 bg-white px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono-num shrink-0 rounded-full border border-[#E4E4E7] bg-[#F4F4F5] px-2.5 py-0.5 font-bold text-[#18181B]">
              {latestBall.over - 1}.{latestBall.ballInOver} • {latestBall.label}
            </span>
            <span className="truncate font-medium text-[#52525B]">
              {latestBall.commentary || `${latestBall.bowlerName} to ${latestBall.batsmanName}`}
            </span>
          </div>
          <span className="font-mono-num shrink-0 text-[11px] text-[#71717A]">Seq #{latestBall.seq}</span>
        </div>
      )}
    </div>
  );
}
