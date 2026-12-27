import type { MatchOverview, MatchScoreboard } from '@krikbuzz/shared';
import { Bell, BellRing, Radio, RefreshCw, WifiOff } from 'lucide-react';
import type { ConnectionState } from '../hooks/useMatchSocket';

interface Props {
  match: MatchOverview;
  scoreboard: MatchScoreboard;
  connectionState: ConnectionState;
  isOfflineCached: boolean;
  offlineSavedAt: string | null;
  instanceId: string | null;
  latencyMs: number | null;
  lastSeq: number;
  pushEnabled: boolean;
  pushBusy: boolean;
  onTogglePush: () => void;
  onReconnect: () => void;
  onSelectPlayer: (playerId: string, playerName: string) => void;
}

function ballPillStyle(label: string): string {
  if (label.startsWith('W') && !label.includes('WD')) {
    return 'bg-red-50 text-red-700 border-red-200';
  }
  if (label === '6' || label.startsWith('6+')) {
    return 'bg-[#FEF3C7] text-[#B45309] border-[#FCD34D]';
  }
  if (label === '4' || label.startsWith('4+')) {
    return 'bg-[#D1FAE5] text-[#047857] border-[#A7F3D0]';
  }
  if (label.includes('WD') || label.includes('NB')) {
    return 'bg-[#CFFAFE] text-[#155E75] border-[#A5F3FC]';
  }
  if (label === '0') {
    return 'bg-[#F4F4F5] text-[#71717A] border-[#E4E4E7]';
  }
  return 'bg-white text-[#18181B] border-[#D4D4D8]';
}

export function ScoreboardHeader({
  match,
  scoreboard,
  connectionState,
  isOfflineCached,
  offlineSavedAt,
  instanceId,
  latencyMs,
  lastSeq,
  pushEnabled,
  pushBusy,
  onTogglePush,
  onReconnect,
  onSelectPlayer,
}: Props) {
  const active = scoreboard.activeSummary;
  const inn1 = scoreboard.innings[0];
  const inn2 = scoreboard.innings[1];

  return (
    <section
      aria-label="Live match scoreboard"
      className="rounded-2xl border border-[#E4E4E7] bg-white p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] sm:p-5"
    >
      {/* Offline Warning Strip */}
      {isOfflineCached && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 text-[#D97706]" />
            <span>
              <strong>Offline Mode</strong> — Showing cached scorecard (Seq #{lastSeq}
              {offlineSavedAt ? ` • saved ${new Date(offlineSavedAt).toLocaleTimeString()}` : ''}).
              Auto-syncs when online.
            </span>
          </div>
          <button
            type="button"
            onClick={onReconnect}
            className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-3 py-1 font-semibold text-[#92400E] hover:bg-[#FDE68A] transition"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#71717A]">
            <span className="rounded-full border border-[#A7F3D0] bg-[#D1FAE5] px-2.5 py-0.5 font-semibold text-[#047857]">
              {scoreboard.format.toUpperCase()} • {match.maxOvers} OV
            </span>
            <span className="font-medium text-[#52525B]">Cycle #{match.cycle}</span>
            {match.venue && <span className="hidden sm:inline">• {match.venue}</span>}
          </div>
          <h1 className="font-head mt-1.5 text-lg font-bold tracking-[-0.48px] text-[#111111] sm:text-2xl">
            {match.title}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Live Hub Telemetry Badge */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              connectionState === 'live'
                ? 'border-[#A7F3D0] bg-[#D1FAE5] text-[#047857]'
                : connectionState === 'reconnecting'
                  ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]'
                  : 'border-[#E4E4E7] bg-[#F4F4F5] text-[#52525B]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connectionState === 'live'
                  ? 'animate-pulse bg-[#059669]'
                  : connectionState === 'reconnecting'
                    ? 'animate-ping bg-[#D97706]'
                    : 'bg-[#71717A]'
              }`}
            />
            <span className="uppercase tracking-wider">
              {connectionState === 'live' ? 'LIVE' : connectionState}
            </span>
            {instanceId && <span className="hidden opacity-75 sm:inline">• {instanceId}</span>}
            {latencyMs !== null && <span className="font-mono-num">• {latencyMs}ms</span>}
            <span className="font-mono-num opacity-75">• #{lastSeq}</span>
          </div>

          {/* Wicket Push Bell */}
          <button
            type="button"
            disabled={pushBusy}
            onClick={onTogglePush}
            aria-pressed={pushEnabled}
            title={pushEnabled ? 'Disable wicket push alerts' : 'Enable wicket push notifications'}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              pushEnabled
                ? 'border-[#18181B] bg-[#18181B] text-white'
                : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#18181B]'
            }`}
          >
            {pushEnabled ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{pushEnabled ? 'Alerts On' : 'Wicket Alerts'}</span>
          </button>
        </div>
      </div>

      {/* Main Score + Equation Grid */}
      <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-2xl border border-[#E4E4E7] bg-[#FAFAFA] p-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#059669]">
                {active.battingTeamName} • Innings {scoreboard.currentInnings}
              </p>
              <div
                key={`${active.runs}-${active.wickets}-${active.overs}`}
                aria-live="polite"
                className="animate-score-pop mt-1 flex items-baseline gap-2.5"
              >
                <span className="font-mono-num text-4xl font-bold tracking-tight text-[#111111]">
                  {active.runs}/{active.wickets}
                </span>
                <span className="font-mono-num text-base font-semibold text-[#71717A]">
                  ({active.overs} ov)
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="font-mono-num text-xs text-[#71717A]">
                CRR <span className="font-bold text-[#18181B]">{active.runRate.toFixed(2)}</span>
              </div>
              {scoreboard.target !== null && (
                <div className="font-mono-num mt-0.5 text-xs text-[#D97706]">
                  Target <span className="font-bold">{scoreboard.target}</span>
                  {scoreboard.requiredRunRate !== null && scoreboard.status === 'live' && (
                    <span> • RRR {scoreboard.requiredRunRate.toFixed(2)}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Match Status / Chase Equation */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {scoreboard.resultText ? (
              <span className="rounded-full border border-[#A7F3D0] bg-[#D1FAE5] px-3 py-1 font-bold text-[#047857]">
                {scoreboard.resultText}
              </span>
            ) : scoreboard.status === 'innings_break' ? (
              <span className="rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-3 py-1 font-semibold text-[#92400E]">
                Innings Break • {inn2 ? '' : `${scoreboard.innings[0]?.bowlingTeam.shortName} need ${scoreboard.target}`}
              </span>
            ) : scoreboard.currentInnings === 2 && scoreboard.requiredRuns !== null ? (
              <span className="font-medium text-[#52525B]">
                Need <strong className="font-mono-num text-[#111111]">{scoreboard.requiredRuns}</strong> runs in{' '}
                <strong className="font-mono-num text-[#111111]">{scoreboard.ballsRemaining}</strong> balls
              </span>
            ) : inn1 ? (
              <span className="text-[#71717A]">
                Extras {inn1.extras.total} • Boundaries {inn1.batters.reduce((s, b) => s + b.fours, 0)}x4 /{' '}
                {inn1.batters.reduce((s, b) => s + b.sixes, 0)}x6
              </span>
            ) : null}

            {active.freeHit && (
              <span className="animate-pulse rounded-full border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold tracking-wider text-[#B45309]">
                FREE HIT
              </span>
            )}
          </div>

          {/* Win Probability Meter */}
          <div className="mt-3.5">
            <div className="mb-1 flex justify-between text-[11px] font-semibold">
              <span className="text-[#059669]">
                {match.teamA.shortName} {scoreboard.winProbability.home}%
              </span>
              <span className="text-[#A1A1AA] tracking-wider">WIN PROBABILITY</span>
              <span className="text-[#0891B2]">
                {scoreboard.winProbability.away}% {match.teamB.shortName}
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#E4E4E7]">
              <div
                className="bg-[#059669] transition-all duration-500"
                style={{ width: `${scoreboard.winProbability.home}%` }}
              />
              <div
                className="bg-[#06B6D4] transition-all duration-500"
                style={{ width: `${scoreboard.winProbability.away}%` }}
              />
            </div>
          </div>
        </div>

        {/* Active Batters & Bowler */}
        <div className="lg:col-span-4 rounded-2xl border border-[#E4E4E7] bg-[#FAFAFA] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
              <span>At The Crease</span>
              <span>R (B) • 4s/6s • SR</span>
            </div>
            <div className="mt-2.5 space-y-2">
              {[active.striker, active.nonStriker].map((batter, idx) =>
                batter ? (
                  <div key={batter.playerId} className="flex items-center justify-between text-sm">
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(batter.playerId, batter.name)}
                      className="text-left font-semibold text-[#18181B] hover:text-[#059669] transition underline-offset-4 hover:underline"
                    >
                      {batter.name}
                      {idx === 0 && <span className="ml-1 text-[#059669]">*</span>}
                    </button>
                    <span className="font-mono-num text-xs text-[#52525B]">
                      <strong className="text-sm text-[#111111]">{batter.runs}</strong> ({batter.balls}) •{' '}
                      {batter.fours}/{batter.sixes} • {batter.strikeRate.toFixed(0)}
                    </span>
                  </div>
                ) : null,
              )}
            </div>
          </div>

          {active.bowler && (
            <div className="mt-3 border-t border-[#E4E4E7] pt-2.5 flex items-center justify-between text-sm">
              <div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A] block">
                  Bowling
                </span>
                <button
                  type="button"
                  onClick={() => onSelectPlayer(active.bowler!.playerId, active.bowler!.name)}
                  className="font-semibold text-[#18181B] hover:text-[#059669] transition hover:underline"
                >
                  {active.bowler.name}
                </button>
              </div>
              <span className="font-mono-num text-xs text-[#52525B]">
                <strong className="text-sm text-[#111111]">
                  {active.bowler.wickets}/{active.bowler.runs}
                </strong>{' '}
                ({active.bowler.overs}) • ECON {active.bowler.economy.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {/* This Over + Innings Summary */}
        <div className="lg:col-span-3 rounded-2xl border border-[#E4E4E7] bg-[#FAFAFA] p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                This Over (#{scoreboard.currentOver})
              </span>
              <Radio className="h-3.5 w-3.5 text-[#059669]" />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {active.recentBalls.length === 0 ? (
                <span className="text-xs text-[#71717A]">New over starting...</span>
              ) : (
                active.recentBalls.map((lbl, idx) => (
                  <span
                    key={`${lbl}-${idx}`}
                    className={`font-mono-num inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg border px-1.5 text-xs font-bold shadow-[0_1px_2px_0_rgba(0,0,0,0.04)] ${ballPillStyle(
                      lbl,
                    )}`}
                  >
                    {lbl}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="mt-3 border-t border-[#E4E4E7] pt-2.5 flex items-center justify-between text-xs font-medium text-[#71717A]">
            <span>
              {inn1 ? `${inn1.battingTeam.shortName}: ${inn1.runs}/${inn1.wickets} (${inn1.overs})` : '—'}
            </span>
            <span>
              {inn2 ? `${inn2.battingTeam.shortName}: ${inn2.runs}/${inn2.wickets} (${inn2.overs})` : 'Innings 1'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
