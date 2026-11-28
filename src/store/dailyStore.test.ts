import { describe, it, expect, beforeEach } from 'vitest';
import { applyDailyResult, daily, last7Days, playedToday } from './dailyStore';
import { todayKey } from '@app/daily';

const today = todayKey();

beforeEach(() => {
  daily.set({
    lastPlayedDate: today,
    streak: 1,
    bestStreak: 1,
    results: { [today]: { gameId: 'snake', score: 100, modifier: 'classic' } },
  });
});

describe('last7Days', () => {
  it('returns 7 days ending today, in ascending date order', () => {
    const days = last7Days();
    expect(days.length).toBe(7);
    expect(days[6]!.key).toBe(today);
    for (let i = 1; i < 7; i++) {
      expect(days[i]!.key > days[i - 1]!.key).toBe(true);
    }
  });

  it('marks a day played only when a result exists', () => {
    const days = last7Days();
    expect(days[6]!.played).toBe(true); // today has a result
    expect(days[0]!.played).toBe(false); // six days ago has none
  });

  it('uses the real weekday for the final day', () => {
    const days = last7Days();
    expect(days[6]!.weekday).toBe(new Date().getDay());
  });
});

describe('playedToday', () => {
  it('is true when the last played date is today', () => {
    expect(playedToday()).toBe(true);
  });

  it('is false after a gap', () => {
    daily.set({ lastPlayedDate: '2000-01-01', streak: 0, bestStreak: 0, results: {} });
    expect(playedToday()).toBe(false);
  });
});

describe('applyDailyResult', () => {
  const result = { gameId: 'snake', score: 100, modifier: 'classic' };

  it('keeps the highest result of the day and counts the day once', () => {
    const first = applyDailyResult(daily(), today, { ...result, score: 200 });
    expect(applyDailyResult(first, today, result)).toEqual(first);
    expect(first.results[today]?.score).toBe(200);
    expect(first.streak).toBe(1);
  });

  it('records a previous day without overwriting the newest day', () => {
    const next = applyDailyResult(
      { lastPlayedDate: '2026-11-27', streak: 1, bestStreak: 1, results: { '2026-11-27': result } },
      '2026-11-26',
      result,
    );
    expect(next.lastPlayedDate).toBe('2026-11-27');
    expect(next.streak).toBe(2);
    expect(next.bestStreak).toBe(2);
  });
});
