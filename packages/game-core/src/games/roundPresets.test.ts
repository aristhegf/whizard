import { describe, expect, it } from "vitest";
import {
  DEFAULT_BLUFF_SETTINGS,
  DEFAULT_EMOJI_DECODER_SETTINGS,
  DEFAULT_HIGHER_LOWER_SETTINGS,
  DEFAULT_QUIZ_SETTINGS,
  DEFAULT_SAY_WHAT_SETTINGS,
  PRO_CUSTOM_ROUNDS_MAX,
  PRO_CUSTOM_ROUNDS_MIN,
  customRoundsSchema,
  usesCustomRounds,
} from "../index";

describe("Pro custom rounds", () => {
  it("accepts integers from 1 to 500 and rejects out-of-range or non-integers", () => {
    expect(customRoundsSchema.safeParse(PRO_CUSTOM_ROUNDS_MIN).success).toBe(true);
    expect(customRoundsSchema.safeParse(50).success).toBe(true);
    expect(customRoundsSchema.safeParse(100).success).toBe(true);
    expect(customRoundsSchema.safeParse(PRO_CUSTOM_ROUNDS_MAX).success).toBe(true);
    expect(customRoundsSchema.safeParse(0).success).toBe(false);
    expect(customRoundsSchema.safeParse(-5).success).toBe(false);
    expect(customRoundsSchema.safeParse(501).success).toBe(false);
    expect(customRoundsSchema.safeParse(12.5).success).toBe(false);
  });

  it("flags counts outside free presets as Pro custom rounds", () => {
    expect(usesCustomRounds("quiz", DEFAULT_QUIZ_SETTINGS)).toBe(false);
    expect(usesCustomRounds("quiz", { ...DEFAULT_QUIZ_SETTINGS, count: 20 })).toBe(false);
    expect(usesCustomRounds("quiz", { ...DEFAULT_QUIZ_SETTINGS, count: 50 })).toBe(true);

    expect(usesCustomRounds("emoji-decoder", DEFAULT_EMOJI_DECODER_SETTINGS)).toBe(false);
    expect(
      usesCustomRounds("emoji-decoder", { ...DEFAULT_EMOJI_DECODER_SETTINGS, rounds: 100 }),
    ).toBe(true);

    expect(usesCustomRounds("say-what", DEFAULT_SAY_WHAT_SETTINGS)).toBe(false);
    expect(usesCustomRounds("say-what", { ...DEFAULT_SAY_WHAT_SETTINGS, rounds: 500 })).toBe(true);

    // Bluff Master "own" mode and Higher or Lower "endless" mode don't use rounds.
    expect(
      usesCustomRounds("bluff-master", { ...DEFAULT_BLUFF_SETTINGS, mode: "own", rounds: 50 }),
    ).toBe(false);
    expect(
      usesCustomRounds("higher-lower", {
        ...DEFAULT_HIGHER_LOWER_SETTINGS,
        mode: "endless",
        rounds: 50,
      }),
    ).toBe(false);
    // Games without round counts never trigger custom rounds.
    expect(usesCustomRounds("jigsaw", { rounds: 50 })).toBe(false);
  });
});
