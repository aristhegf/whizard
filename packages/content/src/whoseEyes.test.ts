import {
  WHOSE_EYES_ROUNDS,
  WHOSE_EYES_TOPICS,
  answerKey,
  matchesWhoseEyesAnswer,
  type WhoseEyesDifficulty,
  type WhoseEyesPerson,
} from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { WHOSE_EYES_PEOPLE, WHOSE_EYES_STORED, drawContent, drawWhoseEyes } from "./index";

/** Enough for the longest game without a repeat. Admins add more from the admin pages. */
const MIN_PER_TOPIC = Math.max(...WHOSE_EYES_ROUNDS);
// Node is named at run time so the package's type check (no Node types) doesn't look for it.
const fsModule = "node:fs";
const { existsSync, readdirSync, statSync } = (await import(fsModule)) as {
  existsSync(path: URL): boolean;
  readdirSync(path: URL): string[];
  statSync(path: URL): { size: number };
};
const ART = new URL("../../../apps/web/public/art/whose-eyes/", import.meta.url);
const art = (file: string) => new URL(file, ART);

describe("whose eyes people", () => {
  it("has enough people in every topic for the longest game", () => {
    for (const { id } of WHOSE_EYES_TOPICS) {
      expect(WHOSE_EYES_PEOPLE.filter((p) => p.topic === id).length, id).toBeGreaterThanOrEqual(
        MIN_PER_TOPIC,
      );
    }
  });

  it("gives everyone a unique id and their own two pictures", () => {
    const ids = WHOSE_EYES_STORED.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const files = WHOSE_EYES_STORED.flatMap((p) => [p.eyes, p.photo]);
    expect(new Set(files).size).toBe(files.length);
  });

  it("names each person only once across topics", () => {
    const names = WHOSE_EYES_STORED.map((p) => p.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("ships every picture it names, small enough to load quickly, and no others", () => {
    const named = new Set(WHOSE_EYES_STORED.flatMap((p) => [p.eyes, p.photo]));
    for (const file of named) {
      expect(existsSync(art(file)), file).toBe(true);
      expect(statSync(art(file)).size, file).toBeLessThan(150 * 1024);
    }
    const shipped = readdirSync(ART).filter((f) => f.endsWith(".webp"));
    expect(shipped.filter((f) => !named.has(f))).toEqual([]);
  });

  it("accepts each person's own names", () => {
    for (const person of WHOSE_EYES_PEOPLE) {
      expect(person.answers[0], person.id).toBe(person.name);
      for (const answer of person.answers) {
        expect(matchesWhoseEyesAnswer(answer, person.answers), answer).toBe(true);
      }
    }
  });

  it("never takes one person's name for another's in the same topic", () => {
    const whose = new Map<string, string>();
    for (const person of WHOSE_EYES_PEOPLE) {
      for (const key of new Set(person.answers.map(answerKey))) {
        const named = `${person.topic}/${key}`;
        expect(whose.get(named), `${key} → ${person.name}`).toBeUndefined();
        whose.set(named, person.name);
      }
    }
  });

  it("credits every photo whose licence asks for it", () => {
    for (const person of WHOSE_EYES_STORED) {
      if (!person.credit) continue;
      expect(person.credit.source, person.id).toMatch(/^https:\/\/commons\.wikimedia\.org\//);
      expect(person.credit.license, person.id).toMatch(
        /^(CC|Public domain|PD|OGL|GODL|KOGL|Attribution)/i,
      );
      expect(person.credit.license, person.id).not.toMatch(/\bNC\b|\bND\b/);
    }
  });

  it("draws one topic's people, all different, the same for the same seed", () => {
    const drawn = drawWhoseEyes(["nollywood"], 10, 42);
    expect(drawn).toHaveLength(10);
    expect(new Set(drawn.map((p) => p.id)).size).toBe(10);
    expect(drawn.every((p) => p.topic === "nollywood")).toBe(true);
    expect(drawWhoseEyes(["nollywood"], 10, 42)).toEqual(drawn);
    expect(
      drawContent(
        { kind: "whose-eyes-people", categories: ["nollywood"], difficulty: "auto", count: 10 },
        42,
      ),
    ).toEqual(drawn);
  });

  it("puts people the players haven't seen first", () => {
    const pool = WHOSE_EYES_PEOPLE.filter((p) => p.topic === "football");
    const seen = new Map(
      pool.slice(0, pool.length - 5).map((p) => [p.id, { players: 1, lastSeenAt: 1 }]),
    );
    const drawn = drawWhoseEyes(["football"], 5, 7, { seen });
    expect(drawn.every((p) => !seen.has(p.id))).toBe(true);
  });

  it("mixes every category on Auto, and only the picked ones otherwise", () => {
    const topics = (categories: string[]) =>
      new Set(
        Array.from({ length: 20 }, (_, seed) =>
          drawWhoseEyes(categories, 15, seed).map((p) => p.topic),
        ).flat(),
      );
    expect(topics([])).toEqual(new Set(WHOSE_EYES_TOPICS.map((t) => t.id)));
    expect(topics(["football", "nollywood"])).toEqual(new Set(["football", "nollywood"]));
  });

  it("keeps to one difficulty across the categories, borrowing from the closest", () => {
    const graded = (["easy", "medium", "hard", "insane"] as const).flatMap((difficulty, level) =>
      WHOSE_EYES_PEOPLE.filter((p) => p.topic === "football" || p.topic === "nollywood")
        .slice(level * 6, level * 6 + 6)
        .map((p, i) => ({ ...p, difficulty, topic: i % 2 ? "football" : "nollywood" })),
    );
    const levels = (
      difficulty: WhoseEyesDifficulty,
      count: number,
      people: WhoseEyesPerson[] = graded,
    ) => {
      const drawn = drawWhoseEyes(["football", "nollywood"], count, 3, {}, people, difficulty);
      expect(new Set(drawn.map((p) => p.id)).size).toBe(count);
      const n: Record<string, number> = {};
      for (const p of drawn) n[p.difficulty ?? "unset"] = (n[p.difficulty ?? "unset"] ?? 0) + 1;
      return n;
    };
    expect(levels("easy", 5)).toEqual({ easy: 5 });
    expect(levels("easy", 10)).toEqual({ easy: 6, medium: 4 });
    expect(levels("easy", 15)).toEqual({ easy: 6, medium: 6, hard: 3 });
    expect(levels("medium", 10)).toEqual({ medium: 6, easy: 4 });
    expect(levels("hard", 10)).toEqual({ hard: 6, medium: 4 });
    expect(levels("insane", 10)).toEqual({ insane: 6, hard: 4 });
    // Someone nobody has set yet plays as medium.
    const unset = graded.map((p) =>
      p.difficulty === "medium" ? { ...p, difficulty: undefined } : p,
    );
    expect(levels("medium", 6, unset)).toEqual({ unset: 6 });
    expect(levels("easy", 10, unset)).toEqual({ easy: 6, unset: 4 });
  });

  it("never shows someone who is in two categories twice", () => {
    const [someone] = WHOSE_EYES_PEOPLE;
    const twin = { ...someone!, id: "whose-eyes-up-twin", topic: "gospel" };
    expect(drawWhoseEyes([], 15, 1, {}, [someone!, twin])).toHaveLength(1);
  });
});
