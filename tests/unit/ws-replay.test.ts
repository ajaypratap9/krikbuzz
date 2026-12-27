import type { BallEvent, MatchScoreboard, WSServerMessage } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import { runTier1Moderation } from '../../apps/api/src/modules/chat/moderation.js';
import { drainReplayBuffer } from '../../apps/api/src/realtime/ws-hub.js';

function fakeBall(seq: number): Extract<WSServerMessage, { type: 'ball' }> {
  return {
    type: 'ball',
    seq,
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: ((seq - 1) % 6) + 1,
    runs: 1,
    runsOffBat: 1,
    extraType: null,
    extraRuns: 0,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedBatterId: null,
    dismissedBatterName: null,
    dismissalText: null,
    batsmanId: 'b1',
    batsmanName: 'Batter',
    nonStrikerId: 'b2',
    nonStrikerName: 'NonStriker',
    bowlerId: 'bw1',
    bowlerName: 'Bowler',
    isFreeHit: false,
    label: '1',
    commentary: null,
    scoreboard: {} as MatchScoreboard,
    createdAt: new Date().toISOString(),
  } satisfies BallEvent & { type: 'ball' };
}

describe('WS Replay Deduplication & Chat Moderation Tier 1', () => {
  it('drains out-of-order buffered balls and eliminates overlap duplicates', () => {
    const buffer: WSServerMessage[] = [
      fakeBall(57),
      { type: 'chat', matchId: 'demo', message: { id: 'c1', matchId: 'demo', userId: 'u1', userName: 'A', text: 'Six!', createdAt: '' } },
      fakeBall(55), // duplicate already sent during DB replay
      fakeBall(56),
      fakeBall(54), // older duplicate
    ];

    const { orderedToEmit, nextLastSentSeq } = drainReplayBuffer(buffer, 55);
    expect(nextLastSentSeq).toBe(57);
    const seqs = orderedToEmit
      .filter((m): m is Extract<WSServerMessage, { type: 'ball' }> => m.type === 'ball')
      .map((b) => b.seq);
    expect(seqs).toEqual([56, 57]);
    expect(orderedToEmit.some((m) => m.type === 'chat')).toBe(true);
  });

  it('preserves causal ordering across match_reset boundaries in replay buffer', () => {
    const buffer: WSServerMessage[] = [
      fakeBall(100),
      {
        type: 'match_reset',
        matchId: 'demo',
        cycle: 2,
        match: {} as never,
        scoreboard: {} as MatchScoreboard,
      },
      fakeBall(102),
      fakeBall(101),
    ];

    const { orderedToEmit, nextLastSentSeq } = drainReplayBuffer(buffer, 99);
    expect(nextLastSentSeq).toBe(102);
    expect(
      orderedToEmit.map((m) => (m.type === 'ball' ? `ball:${m.seq}` : m.type)),
    ).toEqual(['ball:100', 'match_reset', 'ball:101', 'ball:102']);
  });

  it('blocks abuse and leetspeak while allowing excited cricket metaphors', () => {
    expect(runTier1Moderation('What a killer yorker! Bumrah destroyed the stumps!').allowed).toBe(true);
    expect(runTier1Moderation('Kohli smashed that six into orbit!').allowed).toBe(true);

    expect(runTier1Moderation('You are a total b1tch').allowed).toBe(false);
    expect(runTier1Moderation('f*ck off umpire').allowed).toBe(false);
    expect(runTier1Moderation('https://t.me/xyz free betting guaranteed tips').allowed).toBe(false);
  });
});
