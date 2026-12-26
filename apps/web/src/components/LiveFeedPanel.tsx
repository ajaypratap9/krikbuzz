import type { BallEvent, InningsSummaryRecord, MatchScoreboard } from '@krikbuzz/shared';
import { BarChart3, Sparkles } from 'lucide-react';

interface Props {
  scoreboard: MatchScoreboard;
  balls: BallEvent[];
  inningsSummaries: InningsSummaryRecord[];
}

function outcomeBadgeClass(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-red-500/20 text-red-300 border-red-500/50';
  if (ball.runsOffBat === 6) return 'bg-amber-500/20 text-amber-300 border-amber-400/60';
  if (ball.runsOffBat === 4) return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60';
  if (ball.extraType) return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
  if (ball.runs === 0) return 'bg-slate-800/80 text-slate-400 border-slate-700';
  return 'bg-slate-800 text-slate-100 border-slate-700';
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

  // Build cumulative worm progression per innings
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
    ...(worm1.map((p) => p.runs)),
    ...(worm2.map((p) => p.runs)),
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
              className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/50 via-slate-900/90 to-slate-950 p-4 shadow-lg"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                <Sparkles className="h-4 w-4" />
                <span>Innings {sum.innings} AI Summary & 3 Key Highlights</span>
              </div>
              <p className="mt-2 text-sm font-medium text-slate-100">{sum.summary}</p>
              <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {sum.highlights.map((h, i) => (
                  <li
                    key={i}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300"
                  >
                    <span className="font-bold text-emerald-400 mr-1.5">#{i + 1}</span>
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
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              Manhattan • Over Runs (Innings {scoreboard.currentInnings})
            </h3>
            <span className="font-mono-num text-[11px] text-slate-400">
              {completedOvers.length} completed overs
            </span>
          </div>
          {completedOvers.length === 0 && (activeInn?.currentOverBalls.length ?? 0) === 0 ? (
            <div className="flex h-32 items-center justify-center text-xs text-slate-500">
              Over-by-over bars appear as deliveries are bowled.
            </div>
          ) : (
            <svg viewBox="0 0 360 120" className="h-32 w-full" role="img" aria-label="Manhattan over runs chart">
              <line x1="20" y1="98" x2="352" y2="98" stroke="#334155" strokeWidth="1" />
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
                      fill={ov.runs >= 12 ? '#F59E0B' : '#10B981'}
                      opacity="0.88"
                    />
                    {ov.wickets > 0 && (
                      <circle cx={x + Math.max(6, slotW - 4) / 2} cy={Math.max(8, y - 6)} r="3.5" fill="#EF4444" />
                    )}
                    <text
                      x={x + Math.max(6, slotW - 4) / 2}
                      y="112"
                      textAnchor="middle"
                      fill="#94A3B8"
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
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Worm Progression
            </h3>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1 text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {inn1?.battingTeam.shortName ?? 'INN 1'}
              </span>
              {inn2 && (
                <span className="flex items-center gap-1 text-sky-300">
                  <span className="h-2 w-2 rounded-full bg-sky-400" />
                  {inn2.battingTeam.shortName}
                </span>
              )}
            </div>
          </div>
          {worm1.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-xs text-slate-500">
              Cumulative scoring curve updates after Over 1 completes.
            </div>
          ) : (
            <svg viewBox="0 0 360 120" className="h-32 w-full" role="img" aria-label="Worm cumulative runs chart">
              <line x1="24" y1="98" x2="348" y2="98" stroke="#334155" strokeWidth="1" />
              <line x1="24" y1="16" x2="24" y2="98" stroke="#334155" strokeWidth="1" />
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
                    <polyline fill="none" stroke="#10B981" strokeWidth="2.5" points={toPts(worm1)} />
                    {worm2.length > 0 && (
                      <polyline fill="none" stroke="#38BDF8" strokeWidth="2.5" points={toPts(worm2)} />
                    )}
                  </>
                );
              })()}
            </svg>
          )}
        </div>
      </div>

      {/* Ball-by-Ball Live Commentary Feed */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Ball-by-Ball Commentary</h2>
          <span className="font-mono-num text-xs text-slate-400">
            Showing latest {reverseBalls.length} deliveries
          </span>
        </div>

        {reverseBalls.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
            Waiting for the opening delivery of this match cycle...
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
            {reverseBalls.map((ball) => (
              <article
                key={`${ball.cycle}-${ball.seq}`}
                className="flex items-start gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 transition hover:border-slate-700"
              >
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <span
                    className={`font-mono-num inline-flex h-9 min-w-[2.4rem] items-center justify-center rounded-lg border px-1.5 text-xs font-extrabold ${outcomeBadgeClass(
                      ball,
                    )}`}
                  >
                    {ball.label}
                  </span>
                  <span className="font-mono-num text-[10px] text-slate-500">#{ball.seq}</span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-200">
                      <span className="font-mono-num text-emerald-400 mr-1.5">
                        {ball.over - 1}.{ball.ballInOver}
                      </span>
                      {ball.bowlerName} to {ball.batsmanName}
                      {ball.isFreeHit && (
                        <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          FREE HIT
                        </span>
                      )}
                    </span>
                    <span className="font-mono-num text-slate-400">
                      {ball.scoreboard.activeSummary.battingTeamShort} {ball.scoreboard.activeSummary.runs}/
                      {ball.scoreboard.activeSummary.wickets}
                    </span>
                  </div>

                  <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                    {ball.commentary ? (
                      ball.commentary
                    ) : (
                      <span className="italic text-slate-500">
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
