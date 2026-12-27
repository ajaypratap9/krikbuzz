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
      <div className="rounded-2xl border border-[#E4E4E7] bg-white p-6 text-center text-sm text-[#71717A]">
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
              className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-semibold transition ${
                inn.inningsNumber === item.inningsNumber
                  ? 'bg-[#18181B] text-white shadow-[0_4px_6px_-1px_rgba(0,0,0,0.1)]'
                  : 'border border-[#E4E4E7] bg-white text-[#52525B] hover:border-[#D4D4D8] hover:text-[#18181B]'
              }`}
            >
              {item.battingTeam.shortName} • {item.runs}/{item.wickets} ({item.overs})
            </button>
          ))}
        </div>
        <p className="text-xs text-[#71717A]">Click any player name to view BigBallsData career stats</p>
      </div>

      {/* Batting Table */}
      <div className="overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <div className="flex items-center justify-between border-b border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3">
          <h3 className="font-head text-sm font-bold text-[#111111]">{inn.battingTeam.name} Batting</h3>
          <span className="font-mono-num text-xs font-semibold text-[#059669]">
            {inn.runs}/{inn.wickets} ({inn.overs} ov • CRR {inn.runRate.toFixed(2)})
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-[#E4E4E7] bg-[#FAFAFA]/60 text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
              <tr>
                <th className="px-4 py-2.5">Batter</th>
                <th className="px-3 py-2.5 text-right">R</th>
                <th className="px-3 py-2.5 text-right">B</th>
                <th className="px-3 py-2.5 text-right">4s</th>
                <th className="px-3 py-2.5 text-right">6s</th>
                <th className="px-4 py-2.5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7]">
              {inn.batters.map((b) => {
                const isAtCrease = b.playerId === inn.strikerId || b.playerId === inn.nonStrikerId;
                return (
                  <tr key={b.playerId} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(b.playerId, b.name)}
                        className="inline-flex items-center gap-1.5 font-semibold text-[#18181B] hover:text-[#059669] transition"
                      >
                        <span>
                          {b.name}
                          {b.playerId === inn.strikerId && <span className="ml-1 text-[#059669]">*</span>}
                        </span>
                        <ExternalLink className="h-3 w-3 text-[#A1A1AA]" />
                      </button>
                      <div className="text-[11px] text-[#71717A]">
                        {b.isOut ? b.dismissalText : isAtCrease ? 'not out' : b.dismissalText ?? 'not out'}
                      </div>
                    </td>
                    <td className="font-mono-num px-3 py-2.5 text-right font-bold text-[#111111]">{b.runs}</td>
                    <td className="font-mono-num px-3 py-2.5 text-right text-[#52525B]">{b.balls}</td>
                    <td className="font-mono-num px-3 py-2.5 text-right text-[#52525B]">{b.fours}</td>
                    <td className="font-mono-num px-3 py-2.5 text-right text-[#52525B]">{b.sixes}</td>
                    <td className="font-mono-num px-4 py-2.5 text-right text-[#52525B]">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2.5 flex flex-wrap justify-between gap-2 text-xs text-[#52525B]">
          <span>
            Extras: <strong className="font-mono-num text-[#111111]">{inn.extras.total}</strong> (WD{' '}
            {inn.extras.wides}, NB {inn.extras.noBalls}, B {inn.extras.byes}, LB {inn.extras.legByes})
          </span>
          <span className="font-mono-num font-bold text-[#111111]">
            Total: {inn.runs}/{inn.wickets} ({inn.overs} ov)
          </span>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
        <div className="border-b border-[#E4E4E7] bg-[#FAFAFA] px-4 py-3">
          <h3 className="font-head text-sm font-bold text-[#111111]">{inn.bowlingTeam.name} Bowling</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-[#E4E4E7] bg-[#FAFAFA]/60 text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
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
            <tbody className="divide-y divide-[#E4E4E7]">
              {inn.bowlers.map((bw) => (
                <tr key={bw.playerId} className="hover:bg-[#FAFAFA] transition-colors">
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(bw.playerId, bw.name)}
                      className="inline-flex items-center gap-1.5 font-semibold text-[#18181B] hover:text-[#059669] transition"
                    >
                      <span>{bw.name}</span>
                      <ExternalLink className="h-3 w-3 text-[#A1A1AA]" />
                    </button>
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-[#52525B]">{bw.overs}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-[#52525B]">{bw.maidens}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-[#52525B]">{bw.runs}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right font-bold text-[#059669]">
                    {bw.wickets}
                  </td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-[#71717A]">{bw.wides}</td>
                  <td className="font-mono-num px-3 py-2.5 text-right text-[#71717A]">{bw.noBalls}</td>
                  <td className="font-mono-num px-4 py-2.5 text-right font-medium text-[#18181B]">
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
        <div className="rounded-2xl border border-[#E4E4E7] bg-white p-4 shadow-[0_1px_2px_0_rgba(0,0,0,0.05)]">
          <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#71717A]">
            Fall of Wickets
          </h3>
          <div className="flex flex-wrap gap-2">
            {inn.fallOfWickets.map((f) => (
              <div
                key={f.wicketNumber}
                className="rounded-full border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-xs"
              >
                <span className="font-mono-num font-bold text-red-600">
                  {f.score}/{f.wicketNumber}
                </span>{' '}
                <span className="font-medium text-[#18181B]">{f.batterName}</span>{' '}
                <span className="font-mono-num text-[#71717A]">({f.overText} ov)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
