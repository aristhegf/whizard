import { z } from "zod";

export const SEEK_MODES = ["classic", "speed"] as const;
export type SeekMode = (typeof SEEK_MODES)[number];

/** v1 ships Workshop & Vault; v2 will add "toystore" and "potionlab" into the same registry. */
export const SEEK_PLAYABLE_THEMES = ["workshop", "vault"] as const;
export type SeekPlayableTheme = (typeof SEEK_PLAYABLE_THEMES)[number];

export const SEEK_THEMES = ["random", ...SEEK_PLAYABLE_THEMES] as const;
export type SeekThemeChoice = (typeof SEEK_THEMES)[number];

export const SEEK_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type SeekDifficulty = (typeof SEEK_DIFFICULTIES)[number];

export const SEEK_SPEED_SECONDS = [90, 120, 180, 240] as const;

export const SEEK_COUNTDOWN_MS = 3_000;
export const SEEK_CLASSIC_LIMIT_MS = 60 * 60_000;
export const SEEK_MISS_COOLDOWN_MS = 1_000;
export const SEEK_HINT_COOLDOWN_MS = 25_000;
export const SEEK_HINT_VISIBLE_MS = 4_000;

/** Pro + 3-trial timed gate for free players (host or invited guest). */
export const SEEK_TRIAL_MAX = 3;
export const SEEK_TRIAL_DURATION_MS = 35_000;

/** Interaction & movement bounds shared by client physics and server validation. */
export const SEEK_REACH_CLIENT_M = 4.0;
export const SEEK_REACH_SERVER_M = 4.5;
export const SEEK_MAX_WALK_SPEED_MPS = 4.2;
export const SEEK_SERVER_SPEED_ALLOWANCE_MPS = 5.5;
export const SEEK_TELEPORT_BUFFER_M = 2.8;
export const SEEK_PLAYER_RADIUS_M = 0.35;

export interface DifficultySpec {
  targets: number;
  minContainers: number;
  maxContainers: number;
  clutterDensity: number;
  decoys: number;
  defaultSpeedSeconds: number;
}

export const SEEK_DIFFICULTY_SPECS: Record<SeekDifficulty, DifficultySpec> = {
  easy: {
    targets: 5,
    minContainers: 0,
    maxContainers: 1,
    clutterDensity: 0.42,
    decoys: 0,
    defaultSpeedSeconds: 90,
  },
  medium: {
    targets: 8,
    minContainers: 2,
    maxContainers: 3,
    clutterDensity: 0.65,
    decoys: 2,
    defaultSpeedSeconds: 120,
  },
  hard: {
    targets: 12,
    minContainers: 4,
    maxContainers: 5,
    clutterDensity: 0.85,
    decoys: 5,
    defaultSpeedSeconds: 180,
  },
};

export const seekAndFindSettingsSchema = z.object({
  mode: z.enum(SEEK_MODES).default("speed"),
  theme: z.enum(SEEK_THEMES).default("random"),
  difficulty: z.enum(SEEK_DIFFICULTIES).default("medium"),
  timeLimitSeconds: z
    .number()
    .int()
    .refine((v): v is (typeof SEEK_SPEED_SECONDS)[number] =>
      (SEEK_SPEED_SECONDS as readonly number[]).includes(v),
    )
    .default(120),
});

export type SeekAndFindSettings = z.infer<typeof seekAndFindSettingsSchema>;

export const DEFAULT_SEEK_AND_FIND_SETTINGS: SeekAndFindSettings = {
  mode: "speed",
  theme: "random",
  difficulty: "medium",
  timeLimitSeconds: 120,
};

export interface SeekAndFindAccessRequest {
  kind: "seek-and-find-access";
}

export type PlayerAccessTier = "pro" | "trial" | "locked";

export interface PlayerAccessGrant {
  tier: PlayerAccessTier;
  /** Trials already consumed including this session if tier === "trial". */
  trialsUsed: number;
  trialsMax: number;
}

/** Per-player access grants supplied by the room server on game start. */
export interface SeekAndFindContent {
  access: Record<string, PlayerAccessGrant>;
}
