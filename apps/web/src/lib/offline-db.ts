import type { BallEvent, InningsSummaryRecord, MatchOverview, MatchScoreboard } from '@krikbuzz/shared';

const DB_NAME = 'krikbuzz-offline-db';
const DB_VERSION = 1;
const STORE_NAME = 'match_snapshots';

export interface OfflineMatchSnapshot {
  matchId: string;
  match: MatchOverview;
  scoreboard: MatchScoreboard;
  balls: BallEvent[];
  inningsSummaries: InningsSummaryRecord[];
  lastSeq: number;
  savedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'matchId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineSnapshot(snapshot: OfflineMatchSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB failures in private browsing or restricted contexts
  }
}

export async function loadOfflineSnapshot(matchId: string): Promise<OfflineMatchSnapshot | null> {
  try {
    const db = await openDb();
    const res = await new Promise<OfflineMatchSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(matchId);
      req.onsuccess = () => resolve((req.result as OfflineMatchSnapshot) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}
