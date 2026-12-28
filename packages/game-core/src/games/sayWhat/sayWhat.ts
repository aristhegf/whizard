import { z } from "zod";
import { shuffled } from "../../random";
import { matchesAnswer, normalizeAnswer, TYPED_ANSWER_MAX_LENGTH } from "../answers";
import { wordLengths } from "../emojiDecoder/emojiDecoder";
import { LEVEL_POINTS, type Level } from "../levels";
import {
  roundsGame,
  type RoundsKnockoutState,
  type RoundsKnockoutView,
  type RoundsState,
  type RoundsView,
} from "../rounds/rounds";
import {
  DEFAULT_SAY_WHAT_SETTINGS,
  sayWhatLevels,
  sayWhatSettingsSchema,
  type RebusClue,
  type SayWhatPuzzle,
  type SayWhatSettings,
} from "./settings";

// Say What?: decode phonetic gibberish (Mad Gab style, e.g. "Isle Of View" -> "I love you")
// and visual rebus wordplay (e.g. I over STAND -> "I understand"). Built on the shared rounds
// engine (Speed & Elimination). Easy picks from four, Medium shows letter counts, Hard gives no
// help. Gibberish Easy & Medium also allow a paid "Say it" spoken hint (20% off round points).

/** Wrong tries allowed before the round is lost. */
export const SAY_WHAT_MAX_MISSES = 3;
/** Choices on an Easy puzzle. */
export const SAY_WHAT_CHOICES = 4;
/** Share of round points deducted when using the "Say it" spoken hint on Gibberish. */
export const SAY_WHAT_HINT_PENALTY = 0.2;

/** A round's puzzle on the server: the answer, and Easy's choices in their shuffled order. */
export type SayWhatRound = SayWhatPuzzle & {
  choices: string[];
};

export type SayWhatHelp =
  | { help: "choices"; choices: string[] }
  /** The answer's word lengths, e.g. [1, 4, 3] for "I love you". */
  | { help: "letters"; words: number[] }
  | { help: "none" };

export type SayWhatPuzzleView = (
  | { type: "gibberish"; clue: string; level: Level; canSayIt: boolean }
  | { type: "rebus"; clue: RebusClue; level: Level; canSayIt: false }
) &
  SayWhatHelp;

export type SayWhatReveal =
  | { type: "gibberish"; clue: string; answer: string; how: string }
  | { type: "rebus"; clue: RebusClue; answer: string; how: string };

export type SayWhatSpeedState = RoundsState<SayWhatSettings, SayWhatRound, string>;
export type SayWhatEliminationState = RoundsKnockoutState<SayWhatSettings, SayWhatRound, string>;
export type SayWhatState = SayWhatSpeedState | SayWhatEliminationState;
export type SayWhatSpeedView = RoundsView<"say-what", SayWhatPuzzleView, string, SayWhatReveal>;
export type SayWhatEliminationView = RoundsKnockoutView<
  "say-what",
  SayWhatPuzzleView,
  string,
  SayWhatReveal
>;
export type SayWhatView = SayWhatSpeedView | SayWhatEliminationView;

const canSayIt = (puzzle: SayWhatRound) => puzzle.type === "gibberish" && puzzle.level !== "hard";

const rules = roundsGame({
  id: "say-what",
  name: "Say What?",
  maxPlayers: 20,
  settingsSchema: sayWhatSettingsSchema,
  defaultSettings: DEFAULT_SAY_WHAT_SETTINGS,
  guessSchema: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH),
  maxMisses: SAY_WHAT_MAX_MISSES,
  hintPenalty: SAY_WHAT_HINT_PENALTY,
  canHint: canSayIt,
  contentNeeded: (settings: SayWhatSettings, players: number) => ({
    kind: "say-what-puzzles",
    type: settings.theme,
    levels: sayWhatLevels(settings, players),
  }),
  puzzles: (_settings, content: SayWhatPuzzle[], rng) =>
    content.map((puzzle) => ({
      ...puzzle,
      choices:
        puzzle.level === "easy"
          ? shuffled([puzzle.answer, ...puzzle.decoys.slice(0, SAY_WHAT_CHOICES - 1)], rng)
          : [],
    })),
  points: (puzzle: SayWhatRound) => LEVEL_POINTS[puzzle.level],
  normalize: (guess: string) => normalizeAnswer(guess),
  check(puzzle, guess) {
    if (guess.length === 0) return { rejected: "Type an answer." };
    if (puzzle.choices.length > 0 && !puzzle.choices.some((c) => normalizeAnswer(c) === guess)) {
      return { rejected: "Pick one of the answers." };
    }
    return matchesAnswer(guess, [puzzle.answer, ...puzzle.aliases]);
  },
  puzzleView: (puzzle): SayWhatPuzzleView => {
    const help: SayWhatHelp =
      puzzle.choices.length > 0
        ? { help: "choices", choices: puzzle.choices }
        : puzzle.level === "medium"
          ? { help: "letters", words: wordLengths(puzzle.answer) }
          : { help: "none" };
    if (puzzle.type === "gibberish") {
      return {
        type: "gibberish",
        clue: puzzle.clue,
        level: puzzle.level,
        canSayIt: canSayIt(puzzle),
        ...help,
      };
    }
    return {
      type: "rebus",
      clue: puzzle.clue,
      level: puzzle.level,
      canSayIt: false,
      ...help,
    };
  },
  reveal: (puzzle): SayWhatReveal =>
    puzzle.type === "gibberish"
      ? { type: "gibberish", clue: puzzle.clue, answer: puzzle.answer, how: puzzle.how }
      : { type: "rebus", clue: puzzle.clue, answer: puzzle.answer, how: puzzle.how },
});

export const sayWhatGame: typeof rules = {
  ...rules,
  typedText: (action) => (action.type === "guess" ? action.guess.trim() : null),
};
