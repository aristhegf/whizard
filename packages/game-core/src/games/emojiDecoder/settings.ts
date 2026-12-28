import { z } from "zod";
import { customRoundsSchema } from "../customRounds";
import type { Level } from "../levels";
import { levelChoiceSchema, roundsModeSchema } from "../rounds/rounds";
import { levelsFor } from "../wordRush/settings";

export const EMOJI_DECODER_ROUNDS = [5, 10, 15] as const;
export const EMOJI_DECODER_TIME_LIMITS_SECONDS = [20, 30, 45] as const;

/** What the phrases are. Mixed takes them from every category. */
export const EMOJI_DECODER_CATEGORIES = [
  { id: "mixed", name: "Mixed" },
  { id: "compounds", name: "Compound words" },
  { id: "movies", name: "Movies" },
  { id: "songs", name: "Songs" },
  { id: "sayings", name: "Sayings & idioms" },
  { id: "naija", name: "Nigerian & African" },
  { id: "food", name: "Food" },
  { id: "places", name: "Places" },
] as const;
export type EmojiDecoderCategory = (typeof EMOJI_DECODER_CATEGORIES)[number]["id"];
/** The categories a puzzle can be in: every one but Mixed. */
export type EmojiPuzzleCategory = Exclude<EmojiDecoderCategory, "mixed">;

export const EMOJI_PUZZLE_CATEGORIES = EMOJI_DECODER_CATEGORIES.filter((c) => c.id !== "mixed").map(
  (c) => c.id,
) as EmojiPuzzleCategory[];

const CATEGORY_IDS = EMOJI_DECODER_CATEGORIES.map((c) => c.id) as [
  EmojiDecoderCategory,
  ...EmojiDecoderCategory[],
];

export function emojiCategoryName(id: string): string {
  return EMOJI_DECODER_CATEGORIES.find((c) => c.id === id)?.name ?? id;
}

export const emojiDecoderSettingsSchema = z.object({
  mode: roundsModeSchema,
  level: levelChoiceSchema,
  rounds: customRoundsSchema,
  timeLimitSeconds: z.literal(EMOJI_DECODER_TIME_LIMITS_SECONDS),
  /** Not `category`: the server reads that as a quiz topic. */
  theme: z.enum(CATEGORY_IDS),
});

export type EmojiDecoderSettings = z.infer<typeof emojiDecoderSettingsSchema>;

export const DEFAULT_EMOJI_DECODER_SETTINGS: EmojiDecoderSettings = {
  mode: "speed",
  level: "auto",
  rounds: 10,
  timeLimitSeconds: 30,
  theme: "mixed",
};

/** One puzzle per round from the category, at that round's level; Elimination adds spares. */
export interface EmojiDecoderContentRequest {
  kind: "emoji-puzzles";
  category: EmojiDecoderCategory;
  levels: Level[];
}

/**
 * A puzzle as the content bank hands it over. Server only: it holds the answer. Its level sets
 * the help: Easy is multiple choice, Medium shows the letter count, Hard gives nothing.
 */
export interface EmojiPuzzle {
  id: string;
  category: EmojiPuzzleCategory;
  level: Level;
  emojis: string;
  answer: string;
  aliases: string[];
  /** One line on how to read it: "Lion + crown = The Lion King". */
  how: string;
  /** Three wrong answers from the same category, for Easy's multiple choice. */
  decoys: string[];
}

export const emojiDecoderLevels = (settings: EmojiDecoderSettings, players = 1) =>
  levelsFor(settings, players);
