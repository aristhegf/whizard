import { z } from "zod";
import { customRoundsSchema } from "../customRounds";

export const CATEGORY_CLASH_ROUNDS = [5, 10, 15] as const;
export const CATEGORY_CLASH_SECONDS = [30, 45, 60] as const;

/** The packs the categories come from. Mixed takes every category. */
export const CATEGORY_CLASH_PACKS = [
  { id: "mixed", name: "Mixed" },
  { id: "everyday", name: "Everyday" },
  { id: "naija", name: "Naija & Africa" },
  { id: "world", name: "Around the world" },
  { id: "fun", name: "Fun & entertainment" },
] as const;
export type CategoryClashPack = (typeof CATEGORY_CLASH_PACKS)[number]["id"];
/** The packs a category can belong to: every one but Mixed. */
export type CategoryPack = Exclude<CategoryClashPack, "mixed">;

const PACK_IDS = CATEGORY_CLASH_PACKS.map((p) => p.id) as [
  CategoryClashPack,
  ...CategoryClashPack[],
];

export const categoryClashPackName = (id: string) =>
  CATEGORY_CLASH_PACKS.find((p) => p.id === id)?.name ?? id;

export const categoryClashSettingsSchema = z.object({
  rounds: customRoundsSchema,
  seconds: z.literal(CATEGORY_CLASH_SECONDS),
  /** Not `category`: the room reads that key as a quiz topic. */
  pack: z.enum(PACK_IDS),
});

export type CategoryClashSettings = z.infer<typeof categoryClashSettingsSchema>;

export const DEFAULT_CATEGORY_CLASH_SETTINGS: CategoryClashSettings = {
  rounds: 10,
  seconds: 45,
  pack: "mixed",
};

/**
 * One category and letter per round. Solo climbs: broad categories and easy letters first,
 * narrower categories and rarer letters later.
 */
export interface CategoryClashContentRequest {
  kind: "category-clash";
  pack: CategoryClashPack;
  rounds: number;
  solo: boolean;
}

export interface CategoryClashAnswer {
  answer: string;
  aliases: string[];
  /** Rare but valid: scores extra. */
  rare: boolean;
}

/** A round as the content bank hands it over. Server only: it holds the accepted answers. */
export interface CategoryClashRound {
  id: string;
  /** e.g. "An animal". */
  prompt: string;
  categoryId: string;
  letter: string;
  /** The accepted answers starting with the letter. */
  answers: CategoryClashAnswer[];
}
