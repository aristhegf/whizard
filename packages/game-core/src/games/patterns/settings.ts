import { z } from "zod";
import { customRoundsSchema } from "../customRounds";
import type { Level } from "../levels";

export const PATTERNS_ROUNDS = [5, 10, 15] as const;
export const PATTERNS_SECONDS = [10, 15, 20] as const;
export const PATTERNS_LEVELS = ["auto", "easy", "medium", "hard"] as const;

export type PatternsLevel = (typeof PATTERNS_LEVELS)[number];

export const patternsSettingsSchema = z.object({
  rounds: customRoundsSchema,
  timeLimitSeconds: z.literal(PATTERNS_SECONDS),
  level: z.enum(PATTERNS_LEVELS),
});

export type PatternsSettings = z.infer<typeof patternsSettingsSchema>;

export const DEFAULT_PATTERNS_SETTINGS: PatternsSettings = {
  rounds: 10,
  timeLimitSeconds: 15,
  level: "auto",
};

/** One procedurally generated sequence puzzle. */
export interface PatternPuzzle {
  level: Level;
  /** Visual or numeric items shown before the missing "?" slot. */
  sequence: string[];
  /** Four choices in shuffled order. */
  choices: string[];
  /** Index into `choices` of the correct answer. */
  answerIndex: number;
  /** Short rule shown at reveal, e.g. "Add 4 each time". */
  rule: string;
}
