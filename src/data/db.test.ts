import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportAll, importAll, resetProgress } from './db';
import { applyRunReward } from '@store/profile';
import { recordDailyResult } from '@store/dailyStore';
import { submitScore } from '@store/scores';

beforeEach(async () => {
  await resetProgress();
  await importAll({ 'rp:settings:_': { locale: 'de', skin: 'console' } });
});

describe('backups and progress', () => {
  it('reads old backups and preserves settings during reset', async () => {
    const data = {
      'rp:profile:_': { xp: 31 },
      'rp:scores:snake': { best: 444 },
      'another-app': { name: 'other' },
    };
    expect(await importAll(data)).toBe(2);
    const backup = await exportAll();
    expect(backup['rp:scores:snake']).toMatchObject({ best: 444, history: [] });
    await resetProgress();
    expect(await exportAll()).toEqual({
      'rp:settings:_': expect.objectContaining({
        locale: 'de',
        skin: 'console',
      }),
    });
  });

  it('validates all recognized records before overwriting existing values', async () => {
    await importAll({ 'rp:profile:_': { xp: 9 } });
    const original = await exportAll();
    await expect(
      importAll({
        'rp:profile:_': { xp: 500 },
        'rp:settings:_': { locale: 'invalid' },
      }),
    ).rejects.toThrow('invalid backup record');
    expect(await exportAll()).toEqual(original);
  });

  it('keeps concurrent scores, history, XP and play time from both runs', async () => {
    const save = (score: number) =>
      submitScore('snake', score, { length: score / 10 }, (p, best) =>
        applyRunReward(p, 'snake', score, { previousBest: best }, 600),
      );
    const [first, second] = await Promise.all([save(60), save(30)]);
    expect(first.prevBest).toBe(0);
    expect(second.prevBest).toBe(60);
    const data = await exportAll();
    expect(data['rp:scores:snake']).toMatchObject({
      best: 60,
      custom: { length: 6 },
      history: [{ score: 60 }, { score: 30 }],
    });
    expect(data['rp:profile:_']).toMatchObject({ stats: { gamesPlayed: 2, playTimeMs: 1200 } });
  });

  it('rolls back the score and the profile when a completion fails', async () => {
    await importAll({ 'rp:profile:_': { xp: 9 } });
    const original = await exportAll();
    await expect(
      submitScore('snake', 30, {}, (p) => {
        p.xp = 100;
        throw new Error('failed to compute rewards');
      }),
    ).rejects.toThrow('failed to compute rewards');
    expect(await exportAll()).toEqual(original);
  });

  it('keeps Daily best and bonus independent of regular records', async () => {
    await importAll({ 'rp:scores:snake': { best: 444 } });
    const save = (score: number) =>
      recordDailyResult(
        '2026-11-27',
        {
          gameId: 'snake',
          score,
          modifier: 'turbo',
        },
        (p, previousBest, first) =>
          applyRunReward(
            p,
            'snake',
            score,
            {
              previousBest,
              daily: first,
            },
            500,
          ),
      );
    const [first, second] = await Promise.all([save(600), save(500)]);
    expect(first.reward.breakdown.daily).toBeGreaterThan(0);
    expect(second.reward.breakdown.daily).toBe(0);
    const backup = await exportAll();
    expect(backup['rp:scores:snake']).toMatchObject({ best: 444 });
    expect(backup['rp:daily:_']).toMatchObject({
      streak: 1,
      results: {
        '2026-11-27': { score: 600, modifier: 'turbo' },
      },
    });
  });
});
