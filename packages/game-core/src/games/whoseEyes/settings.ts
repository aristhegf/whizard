import { z } from "zod";
import { customRoundsSchema } from "../customRounds";

/** How many celebrities a game shows, one a round. */
export const WHOSE_EYES_ROUNDS = [5, 10, 15] as const;

/** How long everyone has to name each pair of eyes. */
export const WHOSE_EYES_ANSWER_SECONDS = [10, 15, 20] as const;

export const WHOSE_EYES_MODES = [
  {
    id: "classic",
    name: "Classic",
    description: "Everyone who names them scores. The faster you type it, the more you get.",
  },
  {
    id: "speed",
    name: "Speed",
    description: "First to name them takes the round. Everyone else gets nothing.",
  },
] as const;

export type WhoseEyesMode = (typeof WHOSE_EYES_MODES)[number]["id"];

/** How hard someone is to name from their eyes, easiest first. Admins and staff set it, in D1. */
export const WHOSE_EYES_DIFFICULTIES = ["easy", "medium", "hard", "insane"] as const;
export type WhoseEyesDifficulty = (typeof WHOSE_EYES_DIFFICULTIES)[number];
/** What someone plays as until their difficulty has been set. */
export const WHOSE_EYES_UNSET_DIFFICULTY: WhoseEyesDifficulty = "medium";
/** The host's pick: one of them for every category played, or Auto, which is anyone at random. */
export type WhoseEyesDifficultyChoice = WhoseEyesDifficulty | "auto";

/** The kinds of famous people that ship with the game. Admins and staff can add more, in D1. */
export const WHOSE_EYES_TOPICS = [
  { id: "nigerian-music", name: "Nigerian Music" },
  { id: "nigerian-politics", name: "Nigerian Politics" },
  { id: "nollywood", name: "Nollywood" },
  { id: "football", name: "Football" },
] as const;

/** One of {@link WHOSE_EYES_TOPICS}, or the id of a category added since. */
export type WhoseEyesTopic = string;

export const WHOSE_EYES_TOPIC_IDS = WHOSE_EYES_TOPICS.map((t) => t.id);

export const WHOSE_EYES_TOPIC_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** The most categories a host can pick; playing them all has no limit. */
export const WHOSE_EYES_CATEGORIES_MAX = 40;

const settingsShape = z.object({
  mode: z.enum(WHOSE_EYES_MODES.map((m) => m.id) as [WhoseEyesMode, ...WhoseEyesMode[]]),
  /** The categories the host picked, or none for a mixture of them all. */
  categories: z
    .array(z.string().max(60).regex(WHOSE_EYES_TOPIC_ID))
    .max(WHOSE_EYES_CATEGORIES_MAX)
    .transform((ids) => [...new Set(ids)]),
  /** Rooms from before there were difficulties have none, which is Auto. */
  difficulty: z.enum(["auto", ...WHOSE_EYES_DIFFICULTIES]).default("auto"),
  rounds: customRoundsSchema,
  answerSeconds: z.literal(WHOSE_EYES_ANSWER_SECONDS),
});

export type WhoseEyesSettings = z.infer<typeof settingsShape>;

/**
 * The categories in a room's settings. Rooms from before a game could have several hold one
 * `topic` instead, and a game may start or carry on from those without them being parsed again.
 */
export function whoseEyesCategories(settings: unknown): string[] {
  const { categories, topic } = settings as { categories?: string[]; topic?: string };
  return categories ?? (topic ? [topic] : []);
}

export const whoseEyesSettingsSchema: z.ZodType<WhoseEyesSettings> = z.preprocess(
  (value) =>
    typeof value === "object" && value !== null && !("categories" in value) && "topic" in value
      ? { ...value, categories: [value.topic] }
      : value,
  settingsShape,
);

export const DEFAULT_WHOSE_EYES_SETTINGS: WhoseEyesSettings = {
  mode: "classic",
  categories: [],
  difficulty: "auto",
  rounds: 10,
  answerSeconds: 15,
};

/** One famous person per round from the categories (none: from them all), all different. */
export interface WhoseEyesContentRequest {
  kind: "whose-eyes-people";
  categories: string[];
  difficulty: WhoseEyesDifficultyChoice;
  count: number;
}

/** Where a photo came from, shown with it at the reveal as its licence asks. */
export interface WhoseEyesCredit {
  author: string;
  /** Short name, such as "CC BY-SA 4.0" or "Public domain". */
  license: string;
  /** Empty when the licence has no page, as with the public domain. */
  licenseUrl: string;
  /** The photo's own page. */
  source: string;
}

/** A famous person as stored in the content bank. */
export interface WhoseEyesPerson {
  id: string;
  topic: WhoseEyesTopic;
  /** Unset plays as {@link WHOSE_EYES_UNSET_DIFFICULTY}. */
  difficulty?: WhoseEyesDifficulty;
  /** As shown at the reveal. */
  name: string;
  /** Every name that counts, the display name first: stage names, full names, nicknames. */
  answers: string[];
  /** URL of the strip of their eyes, the only part shown before the reveal. */
  eyes: string;
  /** URL of the whole photo, for the reveal. */
  photo: string;
  credit: WhoseEyesCredit;
}
