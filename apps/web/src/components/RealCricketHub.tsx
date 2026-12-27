import type { RealCricketMatch, RealCricketSeries } from '@krikbuzz/shared';
import { Calendar, CloudSun, Globe2, History, Layers, Play, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { CardsGridSkeleton } from './Skeletons';

interface Props {
  onSelectPlayer: (playerId: string, playerName: string) => void;
  onSimulateRealMatch: (match: RealCricketMatch) => void;
}

type FilterMode = 'hub' | 'live' | 'finished' | 'scheduled';

function TeamBadge({
  name,
  shortName,
  logoUrl,
}: {
  name: string | null;
  shortName: string | null;
  logoUrl: string | null;
}) {
  const [imgErr, setImgErr] = useState(false);
  const label = (shortName || name || 'TB').slice(0, 3).toUpperCase();
  if (logoUrl && !imgErr) {
    return (
      <img
        src={logoUrl}
        alt={name || label}
        onError={() => setImgErr(true)}
        className="h-6 w-6 rounded-full border border-[#E4E4E7] bg-[#FAFAFA] object-cover shrink-0"
      />
    );
  }
  return (
    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#E4E4E7] bg-[#F4F4F5] text-[9px] font-bold text-[#18181B]">
      {label}
    </span>
  );
}

export function RealCricketHub({ onSelectPlayer, onSimulateRealMatch }: Props) {
  const [series, setSeries] = useState<RealCricketSeries[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<{ id: string; name: string } | null>(null);
  const [filterMode, setFilterMode] = useState<FilterMode>('hub');
  const [matches, setMatches] = useState<RealCricketMatch[]>([]);
  const [source, setSource] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<Awaited<ReturnType<typeof api.realMatchDetail>> | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .realSeries(25)
      .then((res) => setSeries(res.series))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .realMatches({
        status: filterMode === 'hub' || selectedSeries ? undefined : filterMode,
        series: selectedSeries?.id,
        league: selectedSeries?.name,
        limit: 18,
      })
      .then((res) => {
        if (cancelled) return;
        setMatches(res.matches);
        setSource(res.source);
      })
      .catch(() => {
        if (!cancelled) setMatches([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filterMode, selectedSeries]);

  function openMatchDetail(id: string) {
    setSelectedMatchId(id);
    setDetailLoading(true);
    setDetailData(null);
    setTimeout(() => {
      inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
    api
      .realMatchDetail(id)
      .then((res) => setDetailData(res))
      .catch(() => undefined)
      .finally(() => setDetailLoading(false));
  }

  return (
    <div className="animate-panel-enter space-y-5">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-[#E4E4E7] bg-white p-5 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0891B2]">
              <Globe2 className="h-4 w-4 text-[#06B6D4]" />
              <span>BigBallsData Live & Historical Cricket API</span>
              {source && <span className="text-[#A1A1AA]">• {source}</span>}
            </div>
            <h2 className="font-head mt-1 text-lg font-bold text-[#111111]">
              Global Cricket Fixtures, Live States, Scorecards, H2H & Venue Weather
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['hub', 'live', 'finished', 'scheduled'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setSelectedSeries(null);
                  setFilterMode(mode);
                }}
                className={`min-h-[36px] rounded-full px-4 text-xs font-semibold capitalize transition ${
                  filterMode === mode && !selectedSeries
                    ? 'bg-[#18181B] text-white'
                    : 'border border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#18181B]'
                }`}
              >
                {mode === 'hub' ? 'All Hub' : mode}
              </button>
            ))}
          </div>
        </div>

        {/* Series Chips */}
        {series.length > 0 && (
          <div className="mt-4 flex items-center gap-2 overflow-x-auto pb-1">
            <Layers className="h-4 w-4 shrink-0 text-[#71717A]" />
            <button
              type="button"
              onClick={() => setSelectedSeries(null)}
              className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                selectedSeries === null
                  ? 'border border-[#A5F3FC] bg-[#CFFAFE] text-[#155E75]'
                  : 'border border-[#E4E4E7] bg-[#FAFAFA] text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              All Series ({series.length})
            </button>
            {series.slice(0, 14).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSeries({ id: s.id, name: s.name })}
                className={`shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                  selectedSeries?.id === s.id
                    ? 'border border-[#A5F3FC] bg-[#CFFAFE] text-[#155E75]'
                    : 'border border-[#E4E4E7] bg-[#FAFAFA] text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {s.name} ({s.match_count})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Matches Grid */}
      {loading ? (
        <CardsGridSkeleton count={6} />
      ) : matches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D4D4D8] bg-white p-10 text-center text-sm text-[#71717A]">
          No fixtures matched this filter right now. Try "All Hub" or "Finished".
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {matches.map((m) => (
            <div
              key={m.id}
              onClick={() => openMatchDetail(m.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openMatchDetail(m.id);
                }
              }}
              className={`cursor-pointer rounded-2xl border p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] transition hover:-translate-y-0.5 ${
                selectedMatchId === m.id
                  ? 'border-[#06B6D4] bg-[#ECFEFF]/50 ring-1 ring-[#06B6D4]'
                  : 'border-[#E4E4E7] bg-white hover:border-[#D4D4D8]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-semibold text-[#71717A]">{m.league || 'Cricket'}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold uppercase ${
                    m.status === 'live'
                      ? 'border border-red-200 bg-red-50 text-red-700'
                      : m.status === 'finished'
                        ? 'border border-[#A7F3D0] bg-[#D1FAE5] text-[#047857]'
                        : 'border border-[#E4E4E7] bg-[#F4F4F5] text-[#52525B]'
                  }`}
                >
                  {m.status}
                </span>
              </div>

              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-sm font-bold text-[#111111]">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamBadge name={m.home.name} shortName={m.home.short_name} logoUrl={m.home.logo_url} />
                    <span className="truncate">{m.home.name ?? 'TBA'}</span>
                  </div>
                  <span className="font-mono-num shrink-0 text-[#059669]">
                    {m.score?.home !== null && m.score?.home !== undefined ? m.score.home : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-sm font-bold text-[#111111]">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamBadge name={m.away.name} shortName={m.away.short_name} logoUrl={m.away.logo_url} />
                    <span className="truncate">{m.away.name ?? 'TBA'}</span>
                  </div>
                  <span className="font-mono-num shrink-0 text-[#0891B2]">
                    {m.score?.away !== null && m.score?.away !== undefined ? m.score.away : '—'}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E4E4E7] pt-2.5 text-[11px]">
                <span className="inline-flex items-center gap-1 text-[#71717A]">
                  <Calendar className="h-3 w-3" />
                  {new Date(m.kickoff_utc).toLocaleDateString()}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSimulateRealMatch(m);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#D1FAE5] px-2.5 py-0.5 font-bold text-[#047857] hover:bg-[#A7F3D0] transition"
                  >
                    <Play className="h-3 w-3" /> Simulate Live
                  </button>
                  <span className="text-[#0891B2] font-semibold">Inspect →</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Selected Real Match Deep Inspector */}
      {selectedMatchId && (
        <div
          ref={inspectorRef}
          className="rounded-2xl border border-[#A5F3FC] bg-white p-5 space-y-5 shadow-[0_4px_6px_-1px_rgba(0,0,0,0.07)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#0891B2]">
                Match Inspector • {selectedMatchId}
              </span>
              <h3 className="font-head text-lg font-bold text-[#111111]">
                {detailData?.match
                  ? `${detailData.match.home.name} vs ${detailData.match.away.name}`
                  : 'Loading Match Details...'}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {detailData?.match && (
                <button
                  type="button"
                  onClick={() => onSimulateRealMatch(detailData.match!)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#27272A] transition"
                >
                  <Play className="h-3.5 w-3.5" /> Open in Live Simulator
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedMatchId(null)}
                className="rounded-full border border-[#E4E4E7] px-3.5 py-1.5 text-xs font-semibold text-[#52525B] hover:bg-[#F4F4F5]"
              >
                Close
              </button>
            </div>
          </div>

          {detailLoading ? (
            <div className="space-y-3">
              <div className="skeleton-shimmer h-20 rounded-xl" />
              <div className="skeleton-shimmer h-36 rounded-xl" />
            </div>
          ) : detailData ? (
            <div className="space-y-5">
              {/* Live/Recorded State + Linescore + Venue/Weather */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
                    <Sparkles className="h-4 w-4" />
                    <span>Innings State & Linescore</span>
                  </div>
                  {detailData.state?.state ? (
                    <div className="mt-2 space-y-1 text-xs text-[#52525B]">
                      <p className="text-sm font-bold text-[#111111]">
                        {detailData.state.state.batting_team?.name} • {detailData.state.state.runs_scored}/
                        {detailData.state.state.wickets_fallen} ({detailData.state.state.overs_bowled} ov)
                      </p>
                      <p className="font-mono-num">
                        CRR: {detailData.state.state.current_run_rate ?? '—'}
                        {detailData.state.state.target && ` • Target: ${detailData.state.state.target}`}
                        {detailData.state.state.required_run_rate && ` • RRR: ${detailData.state.state.required_run_rate}`}
                      </p>
                    </div>
                  ) : detailData.match?.linescore ? (
                    <div className="mt-2 space-y-1 text-xs text-[#52525B] font-mono-num">
                      <p>
                        {detailData.match.home.name}:{' '}
                        <strong className="text-[#111111]">
                          {detailData.match.linescore.home?.join(' & ') || 'Yet to bat'}
                        </strong>
                      </p>
                      <p>
                        {detailData.match.away.name}:{' '}
                        <strong className="text-[#111111]">
                          {detailData.match.linescore.away?.join(' & ') || 'Yet to bat'}
                        </strong>
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[#71717A]">
                      Match status: <strong className="uppercase text-[#18181B]">{detailData.match?.status ?? 'scheduled'}</strong> — innings updates appear once play begins.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0891B2]">
                    <CloudSun className="h-4 w-4" />
                    <span>Venue & Weather Feed</span>
                  </div>
                  <div className="mt-2 text-xs text-[#52525B] space-y-1">
                    <p className="text-sm font-bold text-[#111111]">
                      {detailData.weather?.venue?.name || 'Venue details pending from stadium feed'}
                    </p>
                    <p className="text-[#71717A]">
                      {detailData.weather?.forecast
                        ? 'Live forecast linked to venue coordinates.'
                        : 'Kickoff: ' +
                          (detailData.match?.kickoff_utc
                            ? new Date(detailData.match.kickoff_utc).toLocaleString()
                            : 'Scheduled')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Real Batting & Bowling Scorecard */}
              {detailData.scorecard?.available && detailData.scorecard.innings && detailData.scorecard.innings.length > 0 ? (
                <div className="space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
                    Ingested Match Scorecard (Click any player for career stats)
                  </h4>
                  {detailData.scorecard.innings.map((inn) => (
                    <div
                      key={inn.innings_number}
                      className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3.5 space-y-3 overflow-x-auto"
                    >
                      <p className="text-xs font-bold text-[#059669]">Innings {inn.innings_number}</p>
                      <table className="w-full text-left text-xs">
                        <thead className="text-[#71717A] border-b border-[#E4E4E7]">
                          <tr>
                            <th className="py-1.5">Batter</th>
                            <th className="py-1.5 text-right">R</th>
                            <th className="py-1.5 text-right">B</th>
                            <th className="py-1.5 text-right">4s/6s</th>
                            <th className="py-1.5 text-right">SR</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E4E7]">
                          {inn.batting.map((b) => (
                            <tr key={b.player_id}>
                              <td className="py-1.5">
                                <button
                                  type="button"
                                  onClick={() => onSelectPlayer(b.player_id, b.player_name ?? 'Player')}
                                  className="font-semibold text-[#18181B] hover:text-[#059669] underline-offset-2 hover:underline"
                                >
                                  {b.player_name}
                                </button>
                                <span className="ml-2 text-[10px] text-[#71717A]">
                                  {b.dismissal_type || 'not out'}
                                </span>
                              </td>
                              <td className="font-mono-num py-1.5 text-right font-bold text-[#111111]">{b.runs}</td>
                              <td className="font-mono-num py-1.5 text-right text-[#52525B]">{b.balls}</td>
                              <td className="font-mono-num py-1.5 text-right text-[#52525B]">
                                {b.fours}/{b.sixes}
                              </td>
                              <td className="font-mono-num py-1.5 text-right text-[#52525B]">{b.strike_rate ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {inn.bowling && inn.bowling.length > 0 && (
                        <table className="w-full text-left text-xs border-t border-[#E4E4E7] pt-2">
                          <thead className="text-[#71717A] border-b border-[#E4E4E7]">
                            <tr>
                              <th className="py-1.5">Bowler</th>
                              <th className="py-1.5 text-right">O</th>
                              <th className="py-1.5 text-right">M</th>
                              <th className="py-1.5 text-right">R</th>
                              <th className="py-1.5 text-right">W</th>
                              <th className="py-1.5 text-right">ECON</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4E4E7]">
                            {inn.bowling.map((bw) => (
                              <tr key={bw.player_id}>
                                <td className="py-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onSelectPlayer(bw.player_id, bw.player_name ?? 'Bowler')}
                                    className="font-semibold text-[#18181B] hover:text-[#059669] underline-offset-2 hover:underline"
                                  >
                                    {bw.player_name}
                                  </button>
                                </td>
                                <td className="font-mono-num py-1.5 text-right text-[#52525B]">{bw.overs}</td>
                                <td className="font-mono-num py-1.5 text-right text-[#71717A]">{bw.maidens}</td>
                                <td className="font-mono-num py-1.5 text-right text-[#52525B]">{bw.runs}</td>
                                <td className="font-mono-num py-1.5 text-right font-bold text-[#059669]">{bw.wickets}</td>
                                <td className="font-mono-num py-1.5 text-right text-[#52525B]">{bw.economy ?? '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3 text-xs text-[#52525B]">
                  Player-by-player scorecard is archived post-match on this feed tier — click{' '}
                  <strong className="text-[#059669]">Open in Live Simulator</strong> to play ball-by-ball live!
                </div>
              )}

              {/* H2H History */}
              {detailData.h2h.length > 0 && (
                <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D97706]">
                    <History className="h-4 w-4" />
                    <span>Head-to-Head Meetings</span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {detailData.h2h.map((h) => (
                      <div key={h.match_id} className="flex justify-between text-[#52525B]">
                        <span>
                          {new Date(h.date).toLocaleDateString()} • {h.home} vs {h.away}
                        </span>
                        <span className="font-mono-num font-bold text-[#111111]">
                          {h.home_score ?? '—'} - {h.away_score ?? '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
