import { z } from "zod";
import { customRoundsSchema } from "../customRounds";
import type { Level } from "../levels";
import { levelChoiceSchema, roundsModeSchema } from "../rounds/rounds";
import { levelsFor } from "../wordRush/settings";

export const SAY_WHAT_ROUNDS = [5, 10, 15] as const;
export const SAY_WHAT_TIME_LIMITS_SECONDS = [20, 30, 45] as const;

/** Puzzle types in Say What?. Mixed draws from both Gibberish and Rebus. */
export const SAY_WHAT_TYPES = [
  { id: "mixed", name: "Mixed" },
  { id: "gibberish", name: "Gibberish" },
  { id: "rebus", name: "Rebus" },
] as const;
export type SayWhatTypeChoice = (typeof SAY_WHAT_TYPES)[number]["id"];
export type SayWhatPuzzleType = Exclude<SayWhatTypeChoice, "mixed">;

export const SAY_WHAT_PUZZLE_TYPES = SAY_WHAT_TYPES.filter((t) => t.id !== "mixed").map(
  (t) => t.id,
) as SayWhatPuzzleType[];

const TYPE_IDS = SAY_WHAT_TYPES.map((t) => t.id) as [SayWhatTypeChoice, ...SayWhatTypeChoice[]];

export function sayWhatTypeName(id: string): string {
  return SAY_WHAT_TYPES.find((t) => t.id === id)?.name ?? id;
}

export const sayWhatSettingsSchema = z.object({
  mode: roundsModeSchema,
  level: levelChoiceSchema,
  rounds: customRoundsSchema,
  timeLimitSeconds: z.literal(SAY_WHAT_TIME_LIMITS_SECONDS),
  /** Not `category`: the server reads that as a quiz topic. */
  theme: z.enum(TYPE_IDS),
});

export type SayWhatSettings = z.infer<typeof sayWhatSettingsSchema>;

export const DEFAULT_SAY_WHAT_SETTINGS: SayWhatSettings = {
  mode: "speed",
  level: "auto",
  rounds: 10,
  timeLimitSeconds: 30,
  theme: "mixed",
};

/** Styled word/text token inside a Rebus layout. */
export interface RebusToken {
  text: string;
  size?: "sm" | "md" | "lg";
  color?: "gold" | "coral" | "mint" | "sky" | "violet" | "muted";
  /** Rotation in degrees (e.g. 180 for upside-down, -90/90 for sideways). */
  rotate?: number;
  strike?: boolean;
  reverse?: boolean;
  box?: boolean;
}

/**
 * Structured visual layout for a Rebus puzzle so every phone and desktop renders it identically.
 */
export type RebusClue =
  | { layout: "stack"; items: RebusToken[]; divider?: boolean }
  | { layout: "repeat"; text: string; count: number; direction?: "row" | "column" }
  | { layout: "vertical"; text: string; direction?: "down" | "up" }
  | { layout: "scramble"; letters: string }
  | { layout: "row"; items: RebusToken[]; gap?: "tight" | "normal" | "wide" }
  | { layout: "inside"; left: string; inner: string; right: string };

/** One puzzle per round from the chosen type, at that round's level; Elimination adds spares. */
export interface SayWhatContentRequest {
  kind: "say-what-puzzles";
  type: SayWhatTypeChoice;
  levels: Level[];
}

/**
 * A Say What? puzzle as the content bank hands it over. Server only: holds the answer.
 * - Gibberish: `clue` is a plain string of unrelated words read aloud quickly.
 * - Rebus: `clue` is a structured `RebusClue` rendered visually.
 */
export type SayWhatPuzzle =
  | {
      id: string;
      type: "gibberish";
      level: Level;
      clue: string;
      answer: string;
      aliases: string[];
      how: string;
      decoys: string[];
    }
  | {
      id: string;
      type: "rebus";
      level: Level;
      clue: RebusClue;
      answer: string;
      aliases: string[];
      how: string;
      decoys: string[];
    };

export const sayWhatLevels = (settings: SayWhatSettings, players = 1) =>
  levelsFor(settings, players);

/** Plain-text description of a clue, for screen readers and end-of-game review lines. */
export function sayWhatClueSummary(
  puzzle: { type: "gibberish"; clue: string } | { type: "rebus"; clue: RebusClue },
): string {
  if (puzzle.type === "gibberish") return puzzle.clue;
  const c = puzzle.clue;
  switch (c.layout) {
    case "stack":
      return c.items.map((i) => i.text).join(" / ");
    case "repeat":
      return Array.from({ length: c.count }, () => c.text).join(" ");
    case "vertical":
      return `${c.text} (${c.direction === "up" ? "up" : "down"})`;
    case "scramble":
      return c.letters;
    case "row":
      return c.items.map((i) => i.text).join(" ");
    case "inside":
      return `${c.left}[${c.inner}]${c.right}`;
  }
}
