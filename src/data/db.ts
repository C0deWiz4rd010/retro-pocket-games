import { get, getMany, set, entries, setMany, createStore, update } from 'idb-keyval';
import {
  AchievementsSchema,
  DailySchema,
  GameScoresSchema,
  LeaderboardSchema,
  PrefsSchema,
  ProfileSchema,
  SettingsSchema,
  type Profile,
} from './schemas';

type Schema<T> = {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
};

const key = (store: string, id: string) => `rp:${store}:${id}`;
const storage = createStore('keyval-store', 'keyval');
const singletons = new Map<string, Schema<unknown>>([
  ['settings', SettingsSchema],
  ['profile', ProfileSchema],
  ['achievements', AchievementsSchema],
  ['prefs', PrefsSchema],
  ['daily', DailySchema],
]);

function schemaFor(key: string): Schema<unknown> | undefined {
  const parts = /^rp:([a-z]+):([a-z0-9_]+)$/.exec(key);
  if (!parts) return;
  const [, store, id] = parts;
  if (id === '_') return singletons.get(store!);
  if (store === 'scores') return GameScoresSchema;
  if (store === 'leaderboard') return LeaderboardSchema;
  return undefined;
}

function parse<T>(raw: unknown, schema: Schema<T>, fallback: T): T {
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : structuredClone(fallback);
}

export function reportSaveError(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('rp:save-error'));
}

export async function read<T>(
  store: string,
  id: string,
  schema: Schema<T>,
  fallback: T,
): Promise<T> {
  try {
    return parse(await get(key(store, id), storage), schema, fallback);
  } catch (err) {
    console.warn(`[db] read failed for ${store}:${id}`, err);
    return fallback;
  }
}

export async function readMany<T>(
  store: string,
  ids: string[],
  schema: Schema<T>,
  fallback: T,
): Promise<T[]> {
  try {
    const values = await getMany(
      ids.map((id) => key(store, id)),
      storage,
    );
    return values.map((value) => parse(value, schema, fallback));
  } catch (error) {
    console.warn('[db] batch read failed for ' + store, error);
    return ids.map(() => structuredClone(fallback));
  }
}

export async function write<T>(store: string, id: string, value: T): Promise<void> {
  try {
    await set(key(store, id), value, storage);
  } catch {
    reportSaveError();
  }
}

/** Read and update a record in one transaction, including when another tab is writing. */
export async function updateRecord<T>(
  store: string,
  id: string,
  schema: Schema<T>,
  fallback: T,
  change: (current: T) => T,
): Promise<T> {
  let next = fallback;
  await update(
    key(store, id),
    (raw) => {
      next = change(parse(raw, schema, fallback));
      return next;
    },
    storage,
  );
  return next;
}

/**
 * Commit the record and its XP/tokens together. IndexedDB serializes these writes
 * across tabs, so both the previous best and the daily bonus use committed state.
 */
export function updateRunRecords<T, R>(
  storeName: 'scores' | 'daily',
  id: string,
  schema: Schema<T>,
  change: (current: T, profile: Profile) => { record: T; result: R },
): Promise<{ record: T; profile: Profile; result: R }> {
  const recordId = key(storeName, id);
  const profileId = key('profile', '_');
  return storage(
    'readwrite',
    (store) =>
      new Promise((resolve, reject) => {
        const tx = store.transaction;
        const record = store.get(recordId);
        const profile = store.get(profileId);
        let next: { record: T; profile: Profile; result: R };
        tx.oncomplete = () => resolve(next);
        tx.onabort = tx.onerror = () => reject(tx.error);
        // IDB executes requests in order, so the first read is ready in this callback.
        profile.onsuccess = () => {
          try {
            const parsed = schema.safeParse(record.result);
            const current = parsed.success ? parsed : schema.safeParse({});
            if (!current.success) throw new Error('invalid run data');
            const currentProfile = parse(profile.result, ProfileSchema, ProfileSchema.parse({}));
            const { record: changed, result } = change(current.data, currentProfile);
            next = { record: changed, profile: currentProfile, result };
            store.put(changed, recordId);
            store.put(currentProfile, profileId);
          } catch (error) {
            reject(error);
            tx.abort();
          }
        };
      }),
  );
}

/** Use the original flat JSON format so existing exports and readers remain compatible. */
export async function exportAll(): Promise<Record<string, unknown>> {
  return Object.fromEntries(
    (await entries(storage)).filter(([id]) => typeof id === 'string' && schemaFor(id)),
  );
}

export async function importAll(data: unknown): Promise<number> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('invalid backup');
  const restored: [string, unknown][] = [];
  for (const [id, value] of Object.entries(data)) {
    const schema = schemaFor(id);
    if (!schema) continue;
    const result = schema.safeParse(value);
    if (!result.success) throw new Error('invalid backup record');
    restored.push([id, result.data]);
  }
  if (!restored.length) throw new Error('no Retro Pocket data in backup');
  await setMany(restored, storage);
  return restored.length;
}

/** Remove progress in one transaction while preserving settings, favourites and onboarding. */
export function resetProgress(): Promise<void> {
  return storage('readwrite', (store) => {
    const request = store.openKeyCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const id = cursor.key;
      if (
        typeof id === 'string' &&
        /^rp:(profile|achievements|daily|scores|leaderboard):/.test(id)
      ) {
        store.delete(id);
      }
      cursor.continue();
    };
    return new Promise<void>((resolve, reject) => {
      const tx = store.transaction;
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  });
}
