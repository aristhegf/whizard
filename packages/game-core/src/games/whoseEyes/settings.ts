import { z } from "zod";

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

/** The kinds of famous people a game can be about. The host picks one. */
export const WHOSE_EYES_TOPICS = [
  { id: "nigerian-music", name: "Nigerian Music" },
  { id: "nigerian-politics", name: "Nigerian Politics" },
  { id: "nollywood", name: "Nollywood" },
  { id: "football", name: "Football" },
] as const;

export type WhoseEyesTopic = (typeof WHOSE_EYES_TOPICS)[number]["id"];

export const WHOSE_EYES_TOPIC_IDS = WHOSE_EYES_TOPICS.map((t) => t.id) as [
  WhoseEyesTopic,
  ...WhoseEyesTopic[],
];

export const whoseEyesTopicName = (id: string) =>
  WHOSE_EYES_TOPICS.find((t) => t.id === id)?.name ?? id;

export const whoseEyesSettingsSchema = z.object({
  mode: z.enum(WHOSE_EYES_MODES.map((m) => m.id) as [WhoseEyesMode, ...WhoseEyesMode[]]),
  topic: z.enum(WHOSE_EYES_TOPIC_IDS),
  rounds: z.literal(WHOSE_EYES_ROUNDS),
  answerSeconds: z.literal(WHOSE_EYES_ANSWER_SECONDS),
});

export type WhoseEyesSettings = z.infer<typeof whoseEyesSettingsSchema>;

export const DEFAULT_WHOSE_EYES_SETTINGS: WhoseEyesSettings = {
  mode: "classic",
  topic: "nigerian-music",
  rounds: 10,
  answerSeconds: 15,
};

/** One famous person per round from the topic, all different. */
export interface WhoseEyesContentRequest {
  kind: "whose-eyes-people";
  topic: WhoseEyesTopic;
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
