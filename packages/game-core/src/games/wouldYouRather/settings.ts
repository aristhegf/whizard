import { z } from "zod";
import { customRoundsSchema } from "../customRounds";

/** How many dilemmas a game of Would You Rather lasts. */
export const WOULD_YOU_RATHER_ROUNDS = [5, 10, 15] as const;

/** How long each vote stays open. Closes sooner once everyone has voted. */
export const WOULD_YOU_RATHER_VOTE_SECONDS = [10, 15, 20, 30] as const;

/** The dilemma packs, each its own set in the content bank. */
export const WOULD_YOU_RATHER_PACKS = [
  { id: "classic", name: "Classic", description: "Fun, impossible choices for any friend group." },
  {
    id: "chaotic",
    name: "Chaotic",
    description: "Wild, hilarious dilemmas for late-night laughs.",
  },
  { id: "couples", name: "Couples", description: "Playful and honest picks for pairs & crushes." },
  { id: "deep", name: "Deep & Weird", description: "Mind-bending questions that spark debates." },
] as const;

export type WouldYouRatherPack = (typeof WOULD_YOU_RATHER_PACKS)[number]["id"];

export const WOULD_YOU_RATHER_PACK_IDS = WOULD_YOU_RATHER_PACKS.map((p) => p.id) as [
  WouldYouRatherPack,
  ...WouldYouRatherPack[],
];

export const wouldYouRatherSettingsSchema = z.object({
  rounds: customRoundsSchema,
  voteSeconds: z.literal(WOULD_YOU_RATHER_VOTE_SECONDS),
  pack: z.enum(WOULD_YOU_RATHER_PACK_IDS),
  /** When true, the reveal shows the percentage split but hides who picked which side. */
  anonymousVotes: z.boolean(),
});

export type WouldYouRatherSettings = z.infer<typeof wouldYouRatherSettingsSchema>;

export const DEFAULT_WOULD_YOU_RATHER_SETTINGS: WouldYouRatherSettings = {
  rounds: 10,
  voteSeconds: 15,
  pack: "classic",
  anonymousVotes: false,
};

/** One dilemma per round from the chosen pack, all different. */
export interface WouldYouRatherContentRequest {
  kind: "would-you-rather-prompts";
  pack: WouldYouRatherPack;
  count: number;
}

/** One Would You Rather dilemma: two options, A and B. */
export interface WouldYouRatherPrompt {
  id: string;
  pack: WouldYouRatherPack;
  a: string;
  b: string;
}
