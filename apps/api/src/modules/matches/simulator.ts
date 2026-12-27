import type { DeliveryInput, MatchScoreboard, WicketType } from '@krikbuzz/shared';
import { env } from '../../config/env.js';
import { redis } from '../../redis/client.js';
import { acquireOrRenewLeaderLock, releaseLeaderLock } from '../../redis/leader-lock.js';
import { commitBall, ensureDemoMatchExists, getMatchDetail, resetMatchCycle } from './matches.service.js';

const SIM_INTERVAL_MS = 2500;
const LEADER_LOCK_KEY = 'kb:sim:leader:demo';

function pausedKey(matchId: string): string {
  return `kb:sim:paused:${matchId}`;
}

function pickWeighted<T>(items: Array<{ value: T; weight: number }>): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return items[items.length - 1]!.value;
}

export function generateRealisticDelivery(board: MatchScoreboard): DeliveryInput {
  const activeInn = board.innings[board.currentInnings - 1];
  const oversDone = activeInn ? Math.floor(activeInn.legalBalls / 6) : 0;
  const isPowerplay = oversDone < 6;
  const isDeath = oversDone >= Math.max(15, board.maxOvers - 5);
  const chasingUrgently =
    board.currentInnings === 2 && (board.requiredRunRate ?? 0) > 10.2;

  const outcome = pickWeighted<string>([
    { value: '0', weight: isDeath ? 20 : 30 },
    { value: '1', weight: 32 },
    { value: '2', weight: 10 },
    { value: '3', weight: 2 },
    { value: '4', weight: isPowerplay || isDeath || chasingUrgently ? 14 : 10 },
    { value: '6', weight: isDeath || chasingUrgently ? 11 : 6 },
    { value: 'WD', weight: 4 },
    { value: 'NB', weight: 1.5 },
    { value: 'LB', weight: 2 },
    { value: 'B', weight: 1 },
    { value: 'W', weight: isDeath ? 6.5 : 4.5 },
  ]);

  switch (outcome) {
    case '0':
    case '1':
    case '2':
    case '3':
    case '4':
    case '6':
      return { runsOffBat: Number(outcome), extraType: null };
    case 'WD':
      return { extraType: 'WD', extraRuns: Math.random() < 0.12 ? 2 : 1 };
    case 'NB':
      return {
        extraType: 'NB',
        extraRuns: 1,
        runsOffBat: pickWeighted([
          { value: 0, weight: 35 },
          { value: 1, weight: 30 },
          { value: 4, weight: 25 },
          { value: 6, weight: 10 },
        ]),
      };
    case 'LB':
      return { extraType: 'LB', extraRuns: Math.random() < 0.25 ? 2 : 1 };
    case 'B':
      return { extraType: 'B', extraRuns: 1 };
    case 'W': {
      const wicketType = pickWeighted<WicketType>([
        { value: 'caught', weight: 55 },
        { value: 'bowled', weight: 20 },
        { value: 'lbw', weight: 12 },
        { value: 'run_out', weight: 8 },
        { value: 'stumped', weight: 5 },
      ]);
      return {
        runsOffBat: wicketType === 'run_out' && Math.random() < 0.35 ? 1 : 0,
        isWicket: true,
        wicketType,
        dismissedRole: wicketType === 'run_out' && Math.random() < 0.4 ? 'nonStriker' : 'striker',
      };
    }
    default:
      return { runsOffBat: 1 };
  }
}

export async function setSimulatorPaused(matchId: string, paused: boolean): Promise<void> {
  if (paused) {
    await redis.set(pausedKey(matchId), '1', 'EX', 86400);
  } else {
    await redis.del(pausedKey(matchId));
  }
}

export async function isSimulatorPaused(matchId: string): Promise<boolean> {
  const val = await redis.get(pausedKey(matchId)).catch(() => null);
  return val === '1';
}

export class DemoSimulatorLoop {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private ticksInCurrentPauseState = 0;

  async start(): Promise<void> {
    await ensureDemoMatchExists();
    this.running = true;

    const tick = async () => {
      if (!this.running) return;
      try {
        const isLeader = await acquireOrRenewLeaderLock(LEADER_LOCK_KEY, env.INSTANCE_ID, 6000);
        if (!isLeader) return;
        if (await isSimulatorPaused('demo')) return;

        const { scoreboard } = await getMatchDetail('demo');

        if (scoreboard.status === 'innings_break') {
          this.ticksInCurrentPauseState += 1;
          if (this.ticksInCurrentPauseState < 2) {
            return; // ~5s innings break before 2nd innings begins
          }
          this.ticksInCurrentPauseState = 0;
        } else if (scoreboard.status === 'completed') {
          this.ticksInCurrentPauseState += 1;
          if (this.ticksInCurrentPauseState < 5) {
            return; // ~12.5s final scorecard showcase before looping forever
          }
          this.ticksInCurrentPauseState = 0;
          await resetMatchCycle('demo');
          return;
        } else {
          this.ticksInCurrentPauseState = 0;
        }

        const delivery = generateRealisticDelivery(scoreboard);
        await commitBall('demo', delivery, { autoResetOnCompleted: true });
      } catch (err) {
        if (env.NODE_ENV !== 'test') {
          console.error('[simulator] tick error:', err instanceof Error ? err.message : err);
        }
      }
    };

    // Emit an immediate kick-off ball if demo has zero balls yet so first visitors never see 0/0
    setTimeout(async () => {
      if (!this.running) return;
      try {
        const detail = await getMatchDetail('demo');
        if (detail.match.lastSeq === 0) {
          await tick();
        }
      } catch {
        // Regular interval will pick up cleanly
      }
    }, 650).unref();

    this.timer = setInterval(() => void tick(), SIM_INTERVAL_MS);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await releaseLeaderLock(LEADER_LOCK_KEY, env.INSTANCE_ID).catch(() => undefined);
  }
}
