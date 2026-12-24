import type { WSServerMessage } from '@krikbuzz/shared';
import { redisPub } from '../redis/client.js';

export const MATCH_CHANNEL_PREFIX = 'kb:match:';

export function matchChannel(matchId: string): string {
  return `${MATCH_CHANNEL_PREFIX}${matchId}`;
}

export async function publishMatchEvent(matchId: string, event: WSServerMessage): Promise<void> {
  await redisPub.publish(matchChannel(matchId), JSON.stringify(event));
}
