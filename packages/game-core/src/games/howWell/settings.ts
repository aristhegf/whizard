import { z } from "zod";
import { customRoundsSchema } from "../customRounds";

/** How many rounds a game lasts: one subject and one question each. */
export const HOW_WELL_ROUNDS = [5, 10, 15] as const;

/** How long everyone has to answer: the subject picks their answer, the others guess it. */
export const HOW_WELL_ANSWER_SECONDS = [15, 20, 30] as const;

/** The question packs, each written for a different kind of group. */
export const HOW_WELL_PACKS = [
  {
    id: "couples",
    name: "Couples",
    description: "Sweet, light questions for two people who know each other best.",
  },
  {
    id: "best-friends",
    name: "Best friends",
    description: "Inside-out questions for friends who think they know it all.",
  },
  {
    id: "family",
    name: "Family",
    description: "Warm questions for parents, kids, siblings and cousins of every age.",
  },
  {
    id: "friend-group",
    name: "Friend group",
    description: "Fun questions for a whole crowd of friends.",
  },
] as const;

export type HowWellPack = (typeof HOW_WELL_PACKS)[number]["id"];

export const HOW_WELL_PACK_IDS = HOW_WELL_PACKS.map((p) => p.id) as [HowWellPack, ...HowWellPack[]];

export const howWellSettingsSchema = z.object({
  rounds: customRoundsSchema,
  answerSeconds: z.literal(HOW_WELL_ANSWER_SECONDS),
  pack: z.enum(HOW_WELL_PACK_IDS),
});

export type HowWellSettings = z.infer<typeof howWellSettingsSchema>;

export const DEFAULT_HOW_WELL_SETTINGS: HowWellSettings = {
  rounds: 10,
  answerSeconds: 20,
  pack: "friend-group",
};

/** Where a question says the subject's nickname: "What's {name}'s ideal Saturday?". */
export const HOW_WELL_NAME_PLACEHOLDER = "{name}";

/** One question per round from the pack, all different. */
export interface HowWellContentRequest {
  kind: "how-well-questions";
  pack: HowWellPack;
  count: number;
}

/** A question as stored in the content bank. It has no right answer: the subject's pick is it. */
export interface HowWellQuestion {
  id: string;
  pack: HowWellPack;
  /** With `{name}` where the subject's nickname goes. */
  prompt: string;
  /** Exactly four. */
  choices: string[];
}

/** A question as everyone else reads it: every `{name}` swapped for the subject's nickname. */
export function fillName(prompt: string, nickname: string): string {
  return prompt.split(HOW_WELL_NAME_PLACEHOLDER).join(nickname);
}

/**
 * A question as the subject reads it, about themselves: "What's {name}'s ideal Saturday?" is
 * "What's your ideal Saturday?", "How does {name} take their tea?" is "How do you take your
 * tea?". The bank's prompts are written so that this always reads right (a test checks every
 * one): they only ever say "they" or "their" of the subject.
 */
export function fillYou(prompt: string): string {
  const name = "\\{name\\}";
  return prompt
    .replace(new RegExp(`\\bWhat's ${name}(?!'s)`, "g"), "What are you")
    .replace(new RegExp(`${name}'s`, "g"), "your")
    .replace(new RegExp(`\\b(does|is|was|has) ${name}`, "g"), (_, verb: string) => {
      const plural: Record<string, string> = { does: "do", is: "are", was: "were", has: "have" };
      return `${plural[verb]} you`;
    })
    .replace(new RegExp(name, "g"), "you")
    .replace(/\bthey're\b/g, "you're")
    .replace(/\bthemselves\b/g, "yourself")
    .replace(/\btheir\b/g, "your")
    .replace(/\b(they|them)\b/g, "you");
}
