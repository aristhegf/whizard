import type { WhoseEyesPerson } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { drawQuestionPlan, drawWhoseEyes, type StoredQuestion } from "./index";

/** `count` easy geography questions for these countries; none is General. */
const questions = (name: string, count: number, countries?: string[]): StoredQuestion[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `geography-${name}-${i}`,
    category: "geography",
    topic: "Test",
    difficulty: "easy",
    prompt: `${name} ${i}?`,
    choices: ["a", "b", "c", "d"],
    explanation: "",
    ...(countries && { countries }),
  }));

const BANK = [
  ...questions("general", 40),
  ...questions("ng", 40, ["NG"]),
  ...questions("us", 40, ["US"]),
  ...questions("fr", 2, ["FR"]),
];
const plan = (count: number) => Array.from({ length: count }, () => "easy" as const);

/** How many of a game's items came from each group. */
const tally = (items: readonly { id: string }[]) => {
  const counts: Record<string, number> = {};
  for (const { id } of items) {
    const group = id.split("-").at(-2)!;
    counts[group] = (counts[group] ?? 0) + 1;
  }
  return counts;
};

const SEEDS = [1, 2, 3, 42, 999];

describe("questions for the room's countries", () => {
  it("are half the game, with General the rest", () => {
    for (const seed of SEEDS) {
      const game = drawQuestionPlan("geography", plan(10), seed, { countries: ["NG"] }, BANK);
      expect(tally(game)).toEqual({ ng: 5, general: 5 });
    }
  });

  it("share that half when there are several countries", () => {
    for (const seed of SEEDS) {
      const game = drawQuestionPlan("geography", plan(20), seed, { countries: ["NG", "US"] }, BANK);
      expect(tally(game)).toEqual({ ng: 5, us: 5, general: 10 });
    }
  });

  it("make way for General when a country has few or none, never for another country", () => {
    for (const seed of SEEDS) {
      const draw = (country: string) =>
        tally(drawQuestionPlan("geography", plan(10), seed, { countries: [country] }, BANK));
      expect(draw("FR")).toEqual({ fr: 2, general: 8 });
      expect(draw("KE")).toEqual({ general: 10 });
    }
  });

  it("are left out of a General room, and mixed freely in a room from before countries", () => {
    const general = drawQuestionPlan("geography", plan(40), 1, { countries: [] }, BANK);
    expect(tally(general)).toEqual({ general: 40 });
    expect(drawQuestionPlan("geography", plan(122), 1, {}, BANK)).toHaveLength(122);
  });

  it("don't come round again while there's one nobody has had", () => {
    const seen = new Map(
      BANK.filter((q) => q.countries?.includes("NG")).map((q) => [
        q.id,
        { players: 1, lastSeenAt: 1 },
      ]),
    );
    const game = drawQuestionPlan("geography", plan(10), 3, { countries: ["NG"], seen }, BANK);
    expect(tally(game)).toEqual({ general: 10 });
  });
});

const people = (
  name: string,
  topic: string,
  count: number,
  countries?: string[],
): WhoseEyesPerson[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${topic}-${name}-${i}`,
    topic,
    name: `${topic} ${name} ${i}`,
    answers: [],
    eyes: "",
    photo: "",
    credit: { author: "", license: "", licenseUrl: "", source: "" },
    ...(countries && { countries }),
  }));

describe("Whose Eyes? for the room's countries", () => {
  const PEOPLE = [
    ...people("ng", "music", 20, ["NG"]),
    ...people("general", "music", 20),
    ...people("ng", "politics", 20, ["NG"]),
    ...people("general", "politics", 3),
  ];
  const draw = (categories: string[], countries: string[], seed: number) =>
    drawWhoseEyes(categories, 10, seed, { countries }, PEOPLE);

  it("is half theirs and half General", () => {
    for (const seed of SEEDS) {
      expect(tally(draw(["music"], ["NG"], seed))).toEqual({ ng: 5, general: 5 });
    }
  });

  it("plays someone who is General as well as one country's in both", () => {
    const both = [
      ...people("both", "music", 10, ["US", "general"]),
      ...people("general", "music", 20),
      ...people("us", "music", 1, ["US"]),
    ];
    const played = (countries: string[]) =>
      SEEDS.flatMap((seed) => drawWhoseEyes(["music"], 10, seed, { countries }, both));
    // Elsewhere they come up like anyone General; at home they are its own, so more often.
    const shareOf = (countries: string[]) =>
      played(countries).filter((p) => p.name.includes("both")).length / (10 * SEEDS.length);
    expect(shareOf(["NG"])).toBeGreaterThan(0.1);
    expect(shareOf(["US"])).toBeGreaterThanOrEqual(0.4);
    expect(tally(played(["NG"])).us).toBeUndefined();
  });

  it("borrows from the other categories before it runs short or turns to another country", () => {
    for (const seed of SEEDS) {
      const game = draw(["politics"], ["US"], seed);
      expect(tally(game)).toEqual({ general: 10 });
      expect(game.filter((p) => p.topic === "politics")).toHaveLength(3);
      expect(new Set(game.map((p) => p.name)).size).toBe(10);
    }
  });
});
