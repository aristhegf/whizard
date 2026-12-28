import { z } from "zod";
import { customRoundsSchema } from "../customRounds";

/** How many hot-seat rounds a game of Predict Me lasts. */
export const PREDICT_ME_ROUNDS = [5, 8, 12] as const;

/** Seconds each round gives to type your answer / prediction. */
export const PREDICT_ME_ANSWER_SECONDS = [20, 30, 45] as const;

export const PREDICT_ME_PACKS = [
  { id: "couples", name: "Couples", description: "Sweet, funny and personal prompts for pairs." },
  {
    id: "besties",
    name: "Best Friends",
    description: "Inside-joke energy for your closest friends.",
  },
  { id: "squad", name: "Friend Group", description: "Fun everyday questions for any hangout." },
  { id: "chaotic", name: "Chaotic", description: "Hot takes and wild scenarios for big laughs." },
] as const;

export type PredictMePack = (typeof PREDICT_ME_PACKS)[number]["id"];

export const PREDICT_ME_PACK_IDS = PREDICT_ME_PACKS.map((p) => p.id) as [
  PredictMePack,
  ...PredictMePack[],
];

export const predictMeSettingsSchema = z.object({
  rounds: customRoundsSchema,
  answerSeconds: z.literal(PREDICT_ME_ANSWER_SECONDS),
  pack: z.enum(PREDICT_ME_PACK_IDS),
});

export type PredictMeSettings = z.infer<typeof predictMeSettingsSchema>;

export const DEFAULT_PREDICT_ME_SETTINGS: PredictMeSettings = {
  rounds: 8,
  answerSeconds: 30,
  pack: "couples",
};

export interface PredictMeContentRequest {
  kind: "predict-me-prompts";
  pack: PredictMePack;
  count: number;
}

/**
 * One Predict Me prompt. Uses `{name}` for guessers ("What is {name}'s dream 3am snack?")
 * and `self` for the hot-seat player ("What is your dream 3am snack?").
 */
export interface PredictMePrompt {
  id: string;
  pack: PredictMePack;
  self: string;
  others: string;
}
