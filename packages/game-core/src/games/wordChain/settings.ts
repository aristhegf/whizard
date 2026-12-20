import { z } from "zod";

/** Last Letter: any real word starting with the last letter. Category Chain: it must fit a list too. */
export const WORD_CHAIN_MODES = [
  {
    id: "last-letter",
    name: "Last Letter",
    description: "Each word starts with the last letter of the one before. Cat → tiger → rabbit…",
  },
  {
    id: "category",
    name: "Category Chain",
    description: "The same, but every word must fit the category: animals, countries, foods…",
  },
] as const;
export type WordChainMode = (typeof WORD_CHAIN_MODES)[number]["id"];

/** The lists Category Chain can use. Their answers live in the content bank (`categories/`). */
export const WORD_CHAIN_PACKS = [
  { id: "animals", name: "Animals" },
  { id: "countries", name: "Countries" },
  { id: "foods", name: "Foods" },
  { id: "nigerian-cities", name: "Nigerian cities & towns" },
] as const;
export type WordChainPack = (typeof WORD_CHAIN_PACKS)[number]["id"];

/** Seconds for the first turn; each word in the chain takes a little off. */
export const WORD_CHAIN_TURN_SECONDS = [10, 15, 20] as const;
/** Solo: the whole chain against one clock. */
export const WORD_CHAIN_SOLO_SECONDS = [60, 90, 120] as const;
export const WORD_CHAIN_MIN_LENGTHS = [2, 3, 4, 5] as const;

const MODE_IDS = WORD_CHAIN_MODES.map((m) => m.id) as [WordChainMode, ...WordChainMode[]];
const PACK_IDS = WORD_CHAIN_PACKS.map((p) => p.id) as [WordChainPack, ...WordChainPack[]];

export const wordChainSettingsSchema = z.object({
  mode: z.enum(MODE_IDS),
  /** Not `category`: the room reads that key as a quiz topic. */
  pack: z.enum(PACK_IDS),
  turnSeconds: z.literal(WORD_CHAIN_TURN_SECONDS),
  soloSeconds: z.literal(WORD_CHAIN_SOLO_SECONDS),
  minLength: z.literal(WORD_CHAIN_MIN_LENGTHS),
  /** Bans the easy endings, so harder letters come up. */
  hardLetters: z.boolean(),
});

export type WordChainSettings = z.infer<typeof wordChainSettingsSchema>;

export const DEFAULT_WORD_CHAIN_SETTINGS: WordChainSettings = {
  mode: "last-letter",
  pack: "animals",
  turnSeconds: 15,
  soloSeconds: 90,
  minLength: 3,
  hardLetters: false,
};

export const wordChainModeName = (id: string) =>
  WORD_CHAIN_MODES.find((m) => m.id === id)?.name ?? id;
export const wordChainPackName = (id: string) =>
  WORD_CHAIN_PACKS.find((p) => p.id === id)?.name ?? id;

/** The starting word and, for Category Chain, the category's answers. */
export interface WordChainContentRequest {
  kind: "word-chain";
  mode: WordChainMode;
  pack: WordChainPack;
}

/** One accepted answer of a category list, with the other ways to write it. */
export interface WordChainAnswer {
  answer: string;
  aliases: string[];
}

/** What the content bank hands over: one item. Server only: it holds the category's answers. */
export interface WordChainContent {
  id: string;
  /** The word the chain starts from, e.g. "cat". */
  starter: string;
  /** Category Chain's list; empty for Last Letter. */
  answers: WordChainAnswer[];
}
