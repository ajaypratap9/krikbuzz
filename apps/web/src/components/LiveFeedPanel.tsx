import type { BallEvent, InningsSummaryRecord, MatchScoreboard } from '@krikbuzz/shared';
import { BarChart3, Sparkles } from 'lucide-react';

interface Props {
  scoreboard: MatchScoreboard;
  balls: BallEvent[];
  inningsSummaries: InningsSummaryRecord[];
}

function outcomeBadgeClass(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-red-50 text-red-700 border-red-200';
  if (ball.runsOffBat === 6) return 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]';
  if (ball.runsOffBat === 4) return 'bg-[#D1FAE5] text-[#047857] border-[#A7F3D0]';
  if (ball.extraType) return 'bg-[#CFFAFE] text-[#155E75] border-[#A5F3FC]';
  if (ball.runs === 0) return 'bg-[#F4F4F5] text-[#71717A] border-[#E4E4E7]';
  return 'bg-white text-[#18181B] border-[#D4D4D8]';
}

export function LiveFeedPanel({ scoreboard, balls, inningsSummaries }: Props) {
  const activeInn = scoreboard.innings[scoreboard.currentInnings - 1];
  const completedOvers = activeInn?.overSummaries ?? [];
  const inn1 = scoreboard.innings[0];
  const inn2 = scoreboard.innings[1];

  const maxOverRuns = Math.max(
    18,
    ...completedOvers.map((o) => o.runs),
    activeInn?.currentOverRuns ?? 0,
  );

  const buildWormPoints = (overs: typeof completedOvers) => {
    let cum = 0;
    return overs.map((o) => {
      cum += o.runs;
      return { over: o.overNumber, runs: cum };
    });
  };
  const worm1 = buildWormPoints(inn1?.overSummaries ?? []);
  const worm2 = buildWormPoints(inn2?.overSummaries ?? []);
  const maxWormRuns = Math.max(
    40,
    ...worm1.map((p) => p.runs),
    ...worm2.map((p) => p.runs),
  );
  const maxOversCount = Math.max(5, scoreboard.maxOvers);

  const reverseBalls = [...balls].reverse().slice(0, 60);

  return (
    <div className="animate-panel-enter space-y-5">
      {/* G2 AI Innings Summary Highlights */}
      {inningsSummaries.length > 0 && (
        <div className="space-y-3">
          {inningsSummaries.map((sum) => (
            <div
              key={`${sum.cycle}-${sum.innings}`}
              className="rounded-2xl border border-[#A7F3D0] bg-gradient-to-br from-[#ECFDF5] via-white to-[#FAFAFA] p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#047857]">
                <Sparkles className="h-4 w-4 text-[#059669]" />
                <span>Innings {sum.innings} AI Summary & 3 Key Highlights</span>
              </div>
              <p className="mt-2 text-sm font-semibold text-[#111111]">{sum.summary}</p>
              <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {sum.highlights.map((h, i) => (
                  <li
                    key={i}
                    className="rounded-xl border border-[#E4E4E7] bg-white px-3 py-2 text-xs text-[#52525B]"
                  >
                    <span className="font-bold text-[#059669] mr-1.5">#{i + 1}</span>
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* Broadcast SVG Analytics: Manhattan + Worm */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Manhattan Over Bars */}
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-head flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#18181B]">
              <BarChart3 className="h-4 w-4 text-[#059669]" />
              Manhattan • Over Runs (Innings {scoreboard.currentInnings})
            </h3>
            <span className="font-mono-num text-[11px] text-[#71717A]">
              {completedOvers.length} completed overs
            </span>
          </div>
          {completedOvers.length === 0 && (activeInn?.currentOverBalls.length ?? 0) === 0 ? (
            <div className="flex h-32 items-center justify-center rounded-xl bg-[#FAFAFA] text-xs text-[#71717A]">
              Over-by-over bars appear as deliveries are bowled.
            </div>
          ) : (
            <svg viewBox="0 0 360 120" className="h-32 w-full" role="img" aria-label="Manhattan over runs chart">
              <line x1="20" y1="98" x2="352" y2="98" stroke="#E4E4E7" strokeWidth="1.2" />
              {completedOvers.map((ov, idx) => {
                const slotW = Math.min(26, 325 / Math.max(6, maxOversCount));
                const x = 24 + idx * slotW;
                const h = Math.max(4, (ov.runs / maxOverRuns) * 78);
                const y = 98 - h;
                return (
                  <g key={ov.overNumber}>
                    <rect
                      x={x}
                      y={y}
                      width={Math.max(6, slotW - 4)}
                      height={h}
                      rx="3"
                      fill={ov.runs >= 12 ? '#F97316' : '#059669'}
                      opacity="0.9"
                    />
                    {ov.wickets > 0 && (
                      <circle cx={x + Math.max(6, slotW - 4) / 2} cy={Math.max(8, y - 6)} r="3.5" fill="#DC2626" />
                    )}
                    <text
                      x={x + Math.max(6, slotW - 4) / 2}
                      y="112"
                      textAnchor="middle"
                      fill="#71717A"
                      fontSize="8"
                    >
                      {ov.overNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>

        {/* Worm Run Progression */}
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-head text-xs font-bold uppercase tracking-wider text-[#18181B]">
              Worm Progression
            </h3>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-[#059669]">
                <span className="h-2 w-2 rounded-full bg-[#059669]" />
                {inn1?.battingTeam.shortName ?? 'INN 1'}
              </span>
              {inn2 && (
                <span className="flex items-center gap-1 text-[#0891B2]">
                  <span className="h-2 w-2 rounded-full bg-[#06B6D4]" />
                  {inn2.battingTeam.shortName}
                </span>
              )}
            </div>
          </div>
          {worm1.length === 0 ? (
            <div className="flex h-32 items-center justify-center rounded-xl bg-[#FAFAFA] text-xs text-[#71717A]">
              Cumulative scoring curve updates after Over 1 completes.
            </div>
          ) : (
            <svg viewBox="0 0 360 120" className="h-32 w-full" role="img" aria-label="Worm cumulative runs chart">
              <line x1="24" y1="98" x2="348" y2="98" stroke="#E4E4E7" strokeWidth="1.2" />
              <line x1="24" y1="16" x2="24" y2="98" stroke="#E4E4E7" strokeWidth="1.2" />
              {(() => {
                const toPts = (pts: Array<{ over: number; runs: number }>) =>
                  ['24,98']
                    .concat(
                      pts.map((p) => {
                        const x = 24 + (p.over / maxOversCount) * 320;
                        const y = 98 - (p.runs / maxWormRuns) * 78;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      }),
                    )
                    .join(' ');
                return (
                  <>
                    <polyline fill="none" stroke="#059669" strokeWidth="2.5" points={toPts(worm1)} />
                    {worm2.length > 0 && (
                      <polyline fill="none" stroke="#06B6D4" strokeWidth="2.5" points={toPts(worm2)} />
                    )}
                  </>
                );
              })()}
            </svg>
          )}
        </div>
      </div>

      {/* Ball-by-Ball Live Commentary Feed */}
      <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <div className="mb-3 flex items-center justify-between border-b border-[#E4E4E7] pb-3">
          <h2 className="font-head text-sm font-bold text-[#111111]">Ball-by-Ball Commentary</h2>
          <span className="font-mono-num text-xs text-[#71717A]">
            Showing latest {reverseBalls.length} deliveries
          </span>
        </div>

        {reverseBalls.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D4D4D8] bg-[#FAFAFA] p-8 text-center text-sm text-[#71717A]">
            Waiting for the opening delivery of this match cycle...
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {reverseBalls.map((ball) => (
              <article
                key={`${ball.cycle}-${ball.seq}`}
                className="flex items-start gap-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3.5 transition hover:border-[#D4D4D8] hover:bg-white"
              >
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <span
                    className={`font-mono-num inline-flex h-9 min-w-[2.4rem] items-center justify-center rounded-lg border px-1.5 text-xs font-bold ${outcomeBadgeClass(
                      ball,
                    )}`}
                  >
                    {ball.label}
                  </span>
                  <span className="font-mono-num text-[10px] text-[#A1A1AA]">#{ball.seq}</span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#18181B]">
                      <span className="font-mono-num text-[#059669] mr-1.5">
                        {ball.over - 1}.{ball.ballInOver}
                      </span>
                      {ball.bowlerName} to {ball.batsmanName}
                      {ball.isFreeHit && (
                        <span className="ml-2 rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                          FREE HIT
                        </span>
                      )}
                    </span>
                    <span className="font-mono-num font-semibold text-[#52525B]">
                      {ball.scoreboard.activeSummary.battingTeamShort} {ball.scoreboard.activeSummary.runs}/
                      {ball.scoreboard.activeSummary.wickets}
                    </span>
                  </div>

                  <p className="mt-1 text-sm text-[#52525B] leading-relaxed">
                    {ball.commentary ? (
                      ball.commentary
                    ) : (
                      <span className="italic text-[#A1A1AA]">
                        Generating AI commentary for {ball.label}...
                      </span>
                    )}
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
