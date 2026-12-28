import { z } from "zod";
import { customRoundsSchema } from "../customRounds";

export const BLUFF_MODES = [
  {
    id: "classic",
    name: "Classic",
    description:
      "Three statements on a topic: two are true, one is a lie. Spot the lie before time runs out. Works solo.",
  },
  {
    id: "own",
    name: "Your Own",
    description:
      "Take turns as the bluffer: write two truths and a lie about yourself, then see who you fool. 3 or more players.",
  },
] as const;

export type BluffMode = (typeof BLUFF_MODES)[number]["id"];

/** Classic's topics. Mixed takes them in turn. */
export const BLUFF_TOPICS = [
  { id: "mixed", name: "Mixed" },
  { id: "body", name: "Human body" },
  { id: "animals", name: "Animals" },
  { id: "history", name: "History" },
  { id: "nigeria", name: "Nigeria" },
  { id: "science", name: "Science & space" },
  { id: "food", name: "Food" },
  { id: "world", name: "Around the world" },
] as const;

export type BluffTopic = (typeof BLUFF_TOPICS)[number]["id"];
export type BluffSetTopic = Exclude<BluffTopic, "mixed">;

export const BLUFF_TOPIC_IDS = BLUFF_TOPICS.map((t) => t.id) as [BluffTopic, ...BluffTopic[]];

/** Classic: how many sets a game lasts. */
export const BLUFF_ROUNDS = [5, 10, 15] as const;
/** Your Own: how many turns each player gets as the bluffer. */
export const BLUFF_TURNS_EACH = [1, 2] as const;
/** How long everyone has to pick the lie. */
export const BLUFF_PICK_SECONDS = [15, 20, 30, 45] as const;
/** Your Own: how long the bluffer has to write. */
export const BLUFF_WRITE_SECONDS = [60, 90, 120] as const;

/** Your Own needs a bluffer and at least two people to fool. */
export const BLUFF_OWN_MIN_PLAYERS = 3;

/** A typed statement: long enough to say something, short enough to read at a glance. */
export const BLUFF_STATEMENT_MIN = 4;
export const BLUFF_STATEMENT_MAX = 90;

export const bluffSettingsSchema = z.object({
  mode: z.enum(BLUFF_MODES.map((m) => m.id) as [BluffMode, ...BluffMode[]]),
  topic: z.enum(BLUFF_TOPIC_IDS),
  rounds: customRoundsSchema,
  turnsEach: z.literal(BLUFF_TURNS_EACH),
  pickSeconds: z.literal(BLUFF_PICK_SECONDS),
  writeSeconds: z.literal(BLUFF_WRITE_SECONDS),
});

export type BluffSettings = z.infer<typeof bluffSettingsSchema>;

export const DEFAULT_BLUFF_SETTINGS: BluffSettings = {
  mode: "classic",
  topic: "mixed",
  rounds: 10,
  turnsEach: 1,
  pickSeconds: 20,
  writeSeconds: 90,
};

/** Classic's sets, one per round, all different. */
export interface BluffContentRequest {
  kind: "bluff-sets";
  topic: BluffTopic;
  count: number;
}

/** A statement in a set, true or not, with a line on why. */
export interface BluffStatement {
  text: string;
  /** For a truth, why it's true; for the lie, what's actually so. */
  note: string;
}

/** A Classic set as it comes from the bank: two truths and a lie. */
export interface BluffSet {
  id: string;
  topic: BluffSetTopic;
  truths: [BluffStatement, BluffStatement];
  lie: BluffStatement;
  /** Where the lie's correction can be checked. */
  source: string;
}

/** Tap-to-use starters for a bluffer who's stuck. */
export const BLUFF_IDEAS = [
  "I've been to…",
  "I once met…",
  "As a child, I…",
  "I can't stand eating…",
  "My first job was…",
  "I'm secretly scared of…",
  "I once won…",
  "I've never…",
  "I can speak a bit of…",
  "The strangest thing I've eaten is…",
  "I once broke my…",
  "I know every word of…",
  "My favourite subject at school was…",
  "I was born in…",
  "I once got lost in…",
  "I have a hidden talent for…",
] as const;
