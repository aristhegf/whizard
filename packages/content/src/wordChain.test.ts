import { WORD_CHAIN_PACKS, chainKey } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import {
  CATEGORY_LISTS,
  WORD_CHAIN_STARTERS,
  drawContent,
  drawWordChain,
  loadEnglishWords,
} from "./index";

describe("category lists", () => {
  it("has a deep list for every Word Chain pack, no answer twice", () => {
    for (const { id } of WORD_CHAIN_PACKS) {
      const list = CATEGORY_LISTS[id];
      expect(list, id).toBeDefined();
      expect(list!.answers.length, id).toBeGreaterThanOrEqual(90);
      const keys = list!.answers.flatMap((a) => [a.answer, ...a.aliases]).map(chainKey);
      expect(new Set(keys).size, id).toBe(keys.length);
    }
  });

  it("starts answers with most letters of the alphabet, so a chain can carry on", () => {
    for (const { id } of WORD_CHAIN_PACKS) {
      const letters = new Set(CATEGORY_LISTS[id]!.answers.map((a) => chainKey(a.answer)[0]));
      expect(letters.size, id).toBeGreaterThanOrEqual(18);
    }
  });
});

describe("the English word list", () => {
  it("knows ordinary words and every starter, and not nonsense", async () => {
    const words = await loadEnglishWords();
    for (const w of ["cat", "tiger", "rabbit", "turtle", "quiz", "xylophone", "zebra"]) {
      expect(words.has(w), w).toBe(true);
    }
    for (const w of WORD_CHAIN_STARTERS) expect(words.has(w), w).toBe(true);
    expect(words.has("tzzzz")).toBe(false);
    expect(words.has("Cat")).toBe(false);
  });

  it("has plenty of words starting with every letter, so a chain is never stuck", async () => {
    const words = (await loadEnglishWords()) as Set<string>;
    const byLetter = new Map<string, number>();
    for (const w of words) if (w.length >= 3) byLetter.set(w[0]!, (byLetter.get(w[0]!) ?? 0) + 1);
    for (const letter of "abcdefghijklmnopqrstuvwxyz") {
      expect(byLetter.get(letter) ?? 0, letter).toBeGreaterThan(100);
    }
  });
});

describe("drawWordChain", () => {
  it("gives Last Letter a starter word, different by seed and avoiding recent ones", () => {
    const [first] = drawWordChain("last-letter", "animals", 1);
    expect(WORD_CHAIN_STARTERS).toContain(first!.starter);
    expect(first!.answers).toEqual([]);
    const again = drawWordChain("last-letter", "animals", 1, { recent: [first!.id] });
    expect(again[0]!.starter).not.toBe(first!.starter);
  });

  it("gives Category Chain one of its own answers to start from, and the list", () => {
    for (const { id } of WORD_CHAIN_PACKS) {
      const [item] = drawContent({ kind: "word-chain", mode: "category", pack: id }, 4) as {
        starter: string;
        answers: { answer: string }[];
      }[];
      expect(item!.answers.map((a) => a.answer)).toContain(item!.starter);
    }
  });
});
