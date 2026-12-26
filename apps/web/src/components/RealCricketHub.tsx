import type { RealCricketMatch, RealCricketSeries } from '@krikbuzz/shared';
import { Calendar, CloudSun, Globe2, History, Layers, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { CardsGridSkeleton } from './Skeletons';

interface Props {
  onSelectPlayer: (playerId: string, playerName: string) => void;
}

type FilterMode = 'hub' | 'live' | 'finished' | 'scheduled';

export function RealCricketHub({ onSelectPlayer }: Props) {
  const [series, setSeries] = useState<RealCricketSeries[]>([]);
  const [selectedSeries, setSelectedSeries] = useState<string>('');
  const [filterMode, setFilterMode] = useState<FilterMode>('hub');
  const [matches, setMatches] = useState<RealCricketMatch[]>([]);
  const [source, setSource] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<Awaited<ReturnType<typeof api.realMatchDetail>> | null>(null);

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
        status: filterMode === 'hub' ? undefined : filterMode,
        series: selectedSeries || undefined,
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
    api
      .realMatchDetail(id)
      .then((res) => setDetailData(res))
      .catch(() => undefined)
      .finally(() => setDetailLoading(false));
  }

  return (
    <div className="animate-panel-enter space-y-5">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/65 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-400">
              <Globe2 className="h-4 w-4" />
              <span>BigBallsData Live & Historical Cricket API</span>
              {source && <span className="text-slate-500">• {source}</span>}
            </div>
            <h2 className="mt-1 text-base font-bold text-white">
              Global Cricket Fixtures, Live States, Scorecards, H2H & Venue Weather
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['hub', 'live', 'finished', 'scheduled'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setSelectedSeries('');
                  setFilterMode(mode);
                }}
                className={`min-h-[36px] rounded-xl px-3.5 text-xs font-bold capitalize transition ${
                  filterMode === mode && !selectedSeries
                    ? 'bg-sky-500 text-slate-950'
                    : 'border border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-600'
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
            <Layers className="h-4 w-4 shrink-0 text-slate-400" />
            <button
              type="button"
              onClick={() => setSelectedSeries('')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                selectedSeries === ''
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'border border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
              }`}
            >
              All Series ({series.length})
            </button>
            {series.slice(0, 14).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedSeries(s.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  selectedSeries === s.id
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'border border-slate-800 bg-slate-950 text-slate-400 hover:text-white'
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
        <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-sm text-slate-400">
          No matches found for this filter. Try switching to "Finished" or "All Hub".
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => openMatchDetail(m.id)}
              className={`text-left rounded-2xl border p-4 transition hover:-translate-y-0.5 ${
                selectedMatchId === m.id
                  ? 'border-sky-400 bg-sky-950/30 shadow-lg'
                  : 'border-slate-800/80 bg-slate-900/65 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-semibold text-slate-400">{m.league || 'Cricket'}</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-bold uppercase ${
                    m.status === 'live'
                      ? 'bg-red-500/20 text-red-300'
                      : m.status === 'finished'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {m.status}
                </span>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-sm font-bold text-white">
                  <span className="truncate pr-2">{m.home.name ?? 'TBA'}</span>
                  <span className="font-mono-num text-emerald-300">
                    {m.score?.home !== null && m.score?.home !== undefined ? m.score.home : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm font-bold text-white">
                  <span className="truncate pr-2">{m.away.name ?? 'TBA'}</span>
                  <span className="font-mono-num text-sky-300">
                    {m.score?.away !== null && m.score?.away !== undefined ? m.score.away : '—'}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {new Date(m.kickoff_utc).toLocaleDateString()}
                </span>
                <span className="text-sky-400 font-semibold">Inspect Data →</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Selected Real Match Deep Inspector (State + Scorecard + H2H + Weather) */}
      {selectedMatchId && (
        <div className="rounded-2xl border border-sky-500/30 bg-slate-900/90 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-sky-400">
                Match Inspector • {selectedMatchId}
              </span>
              <h3 className="text-lg font-bold text-white">
                {detailData?.match
                  ? `${detailData.match.home.name} vs ${detailData.match.away.name}`
                  : 'Loading Match Details...'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMatchId(null)}
              className="rounded-lg border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              Close
            </button>
          </div>

          {detailLoading ? (
            <div className="space-y-3">
              <div className="skeleton-shimmer h-20 rounded-xl" />
              <div className="skeleton-shimmer h-36 rounded-xl" />
            </div>
          ) : detailData ? (
            <div className="space-y-5">
              {/* Live/Recorded State + Venue/Weather */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                    <Sparkles className="h-4 w-4" />
                    <span>Innings State Snapshot</span>
                  </div>
                  {detailData.state?.state ? (
                    <div className="mt-2 space-y-1 text-xs text-slate-300">
                      <p className="text-sm font-bold text-white">
                        {detailData.state.state.batting_team?.name} • {detailData.state.state.runs_scored}/
                        {detailData.state.state.wickets_fallen} ({detailData.state.state.overs_bowled} ov)
                      </p>
                      <p className="font-mono-num">
                        CRR: {detailData.state.state.current_run_rate ?? '—'}
                        {detailData.state.state.target && ` • Target: ${detailData.state.state.target}`}
                        {detailData.state.state.required_run_rate && ` • RRR: ${detailData.state.state.required_run_rate}`}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">No live innings snapshot recorded for this match.</p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-400">
                    <CloudSun className="h-4 w-4" />
                    <span>Venue & Weather Feed</span>
                  </div>
                  {detailData.weather ? (
                    <div className="mt-2 text-xs text-slate-300 space-y-1">
                      <p className="text-sm font-bold text-white">
                        {detailData.weather.venue?.name || 'Venue unavailable'}
                      </p>
                      {detailData.weather.note && (
                        <p className="text-slate-400">{detailData.weather.note}</p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">Venue/weather info unavailable.</p>
                  )}
                </div>
              </div>

              {/* Real Batting & Bowling Scorecard */}
              {detailData.scorecard?.available && detailData.scorecard.innings && (
                <div className="space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Ingested Match Scorecard (Click any player for career stats)
                  </h4>
                  {detailData.scorecard.innings.map((inn) => (
                    <div
                      key={inn.innings_number}
                      className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 overflow-x-auto"
                    >
                      <p className="mb-2 text-xs font-bold text-emerald-300">Innings {inn.innings_number}</p>
                      <table className="w-full text-left text-xs">
                        <thead className="text-slate-400 border-b border-slate-800">
                          <tr>
                            <th className="py-1.5">Batter</th>
                            <th className="py-1.5 text-right">R</th>
                            <th className="py-1.5 text-right">B</th>
                            <th className="py-1.5 text-right">4s/6s</th>
                            <th className="py-1.5 text-right">SR</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/50">
                          {inn.batting.map((b) => (
                            <tr key={b.player_id}>
                              <td className="py-1.5">
                                <button
                                  type="button"
                                  onClick={() => onSelectPlayer(b.player_id, b.player_name ?? 'Player')}
                                  className="font-semibold text-slate-100 hover:text-emerald-300 underline-offset-2 hover:underline"
                                >
                                  {b.player_name}
                                </button>
                                <span className="ml-2 text-[10px] text-slate-500">
                                  {b.dismissal_type || 'not out'}
                                </span>
                              </td>
                              <td className="font-mono-num py-1.5 text-right font-bold text-white">{b.runs}</td>
                              <td className="font-mono-num py-1.5 text-right text-slate-400">{b.balls}</td>
                              <td className="font-mono-num py-1.5 text-right text-slate-400">
                                {b.fours}/{b.sixes}
                              </td>
                              <td className="font-mono-num py-1.5 text-right text-slate-300">{b.strike_rate ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}

              {/* H2H History */}
              {detailData.h2h.length > 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
                    <History className="h-4 w-4" />
                    <span>Head-to-Head Meetings</span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {detailData.h2h.map((h) => (
                      <div key={h.match_id} className="flex justify-between text-slate-300">
                        <span>
                          {new Date(h.date).toLocaleDateString()} • {h.home} vs {h.away}
                        </span>
                        <span className="font-mono-num font-semibold text-white">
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
