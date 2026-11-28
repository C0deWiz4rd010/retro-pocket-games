import {
  _default as withDefault,
  array,
  boolean,
  enum as enumeration,
  int,
  maxLength,
  maximum,
  minimum,
  nonnegative,
  number,
  object,
  optional,
  positive,
  record,
  string,
  type infer as Infer,
} from 'zod/mini';

export const ThemeId = enumeration(['cyberpunk', 'gameboy', 'c64', 'amber']);
export type ThemeId = Infer<typeof ThemeId>;

export const SkinId = enumeration(['console', 'launcher']);
export type SkinId = Infer<typeof SkinId>;

/** Console housing shapes (gamepad mode). See docs/01 §4. */
export const ShellId = enumeration(['brick', 'slim', 'wide', 'tv']);
export type ShellId = Infer<typeof ShellId>;

export const SettingsSchema = object({
  theme: withDefault(ThemeId, 'cyberpunk'),
  skin: withDefault(SkinId, 'launcher'),
  shell: withDefault(ShellId, 'brick'),
  screenFx: withDefault(
    object({
      mode: withDefault(enumeration(['off', 'css', 'full']), 'css'),
      intensity: withDefault(number().check(minimum(0), maximum(1)), 0.6),
    }),
    { mode: 'css', intensity: 0.6 },
  ),
  audio: withDefault(
    object({
      master: withDefault(number().check(minimum(0), maximum(1)), 0.7),
      sfx: withDefault(boolean(), true),
      music: withDefault(boolean(), true),
      muteOnBlur: withDefault(boolean(), true),
    }),
    { master: 0.7, sfx: true, music: true, muteOnBlur: true },
  ),
  controls: withDefault(
    object({
      touchLayout: withDefault(enumeration(['right', 'left']), 'right'),
      tilt: withDefault(boolean(), false),
      haptics: withDefault(boolean(), true),
      /** On-screen control opacity so they obscure the play field less. */
      touchOpacity: withDefault(number().check(minimum(0.3), maximum(1)), 0.9),
      /** On-screen control size multiplier (compact ↔ large). */
      touchScale: withDefault(number().check(minimum(0.8), maximum(1.3)), 1),
    }),
    {
      touchLayout: 'right',
      tilt: false,
      haptics: true,
      touchOpacity: 0.9,
      touchScale: 1,
    },
  ),
  a11y: withDefault(
    object({
      reducedMotion: withDefault(boolean(), false),
      highContrast: withDefault(boolean(), false),
      colorblind: withDefault(enumeration(['off', 'protan', 'deutan', 'tritan']), 'off'),
      largeTargets: withDefault(boolean(), false),
    }),
    { reducedMotion: false, highContrast: false, colorblind: 'off', largeTargets: false },
  ),
  locale: withDefault(enumeration(['en', 'de']), 'en'),
  /** Desktop key rebindings: action name → KeyboardEvent.code override (empty = defaults). */
  keyBindings: withDefault(record(string(), string()), {}),
  bios: withDefault(object({ showEachLaunch: withDefault(boolean(), false) }), {
    showEachLaunch: false,
  }),
});
export type Settings = Infer<typeof SettingsSchema>;

export const ProfileSchema = object({
  xp: withDefault(int().check(nonnegative()), 0),
  level: withDefault(int().check(positive()), 1),
  tokens: withDefault(int().check(nonnegative()), 0),
  unlocks: withDefault(array(string()), []),
  stats: withDefault(
    object({
      gamesPlayed: withDefault(int().check(nonnegative()), 0),
      totalScore: withDefault(int().check(nonnegative()), 0),
      playTimeMs: withDefault(number().check(nonnegative()), 0),
      perGamePlays: withDefault(record(string(), number()), {}),
    }),
    { gamesPlayed: 0, totalScore: 0, playTimeMs: 0, perGamePlays: {} },
  ),
});
export type Profile = Infer<typeof ProfileSchema>;

export const GameScoresSchema = object({
  best: withDefault(number(), 0),
  lastPlayed: withDefault(number(), 0),
  history: withDefault(array(object({ score: number(), at: number() })), []),
  custom: optional(record(string(), number())),
});
export type GameScores = Infer<typeof GameScoresSchema>;

export const AchievementsSchema = object({
  unlocked: withDefault(record(string(), number()), {}),
  progress: withDefault(record(string(), number()), {}),
});
export type Achievements = Infer<typeof AchievementsSchema>;

/** Local leaderboard per game — top entries with a player-entered name. */
export const LeaderboardSchema = object({
  entries: withDefault(array(object({ name: string(), score: number(), at: number() })), []),
});
export type Leaderboard = Infer<typeof LeaderboardSchema>;

/** Lightweight player prefs: favorite games + which tutorials have been seen. */
export const PrefsSchema = object({
  favorites: withDefault(array(string()), []),
  tutorialsSeen: withDefault(array(string()), []),
  /** First-run app onboarding completed (bump the suffix to re-show after a redesign). */
  onboardedV1: withDefault(boolean(), false),
  /** Last name typed on a leaderboard entry (prefilled next time; part of backups). */
  playerName: withDefault(string().check(maxLength(8)), ''),
});
export type Prefs = Infer<typeof PrefsSchema>;

export const DailySchema = object({
  lastPlayedDate: withDefault(string(), ''),
  streak: withDefault(int().check(nonnegative()), 0),
  bestStreak: withDefault(int().check(nonnegative()), 0),
  results: withDefault(
    record(string(), object({ gameId: string(), score: number(), modifier: string() })),
    {},
  ),
});
export type Daily = Infer<typeof DailySchema>;
