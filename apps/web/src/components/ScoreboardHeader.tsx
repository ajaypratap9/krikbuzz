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
    return 'bg-red-500/20 text-red-300 border-red-500/50';
  }
  if (label === '6' || label.startsWith('6+')) {
    return 'bg-amber-500/20 text-amber-300 border-amber-400/60';
  }
  if (label === '4' || label.startsWith('4+')) {
    return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/60';
  }
  if (label.includes('WD') || label.includes('NB')) {
    return 'bg-amber-500/10 text-amber-200 border-amber-500/30';
  }
  if (label === '0') {
    return 'bg-slate-800/80 text-slate-400 border-slate-700';
  }
  return 'bg-slate-800 text-slate-100 border-slate-700';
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
      className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#111827] via-[#0F172A] to-[#0B0F17] p-4 shadow-2xl sm:p-5"
    >
      {/* Top Telemetry & Offline Warning Strip */}
      {isOfflineCached && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 text-amber-400" />
            <span>
              <strong>Offline Mode</strong> — Showing cached scorecard (Seq #{lastSeq}
              {offlineSavedAt ? ` • saved ${new Date(offlineSavedAt).toLocaleTimeString()}` : ''}).
              Auto-catches up when back online.
            </span>
          </div>
          <button
            type="button"
            onClick={onReconnect}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-100 hover:bg-amber-500/30"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
              {scoreboard.format.toUpperCase()} • {match.maxOvers} OV
            </span>
            <span>Cycle #{match.cycle}</span>
            {match.venue && <span className="hidden sm:inline">• {match.venue}</span>}
          </div>
          <h1 className="mt-1 text-base font-bold tracking-tight text-white sm:text-lg">
            {match.title}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Live Hub Telemetry Badge */}
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              connectionState === 'live'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : connectionState === 'reconnecting'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connectionState === 'live'
                  ? 'animate-pulse bg-emerald-400'
                  : connectionState === 'reconnecting'
                    ? 'animate-ping bg-amber-400'
                    : 'bg-slate-400'
              }`}
            />
            <span className="uppercase tracking-wider">
              {connectionState === 'live' ? 'LIVE' : connectionState}
            </span>
            {instanceId && <span className="hidden text-slate-400 sm:inline">• {instanceId}</span>}
            {latencyMs !== null && (
              <span className="font-mono-num text-emerald-200/90">• {latencyMs}ms</span>
            )}
            <span className="font-mono-num text-slate-400">• #{lastSeq}</span>
          </div>

          {/* Wicket Push Bell */}
          <button
            type="button"
            disabled={pushBusy}
            onClick={onTogglePush}
            aria-pressed={pushEnabled}
            title={pushEnabled ? 'Disable wicket push alerts' : 'Enable wicket push notifications'}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
              pushEnabled
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            {pushEnabled ? <BellRing className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{pushEnabled ? 'Wicket Alerts On' : 'Wicket Alerts'}</span>
          </button>
        </div>
      </div>

      {/* Main Score + Equation Row */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                {active.battingTeamName} • Innings {scoreboard.currentInnings}
              </p>
              <div
                key={`${active.runs}-${active.wickets}-${active.overs}`}
                aria-live="polite"
                className="animate-score-pop mt-1 flex items-baseline gap-2.5"
              >
                <span className="font-mono-num text-4xl font-extrabold tracking-tight text-white">
                  {active.runs}/{active.wickets}
                </span>
                <span className="font-mono-num text-base font-semibold text-slate-400">
                  ({active.overs} ov)
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="font-mono-num text-xs text-slate-400">
                CRR <span className="font-bold text-slate-200">{active.runRate.toFixed(2)}</span>
              </div>
              {scoreboard.target !== null && (
                <div className="font-mono-num mt-0.5 text-xs text-amber-300">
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
              <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 font-bold text-emerald-300 ring-1 ring-emerald-500/40">
                {scoreboard.resultText}
              </span>
            ) : scoreboard.status === 'innings_break' ? (
              <span className="rounded-lg bg-amber-500/20 px-2.5 py-1 font-semibold text-amber-200">
                Innings Break • {inn2 ? '' : `${scoreboard.innings[0]?.bowlingTeam.shortName} need ${scoreboard.target}`}
              </span>
            ) : scoreboard.currentInnings === 2 && scoreboard.requiredRuns !== null ? (
              <span className="font-medium text-amber-200">
                Need <strong className="font-mono-num">{scoreboard.requiredRuns}</strong> runs in{' '}
                <strong className="font-mono-num">{scoreboard.ballsRemaining}</strong> balls
              </span>
            ) : inn1 ? (
              <span className="text-slate-400">
                Extras {inn1.extras.total} • Boundaries {inn1.batters.reduce((s, b) => s + b.fours, 0)}x4 /{' '}
                {inn1.batters.reduce((s, b) => s + b.sixes, 0)}x6
              </span>
            ) : null}

            {active.freeHit && (
              <span className="animate-pulse rounded-md bg-amber-400 px-2 py-0.5 text-[11px] font-black tracking-wider text-slate-950">
                FREE HIT
              </span>
            )}
          </div>

          {/* Win Probability Meter */}
          <div className="mt-3.5">
            <div className="mb-1 flex justify-between text-[11px] font-semibold">
              <span className="text-emerald-300">
                {match.teamA.shortName} {scoreboard.winProbability.home}%
              </span>
              <span className="text-slate-500">WIN PROBABILITY</span>
              <span className="text-sky-300">
                {scoreboard.winProbability.away}% {match.teamB.shortName}
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                style={{ width: `${scoreboard.winProbability.home}%` }}
              />
              <div
                className="bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-500"
                style={{ width: `${scoreboard.winProbability.away}%` }}
              />
            </div>
          </div>
        </div>

        {/* Active Batters & Bowler */}
        <div className="lg:col-span-4 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <span>At The Crease</span>
              <span>R (B) • 4s/6s • SR</span>
            </div>
            <div className="mt-2 space-y-2">
              {[active.striker, active.nonStriker].map((batter, idx) =>
                batter ? (
                  <div key={batter.playerId} className="flex items-center justify-between text-sm">
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(batter.playerId, batter.name)}
                      className="text-left font-semibold text-slate-100 hover:text-emerald-300 transition underline-offset-4 hover:underline"
                    >
                      {batter.name}
                      {idx === 0 && <span className="ml-1 text-emerald-400">*</span>}
                    </button>
                    <span className="font-mono-num text-xs text-slate-300">
                      <strong className="text-sm text-white">{batter.runs}</strong> ({batter.balls}) •{' '}
                      {batter.fours}/{batter.sixes} • {batter.strikeRate.toFixed(0)}
                    </span>
                  </div>
                ) : null,
              )}
            </div>
          </div>

          {active.bowler && (
            <div className="mt-3 border-t border-slate-800/80 pt-2.5 flex items-center justify-between text-sm">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-slate-400 block">
                  Bowling
                </span>
                <button
                  type="button"
                  onClick={() => onSelectPlayer(active.bowler!.playerId, active.bowler!.name)}
                  className="font-semibold text-slate-100 hover:text-emerald-300 transition hover:underline"
                >
                  {active.bowler.name}
                </button>
              </div>
              <span className="font-mono-num text-xs text-slate-300">
                <strong className="text-sm text-white">
                  {active.bowler.wickets}/{active.bowler.runs}
                </strong>{' '}
                ({active.bowler.overs}) • ECON {active.bowler.economy.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {/* This Over + Innings Summary Pill */}
        <div className="lg:col-span-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                This Over (#{scoreboard.currentOver})
              </span>
              <Radio className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {active.recentBalls.length === 0 ? (
                <span className="text-xs text-slate-500">New over starting...</span>
              ) : (
                active.recentBalls.map((lbl, idx) => (
                  <span
                    key={`${lbl}-${idx}`}
                    className={`font-mono-num inline-flex h-8 min-w-[2rem] items-center justify-center rounded-lg border px-1.5 text-xs font-bold transition-transform ${ballPillStyle(
                      lbl,
                    )}`}
                  >
                    {lbl}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="mt-3 border-t border-slate-800/80 pt-2.5 flex items-center justify-between text-xs text-slate-400">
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
