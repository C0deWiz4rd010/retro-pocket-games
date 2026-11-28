/** Pure daily-streak math — no storage, fully unit-testable. */

/** Days difference between two YYYY-MM-DD keys (b - a). */
export function dayDiff(a: string, b: string): number {
  const da = new Date(a + 'T00:00:00Z');
  const db = new Date(b + 'T00:00:00Z');
  return Math.round((db.getTime() - da.getTime()) / 86_400_000);
}

/** The streak that results from completing `today`, given the previous state. */
export function nextStreak(lastPlayedDate: string, prevStreak: number, today: string): number {
  if (!lastPlayedDate) return 1;
  if (lastPlayedDate === today) return prevStreak; // already counted today
  const gap = dayDiff(lastPlayedDate, today);
  if (gap === 1) return prevStreak + 1; // consecutive day
  return 1; // gap (or backwards) → reset
}

/** Today and yesterday both keep an earned streak active. */
export function displayStreak(lastPlayedDate: string, prevStreak: number, today: string): number {
  const gap = dayDiff(lastPlayedDate, today);
  return gap === 0 || gap === 1 ? prevStreak : 0;
}
