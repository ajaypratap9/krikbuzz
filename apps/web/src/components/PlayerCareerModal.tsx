import type { RealCricketPlayerProfile } from '@krikbuzz/shared';
import { Award, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface Props {
  playerId: string | null;
  playerName: string;
  onClose: () => void;
}

export function PlayerCareerModal({ playerId, playerName, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<RealCricketPlayerProfile | null>(null);
  const [source, setSource] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!playerId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setProfile(null);

    api
      .realPlayer(playerId)
      .then((res) => {
        if (cancelled) return;
        setProfile(res.player);
        setSource(res.source);
        if (!res.player) {
          setError('Career profile is not indexed on the BigBallsData feed for this player yet.');
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load career profile right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [playerId]);

  if (!playerId) return null;

  const bat = (profile?.batting ?? {}) as Record<string, number | string | boolean | null>;
  const bowl = (profile?.bowling ?? {}) as Record<string, number | string | boolean | null>;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Player profile for ${playerName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="animate-panel-enter w-full max-w-2xl rounded-2xl border border-[#E4E4E7] bg-white p-5 shadow-[0_10px_15px_-3px_rgba(0,0,0,0.1)] max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E7] pb-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#059669]">
              <Award className="h-4 w-4" />
              <span>BigBallsData Player Career Profile</span>
              {source && <span className="text-[#A1A1AA]">• {source}</span>}
            </div>
            <h2 className="font-head mt-1 text-xl font-bold text-[#111111]">
              {profile?.name || playerName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player modal"
            className="rounded-full p-1.5 text-[#71717A] hover:bg-[#F4F4F5] hover:text-[#111111]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading && (
          <div className="mt-4 space-y-3">
            <div className="skeleton-shimmer h-20 rounded-xl" />
            <div className="skeleton-shimmer h-36 rounded-xl" />
          </div>
        )}

        {!loading && error && (
          <div className="mt-4 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-4 text-sm text-[#52525B]">
            {error}
          </div>
        )}

        {!loading && profile && (
          <div className="mt-4 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1 font-semibold text-[#18181B]">
                Matches: <span className="font-mono-num">{profile.career.matches}</span>
              </span>
              {profile.career.formats.map((f) => (
                <span
                  key={f}
                  className="rounded-full border border-[#A7F3D0] bg-[#D1FAE5] px-2.5 py-1 font-semibold text-[#047857]"
                >
                  {f}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Career Runs', val: bat.runs ?? '—' },
                { label: 'Batting Avg', val: bat.average ?? '—' },
                { label: 'Strike Rate', val: bat.strike_rate ?? '—' },
                {
                  label: 'High Score',
                  val: bat.highest_score
                    ? `${bat.highest_score}${bat.highest_score_not_out ? '*' : ''}`
                    : '—',
                },
                { label: '50s / 100s', val: `${bat.fifties ?? 0} / ${bat.hundreds ?? 0}` },
                { label: '4s / 6s', val: `${bat.fours ?? 0} / ${bat.sixes ?? 0}` },
                { label: 'Wickets', val: bowl.wickets ?? 0 },
                { label: 'Economy', val: bowl.economy ?? '—' },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                    {stat.label}
                  </span>
                  <div className="font-mono-num mt-1 text-lg font-bold text-[#111111]">
                    {String(stat.val)}
                  </div>
                </div>
              ))}
            </div>

            {profile.by_format.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#71717A]">
                  Format Breakdown
                </h3>
                <div className="overflow-x-auto rounded-xl border border-[#E4E4E7]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAFAFA] text-[#71717A] border-b border-[#E4E4E7]">
                      <tr>
                        <th className="px-3 py-2">Format</th>
                        <th className="px-3 py-2">Inns</th>
                        <th className="px-3 py-2">Runs</th>
                        <th className="px-3 py-2">Avg</th>
                        <th className="px-3 py-2">SR</th>
                        <th className="px-3 py-2">HS</th>
                        <th className="px-3 py-2">Wkts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E4E7] font-mono-num">
                      {profile.by_format.map((row) => {
                        const b = row.batting as Record<string, number | string | boolean | null>;
                        const bw = row.bowling as Record<string, number | string | null>;
                        return (
                          <tr key={row.format} className="hover:bg-[#FAFAFA]">
                            <td className="px-3 py-2 font-sans font-bold text-[#059669]">
                              {row.format}
                            </td>
                            <td className="px-3 py-2 text-[#52525B]">{String(b.innings ?? 0)}</td>
                            <td className="px-3 py-2 font-bold text-[#111111]">
                              {String(b.runs ?? 0)}
                            </td>
                            <td className="px-3 py-2 text-[#52525B]">{String(b.average ?? '—')}</td>
                            <td className="px-3 py-2 text-[#52525B]">{String(b.strike_rate ?? '—')}</td>
                            <td className="px-3 py-2 text-[#52525B]">
                              {b.highest_score
                                ? `${b.highest_score}${b.highest_score_not_out ? '*' : ''}`
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-[#52525B]">{String(bw.wickets ?? 0)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
