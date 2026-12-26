import { applyDelivery, createInitialScoreboard, type TeamRoster } from '../../packages/shared/src/index.js';
import { describe, expect, it } from 'vitest';
import {
  buildMatchFactSheet,
  detectUnsupportedQuestion,
  synthesizeDeterministicAnswer,
  verifyGroundedNumbers,
} from '../../apps/api/src/modules/ai/fact-sheet.js';

function makeRosters(): { home: TeamRoster; away: TeamRoster } {
  const hp = [
    { id: 'b1', name: 'Shubman Gill' },
    { id: 'b2', name: 'Sai Sudharsan' },
    { id: 'b3', name: 'Jos Buttler' },
  ];
  const ap = [
    { id: 'a1', name: 'Virat Kohli' },
    { id: 'a2', name: 'Rajat Patidar' },
    { id: 'bw1', name: 'Bhuvneshwar Kumar' },
  ];
  return {
    home: { team: { id: 'gt', name: 'Gujarat Titans', shortName: 'GT' }, players: hp, bowlingOrder: hp },
    away: { team: { id: 'rcb', name: 'Royal Challengers Bengaluru', shortName: 'RCB' }, players: ap, bowlingOrder: [ap[2]!] },
  };
}

describe('AI Grounding, Fact-Sheet & Post-LLM Numeric Guardrail', () => {
  it('blocks unverified/invented statistics and accepts exact Postgres Fact-Sheet figures', () => {
    const rosters = makeRosters();
    let board = createInitialScoreboard({
      matchId: 'test-ai',
      cycle: 1,
      title: 'GT vs RCB',
      maxOvers: 5,
      homeRoster: rosters.home,
      awayRoster: rosters.away,
    });

    board = applyDelivery(board, { runsOffBat: 6 }, rosters).scoreboard;
    board = applyDelivery(board, { runsOffBat: 4 }, rosters).scoreboard;
    board = applyDelivery(board, { runsOffBat: 1, isWicket: true, wicketType: 'run_out' }, rosters).scoreboard;

    const sheet = buildMatchFactSheet(
      {
        id: 'test-ai',
        title: 'GT vs RCB',
        format: 't20',
        maxOvers: 5,
        cycle: 1,
        lastSeq: 3,
        status: board.status,
        teamA: rosters.home.team,
        teamB: rosters.away.team,
        venue: 'Ahmedabad',
        scoreboard: board,
        updatedAt: new Date().toISOString(),
      },
      [],
    );

    // Valid grounded claim
    const valid = verifyGroundedNumbers(
      'Shubman Gill has scored 11 runs off 3 balls with GT at 11/1.',
      sheet.allowedNumbers,
    );
    expect(valid.valid).toBe(true);
    expect(valid.unverified).toEqual([]);

    // Hallucinated number (e.g., invented 87 runs or 146.4 km/h speed)
    const hallucinated = verifyGroundedNumbers(
      'Shubman Gill hammered 87 runs off 32 balls facing 146.4 km/h pace.',
      sheet.allowedNumbers,
    );
    expect(hallucinated.valid).toBe(false);
    expect(hallucinated.unverified).toEqual(expect.arrayContaining(['87', '32', '146.4']));
  });

  it('answers supported match questions deterministically and refuses unrecorded metrics', () => {
    const rosters = makeRosters();
    let board = createInitialScoreboard({
      matchId: 'test-ai-2',
      cycle: 1,
      title: 'GT vs RCB',
      maxOvers: 5,
      homeRoster: rosters.home,
      awayRoster: rosters.away,
    });
    board = applyDelivery(board, { runsOffBat: 6 }, rosters).scoreboard;
    board = applyDelivery(board, { extraType: 'WD', extraRuns: 1 }, rosters).scoreboard;

    const sheet = buildMatchFactSheet(
      {
        id: 'test-ai-2',
        title: 'GT vs RCB',
        format: 't20',
        maxOvers: 5,
        cycle: 1,
        lastSeq: 2,
        status: board.status,
        teamA: rosters.home.team,
        teamB: rosters.away.team,
        venue: 'Ahmedabad',
        scoreboard: board,
        updatedAt: new Date().toISOString(),
      },
      [],
    );

    const top = synthesizeDeterministicAnswer('Who is the top scorer?', sheet);
    expect(top.supported).toBe(true);
    expect(top.answer).toContain('Shubman Gill');
    expect(top.answer).toContain('6');

    const extras = synthesizeDeterministicAnswer('How many extras so far?', sheet);
    expect(extras.supported).toBe(true);
    expect(extras.answer).toContain('WD 1');

    expect(detectUnsupportedQuestion('What was the ball speed in km/h?').unsupported).toBe(true);
    const speedRefusal = synthesizeDeterministicAnswer('What was the ball speed in km/h?', sheet);
    expect(speedRefusal.supported).toBe(false);
    expect(speedRefusal.answer.toLowerCase()).toContain('cannot');

    const futureRefusal = synthesizeDeterministicAnswer('Who will win this match?', sheet);
    expect(futureRefusal.supported).toBe(false);
  });
});
