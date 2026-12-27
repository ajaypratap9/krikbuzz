import type {
  BallEvent,
  BatterInningsStats,
  BowlerInningsStats,
  InningsScorecard,
  MatchOverview,
} from '@krikbuzz/shared';

export interface FactSheetInnings {
  inningsNumber: 1 | 2;
  battingTeam: string;
  battingShort: string;
  bowlingTeam: string;
  bowlingShort: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  extras: InningsScorecard['extras'];
  batters: BatterInningsStats[];
  bowlers: BowlerInningsStats[];
  fallOfWickets: InningsScorecard['fallOfWickets'];
  overSummaries: InningsScorecard['overSummaries'];
}

export interface MatchFactSheet {
  matchId: string;
  title: string;
  venue: string | null;
  status: string;
  cycle: number;
  lastSeq: number;
  maxOvers: number;
  currentInnings: 1 | 2;
  currentOver: number;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  resultText: string | null;
  innings: FactSheetInnings[];
  topScorer: {
    name: string;
    teamShort: string;
    inningsNumber: number;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    strikeRate: number;
    isOut: boolean;
  } | null;
  topBowler: {
    name: string;
    teamShort: string;
    inningsNumber: number;
    wickets: number;
    runs: number;
    overs: string;
    economy: number;
  } | null;
  totalFours: number;
  totalSixes: number;
  recentBalls: Array<{
    seq: number;
    over: number;
    ballInOver: number;
    innings: number;
    label: string;
    runs: number;
    batsmanName: string;
    bowlerName: string;
    isWicket: boolean;
    dismissalText: string | null;
  }>;
  allowedNumbers: Set<string>;
}

const UNSUPPORTED_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  {
    regex: /\b(ball\s*speed|bowling\s*speed|km\/h|kmph|mph|fastest\s*delivery|pace\s*in\s*km)\b/i,
    reason: 'ball speed / radar gun speed (km/h or mph) is not included in the stored delivery feed',
  },
  {
    regex: /\b(pitch\s*map|beehive|wagon\s*wheel|hawk[-\s]*eye|ball\s*tracking|spin\s*rpm|seam\s*angle|release\s*point)\b/i,
    reason: 'Hawk-Eye tracking coordinates, wagon wheel zones, and pitch maps are not recorded in the match feed',
  },
  {
    regex: /\b(weather|temperature|humidity|rain\s*chance|wind\s*speed|forecast|dew\s*factor)\b/i,
    reason: 'live weather, temperature, and humidity measurements are not recorded in this match feed',
  },
  {
    regex: /\b(who\s+will\s+win|predict\s+the\s+winner|guarantee|betting\s*odds|bookmaker|toss\s+winner|man\s+of\s+the\s+match|player\s+of\s+the\s+match\s+award)\b/i,
    reason: 'future match outcomes, betting odds, and post-match awards cannot be derived from stored ball events',
  },
  {
    regex: /\b(career\s*runs|career\s*average|ipl\s*salary|auction\s*price|age|height|birthplace|net\s*worth)\b/i,
    reason: 'biographical details and external career totals are outside this match\'s stored ball-by-ball dataset',
  },
];

export function detectUnsupportedQuestion(question: string): { unsupported: boolean; reason?: string } {
  for (const item of UNSUPPORTED_PATTERNS) {
    if (item.regex.test(question)) {
      return { unsupported: true, reason: item.reason };
    }
  }
  return { unsupported: false };
}

function addNumberVariants(set: Set<string>, num: number | string | null | undefined): void {
  if (num === null || num === undefined) return;
  const str = String(num).trim();
  if (!str) return;
  set.add(str);

  const parsed = Number(str);
  if (!Number.isNaN(parsed)) {
    set.add(String(parsed));
    if (Number.isInteger(parsed)) {
      set.add(`${parsed}.0`);
      set.add(`${parsed}.00`);
    } else {
      set.add(parsed.toFixed(1));
      set.add(parsed.toFixed(2));
      set.add(String(Number(parsed.toFixed(1))));
      set.add(String(Number(parsed.toFixed(2))));
    }
  }
}

export function buildMatchFactSheet(
  match: MatchOverview,
  recentBalls: BallEvent[],
): MatchFactSheet {
  const board = match.scoreboard;
  const allowedNumbers = new Set<string>(['0', '1', '2', '4', '6', '10']);
  addNumberVariants(allowedNumbers, match.maxOvers);
  addNumberVariants(allowedNumbers, match.cycle);
  addNumberVariants(allowedNumbers, match.lastSeq);
  addNumberVariants(allowedNumbers, board.currentInnings);
  addNumberVariants(allowedNumbers, board.currentOver);
  addNumberVariants(allowedNumbers, board.target);
  addNumberVariants(allowedNumbers, board.requiredRuns);
  addNumberVariants(allowedNumbers, board.ballsRemaining);
  addNumberVariants(allowedNumbers, board.requiredRunRate);
  addNumberVariants(allowedNumbers, board.winProbability.home);
  addNumberVariants(allowedNumbers, board.winProbability.away);

  let topScorer: MatchFactSheet['topScorer'] = null;
  let topBowler: MatchFactSheet['topBowler'] = null;
  let totalFours = 0;
  let totalSixes = 0;

  const innings: FactSheetInnings[] = board.innings.map((inn) => {
    addNumberVariants(allowedNumbers, inn.inningsNumber);
    addNumberVariants(allowedNumbers, inn.runs);
    addNumberVariants(allowedNumbers, inn.wickets);
    addNumberVariants(allowedNumbers, inn.legalBalls);
    addNumberVariants(allowedNumbers, inn.overs);
    addNumberVariants(allowedNumbers, inn.runRate);
    addNumberVariants(allowedNumbers, inn.extras.total);
    addNumberVariants(allowedNumbers, inn.extras.wides);
    addNumberVariants(allowedNumbers, inn.extras.noBalls);
    addNumberVariants(allowedNumbers, inn.extras.byes);
    addNumberVariants(allowedNumbers, inn.extras.legByes);

    for (const b of inn.batters) {
      addNumberVariants(allowedNumbers, b.runs);
      addNumberVariants(allowedNumbers, b.balls);
      addNumberVariants(allowedNumbers, b.fours);
      addNumberVariants(allowedNumbers, b.sixes);
      addNumberVariants(allowedNumbers, b.strikeRate);
      totalFours += b.fours;
      totalSixes += b.sixes;
      if (
        !topScorer ||
        b.runs > topScorer.runs ||
        (b.runs === topScorer.runs && b.balls < topScorer.balls)
      ) {
        topScorer = {
          name: b.name,
          teamShort: inn.battingTeam.shortName,
          inningsNumber: inn.inningsNumber,
          runs: b.runs,
          balls: b.balls,
          fours: b.fours,
          sixes: b.sixes,
          strikeRate: b.strikeRate,
          isOut: b.isOut,
        };
      }
    }

    for (const bw of inn.bowlers) {
      addNumberVariants(allowedNumbers, bw.runs);
      addNumberVariants(allowedNumbers, bw.wickets);
      addNumberVariants(allowedNumbers, bw.overs);
      addNumberVariants(allowedNumbers, bw.maidens);
      addNumberVariants(allowedNumbers, bw.economy);
      addNumberVariants(allowedNumbers, bw.wides);
      addNumberVariants(allowedNumbers, bw.noBalls);
      if (
        !topBowler ||
        bw.wickets > topBowler.wickets ||
        (bw.wickets === topBowler.wickets && bw.runs < topBowler.runs)
      ) {
        topBowler = {
          name: bw.name,
          teamShort: inn.bowlingTeam.shortName,
          inningsNumber: inn.inningsNumber,
          wickets: bw.wickets,
          runs: bw.runs,
          overs: bw.overs,
          economy: bw.economy,
        };
      }
    }

    for (const fow of inn.fallOfWickets) {
      addNumberVariants(allowedNumbers, fow.wicketNumber);
      addNumberVariants(allowedNumbers, fow.score);
      addNumberVariants(allowedNumbers, fow.overText);
    }

    for (const ov of inn.overSummaries) {
      addNumberVariants(allowedNumbers, ov.overNumber);
      addNumberVariants(allowedNumbers, ov.runs);
      addNumberVariants(allowedNumbers, ov.wickets);
    }

    return {
      inningsNumber: inn.inningsNumber,
      battingTeam: inn.battingTeam.name,
      battingShort: inn.battingTeam.shortName,
      bowlingTeam: inn.bowlingTeam.name,
      bowlingShort: inn.bowlingTeam.shortName,
      runs: inn.runs,
      wickets: inn.wickets,
      overs: inn.overs,
      runRate: inn.runRate,
      extras: inn.extras,
      batters: inn.batters,
      bowlers: inn.bowlers,
      fallOfWickets: inn.fallOfWickets,
      overSummaries: inn.overSummaries,
    };
  });

  addNumberVariants(allowedNumbers, totalFours);
  addNumberVariants(allowedNumbers, totalSixes);

  const mappedRecent = recentBalls.slice(-18).map((b) => {
    addNumberVariants(allowedNumbers, b.seq);
    addNumberVariants(allowedNumbers, b.over);
    addNumberVariants(allowedNumbers, b.ballInOver);
    addNumberVariants(allowedNumbers, b.runs);
    addNumberVariants(allowedNumbers, `${b.over - 1}.${b.ballInOver}`);
    return {
      seq: b.seq,
      over: b.over,
      ballInOver: b.ballInOver,
      innings: b.innings,
      label: b.label,
      runs: b.runs,
      batsmanName: b.batsmanName,
      bowlerName: b.bowlerName,
      isWicket: b.isWicket,
      dismissalText: b.dismissalText,
    };
  });

  return {
    matchId: match.id,
    title: match.title,
    venue: match.venue,
    status: board.status,
    cycle: match.cycle,
    lastSeq: match.lastSeq,
    maxOvers: match.maxOvers,
    currentInnings: board.currentInnings,
    currentOver: board.currentOver,
    target: board.target,
    requiredRuns: board.requiredRuns,
    ballsRemaining: board.ballsRemaining,
    requiredRunRate: board.requiredRunRate,
    resultText: board.resultText,
    innings,
    topScorer,
    topBowler,
    totalFours,
    totalSixes,
    recentBalls: mappedRecent,
    allowedNumbers,
  };
}

export function extractNumbersFromText(text: string): string[] {
  const matches = text.match(/\b\d+(?:\.\d+)?\b/g);
  return matches ? [...new Set(matches)] : [];
}

/**
 * Post-LLM Numeric Grounding Verifier:
 * Every number appearing in the LLM response MUST exist in `allowedNumbers`
 * derived directly from PostgreSQL match state.
 */
export function verifyGroundedNumbers(
  text: string,
  allowedNumbers: Set<string>,
): { valid: boolean; unverified: string[]; cited: string[] } {
  const cited = extractNumbersFromText(text);
  const unverified: string[] = [];

  for (const token of cited) {
    if (allowedNumbers.has(token)) continue;
    const asNum = Number(token);
    if (!Number.isNaN(asNum) && allowedNumbers.has(String(asNum))) continue;
    unverified.push(token);
  }

  return {
    valid: unverified.length === 0,
    unverified,
    cited,
  };
}

export function synthesizeDeterministicAnswer(
  question: string,
  sheet: MatchFactSheet,
): { answer: string; supported: boolean; citedNumbers: string[] } {
  const unsupported = detectUnsupportedQuestion(question);
  if (unsupported.unsupported) {
    return {
      answer: `I cannot answer that from the stored match feed because ${unsupported.reason}. Ask about live scores, batters, bowlers, overs, extras, or fall of wickets.`,
      supported: false,
      citedNumbers: [],
    };
  }

  const totalBallsBowled = sheet.innings.reduce(
    (sum, inn) => sum + inn.batters.reduce((bSum, b) => bSum + b.balls, 0),
    0,
  );
  if (sheet.lastSeq === 0 && totalBallsBowled === 0) {
    return {
      answer: `${sheet.title} is live at 0/0 after 0.0 overs — no balls have been bowled yet in this cycle.`,
      supported: true,
      citedNumbers: ['0'],
    };
  }

  const q = question.toLowerCase();

  // Top scorer / batting leader
  if (/\b(top\s*scorer?|highest\s*(?:runs?|scorer?)|most\s*runs|leading\s*run|best\s*bat)\b/.test(q)) {
    const ts = sheet.topScorer;
    if (!ts) {
      return { answer: 'No batter statistics are recorded yet.', supported: false, citedNumbers: [] };
    }
    const notOutMark = ts.isOut ? '' : '*';
    const ans = `Top scorer so far is ${ts.name} (${ts.teamShort}) with ${ts.runs}${notOutMark} runs off ${ts.balls} balls (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.strikeRate}).`;
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  // Top bowler / wickets
  if (/\b(top\s*bowler|most\s*wickets|leading\s*wicket|best\s*bowl|wicket\s*taker)\b/.test(q)) {
    const tb = sheet.topBowler;
    if (!tb) {
      return { answer: 'No bowling figures are recorded yet.', supported: false, citedNumbers: [] };
    }
    const ans = `Leading bowler is ${tb.name} (${tb.teamShort}) with ${tb.wickets}/${tb.runs} in ${tb.overs} overs (economy ${tb.economy}).`;
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  // Extras
  if (/\b(extras?|wides?|no[\s-]*balls?|byes?|leg[\s-]*byes?)\b/.test(q)) {
    const parts = sheet.innings.map(
      (i) =>
        `Innings ${i.inningsNumber} (${i.battingShort}): ${i.extras.total} extras (WD ${i.extras.wides}, NB ${i.extras.noBalls}, B ${i.extras.byes}, LB ${i.extras.legByes})`,
    );
    const ans = parts.join('; ') + '.';
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  // Boundaries
  if (/\b(six|sixes|fours?|boundar(?:y|ies))\b/.test(q)) {
    const ans = `Across the match so far there have been ${sheet.totalFours} fours and ${sheet.totalSixes} sixes.`;
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  // Specific player lookup
  const allBatters = sheet.innings.flatMap((i) => i.batters.map((b) => ({ ...b, inn: i.inningsNumber })));
  const matchedBatter = allBatters.find((b) => {
    const last = b.name.split(' ').pop()?.toLowerCase() ?? '';
    return q.includes(b.name.toLowerCase()) || (last.length >= 4 && q.includes(last));
  });
  if (matchedBatter) {
    const statusText = matchedBatter.isOut ? (matchedBatter.dismissalText ?? 'out') : 'not out';
    const ans = `${matchedBatter.name} (Innings ${matchedBatter.inn}) has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours}x4, ${matchedBatter.sixes}x6, SR ${matchedBatter.strikeRate}, ${statusText}).`;
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  const allBowlers = sheet.innings.flatMap((i) => i.bowlers.map((bw) => ({ ...bw, inn: i.inningsNumber })));
  const matchedBowler = allBowlers.find((bw) => {
    const last = bw.name.split(' ').pop()?.toLowerCase() ?? '';
    return q.includes(bw.name.toLowerCase()) || (last.length >= 4 && q.includes(last));
  });
  if (matchedBowler) {
    const ans = `${matchedBowler.name} (Innings ${matchedBowler.inn}) has figures of ${matchedBowler.wickets}/${matchedBowler.runs} in ${matchedBowler.overs} overs (economy ${matchedBowler.economy}).`;
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  // Specific over lookup (e.g. "how many runs in over 2")
  const overMatch = q.match(/\bover\s*(\d{1,2})\b/);
  if (overMatch) {
    const reqOver = Number(overMatch[1]);
    const matchingOvers = sheet.innings.flatMap((i) =>
      i.overSummaries
        .filter((o) => o.overNumber === reqOver)
        .map((o) => `Innings ${i.inningsNumber} Over ${o.overNumber} (${o.bowlerName}): ${o.runs} runs, ${o.wickets} wkt (${o.balls.join(', ')})`),
    );
    if (matchingOvers.length > 0) {
      const ans = matchingOvers.join('; ') + '.';
      return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
    }
    return {
      answer: `Over ${reqOver} has not completed yet in the current match cycle.`,
      supported: true,
      citedNumbers: [String(reqOver)],
    };
  }

  // Current batters at the crease / on strike
  if (/\b(on\s*strike|batting\s*now|at\s*the\s*crease|current\s*bat)\b/.test(q)) {
    const activeInn = sheet.innings[sheet.currentInnings - 1];
    const notOutBatters = activeInn?.batters.filter((b) => !b.isOut) ?? [];
    if (notOutBatters.length > 0) {
      const line = notOutBatters
        .slice(-2)
        .map((b) => `${b.name} ${b.runs}* (${b.balls})`)
        .join(' and ');
      const ans = `Currently batting for ${activeInn!.battingShort}: ${line}.`;
      return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
    }
  }

  // Fall of wickets
  if (/\b(wickets?|fow|dismiss(?:ed|als?)?|out)\b/.test(q)) {
    const fows = sheet.innings.flatMap((i) =>
      i.fallOfWickets.map((f) => `${f.batterName} (${f.dismissalText}) at ${f.score}/${f.wicketNumber} (${f.overText} ov)`),
    );
    if (fows.length === 0) {
      return { answer: 'No wickets have fallen yet in this match cycle.', supported: true, citedNumbers: [] };
    }
    const ans = `Fall of wickets: ${fows.slice(-4).join('; ')}.`;
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  // Last ball / recent balls
  if (/\b(last\s*ball|recent|previous\s*ball)\b/.test(q) && sheet.recentBalls.length > 0) {
    const last = sheet.recentBalls[sheet.recentBalls.length - 1]!;
    const ans = `Last delivery (Seq #${last.seq}, Over ${last.over - 1}.${last.ballInOver}): ${last.bowlerName} to ${last.batsmanName}, outcome ${last.label} (${last.runs} run${last.runs === 1 ? '' : 's'}).`;
    return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
  }

  // Default match score/equation summary (when question is about score/run rate/target/match)
  const active = sheet.innings[sheet.currentInnings - 1];
  if (!active) {
    return { answer: 'Match data is initializing.', supported: false, citedNumbers: [] };
  }

  let ans = `${sheet.title}: ${active.battingShort} are ${active.runs}/${active.wickets} in ${active.overs} overs (CRR ${active.runRate}).`;
  if (sheet.target !== null && sheet.status !== 'completed') {
    ans += ` Target is ${sheet.target}; ${sheet.requiredRuns} runs needed off ${sheet.ballsRemaining} balls (RRR ${sheet.requiredRunRate}).`;
  }
  if (sheet.resultText) {
    ans += ` Result: ${sheet.resultText}.`;
  }
  if (sheet.topScorer) {
    ans += ` Top scorer: ${sheet.topScorer.name} with ${sheet.topScorer.runs} (${sheet.topScorer.balls}).`;
  }

  return { answer: ans, supported: true, citedNumbers: extractNumbersFromText(ans) };
}
