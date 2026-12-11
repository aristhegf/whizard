import {
  EMOJI_DECODER_CATEGORIES,
  EMOJI_DECODER_CHOICES,
  EMOJI_DECODER_ROUNDS,
  EMOJI_PUZZLE_CATEGORIES,
  answerKey,
  levelPlan,
  matchesAnswer,
  wordLengths,
} from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { EMOJI_FILES, EMOJI_PUZZLES, drawContent, drawEmojiPuzzles } from "./index";

/**
 * Code points of emojis added after Unicode 13.0 (Emoji 14 onwards), which older Android phones
 * show as empty boxes. Unicode 13.1's additions are all ZWJ sequences, refused separately.
 */
const AFTER_UNICODE_13: [number, number][] = [
  [0x1f6dc, 0x1f6df],
  [0x1f7f0, 0x1f7f0],
  [0x1f979, 0x1f979],
  [0x1f9cc, 0x1f9cc],
  [0x1fa75, 0x1fa77],
  [0x1fa7b, 0x1fa7f],
  [0x1fa87, 0x1fa8f],
  [0x1faa9, 0x1faaf],
  [0x1fab7, 0x1fabf],
  [0x1fac3, 0x1facf],
  [0x1fad7, 0x1fadf],
  [0x1fae0, 0x1faff],
];

/**
 * Emojis that look different enough between platforms to change a puzzle's meaning: the pistol
 * is a water gun on some phones and a revolver on others.
 */
const LOOKS_DIFFERENT = new Set([0x1f52b]);

/**
 * ZWJ sequences let through one by one: each is from Emoji 12.1 or earlier and shows as one
 * picture on every current phone. 👩‍🦳 is the "hair" in Port Harcourt (port + hair + court).
 */
const ALLOWED_SEQUENCES = ["👩\u200d🦳"];

function emojiProblems(emojis: string): string[] {
  const problems: string[] = [];
  for (const sequence of ALLOWED_SEQUENCES) emojis = emojis.split(sequence).join("");
  for (const char of emojis) {
    const cp = char.codePointAt(0)!;
    if (cp === 0x200d) problems.push("a ZWJ sequence (Unicode 13.1+ or uneven support)");
    if (cp >= 0x1f1e6 && cp <= 0x1f1ff) problems.push("a flag, shown as letters on Windows");
    if (cp >= 0x1f3fb && cp <= 0x1f3ff) problems.push("a skin-tone modifier");
    if (cp >= 0xe0020 && cp <= 0xe007f) problems.push("a tag sequence flag");
    if (AFTER_UNICODE_13.some(([lo, hi]) => cp >= lo && cp <= hi)) {
      problems.push(`U+${cp.toString(16)} is newer than Unicode 13`);
    }
    if (LOOKS_DIFFERENT.has(cp)) problems.push(`U+${cp.toString(16)} looks different by platform`);
    if (/[A-Za-z]/.test(char)) problems.push("letters, not emojis");
  }
  return problems;
}

describe("emoji decoder puzzles", () => {
  it("has at least 200 puzzles, and at least 30 in every category, with every level", () => {
    expect(EMOJI_PUZZLES.length).toBeGreaterThanOrEqual(200);
    for (const category of EMOJI_PUZZLE_CATEGORIES) {
      const mine = EMOJI_PUZZLES.filter((p) => p.category === category);
      expect(mine.length, category).toBeGreaterThanOrEqual(30);
      for (const level of ["easy", "medium", "hard"]) {
        expect(
          mine.filter((p) => p.level === level).length,
          `${category} ${level}`,
        ).toBeGreaterThan(5);
      }
    }
    expect(Object.keys(EMOJI_FILES).sort()).toEqual([...EMOJI_PUZZLE_CATEGORIES].sort());
  });

  it("uses only emojis from Unicode 13 or earlier that look the same everywhere", () => {
    for (const p of EMOJI_PUZZLES) {
      expect(emojiProblems(p.emojis), `${p.id} ${p.emojis}`).toEqual([]);
    }
    expect(emojiProblems("🦁👑")).toEqual([]);
    expect(emojiProblems("🫠")).toHaveLength(1);
    expect(emojiProblems("🇳🇬").length).toBeGreaterThan(0);
    expect(emojiProblems("❤️‍🔥").length).toBeGreaterThan(0);
  });

  it("has unique IDs and no answer twice, and every answer passes its own check", () => {
    expect(new Set(EMOJI_PUZZLES.map((p) => p.id)).size).toBe(EMOJI_PUZZLES.length);
    const owner = new Map<string, string>();
    for (const p of EMOJI_PUZZLES) {
      for (const form of [p.answer, ...p.aliases]) {
        const key = answerKey(form);
        expect(owner.get(key) ?? p.id, `${form} in ${p.id}`).toBe(p.id);
        owner.set(key, p.id);
      }
      expect(matchesAnswer(p.answer, [p.answer, ...p.aliases]), p.id).toBe(true);
      expect(p.how.trim(), p.id).toBe(p.how);
    }
  });

  it("never has two emoji strings alike within a category", () => {
    for (const category of EMOJI_PUZZLE_CATEGORIES) {
      const emojis = EMOJI_PUZZLES.filter((p) => p.category === category).map((p) => p.emojis);
      expect(new Set(emojis).size, category).toBe(emojis.length);
    }
  });

  it("gives every answer a letter count Medium can show", () => {
    for (const p of EMOJI_PUZZLES) {
      const words = wordLengths(p.answer);
      expect(words.length, p.id).toBeGreaterThan(0);
      expect(words.every((n) => n > 0)).toBe(true);
    }
  });
});

describe("drawEmojiPuzzles", () => {
  it("draws a different puzzle for every round of the longest game, in every category", () => {
    const rounds = EMOJI_DECODER_ROUNDS[EMOJI_DECODER_ROUNDS.length - 1]!;
    for (const { id } of EMOJI_DECODER_CATEGORIES) {
      for (const level of ["easy", "medium", "hard", "auto"] as const) {
        const drawn = drawEmojiPuzzles(id, levelPlan(level, rounds), 9);
        expect(drawn, `${id} ${level}`).toHaveLength(rounds);
        expect(new Set(drawn.map((p) => p.id)).size).toBe(rounds);
        if (id !== "mixed") expect(drawn.every((p) => p.category === id)).toBe(true);
      }
    }
  });

  it("gives three wrong answers from the same category, none another round's or the right one", () => {
    const drawn = drawEmojiPuzzles("mixed", levelPlan("easy", 15), 4);
    const answers = new Set(drawn.map((p) => p.answer));
    for (const p of drawn) {
      expect(p.decoys, p.id).toHaveLength(EMOJI_DECODER_CHOICES - 1);
      expect(new Set(p.decoys).size).toBe(p.decoys.length);
      for (const decoy of p.decoys) {
        expect(answers.has(decoy), decoy).toBe(false);
        expect(matchesAnswer(decoy, [p.answer, ...p.aliases]), decoy).toBe(false);
        expect(EMOJI_PUZZLES.find((o) => o.answer === decoy)?.category).toBe(p.category);
      }
    }
  });

  it("follows the level plan, is the same for the same seed, and avoids recent puzzles", () => {
    const plan = levelPlan("auto", 10);
    const drawn = drawEmojiPuzzles("mixed", plan, 3);
    expect(drawn.map((p) => p.level)).toEqual(plan);
    expect(drawEmojiPuzzles("mixed", plan, 3)).toEqual(drawn);
    const again = drawEmojiPuzzles("mixed", plan, 3, { recent: drawn.map((p) => p.id) });
    expect(again.some((p) => drawn.some((d) => d.id === p.id))).toBe(false);
  });

  it("is reached through drawContent", () => {
    const drawn = drawContent(
      { kind: "emoji-puzzles", category: "naija", levels: ["easy", "hard"] },
      5,
    );
    expect(drawn).toHaveLength(2);
  });
});
