import { useLayoutEffect, useRef } from 'react';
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
  if (label === 'W' || label.startsWith('W+')) {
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
  const innings = scoreboard.innings[scoreboard.currentInnings - 1];
  const recent = active.recentBalls;
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = strip.current;
    if (row) row.scrollLeft = row.scrollWidth;
  }, [lastSeq]);
  const legal = recent.filter((label) => !/WD|NB/i.test(label)).length;
  const summary =
    scoreboard.resultText ||
    (scoreboard.status === 'innings_break'
      ? 'Innings break'
      : scoreboard.currentInnings === 2 && scoreboard.requiredRuns !== null
        ? active.battingTeamShort +
          ' need ' +
          scoreboard.requiredRuns +
          ' runs from ' +
          scoreboard.ballsRemaining +
          ' balls'
        : active.battingTeamName + ' batting');

  return (
    <section aria-label="Live match scoreboard" className="score-hub">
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

      <div className="match-hero">
        <div className="hero-meta">
          <span className="stream-state" data-state={connectionState}>
            {connectionState}
          </span>
          <span>
            {scoreboard.format.toUpperCase()} · {match.maxOvers} overs
          </span>
          {match.venue && <span className="ground-name">· {match.venue}</span>}
          <button
            type="button"
            className="alert-toggle"
            disabled={pushBusy}
            onClick={onTogglePush}
            aria-pressed={pushEnabled}
            aria-busy={pushBusy}
            aria-label={pushEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
            title="Wicket alerts"
          >
            {pushEnabled ? <BellRing size={16} /> : <Bell size={16} />}
            <span>{pushBusy ? 'Updating…' : pushEnabled ? 'Alerts on' : 'Enable alerts'}</span>
          </button>
        </div>
        <h1 title={match.title}>{match.title}</h1>
        <div className="team-lines" aria-live="polite" aria-atomic="true">
          {[match.teamA, match.teamB].map((team) => {
            const played = scoreboard.innings.find((i) => i.battingTeam.id === team.id);
            const batting = innings?.battingTeam.id === team.id;
            return (
              <div key={team.id} className="team-score">
                <div className="team-title">
                  {team.shortName}
                  {batting && scoreboard.status === 'live' && <span>Batting</span>}
                </div>
                {played ? (
                  <>
                    <strong key={played.runs + '-' + played.wickets}>
                      {played.runs}/{played.wickets}
                    </strong>
                    <small>{played.overs} overs</small>
                  </>
                ) : (
                  <strong className="pending-score">Yet to bat</strong>
                )}
              </div>
            );
          })}
        </div>
        <div className="chase" title={summary}>
          <span>{summary}</span>
          {active.freeHit && <b>Free hit</b>}
        </div>
        <div className="match-rates">
          <span>
            Innings <b>{scoreboard.currentInnings}</b>
          </span>
          <span>
            CRR <b>{active.runRate.toFixed(2)}</b>
          </span>
          {scoreboard.target !== null && (
            <span>
              Target <b>{scoreboard.target}</b>
            </span>
          )}
          {scoreboard.requiredRunRate !== null && scoreboard.status === 'live' && (
            <span>
              RRR <b>{scoreboard.requiredRunRate.toFixed(2)}</b>
            </span>
          )}
          {scoreboard.target === null && innings && (
            <>
              <span>
                Extras <b>{innings.extras.total}</b>
              </span>
              <span>
                4s <b>{innings.batters.reduce((n, b) => n + b.fours, 0)}</b>
              </span>
              <span>
                6s <b>{innings.batters.reduce((n, b) => n + b.sixes, 0)}</b>
              </span>
            </>
          )}
        </div>
      </div>

      <div className="score-details">
        <div className="crease">
          <h2>At the crease</h2>
          <div className="player-line labels">
            <span>Batter</span>
            <span>R</span>
            <span>B</span>
            <span>4s</span>
            <span>6s</span>
            <span>SR</span>
          </div>
          {[active.striker, active.nonStriker].map((player, i) => (
            <div className="player-line" key={i}>
              {player ? (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectPlayer(player.playerId, player.name)}
                    title={player.name}
                  >
                    {player.name}
                    {i === 0 && <b> *</b>}
                  </button>
                  <strong>{player.runs}</strong>
                  <span>{player.balls}</span>
                  <span>{player.fours}</span>
                  <span>{player.sixes}</span>
                  <span>{player.strikeRate.toFixed(1)}</span>
                </>
              ) : (
                <span>—</span>
              )}
            </div>
          ))}
        </div>
        <div className="bowling-now">
          <h2>
            This over <span>#{scoreboard.currentOver}</span>
            <Radio size={17} />
          </h2>
          <div className="ball-strip" ref={strip} aria-label="This over">
            {recent.map((label, i) => (
              <span className={ballPillStyle(label)} key={i + '-' + label}>
                {label}
              </span>
            ))}
            {Array.from({ length: Math.max(0, 6 - legal) }, (_, i) => (
              <span key={'future' + i} className="to-bowl" />
            ))}
          </div>
          <div className="bowler-line">
            {active.bowler ? (
              <>
                <button
                  type="button"
                  onClick={() => onSelectPlayer(active.bowler!.playerId, active.bowler!.name)}
                  title={active.bowler.name}
                >
                  {active.bowler.name}
                </button>
                <span>
                  {active.bowler.wickets}/{active.bowler.runs} ({active.bowler.overs})
                </span>
                <span>ECON {active.bowler.economy.toFixed(2)}</span>
              </>
            ) : (
              'Waiting for bowler'
            )}
          </div>
        </div>
        <div className="probability">
          <h2>Win probability</h2>
          <div>
            <span>
              {match.teamA.shortName} <b>{scoreboard.winProbability.home}%</b>
            </span>
            <span>
              <b>{scoreboard.winProbability.away}%</b> {match.teamB.shortName}
            </span>
          </div>
          <div className="probability-track">
            <i style={{ width: scoreboard.winProbability.home + '%' }} />
          </div>
          <small>
            Cycle #{match.cycle} · {instanceId && instanceId + ' · '}
            {latencyMs !== null && latencyMs + ' ms · '}#{lastSeq}
          </small>
        </div>
      </div>
    </section>
  );
}
