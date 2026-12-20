import { describe, expect, it } from "vitest";
import { seededRng } from "../../random";
import {
  generatePattern,
  PATTERNS_COUNTDOWN_MS,
  PATTERNS_REVEAL_MS,
  patternsGame,
} from "./patterns";
import { DEFAULT_PATTERNS_SETTINGS } from "./settings";

const T0 = 20_000;

describe("patternsGame", () => {
  it("generates valid 4-unique-choice puzzles across all difficulty levels", () => {
    const rng = seededRng(12345);
    for (const level of ["easy", "medium", "hard"] as const) {
      for (let i = 0; i < 30; i++) {
        const p = generatePattern(level, rng);
        expect(p.sequence).toHaveLength(5);
        expect(p.choices).toHaveLength(4);
        expect(new Set(p.choices).size).toBe(4);
        expect(p.answerIndex).toBeGreaterThanOrEqual(0);
        expect(p.answerIndex).toBeLessThan(4);
        expect(p.rule.length).toBeGreaterThan(4);
      }
    }
  });

  it("plays solo to completion, awards speed + streak points, and finishes cleanly", () => {
    let state = patternsGame.setup({
      settings: { ...DEFAULT_PATTERNS_SETTINGS, rounds: 5 },
      content: null,
      players: [{ id: "p1", nickname: "Ada" }],
      seed: 77,
      now: T0,
    });
    expect(patternsGame.viewFor(state, "p1").stage.kind).toBe("countdown");

    let now = T0 + PATTERNS_COUNTDOWN_MS;
    state = patternsGame.tick(state, now);

    for (let r = 0; r < 5; r++) {
      const v = patternsGame.viewFor(state, "p1");
      expect(v.stage.kind).toBe("play");
      const answerIndex = state.puzzles[r]!.answerIndex;
      state = patternsGame.onAction(
        state,
        "p1",
        { type: "pick", index: answerIndex },
        now + 500,
      ) as typeof state;
      const rev = patternsGame.viewFor(state, "p1");
      expect(rev.stage.kind).toBe("reveal");
      expect(rev.myPick?.correct).toBe(true);
      now += 500 + PATTERNS_REVEAL_MS;
      state = patternsGame.tick(state, now);
    }

    expect(patternsGame.isFinished(state)).toBe(true);
    const done = patternsGame.viewFor(state, "p1");
    expect(done.me?.correct).toBe(5);
    expect(done.me?.bestStreak).toBe(5);
    expect(done.me?.points).toBeGreaterThan(4000);
  });
});
