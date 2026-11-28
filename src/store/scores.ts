import { read, readMany, reportSaveError, updateRecord, updateRunRecords } from '@data/db';
import { GameScoresSchema, type GameScores } from '@data/schemas';
import { profile, type RunReward } from './profile';
import type { Profile } from '@data/schemas';

const cache = new Map<string, GameScores>();
const defaults = (): GameScores => GameScoresSchema.parse({});

export async function loadScores(gameId: string): Promise<GameScores> {
  if (cache.has(gameId)) return cache.get(gameId) as GameScores;
  const s = await read('scores', gameId, GameScoresSchema, defaults());
  if (!cache.has(gameId)) cache.set(gameId, s);
  return cache.get(gameId)!;
}

export function getBest(gameId: string): number {
  return cache.get(gameId)?.best ?? 0;
}

export function getLastPlayed(gameId: string): number {
  return cache.get(gameId)?.lastPlayed ?? 0;
}

/** Best value for a game-specific custom stat (e.g. 'level', 'length'), if recorded. */
export function getCustomBest(gameId: string, key: string): number {
  return cache.get(gameId)?.custom?.[key] ?? 0;
}

/**
 * Clear the "recently played" markers (lastPlayed) for all games without touching best
 * scores or history — drives the home "clear" action.
 */
export function clearAllLastPlayed(): void {
  for (const [id, s] of cache) {
    if (s.lastPlayed > 0) {
      const next: GameScores = { ...s, lastPlayed: 0 };
      cache.set(id, next);
      void updateRecord('scores', id, GameScoresSchema, defaults(), (current) => ({
        ...current,
        lastPlayed: current.lastPlayed > s.lastPlayed ? current.lastPlayed : 0,
      }))
        .then((saved) => cache.set(id, saved))
        .catch(reportSaveError);
    }
  }
}

/**
 * Record a finished run. Returns the previous best and rewards from the same transaction.
 * Live in-game score is NOT persisted — only the final result, per docs/07.
 */
export async function submitScore(
  gameId: string,
  score: number,
  custom: Record<string, number>,
  reward: (p: Profile, previousBest: number) => RunReward,
): Promise<{ prevBest: number; reward: RunReward }> {
  const at = Date.now();
  const saved = await updateRunRecords('scores', gameId, GameScoresSchema, (current, p) => ({
    record: {
      best: Math.max(current.best, score),
      lastPlayed: Math.max(current.lastPlayed, at),
      history: [...current.history, { score, at }].slice(-50),
      custom: mergeCustom(current.custom, custom),
    },
    result: { prevBest: current.best, reward: reward(p, current.best) },
  }));
  cache.set(gameId, saved.record);
  profile.set(saved.profile);
  return saved.result;
}

function mergeCustom(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!a && !b) return undefined;
  const out: Record<string, number> = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) out[k] = Math.max(out[k] ?? 0, v);
  return out;
}

/** Preload high scores for a list of games (home tiles). */
export async function preloadScores(ids: string[]): Promise<void> {
  const missing = ids.filter((id) => !cache.has(id));
  if (!missing.length) return;
  const scores = await readMany('scores', missing, GameScoresSchema, defaults());
  missing.forEach((id, index) => {
    if (!cache.has(id)) cache.set(id, scores[index]!);
  });
}
