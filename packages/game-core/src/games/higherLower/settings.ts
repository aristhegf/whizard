import { z } from "zod";
import { customRoundsSchema } from "../customRounds";

/** Where the cards come from. Mixed takes a few rounds from each in turn. */
export const HIGHER_LOWER_CATEGORIES = [
  { id: "mixed", name: "Mixed", description: "A few rounds from every category in turn." },
  {
    id: "countries",
    name: "Countries",
    description: "Populations and sizes of the world's countries.",
  },
  { id: "football", name: "Football", description: "Goals, caps and record transfer fees." },
  { id: "music", name: "Music", description: "Weeks at No. 1 and release years." },
  { id: "movies", name: "Movies", description: "Box office, Oscars and running times." },
  { id: "nigeria", name: "Nigeria", description: "States, landmarks, history and Nollywood." },
  {
    id: "science",
    name: "Science & nature",
    description: "Mountains, rivers, towers, planets and speeds.",
  },
] as const;

export type HigherLowerCategory = (typeof HIGHER_LOWER_CATEGORIES)[number]["id"];

export const HIGHER_LOWER_CATEGORY_IDS = HIGHER_LOWER_CATEGORIES.map((c) => c.id) as [
  HigherLowerCategory,
  ...HigherLowerCategory[],
];

/** The categories with cards of their own: every one but Mixed. */
export type HigherLowerDeckCategory = Exclude<HigherLowerCategory, "mixed">;

export const HIGHER_LOWER_MODES = [
  {
    id: "classic",
    name: "Classic",
    description:
      "A wrong pick breaks your streak but you stay in; streaks score bonus points. Alone, it's one life: how long can your streak go?",
  },
  {
    id: "elimination",
    name: "Elimination",
    description: "A wrong pick and you're out. The last player standing wins. 2 or more players.",
  },
] as const;

export type HigherLowerMode = (typeof HIGHER_LOWER_MODES)[number]["id"];

/** How many rounds a Classic game with friends lasts. Solo and Elimination go on until you're out. */
export const HIGHER_LOWER_ROUNDS = [10, 15, 20] as const;

/** How long everyone has to pick. */
export const HIGHER_LOWER_PICK_SECONDS = [5, 8, 10, 15] as const;

export const higherLowerSettingsSchema = z.object({
  /** Which category the cards come from. Not `category`: rooms treat that as a quiz topic. */
  deck: z.enum(HIGHER_LOWER_CATEGORY_IDS),
  mode: z.enum(HIGHER_LOWER_MODES.map((m) => m.id) as [HigherLowerMode, ...HigherLowerMode[]]),
  rounds: customRoundsSchema,
  pickSeconds: z.literal(HIGHER_LOWER_PICK_SECONDS),
});

export type HigherLowerSettings = z.infer<typeof higherLowerSettingsSchema>;

export const DEFAULT_HIGHER_LOWER_SETTINGS: HigherLowerSettings = {
  deck: "mixed",
  mode: "classic",
  rounds: 10,
  pickSeconds: 10,
};

/** A chain of rounds from one category, each round's second card the next round's first. */
export interface HigherLowerContentRequest {
  kind: "higher-lower-rounds";
  category: HigherLowerCategory;
  count: number;
}

/** What the cards in a round measure, and how its numbers read. */
export interface HigherLowerMetric {
  /** The deck's id, e.g. `countries-population`. */
  id: string;
  /** "Population", "Weeks at No. 1 on the Billboard Hot 100". */
  label: string;
  /** Before the number: "$", "€". */
  prefix: string;
  /** After the number: "people", "km²", "goals". */
  suffix: string;
  /** What Higher and Lower mean here: "More people" and "Fewer people", "Later" and "Earlier". */
  higher: string;
  lower: string;
  /** Whether the numbers are years, which read without thousands separators. */
  years: boolean;
}

/** One thing and its value, with where the figure comes from. */
export interface HigherLowerCard {
  id: string;
  name: string;
  /** A short second line: "Lil Nas X ft. Billy Ray Cyrus", "Lagos". */
  detail: string | null;
  emoji: string;
  value: number;
  /** The year the figure is for (or of): shown on the card. */
  year: number;
  /** Where it can be checked: "UN World Population Prospects 2024". */
  source: string;
}

/** One round: the card everyone can see, and the one whose value is hidden until the reveal. */
export interface HigherLowerRound {
  /** The hidden card's id: what a player's history of seen cards keeps. */
  id: string;
  metric: HigherLowerMetric;
  a: HigherLowerCard;
  b: HigherLowerCard;
}

/** "1,234", "2.3 billion", "223 million", or a year as it is. */
export function formatHigherLowerValue(value: number, metric: Pick<HigherLowerMetric, "years">) {
  if (metric.years) return String(value);
  const short = (n: number, unit: string) => {
    const fixed = n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2);
    const trimmed = fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed;
    return `${trimmed} ${unit}`;
  };
  if (Math.abs(value) >= 1e9) return short(value / 1e9, "billion");
  if (Math.abs(value) >= 1e6) return short(value / 1e6, "million");
  return value.toLocaleString("en-GB", { maximumFractionDigits: 2 });
}
