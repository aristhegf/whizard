import { z } from "zod";
import { customRoundsSchema } from "../customRounds";
import { LEVELS, levelPlan, type Level } from "../levels";
import { levelChoiceSchema } from "../rounds/rounds";

/** How many secrets a game of Mind Reader lasts: one a round. */
export const MIND_READER_ROUNDS = [5, 10, 15] as const;

/** Seconds between clues. The last clue stays up twice as long. */
export const MIND_READER_CLUE_SECONDS = [4, 6, 8] as const;

/** Clues to each secret, from vague to obvious. */
export const MIND_READER_CLUES = 5;

/** What the secrets are about. Mixed takes them from every topic. */
export const MIND_READER_TOPICS = [
  { id: "mixed", name: "Mixed" },
  { id: "animals", name: "Animals" },
  { id: "places", name: "Places" },
  { id: "food", name: "Food" },
  { id: "things", name: "Things" },
  { id: "africa", name: "Nigeria & Africa" },
] as const;
export type MindReaderTopic = (typeof MIND_READER_TOPICS)[number]["id"];
/** The topics a secret can be in: every topic but Mixed. */
export type MindReaderSecretTopic = Exclude<MindReaderTopic, "mixed">;

export const MIND_READER_SECRET_TOPICS = MIND_READER_TOPICS.filter((t) => t.id !== "mixed").map(
  (t) => t.id,
) as MindReaderSecretTopic[];

const TOPIC_IDS = MIND_READER_TOPICS.map((t) => t.id) as [MindReaderTopic, ...MindReaderTopic[]];

export function mindReaderTopicName(id: string): string {
  return MIND_READER_TOPICS.find((t) => t.id === id)?.name ?? id;
}

export const mindReaderSettingsSchema = z.object({
  rounds: customRoundsSchema,
  clueSeconds: z.literal(MIND_READER_CLUE_SECONDS),
  topic: z.enum(TOPIC_IDS),
  level: levelChoiceSchema,
});

export type MindReaderSettings = z.infer<typeof mindReaderSettingsSchema>;

export const DEFAULT_MIND_READER_SETTINGS: MindReaderSettings = {
  rounds: 10,
  clueSeconds: 6,
  topic: "mixed",
  level: "auto",
};

export const MIND_READER_LEVELS = LEVELS;

/** One secret per round from the topic, at the level planned for that round. */
export interface MindReaderContentRequest {
  kind: "mind-reader-secrets";
  topic: MindReaderTopic;
  levels: Level[];
}

/** A round's secret as the content bank hands it over. Server only: it holds the answer. */
export interface MindReaderSecret {
  id: string;
  topic: MindReaderSecretTopic;
  level: Level;
  /** The answer as it's revealed, e.g. "African grey parrot". */
  answer: string;
  /** Other answers that count, e.g. "grey parrot". */
  aliases: string[];
  /** Five clues, vague to obvious. */
  clues: string[];
  /** Shown with the answer at the end of the round. */
  fact: string;
}

/** The level of each round: one level throughout, or Auto's climb from easy to hard. */
export const mindReaderLevels = (settings: Pick<MindReaderSettings, "level" | "rounds">) =>
  levelPlan(settings.level, settings.rounds);
