import {
  SAY_WHAT_CHOICES,
  SAY_WHAT_PUZZLE_TYPES,
  SAY_WHAT_ROUNDS,
  SAY_WHAT_TYPES,
  answerKey,
  levelPlan,
  matchesAnswer,
  wordLengths,
} from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { SAY_WHAT_FILES, SAY_WHAT_PUZZLES, drawContent, drawSayWhatPuzzles } from "./index";

describe("say what? puzzles", () => {
  it("has at least 120 puzzles, and at least 60 per type, balanced across all levels", () => {
    expect(SAY_WHAT_PUZZLES.length).toBeGreaterThanOrEqual(120);
    for (const type of SAY_WHAT_PUZZLE_TYPES) {
      const mine = SAY_WHAT_PUZZLES.filter((p) => p.type === type);
      expect(mine.length, type).toBeGreaterThanOrEqual(60);
      for (const level of ["easy", "medium", "hard"]) {
        expect(
          mine.filter((p) => p.level === level).length,
          `${type} ${level}`,
        ).toBeGreaterThanOrEqual(20);
      }
    }
    expect(Object.keys(SAY_WHAT_FILES).sort()).toEqual([...SAY_WHAT_PUZZLE_TYPES].sort());
  });

  it("has unique IDs, no duplicate answers/aliases, and every answer matches itself", () => {
    expect(new Set(SAY_WHAT_PUZZLES.map((p) => p.id)).size).toBe(SAY_WHAT_PUZZLES.length);
    const owner = new Map<string, string>();
    for (const p of SAY_WHAT_PUZZLES) {
      for (const form of [p.answer, ...p.aliases]) {
        const key = answerKey(form);
        expect(owner.get(key) ?? p.id, `${form} in ${p.id}`).toBe(p.id);
        owner.set(key, p.id);
      }
      expect(matchesAnswer(p.answer, [p.answer, ...p.aliases]), p.id).toBe(true);
      expect(p.how.trim(), p.id).toBe(p.how);
    }
  });

  it("never gives away the exact answer in a gibberish clue", () => {
    for (const p of SAY_WHAT_PUZZLES) {
      if (p.type !== "gibberish") continue;
      expect(answerKey(p.clue), p.id).not.toBe(answerKey(p.answer));
    }
  });

  it("gives every answer a valid word-length shape for Medium", () => {
    for (const p of SAY_WHAT_PUZZLES) {
      const words = wordLengths(p.answer);
      expect(words.length, p.id).toBeGreaterThan(0);
      expect(words.every((n) => n > 0)).toBe(true);
    }
  });
});

describe("drawSayWhatPuzzles", () => {
  it("draws a distinct puzzle per round for the longest game in every type and level", () => {
    const rounds = SAY_WHAT_ROUNDS[SAY_WHAT_ROUNDS.length - 1]!;
    for (const { id } of SAY_WHAT_TYPES) {
      for (const level of ["easy", "medium", "hard", "auto"] as const) {
        const drawn = drawSayWhatPuzzles(id, levelPlan(level, rounds), 11);
        expect(drawn, `${id} ${level}`).toHaveLength(rounds);
        expect(new Set(drawn.map((p) => p.id)).size).toBe(rounds);
        if (id !== "mixed") expect(drawn.every((p) => p.type === id)).toBe(true);
      }
    }
  });

  it("gives three wrong answers from the same type, never another round's or the right one", () => {
    const drawn = drawSayWhatPuzzles("mixed", levelPlan("easy", 15), 7);
    const answers = new Set(drawn.map((p) => p.answer));
    for (const p of drawn) {
      expect(p.decoys, p.id).toHaveLength(SAY_WHAT_CHOICES - 1);
      expect(new Set(p.decoys).size).toBe(p.decoys.length);
      for (const decoy of p.decoys) {
        expect(answers.has(decoy), decoy).toBe(false);
        expect(matchesAnswer(decoy, [p.answer, ...p.aliases]), decoy).toBe(false);
        expect(SAY_WHAT_PUZZLES.find((o) => o.answer === decoy)?.type).toBe(p.type);
      }
    }
  });

  it("follows the level plan, is deterministic per seed, avoids recent puzzles, and routes via drawContent", () => {
    const plan = levelPlan("auto", 10);
    const drawn = drawSayWhatPuzzles("mixed", plan, 5);
    expect(drawn.map((p) => p.level)).toEqual(plan);
    expect(drawSayWhatPuzzles("mixed", plan, 5)).toEqual(drawn);
    const again = drawSayWhatPuzzles("mixed", plan, 5, { recent: drawn.map((p) => p.id) });
    expect(again.some((p) => drawn.some((d) => d.id === p.id))).toBe(false);

    const viaContent = drawContent(
      { kind: "say-what-puzzles", type: "gibberish", levels: ["easy", "hard"] },
      3,
    );
    expect(viaContent).toHaveLength(2);
  });
});
