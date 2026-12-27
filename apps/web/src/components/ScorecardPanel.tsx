import type { MatchScoreboard } from '@krikbuzz/shared';
import { ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';

interface Props {
  scoreboard: MatchScoreboard;
  onSelectPlayer: (playerId: string, playerName: string) => void;
}

export function ScorecardPanel({ scoreboard, onSelectPlayer }: Props) {
  const [selectedInn, setSelectedInn] = useState<number>(scoreboard.currentInnings);

  useEffect(() => {
    setSelectedInn(scoreboard.currentInnings);
  }, [scoreboard.cycle, scoreboard.currentInnings]);

  const inn =
    scoreboard.innings.find((i) => i.inningsNumber === selectedInn) ?? scoreboard.innings[0];

  if (!inn) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
        Scorecard data is not available yet.
      </div>
    );
  }

  return (
    <div className="animate-panel-enter space-y-5">
      {/* Innings Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {scoreboard.innings.map((item) => (
            <button
              key={item.inningsNumber}
              type="button"
              onClick={() => setSelectedInn(item.inningsNumber)}
              className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold transition ${
                inn.inningsNumber === item.inningsNumber
                  ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20'
                  : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
              }`}
            >
              {item.battingTeam.shortName} • {item.runs}/{item.wickets} ({item.overs})
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">Click any player name to view BigBallsData career stats</p>
      </div>

      {/* Batting Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/60">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-3">
          <h3 className="text-sm font-bold text-white">{inn.battingTeam.name} Batting</h3>
          <span className="font-mono-num text-xs text-emerald-300">
            {inn.runs}/{inn.wickets} ({inn.overs} ov • CRR {inn.runRate.toFixed(2)})
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Batter</th>
                <th className="px-3 py-2.5 text-right">R</th>
                <th className="px-3 py-2.5 text-right">B</th>
                <th className="px-3 py-2.5 text-right">4s</th>
                <th className="px-3 py-2.5 text-right">6s</th>
                <th className="px-4 py-2.5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {inn.batters.map((b) => {
                const isAtCrease = b.playerId === inn.strikerId || b.playerId === inn.nonStrikerId;
                return (
                  <tr key={b.playerId} className="hover:bg-slate-800/30">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(b.playerId, b.name)}
                        className="inline-flex items-center gap-1.5 font-semibold text-slate-100 hover:text-emerald-300 transition"
                      >
                        <span>
                          {b.name}
                          {b.playerId === inn.strikerId && <span className="ml-1 text-emerald-400">*</span>}
                        </span>
                        <ExternalLink className="h-3 w-3 opacity-50" />
                      </button>
                      <div className="text-[11px] text-slate-400">
                        {b.isOut ? b.dismissalText : isAtCrease ? 'not out' : b.dismissalText ?? 'not out'}
                      </div>
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right font-bold text-white">{b.runs}</td>
                    <td className="font-mono-num px-3 py-2.5 text-right text-slate-300">{b.balls}</td>
                    <td className="font-mono-num px-3 py-2.5 text-right text-slate-300">{b.fours}</td>
                    <td className="font-mono-num px-3 py-2.5 text-right text-slate-300">{b.sixes}</td>
                    <td className="font-mono-num px-4 py-2.5 text-right text-slate-300">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t border-slate-800/80 bg-slate-950/40 px-4 py-2.5 flex flex-wrap justify-between gap-2 text-xs text-slate-300">
          <span>
            Extras: <strong className="font-mono-num text-white">{inn.extras.total}</strong> (WD{' '}
            {inn.extras.wides}, NB {inn.extras.noBalls}, B {inn.extras.byes}, LB {inn.extras.legByes})
          </span>
          <span className="font-mono-num font-semibold text-white">
            Total: {inn.runs}/{inn.wickets} ({inn.overs} ov)
          </span>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/80 bg-slate-900/60">
        <div className="border-b border-slate-800 bg-slate-900/90 px-4 py-3">
          <h3 className="text-sm font-bold text-white">{inn.bowlingTeam.name} Bowling</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Bowler</th>
                <th className="px-3 py-2.5 text-right">O</th>
                <th className="px-3 py-2.5 text-right">M</th>
                <th className="px-3 py-2.5 text-right">R</th>
                <th className="px-3 py-2.5 text-right">W</th>
                <th className="px-3 py-2.5 text-right">WD</th>
                <th className="px-3 py-2.5 text-right">NB</th>
                <th className="px-4 py-2.5 text-right">ECON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {inn.bowlers.map((bw) => (
                <tr key={bw.playerId} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(bw.playerId, bw.name)}
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-100 hover:text-emerald-300 transition"
                    >
                      <span>{bw.name}</span>
                      <ExternalLink className="h-3 w-3 opacity-50" />
                    </button>
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-slate-300">{bw.overs}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-slate-300">{bw.maidens}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-slate-300">{bw.runs}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right font-bold text-emerald-300">
                    {bw.wickets}
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-slate-400">{bw.wides}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-slate-400">{bw.noBalls}</td>
                  <td className="font-mono-num px-4 py-2.5 text-right text-slate-200">
                    {bw.economy.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets */}
      {inn.fallOfWickets.length > 0 && (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
          <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            Fall of Wickets
          </h3>
          <div className="flex flex-wrap gap-2">
            {inn.fallOfWickets.map((f) => (
              <div
                key={f.wicketNumber}
                className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-xs"
              >
                <span className="font-mono-num font-bold text-red-400">
                  {f.score}/{f.wicketNumber}
                </span>{' '}
                <span className="text-slate-200">{f.batterName}</span>{' '}
                <span className="font-mono-num text-slate-500">({f.overText} ov)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
