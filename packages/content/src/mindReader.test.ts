import {
  MIND_READER_CLUES,
  MIND_READER_ROUNDS,
  MIND_READER_SECRET_TOPICS,
  MIND_READER_TOPICS,
  answerKey,
  levelPlan,
  matchesAnswer,
  normalizeAnswer,
} from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { MIND_READER_FILES, MIND_READER_SECRETS, drawContent, drawMindReader } from "./index";

describe("mind reader secrets", () => {
  it("has at least 150 secrets, and at least 30 in every topic, with every level", () => {
    expect(MIND_READER_SECRETS.length).toBeGreaterThanOrEqual(150);
    for (const topic of MIND_READER_SECRET_TOPICS) {
      const mine = MIND_READER_SECRETS.filter((s) => s.topic === topic);
      expect(mine.length, topic).toBeGreaterThanOrEqual(30);
      for (const level of ["easy", "medium", "hard"]) {
        expect(mine.filter((s) => s.level === level).length, `${topic} ${level}`).toBeGreaterThan(
          5,
        );
      }
    }
    expect(Object.keys(MIND_READER_FILES).sort()).toEqual([...MIND_READER_SECRET_TOPICS].sort());
  });

  it("has unique IDs, and no answer twice anywhere", () => {
    expect(new Set(MIND_READER_SECRETS.map((s) => s.id)).size).toBe(MIND_READER_SECRETS.length);
    const owner = new Map<string, string>();
    for (const s of MIND_READER_SECRETS) {
      for (const form of [s.answer, ...s.aliases]) {
        const key = answerKey(form);
        expect(owner.get(key) ?? s.id, `${form} in ${s.id}`).toBe(s.id);
        owner.set(key, s.id);
      }
    }
  });

  it("gives five different clues, none of which says the answer or an alias", () => {
    for (const s of MIND_READER_SECRETS) {
      expect(s.clues, s.id).toHaveLength(MIND_READER_CLUES);
      expect(new Set(s.clues.map(normalizeAnswer)).size, s.id).toBe(MIND_READER_CLUES);
      for (const clue of s.clues) {
        const text = ` ${normalizeAnswer(clue)} `;
        for (const form of [s.answer, ...s.aliases]) {
          expect(text.includes(` ${normalizeAnswer(form)} `), `${s.id}: "${clue}"`).toBe(false);
        }
        expect(clue.trim(), s.id).toBe(clue);
        expect(clue, s.id).toMatch(/[.!?'’]$/);
      }
      expect(matchesAnswer(s.answer, [s.answer, ...s.aliases]), s.id).toBe(true);
    }
  });

  it("starts every secret with a vague first clue", () => {
    for (const s of MIND_READER_SECRETS) {
      expect(s.clues[0]!.length, s.id).toBeLessThanOrEqual(40);
    }
  });

  it("names no private person", () => {
    // Secrets are things, places, food and animals; facts may name public figures only.
    const banned = /\b(my|your) (friend|neighbour|mum|dad)\b/i;
    for (const s of MIND_READER_SECRETS) {
      expect(`${s.clues.join(" ")} ${s.fact}`, s.id).not.toMatch(banned);
    }
  });
});

describe("drawMindReader", () => {
  it("draws a different secret for every round of the longest game, in every topic", () => {
    for (const { id } of MIND_READER_TOPICS) {
      for (const level of ["easy", "medium", "hard", "auto"] as const) {
        const rounds = MIND_READER_ROUNDS[MIND_READER_ROUNDS.length - 1]!;
        const drawn = drawMindReader(id, levelPlan(level, rounds), 7);
        expect(drawn, `${id} ${level}`).toHaveLength(rounds);
        expect(new Set(drawn.map((s) => s.id)).size).toBe(rounds);
        if (id !== "mixed") expect(drawn.every((s) => s.topic === id)).toBe(true);
      }
    }
  });

  it("follows the level plan, is the same for the same seed, and avoids recent secrets", () => {
    const plan = levelPlan("auto", 10);
    const drawn = drawMindReader("mixed", plan, 3);
    expect(drawn.map((s) => s.level)).toEqual(plan);
    expect(drawMindReader("mixed", plan, 3)).toEqual(drawn);
    const again = drawMindReader("mixed", plan, 3, { recent: drawn.map((s) => s.id) });
    expect(again.some((s) => drawn.some((d) => d.id === s.id))).toBe(false);
  });

  it("is reached through drawContent", () => {
    const drawn = drawContent(
      { kind: "mind-reader-secrets", topic: "africa", levels: ["easy", "hard"] },
      5,
    );
    expect(drawn).toHaveLength(2);
  });
});
