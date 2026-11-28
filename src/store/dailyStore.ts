import { signal } from './store';
import { read, updateRunRecords } from '@data/db';
import { DailySchema, type Daily, type Profile } from '@data/schemas';
import { profile, type RunReward } from './profile';
import { todayKey } from '@app/daily';
import { dayDiff, displayStreak } from './streakMath';

const defaults = (): Daily => DailySchema.parse({});
export const daily = signal<Daily>(defaults());

export async function loadDaily(): Promise<void> {
  daily.set(await read('daily', '_', DailySchema, defaults()));
}

export const playedToday = (): boolean => {
  const date = todayKey();
  return daily().lastPlayedDate === date || Boolean(daily().results[date]);
};
export const currentStreak = (): number => {
  const d = daily();
  return displayStreak(d.lastPlayedDate, d.streak, todayKey());
};

export interface DailyDay {
  key: string; // YYYY-MM-DD
  weekday: number; // 0=Sun
  played: boolean;
}

/** The last 7 calendar days (oldest → today) with whether the daily was completed. */
export function last7Days(): DailyDay[] {
  const results = daily().results;
  const out: DailyDay[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const key = todayKey(d);
    out.push({ key, weekday: d.getDay(), played: Boolean(results[key]) });
  }
  return out;
}

export function applyDailyResult(
  current: Daily,
  date: string,
  result: Daily['results'][string],
): Daily {
  const previous = current.results[date];
  if (previous && previous.score >= result.score) return current;
  const results = { ...current.results, [date]: result };
  const dates = new Set(Object.keys(results));
  if (current.lastPlayedDate) dates.add(current.lastPlayedDate);
  let lastPlayedDate = '';
  let streak = 0;
  let bestStreak = current.bestStreak;
  for (const key of [...dates].sort()) {
    streak = dayDiff(lastPlayedDate, key) === 1 ? streak + 1 : 1;
    if (key === current.lastPlayedDate) streak = Math.max(streak, current.streak);
    bestStreak = Math.max(bestStreak, streak);
    lastPlayedDate = key;
  }
  return { lastPlayedDate, streak, bestStreak, results };
}

export async function recordDailyResult(
  date: string,
  result: Daily['results'][string],
  reward: (p: Profile, previousBest: number, first: boolean) => RunReward,
): Promise<{ prevBest: number; streak: number; reward: RunReward }> {
  const saved = await updateRunRecords('daily', '_', DailySchema, (current, p) => {
    const first = !current.results[date] && current.lastPlayedDate !== date;
    const prevBest = current.results[date]?.score ?? 0;
    return {
      record: applyDailyResult(current, date, result),
      result: { prevBest, reward: reward(p, prevBest, first) },
    };
  });
  daily.set(saved.record);
  profile.set(saved.profile);
  return { ...saved.result, streak: currentStreak() };
}
