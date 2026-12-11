import { z } from "zod";
import { shuffled } from "../../random";
import { matchesAnswer, normalizeAnswer, TYPED_ANSWER_MAX_LENGTH } from "../answers";
import { LEVEL_POINTS, type Level } from "../levels";
import {
  roundsGame,
  type RoundsKnockoutState,
  type RoundsKnockoutView,
  type RoundsState,
  type RoundsView,
} from "../rounds/rounds";
import {
  DEFAULT_EMOJI_DECODER_SETTINGS,
  emojiDecoderLevels,
  emojiDecoderSettingsSchema,
  type EmojiDecoderSettings,
  type EmojiPuzzle,
  type EmojiPuzzleCategory,
} from "./settings";

// Emoji Decoder: read a phrase written in emojis (🦁👑 = The Lion King). Played on the shared
// rounds rules (`../rounds`): Speed at your own pace, or Elimination together. The puzzle's
// level sets the help: Easy picks from four, Medium types with the letter count shown, Hard
// types with nothing. Answers are checked on the server, as generously as Mind Reader's.

/** Wrong tries allowed before the round is lost. */
export const EMOJI_DECODER_MAX_MISSES = 3;
/** Choices on an Easy puzzle. */
export const EMOJI_DECODER_CHOICES = 4;

/** A round's puzzle on the server: the answer, and Easy's choices in their shuffled order. */
export interface EmojiRound extends EmojiPuzzle {
  choices: string[];
}

export type EmojiPuzzleView = {
  emojis: string;
  category: EmojiPuzzleCategory;
  level: Level;
} & (
  | { help: "choices"; choices: string[] }
  /** The answer's word lengths, e.g. [3, 4, 4] for "The Lion King". */
  | { help: "letters"; words: number[] }
  | { help: "none" }
);

export interface EmojiReveal {
  emojis: string;
  answer: string;
  how: string;
}

export type EmojiDecoderSpeedState = RoundsState<EmojiDecoderSettings, EmojiRound, string>;
export type EmojiDecoderEliminationState = RoundsKnockoutState<
  EmojiDecoderSettings,
  EmojiRound,
  string
>;
export type EmojiDecoderState = EmojiDecoderSpeedState | EmojiDecoderEliminationState;
export type EmojiDecoderSpeedView = RoundsView<
  "emoji-decoder",
  EmojiPuzzleView,
  string,
  EmojiReveal
>;
export type EmojiDecoderEliminationView = RoundsKnockoutView<
  "emoji-decoder",
  EmojiPuzzleView,
  string,
  EmojiReveal
>;
export type EmojiDecoderView = EmojiDecoderSpeedView | EmojiDecoderEliminationView;

/**
 * Sayings are always filled in against their dashes, whatever the level: a long phrase from a
 * few emojis needs its shape to be fair, and a multiple choice would give it away.
 */
export const alwaysDashes = (category: EmojiPuzzleCategory) => category === "sayings";

/** The letter count Medium (and every saying) shows: letters and digits of each word, as the answer is written. */
export const wordLengths = (answer: string) =>
  answer
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[\s-]+/)
    .map((word) => word.replace(/[^A-Za-z0-9]/g, "").length)
    .filter((n) => n > 0);

const rules = roundsGame({
  id: "emoji-decoder",
  name: "Emoji Decoder",
  maxPlayers: 20,
  settingsSchema: emojiDecoderSettingsSchema,
  defaultSettings: DEFAULT_EMOJI_DECODER_SETTINGS,
  guessSchema: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH),
  maxMisses: EMOJI_DECODER_MAX_MISSES,
  contentNeeded: (settings: EmojiDecoderSettings, players: number) => ({
    kind: "emoji-puzzles",
    category: settings.theme,
    levels: emojiDecoderLevels(settings, players),
  }),
  puzzles: (_settings, content: EmojiPuzzle[], rng) =>
    content.map((puzzle) => ({
      ...puzzle,
      choices:
        puzzle.level === "easy" && !alwaysDashes(puzzle.category)
          ? shuffled([puzzle.answer, ...puzzle.decoys.slice(0, EMOJI_DECODER_CHOICES - 1)], rng)
          : [],
    })),
  points: (puzzle: EmojiRound) => LEVEL_POINTS[puzzle.level],
  // The same guess twice is caught whatever its case or spacing.
  normalize: (guess: string) => normalizeAnswer(guess),
  check(puzzle, guess) {
    if (guess.length === 0) return { rejected: "Type an answer." };
    if (puzzle.choices.length > 0 && !puzzle.choices.some((c) => normalizeAnswer(c) === guess)) {
      return { rejected: "Pick one of the answers." };
    }
    return matchesAnswer(guess, [puzzle.answer, ...puzzle.aliases]);
  },
  puzzleView: (puzzle): EmojiPuzzleView => {
    const base = { emojis: puzzle.emojis, category: puzzle.category, level: puzzle.level };
    if (puzzle.choices.length > 0) return { ...base, help: "choices", choices: puzzle.choices };
    if (puzzle.level === "medium" || alwaysDashes(puzzle.category)) {
      return { ...base, help: "letters", words: wordLengths(puzzle.answer) };
    }
    return { ...base, help: "none" };
  },
  reveal: (puzzle): EmojiReveal => ({
    emojis: puzzle.emojis,
    answer: puzzle.answer,
    how: puzzle.how,
  }),
});

export const emojiDecoderGame: typeof rules = {
  ...rules,
  // Typed answers are checked against the blocked words, as Impostor's clues are.
  typedText: (action) => (action.type === "guess" ? action.guess.trim() : null),
};
