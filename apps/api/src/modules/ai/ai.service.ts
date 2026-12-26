import { createHash } from 'node:crypto';
import type { BallEvent, InningsSummaryRecord } from '@krikbuzz/shared';
import { and, eq } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { balls, inningsSummaries } from '../../db/schema.js';
import { publishMatchEvent } from '../../realtime/events.js';
import { redis } from '../../redis/client.js';
import { pushBallToReplayCache } from '../../redis/replay-cache.js';
import { getBallsSince, getMatchDetail } from '../matches/matches.service.js';
import { sendWicketPushNotifications } from '../push/push.service.js';
import {
  buildMatchFactSheet,
  detectUnsupportedQuestion,
  extractNumbersFromText,
  synthesizeDeterministicAnswer,
  verifyGroundedNumbers,
} from './fact-sheet.js';
import { callGroqChat } from './groq-client.js';

const MAX_INFLIGHT_COMMENTARY = 4;
let inflightCommentary = 0;

export function buildDeterministicBallCommentary(ball: BallEvent): string {
  const overLabel = `${ball.over - 1}.${ball.ballInOver}`;
  const freeHitTag = ball.isFreeHit ? ' (Free Hit)' : '';

  if (ball.isWicket) {
    return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: OUT! ${ball.dismissedBatterName ?? ball.batsmanName} (${ball.dismissalText ?? 'out'}) — massive breakthrough!`;
  }
  if (ball.extraType === 'WD') {
    return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: Wide signaled (${ball.extraRuns} extra run${ball.extraRuns > 1 ? 's' : ''})${freeHitTag}.`;
  }
  if (ball.extraType === 'NB') {
    const batNote = ball.runsOffBat > 0 ? ` and ${ball.runsOffBat} off the bat` : '';
    return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: No-Ball${batNote}! Free Hit coming up next.`;
  }
  if (ball.extraType === 'LB' || ball.extraType === 'B') {
    const kind = ball.extraType === 'LB' ? 'leg-byes' : 'byes';
    return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: ${ball.extraRuns} ${kind} sneaked through${freeHitTag}.`;
  }
  if (ball.runsOffBat === 6) {
    return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: MAXIMUM SIX! Clean strike launched into the stands${freeHitTag}.`;
  }
  if (ball.runsOffBat === 4) {
    return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: FOUR! Crisp boundary timing races to the fence${freeHitTag}.`;
  }
  if (ball.runsOffBat === 0) {
    return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: Dot ball, tight line keeps the batter quiet${freeHitTag}.`;
  }
  return `${overLabel} ${ball.bowlerName} to ${ball.batsmanName}: ${ball.runsOffBat} run${ball.runsOffBat > 1 ? 's' : ''}, tidy rotation of strike${freeHitTag}.`;
}

export async function generateBallCommentary(ball: BallEvent): Promise<string> {
  const fallback = buildDeterministicBallCommentary(ball);
  if (inflightCommentary >= MAX_INFLIGHT_COMMENTARY) {
    return fallback;
  }

  inflightCommentary += 1;
  try {
    const ballFact = {
      overBall: `${ball.over - 1}.${ball.ballInOver}`,
      innings: ball.innings,
      bowler: ball.bowlerName,
      batter: ball.batsmanName,
      runsOffBat: ball.runsOffBat,
      extraType: ball.extraType,
      extraRuns: ball.extraRuns,
      totalRuns: ball.runs,
      isWicket: ball.isWicket,
      dismissalText: ball.dismissalText,
      isFreeHit: ball.isFreeHit,
    };

    const llmLine = await callGroqChat({
      model: env.GROQ_MODEL_FAST,
      temperature: 0.35,
      maxTokens: 70,
      timeoutMs: 1600,
      systemPrompt:
        'You are a crisp TV cricket commentator. Write EXACTLY ONE lively commentary sentence (max 22 words) describing ONLY the provided delivery JSON. Never invent bowler speed, shot zone unless obvious, career stats, or any numbers not in the JSON.',
      userPrompt: JSON.stringify(ballFact),
    });

    if (!llmLine) return fallback;
    const singleLine = llmLine.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
    if (singleLine.length < 10 || singleLine.length > 200) {
      return fallback;
    }

    // Verify commentary doesn't invent unrelated numbers beyond the delivery's own values
    const allowed = new Set<string>([
      '0',
      '1',
      '2',
      '4',
      '6',
      String(ball.over),
      String(ball.over - 1),
      String(ball.ballInOver),
      `${ball.over - 1}.${ball.ballInOver}`,
      String(ball.runs),
      String(ball.runsOffBat),
      String(ball.extraRuns),
    ]);
    const check = verifyGroundedNumbers(singleLine, allowed);
    return check.valid ? singleLine : fallback;
  } finally {
    inflightCommentary = Math.max(0, inflightCommentary - 1);
  }
}

export async function processBallCommittedSideEffects(ball: BallEvent): Promise<void> {
  // 1. Trigger Web Push on wicket without waiting for LLM
  if (ball.isWicket) {
    void sendWicketPushNotifications(ball).catch(() => undefined);
  }

  // 2. Generate 1-line commentary asynchronously and broadcast delta
  const commentary = await generateBallCommentary(ball);
  await db
    .update(balls)
    .set({ commentary })
    .where(and(eq(balls.matchId, ball.matchId), eq(balls.seq, ball.seq)))
    .catch(() => undefined);

  const enrichedBall: BallEvent = { ...ball, commentary };
  await pushBallToReplayCache(ball.matchId, enrichedBall).catch(() => undefined);

  await publishMatchEvent(ball.matchId, {
    type: 'commentary',
    seq: ball.seq,
    matchId: ball.matchId,
    commentary,
  }).catch(() => undefined);
}

export interface AskMatchResult {
  answer: string;
  grounded: boolean;
  supported: boolean;
  source: 'groq-verified' | 'deterministic-grounded' | 'guardrail-refusal' | 'redis-cache';
  verifiedNumbers: string[];
}

export async function askTheMatch(matchId: string, question: string): Promise<AskMatchResult> {
  const detail = await getMatchDetail(matchId);
  const normQ = question.trim().toLowerCase().replace(/\s+/g, ' ');
  const qHash = createHash('sha1').update(normQ).digest('hex').slice(0, 16);
  const cacheKey = `kb:ask:${matchId}:${detail.match.cycle}:${detail.match.lastSeq}:${qHash}`;

  try {
    const cached = await redis.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as AskMatchResult;
      return { ...parsed, source: 'redis-cache' };
    }
  } catch {
    // Proceed cleanly on Redis cache miss
  }

  // Immediate check for explicit out-of-scope metrics (speed, weather, Hawk-Eye, external career, predictions)
  const unsupported = detectUnsupportedQuestion(question);
  if (unsupported.unsupported) {
    const refusal: AskMatchResult = {
      answer: `I cannot answer that from the stored match data because ${unsupported.reason}.`,
      grounded: true,
      supported: false,
      source: 'guardrail-refusal',
      verifiedNumbers: [],
    };
    await redis.set(cacheKey, JSON.stringify(refusal), 'EX', 300).catch(() => undefined);
    return refusal;
  }

  const recentBalls = await getBallsSince(matchId, Math.max(0, detail.match.lastSeq - 30));
  const sheet = buildMatchFactSheet(detail.match, recentBalls);

  // Strip allowedNumbers Set before sending JSON to LLM
  const { allowedNumbers: _ignore, ...serializableFactSheet } = sheet;

  const llmRaw = await callGroqChat({
    model: env.GROQ_MODEL_SMART,
    temperature: 0,
    maxTokens: 240,
    timeoutMs: 3500,
    jsonMode: true,
    systemPrompt:
      'You are Krikbuzz AI Match Analyst. Answer the fan question using ONLY the provided MatchFactSheet JSON. ' +
      'Respond strictly in JSON: {"answer": string, "supported": boolean, "citedNumbers": string[]}. ' +
      'RULES: (1) NEVER invent, extrapolate, or guess any statistic, speed, venue weather, career record, or future winner. ' +
      '(2) If the FactSheet lacks the requested info, set "supported": false and explain concisely what is unavailable. ' +
      '(3) Keep "answer" concise (1-3 sentences) and cite exact figures from the JSON.',
    userPrompt: `Question: ${question}\n\nMatchFactSheet:\n${JSON.stringify(serializableFactSheet)}`,
  });

  if (llmRaw) {
    try {
      const parsed = JSON.parse(llmRaw) as {
        answer?: string;
        supported?: boolean;
        citedNumbers?: unknown;
      };
      const answerText = typeof parsed.answer === 'string' ? parsed.answer.trim() : '';
      if (answerText) {
        const check = verifyGroundedNumbers(answerText, sheet.allowedNumbers);
        if (check.valid) {
          const result: AskMatchResult = {
            answer: answerText,
            grounded: true,
            supported: parsed.supported !== false,
            source: parsed.supported === false ? 'guardrail-refusal' : 'groq-verified',
            verifiedNumbers: check.cited,
          };
          await redis.set(cacheKey, JSON.stringify(result), 'EX', 300).catch(() => undefined);
          return result;
        }
      }
    } catch {
      // Fall through to deterministic grounded synthesizer
    }
  }

  const det = synthesizeDeterministicAnswer(question, sheet);
  const fallbackResult: AskMatchResult = {
    answer: det.answer,
    grounded: true,
    supported: det.supported,
    source: det.supported ? 'deterministic-grounded' : 'guardrail-refusal',
    verifiedNumbers: det.citedNumbers,
  };
  await redis.set(cacheKey, JSON.stringify(fallbackResult), 'EX', 300).catch(() => undefined);
  return fallbackResult;
}

export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  inningsNumber: 1 | 2,
): Promise<InningsSummaryRecord | null> {
  try {
    const [existing] = await db
      .select()
      .from(inningsSummaries)
      .where(
        and(
          eq(inningsSummaries.matchId, matchId),
          eq(inningsSummaries.cycle, cycle),
          eq(inningsSummaries.innings, inningsNumber),
        ),
      )
      .limit(1);

    if (existing) {
      return {
        matchId: existing.matchId,
        cycle: existing.cycle,
        innings: existing.innings as 1 | 2,
        summary: existing.summary,
        highlights: existing.highlightsJson,
        createdAt: existing.createdAt.toISOString(),
      };
    }

    const detail = await getMatchDetail(matchId);
    const inn = detail.scoreboard.innings.find((i) => i.inningsNumber === inningsNumber);
    if (!inn) return null;

    const recentBalls = await getBallsSince(matchId, Math.max(0, detail.match.lastSeq - 120));
    const sheet = buildMatchFactSheet(detail.match, recentBalls);

    const topBat = [...inn.batters].sort((a, b) => b.runs - a.runs)[0];
    const topBowl = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    const bestOver = [...inn.overSummaries].sort((a, b) => b.runs - a.runs)[0];

    const fallbackSummary = `${inn.battingTeam.name} posted ${inn.runs}/${inn.wickets} in ${inn.overs} overs at a run rate of ${inn.runRate}.`;
    const fallbackHighlights = [
      topBat
        ? `${topBat.name} led the batting with ${topBat.runs} off ${topBat.balls} balls (${topBat.fours}x4, ${topBat.sixes}x6).`
        : `${inn.battingTeam.shortName} scored ${inn.runs} total runs across ${inn.overs} overs.`,
      topBowl
        ? `${topBowl.name} returned ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs (ECON ${topBowl.economy}).`
        : `${inn.bowlingTeam.shortName} claimed ${inn.wickets} wickets.`,
      bestOver
        ? `Biggest over: Over ${bestOver.overNumber} yielded ${bestOver.runs} runs.`
        : `Extras conceded: ${inn.extras.total} (WD ${inn.extras.wides}, NB ${inn.extras.noBalls}).`,
    ];

    let summary = fallbackSummary;
    let highlights = fallbackHighlights;

    const llmRaw = await callGroqChat({
      model: env.GROQ_MODEL_SMART,
      temperature: 0.25,
      maxTokens: 260,
      timeoutMs: 3500,
      jsonMode: true,
      systemPrompt:
        'Summarize a completed cricket innings using ONLY the provided JSON. Respond strictly as JSON {"summary": string, "highlights": [string, string, string]} with EXACTLY 3 concise highlights. Never invent any numbers.',
      userPrompt: JSON.stringify({
        inningsNumber,
        battingTeam: inn.battingTeam.name,
        bowlingTeam: inn.bowlingTeam.name,
        runs: inn.runs,
        wickets: inn.wickets,
        overs: inn.overs,
        runRate: inn.runRate,
        extras: inn.extras,
        batters: inn.batters,
        bowlers: inn.bowlers,
        overSummaries: inn.overSummaries,
      }),
    });

    if (llmRaw) {
      try {
        const parsed = JSON.parse(llmRaw) as { summary?: string; highlights?: unknown };
        if (
          typeof parsed.summary === 'string' &&
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3 &&
          parsed.highlights.every((h) => typeof h === 'string' && h.trim().length > 5)
        ) {
          const combinedText = `${parsed.summary} ${parsed.highlights.join(' ')}`;
          const verified = verifyGroundedNumbers(combinedText, sheet.allowedNumbers);
          if (verified.valid) {
            summary = parsed.summary.trim();
            highlights = parsed.highlights.map((h) => String(h).trim());
          }
        }
      } catch {
        // Keep deterministic fallback
      }
    }

    const [inserted] = await db
      .insert(inningsSummaries)
      .values({
        matchId,
        cycle,
        innings: inningsNumber,
        summary,
        highlightsJson: highlights,
      })
      .onConflictDoNothing()
      .returning();

    const record: InningsSummaryRecord = {
      matchId,
      cycle,
      innings: inningsNumber,
      summary: inserted?.summary ?? summary,
      highlights: inserted?.highlightsJson ?? highlights,
      createdAt: (inserted?.createdAt ?? new Date()).toISOString(),
    };

    await publishMatchEvent(matchId, {
      type: 'innings_summary',
      matchId,
      innings: inningsNumber,
      summary: record.summary,
      highlights: record.highlights,
    }).catch(() => undefined);

    return record;
  } catch {
    return null;
  }
}

export function extractCitedNumbers(text: string): string[] {
  return extractNumbersFromText(text);
}
