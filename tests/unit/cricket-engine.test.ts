import { describe, expect, it } from 'vitest';
import {
  applyDelivery,
  bucketForRuns,
  calculateRunRate,
  createInitialScoreboard,
  formatOvers,
  isOverLockedForPrediction,
  scorePrediction,
  type TeamRoster,
} from '../../packages/shared/src/index.js';

function makeRosters(): { home: TeamRoster; away: TeamRoster } {
  const homePlayers = Array.from({ length: 11 }, (_, i) => ({
    id: `h-${i + 1}`,
    name: `Home Player ${i + 1}`,
  }));
  const awayPlayers = Array.from({ length: 11 }, (_, i) => ({
    id: `a-${i + 1}`,
    name: `Away Player ${i + 1}`,
  }));
  return {
    home: {
      team: { id: 'team-h', name: 'Royal Challengers', shortName: 'RCB' },
      players: homePlayers,
      bowlingOrder: homePlayers.slice(6).reverse(),
    },
    away: {
      team: { id: 'team-a', name: 'Gujarat Titans', shortName: 'GT' },
      players: awayPlayers,
      bowlingOrder: awayPlayers.slice(6).reverse(),
    },
  };
}

describe('Cricket Domain Engine (Cricbuzz Edge Cases)', () => {
  it('formats overs correctly (0.5 -> 1.0, never 0.6) and guards 0/0 run rate', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(119)).toBe('19.5');
    expect(formatOvers(120)).toBe('20.0');
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(36, 24)).toBe(9);
  });

  it('handles wides, no-balls, byes, leg-byes, free hits, and bowler runs exclusion', () => {
    const rosters = makeRosters();
    let board = createInitialScoreboard({
      matchId: 'demo',
      cycle: 1,
      title: 'RCB vs GT',
      maxOvers: 2,
      homeRoster: rosters.home,
      awayRoster: rosters.away,
    });

    // 1. Wide -> +1 run, 0 legal balls, batter faces 0 balls
    let res = applyDelivery(board, { extraType: 'WD' }, rosters);
    board = res.scoreboard;
    expect(board.innings[0]!.runs).toBe(1);
    expect(board.innings[0]!.legalBalls).toBe(0);
    expect(board.innings[0]!.overs).toBe('0.0');
    expect(board.innings[0]!.batters[0]!.balls).toBe(0);
    expect(board.innings[0]!.bowlers[0]!.wides).toBe(1);
    expect(board.innings[0]!.bowlers[0]!.runs).toBe(1);

    // 2. No-Ball + 4 off bat -> +5 runs, 0 legal balls, Free Hit activated!
    res = applyDelivery(board, { extraType: 'NB', runsOffBat: 4 }, rosters);
    board = res.scoreboard;
    expect(board.innings[0]!.runs).toBe(6);
    expect(board.innings[0]!.legalBalls).toBe(0);
    expect(board.innings[0]!.freeHit).toBe(true);
    expect(board.innings[0]!.batters[0]!.runs).toBe(4);
    expect(board.innings[0]!.batters[0]!.balls).toBe(1);
    expect(board.innings[0]!.batters[0]!.fours).toBe(1);

    // 3. Wide ON Free Hit -> Free Hit MUST carry over!
    res = applyDelivery(board, { extraType: 'WD' }, rosters);
    board = res.scoreboard;
    expect(board.innings[0]!.freeHit).toBe(true);

    // 4. "Bowled" on Free Hit -> wicket ignored! Legal ball counts, Free Hit clears
    res = applyDelivery(board, { runsOffBat: 0, isWicket: true, wicketType: 'bowled' }, rosters);
    board = res.scoreboard;
    expect(res.ball.isWicket).toBe(false);
    expect(board.innings[0]!.wickets).toBe(0);
    expect(board.innings[0]!.legalBalls).toBe(1);
    expect(board.innings[0]!.freeHit).toBe(false);

    // 5. Leg-Bye 2 -> legal ball, team gets +2, batter gets 0, bowler concedes 0 extra runs
    const bowlerRunsBeforeLB = board.innings[0]!.bowlers[0]!.runs;
    res = applyDelivery(board, { extraType: 'LB', extraRuns: 2 }, rosters);
    board = res.scoreboard;
    expect(board.innings[0]!.runs).toBe(9);
    expect(board.innings[0]!.extras.legByes).toBe(2);
    expect(board.innings[0]!.bowlers[0]!.runs).toBe(bowlerRunsBeforeLB);
    expect(board.innings[0]!.batters[0]!.runs).toBe(4);
  });

  it('handles strike rotation on odd runs and end-of-over double swap correctly', () => {
    const rosters = makeRosters();
    let board = createInitialScoreboard({
      matchId: 'demo',
      cycle: 1,
      title: 'RCB vs GT',
      maxOvers: 5,
      homeRoster: rosters.home,
      awayRoster: rosters.away,
    });

    // Ball 1: 1 run -> h-2 comes on strike
    board = applyDelivery(board, { runsOffBat: 1 }, rosters).scoreboard;
    expect(board.innings[0]!.strikerId).toBe('h-2');

    // Balls 2..5: dots -> h-2 stays on strike
    for (let i = 0; i < 4; i++) {
      board = applyDelivery(board, { runsOffBat: 0 }, rosters).scoreboard;
    }
    expect(board.innings[0]!.strikerId).toBe('h-2');

    // Ball 6: 1 run + end of over -> odd run swaps h-2 -> h-1, then over-end swaps h-1 -> h-2!
    const endOver = applyDelivery(board, { runsOffBat: 1 }, rosters);
    board = endOver.scoreboard;
    expect(endOver.completedOver).toEqual({ innings: 1, overNumber: 1, runs: 2 });
    expect(board.innings[0]!.overs).toBe('1.0');
    expect(board.innings[0]!.strikerId).toBe('h-2');
    expect(board.predictableOver).toBe(2);
  });

  it('credits maiden overs accurately even when leg-byes are scored', () => {
    const rosters = makeRosters();
    let board = createInitialScoreboard({
      matchId: 'demo',
      cycle: 1,
      title: 'RCB vs GT',
      maxOvers: 5,
      homeRoster: rosters.home,
      awayRoster: rosters.away,
    });

    for (let i = 0; i < 5; i++) {
      board = applyDelivery(board, { runsOffBat: 0 }, rosters).scoreboard;
    }
    board = applyDelivery(board, { extraType: 'LB', extraRuns: 1 }, rosters).scoreboard;
    expect(board.innings[0]!.bowlers[0]!.maidens).toBe(1);
    expect(board.innings[0]!.bowlers[0]!.runs).toBe(0);
  });

  it('handles run-out on Free Hit, retired hurt without counting team wicket, and mid-over chase win', () => {
    const rosters = makeRosters();
    let board = createInitialScoreboard({
      matchId: 'demo',
      cycle: 1,
      title: 'RCB vs GT',
      maxOvers: 1, // 1-over match for fast innings transition test
      homeRoster: rosters.home,
      awayRoster: rosters.away,
    });

    // No-ball -> Free Hit, then run-out IS allowed on Free Hit and doesn't credit bowler!
    board = applyDelivery(board, { extraType: 'NB', runsOffBat: 0 }, rosters).scoreboard;
    const ro = applyDelivery(
      board,
      { runsOffBat: 1, isWicket: true, wicketType: 'run_out', dismissedRole: 'nonStriker' },
      rosters,
    );
    board = ro.scoreboard;
    expect(ro.ball.isWicket).toBe(true);
    expect(board.innings[0]!.wickets).toBe(1);
    expect(board.innings[0]!.bowlers[0]!.wickets).toBe(0);

    // Retired hurt does NOT increment team wickets
    board = applyDelivery(board, { runsOffBat: 0, isWicket: true, wicketType: 'retired_hurt' }, rosters).scoreboard;
    expect(board.innings[0]!.wickets).toBe(1);

    // Finish remaining 4 legal balls with sixes -> innings 1 completes
    for (let i = 0; i < 4; i++) {
      board = applyDelivery(board, { runsOffBat: 6 }, rosters).scoreboard;
    }
    expect(board.status).toBe('innings_break');
    expect(board.target).toBe(27); // 1(NB) + 1(run_out) + 24 = 26 -> target 27
    expect(board.predictableInnings).toBe(2);
    expect(board.predictableOver).toBe(1);

    // Innings 2: Chase target in 5 legal balls (five 6s = 30 >= 27)
    for (let i = 0; i < 4; i++) {
      board = applyDelivery(board, { runsOffBat: 6 }, rosters).scoreboard;
      expect(board.status).toBe('live');
    }
    const winRes = applyDelivery(board, { runsOffBat: 6 }, rosters);
    board = winRes.scoreboard;
    expect(board.status).toBe('completed');
    expect(winRes.inningsEnded).toBe(2);
    expect(winRes.completedOver).toEqual({ innings: 2, overNumber: 1, runs: 30 });
    expect(board.resultText).toBe('GT won by 10 wickets');
    expect(board.winProbability).toEqual({ home: 0, away: 100 });
  });

  it('enforces prediction buckets, scoring (10/3/0), and over-lock even on a wide first ball', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');

    expect(scorePrediction('0-5', 4)).toBe(10);
    expect(scorePrediction('0-5', 8)).toBe(3);
    expect(scorePrediction('0-5', 14)).toBe(0);
    expect(scorePrediction('6-10', 2)).toBe(3);
    expect(scorePrediction('6-10', 12)).toBe(3);
    expect(scorePrediction('11+', 18)).toBe(10);

    // Lock check when over 2 starts with a WIDE (legalBalls still 6, yet over 2 is started!)
    expect(
      isOverLockedForPrediction(
        {
          status: 'live',
          currentInnings: 1,
          currentInningsLegalBalls: 6,
          startedOversInInnings: [1, 2],
          maxOvers: 20,
        },
        1,
        2,
      ).locked,
    ).toBe(true);

    expect(
      isOverLockedForPrediction(
        {
          status: 'live',
          currentInnings: 1,
          currentInningsLegalBalls: 6,
          startedOversInInnings: [1, 2],
          maxOvers: 20,
        },
        1,
        3,
      ).locked,
    ).toBe(false);
  });
});
