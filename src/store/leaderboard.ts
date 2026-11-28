import { read, updateRecord } from '@data/db';
import { LeaderboardSchema, type Leaderboard } from '@data/schemas';
import { normalizeName, qualifies as qualifiesPure, insertEntry } from './leaderboardMath';

const cache = new Map<string, Leaderboard>();
const defaults = (): Leaderboard => LeaderboardSchema.parse({});

export async function loadLeaderboard(gameId: string): Promise<Leaderboard> {
  if (cache.has(gameId)) return cache.get(gameId) as Leaderboard;
  const lb = await read('leaderboard', gameId, LeaderboardSchema, defaults());
  if (!cache.has(gameId)) cache.set(gameId, lb);
  return cache.get(gameId)!;
}

export function getEntries(gameId: string): Leaderboard['entries'] {
  return cache.get(gameId)?.entries ?? [];
}

/** Would this score make the local top 10? */
export function qualifies(gameId: string, score: number): boolean {
  return qualifiesPure(getEntries(gameId), score);
}

export async function addEntry(gameId: string, name: string, score: number): Promise<number> {
  let rank = 0;
  const entry = { name: normalizeName(name), score, at: Date.now() };
  const next = await updateRecord(
    'leaderboard',
    gameId,
    LeaderboardSchema,
    defaults(),
    (current) => {
      const result = insertEntry(current.entries, entry);
      rank = result.rank;
      return { entries: result.entries };
    },
  );
  cache.set(gameId, next);
  return rank;
}
