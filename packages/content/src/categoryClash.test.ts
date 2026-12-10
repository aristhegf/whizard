import { answerKey, firstLetter, matchesAnswer } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import {
  CATEGORY_CLASH_MIN_ANSWERS,
  CATEGORY_LISTS,
  drawCategoryClash,
  drawContent,
  fairLetters,
} from "./index";

const LISTS = Object.values(CATEGORY_LISTS);

describe("category lists for Category Clash", () => {
  it("has at least 30 categories, Nigerian and African ones among them", () => {
    expect(LISTS.length).toBeGreaterThanOrEqual(30);
    expect(LISTS.filter((l) => l.pack === "naija").length).toBeGreaterThanOrEqual(6);
    for (const pack of ["everyday", "naija", "world", "fun"]) {
      expect(
        LISTS.some((l) => l.pack === pack),
        pack,
      ).toBe(true);
    }
  });

  it("gives every category plenty of fair letters, and some rare answers", () => {
    for (const list of LISTS) {
      // Nigerian states have only 37 to share, so 5 is as many as they can.
      expect(fairLetters(list).length, list.id).toBeGreaterThanOrEqual(5);
      expect(
        list.answers.some((a) => a.rare),
        list.id,
      ).toBe(true);
      expect(
        list.answers.some((a) => !a.rare),
        list.id,
      ).toBe(true);
    }
  });

  it("never has the same answer or alias twice in a category, and each one matches itself", () => {
    for (const list of LISTS) {
      const keys = list.answers.flatMap((a) => [a.answer, ...a.aliases]).map(answerKey);
      expect(new Set(keys).size, list.id).toBe(keys.length);
      for (const a of list.answers) {
        expect(matchesAnswer(a.answer, [a.answer, ...a.aliases]), a.answer).toBe(true);
        expect(firstLetter(a.answer), a.answer).toMatch(/^[a-z]$/);
      }
    }
  });

  it("has every category with a prompt that reads before 'beginning with'", () => {
    for (const list of LISTS) expect(list.prompt, list.id).toMatch(/^(A|An|Something) /);
  });
});

describe("drawCategoryClash", () => {
  it("gives one category and fair letter per round, no category twice in a game", () => {
    for (const pack of ["mixed", "everyday", "naija", "world", "fun"] as const) {
      const rounds = drawCategoryClash(pack, 5, false, 3);
      expect(rounds, pack).toHaveLength(5);
      expect(new Set(rounds.map((r) => r.categoryId)).size).toBe(5);
      for (const r of rounds) {
        expect(r.answers.length).toBeGreaterThanOrEqual(CATEGORY_CLASH_MIN_ANSWERS);
        expect(r.answers.every((a) => firstLetter(a.answer) === r.letter.toLowerCase())).toBe(true);
        if (pack !== "mixed") expect(CATEGORY_LISTS[r.categoryId]!.pack).toBe(pack);
      }
    }
  });

  it("solo climbs: broad categories and common letters first, narrow ones later", () => {
    const rounds = drawCategoryClash("mixed", 15, true, 8);
    const level = (i: number) => CATEGORY_LISTS[rounds[i]!.categoryId]!.level;
    expect(level(0)).toBe(1);
    expect(level(14)).toBe(3);
    const first = rounds[0]!;
    const last = rounds[14]!;
    expect(first.answers.length).toBeGreaterThanOrEqual(last.answers.length);
  });

  it("is the same for the same seed, avoids recent categories, and is reached through drawContent", () => {
    const a = drawCategoryClash("mixed", 5, false, 11);
    expect(drawCategoryClash("mixed", 5, false, 11)).toEqual(a);
    const b = drawCategoryClash("mixed", 5, false, 11, { recent: a.map((r) => r.id) });
    expect(b.some((r) => a.some((x) => x.id === r.id))).toBe(false);
    const c = drawContent({ kind: "category-clash", pack: "naija", rounds: 3, solo: false }, 2);
    expect(c).toHaveLength(3);
  });
});
