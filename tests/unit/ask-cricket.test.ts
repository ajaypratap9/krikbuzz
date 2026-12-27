import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  createInitialScoreboard,
  applyDelivery,
  type MatchOverview,
} from '../../packages/shared/src/index.js';
import { answerCricketQuestion } from '../../apps/api/src/modules/ai/cricket-answer.js';
import { callGroqChat, resetGroqCircuitForTest } from '../../apps/api/src/modules/ai/groq-client.js';

vi.mock('../../apps/api/src/config/env.js', () => ({
  env: { GROQ_API_KEY: 'test-token-only', GROQ_MODEL_SMART: 'test-model' },
}));

const players = [
  { id: 'a', name: 'Player A' },
  { id: 'b', name: 'Player B' },
  { id: 'c', name: 'Player C' },
];
const home = { team: { id: 'home', name: 'Titans', shortName: 'GT' }, players, bowlingOrder: players };
const away = {
  team: { id: 'away', name: 'Challengers', shortName: 'RCB' },
  players,
  bowlingOrder: players,
};
const initial = createInitialScoreboard({
  matchId: 'match-two',
  cycle: 3,
  title: 'GT vs RCB',
  maxOvers: 20,
  homeRoster: home,
  awayRoster: away,
});
const scoreboard = applyDelivery(initial, { runsOffBat: 4 }, { home, away }).scoreboard;
const match: MatchOverview = {
  id: 'match-two',
  cycle: 3,
  title: 'GT vs RCB',
  format: 't20',
  maxOvers: 20,
  teamA: home.team,
  teamB: away.team,
  lastSeq: 1,
  status: scoreboard.status,
  venue: 'Ahmedabad',
  scoreboard,
  updatedAt: new Date().toISOString(),
};
const network = vi.fn();
function reply(scope: string, answer: string) {
  network.mockResolvedValueOnce(
    Response.json({ choices: [{ message: { content: JSON.stringify({ scope, answer }) } }] }),
  );
}
beforeEach(() => {
  resetGroqCircuitForTest();
  vi.stubGlobal('fetch', network.mockReset());
});
afterEach(() => vi.unstubAllGlobals());

describe('Cricket assistant', () => {
  it('sends the selected match and current striker to Groq in the same request', async () => {
    reply('match', 'GT vs RCB chal raha hai.');
    const result = await answerCricketQuestion(match, [], 'Kaunsa match chal raha hai?');
    expect(result.source).toBe('groq-verified');
    const [url, request] = network.mock.calls[0]!;
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(request.headers.Authorization).toBe('Bearer test-token-only');
    const body = JSON.parse(request.body);
    expect(body.model).toBe('test-model');
    expect(JSON.parse(body.messages[1].content).selectedMatch).toMatchObject({
      matchId: 'match-two',
      title: 'GT vs RCB',
      teams: ['Titans', 'Challengers'],
      striker: scoreboard.activeSummary.striker?.name,
      innings: [expect.objectContaining({ runs: 4 })],
    });
  });
  it('answers a Hinglish player biography without substituting the live score', async () => {
    reply('cricket', 'Virat Kohli ek Indian cricketer aur former captain hain.');
    const answer = await answerCricketQuestion(match, [], 'virat kon hai');
    expect(answer.source).toBe('groq-cricket');
    expect(answer.answer).toContain('Virat Kohli');
    expect(answer.answer).not.toContain('4/0');
    network.mockRejectedValueOnce(new Error('offline'));
    const offline = await answerCricketQuestion(match, [], 'virat kon hai');
    expect(offline.source).toBe('unavailable');
    expect(offline.answer).not.toContain('GT vs RCB');
  });

  it('accepts general cricket numbers without claiming scorecard verification', async () => {
    reply('cricket', 'India won in 1983.');
    const result = await answerCricketQuestion(match, [], 'Who won the 1983 Cricket World Cup?');
    expect(result).toMatchObject({
      supported: true,
      grounded: false,
      source: 'groq-cricket',
      verifiedNumbers: [],
      answer: 'India won in 1983.',
    });
    reply('cricket', 'Compare career runs separately for each format.');
    expect((await answerCricketQuestion(match, [], 'How do career runs work?')).supported).toBe(true);
  });
  it('rejects invented match runs and does not invent radar data', async () => {
    reply('match', 'GT have scored 999 runs.');
    const answer = await answerCricketQuestion(match, [], 'What is the current score?');
    expect(answer.answer).toContain('4/0');
    expect(answer.source).toBe('deterministic-grounded');
    reply('cricket', 'The speed was 173 km/h.');
    expect(
      (await answerCricketQuestion(match, [], 'What was the fastest bowling speed in km/h?')).supported,
    ).toBe(false);
  });
  it('keeps interactive calls working after commentary failures', async () => {
    for (let i = 0; i < 3; i++) {
      network.mockResolvedValueOnce(new Response(null, { status: 429 }));
      await callGroqChat({ model: 'fast', systemPrompt: 'ball', userPrompt: 'wide' });
    }
    reply('cricket', 'A no-ball is an illegal delivery.');
    expect((await answerCricketQuestion(match, [], 'What is a no-ball?')).source).toBe('groq-cricket');
  });
  it('handles Groq downtime without returning an unrelated live score', async () => {
    network.mockRejectedValue(new Error('offline'));
    expect((await answerCricketQuestion(match, [], 'What is a no-ball?')).source).toBe('unavailable');
    expect((await answerCricketQuestion(match, [], 'Kaun sa match chal raha hai?')).answer).toContain(
      'Titans vs Challengers',
    );
  });
  it('falls back automatically when a configured model returns 404 model_not_found', async () => {
    network.mockResolvedValueOnce(
      Response.json(
        { error: { code: 'model_not_found', message: 'deprecated model' } },
        { status: 404 },
      ),
    );
    reply('cricket', 'A yorker pitches right at the batter feet.');
    const result = await answerCricketQuestion(match, [], 'What is a yorker?');
    expect(result.source).toBe('groq-cricket');
    expect(network).toHaveBeenCalledTimes(2);
    expect(JSON.parse(network.mock.calls[1]![1].body).model).toBe('qwen/qwen3.8-27b');

    // Subsequent calls skip the dead model directly.
    reply('cricket', 'A bouncer is pitched short.');
    await answerCricketQuestion(match, [], 'What is a bouncer?');
    expect(network).toHaveBeenCalledTimes(3);
    expect(JSON.parse(network.mock.calls[2]![1].body).model).toBe('qwen/qwen3.8-27b');
  });
});
