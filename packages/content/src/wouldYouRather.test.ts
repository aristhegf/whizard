import { WOULD_YOU_RATHER_PACK_IDS } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { drawWouldYouRatherPrompts, WOULD_YOU_RATHER_PROMPTS } from "./index";

describe("Would You Rather content", () => {
  it("has at least 20 unique dilemmas in every pack", () => {
    const ids = new Set<string>();
    for (const pack of WOULD_YOU_RATHER_PACK_IDS) {
      const items = WOULD_YOU_RATHER_PROMPTS.filter((p) => p.pack === pack);
      expect(items.length).toBeGreaterThanOrEqual(20);
      for (const item of items) {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
      }
    }
  });

  it("draws the requested number of unique dilemmas deterministically", () => {
    const a = drawWouldYouRatherPrompts("classic", 10, 42);
    const b = drawWouldYouRatherPrompts("classic", 10, 42);
    expect(a).toEqual(b);
    expect(a).toHaveLength(10);
    expect(new Set(a.map((p) => p.id)).size).toBe(10);
  });
});
