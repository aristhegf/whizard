import { PREDICT_ME_PACK_IDS } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { drawPredictMePrompts, PREDICT_ME_PROMPTS } from "./index";

describe("Predict Me content", () => {
  it("has at least 20 unique prompts in every pack", () => {
    const ids = new Set<string>();
    for (const pack of PREDICT_ME_PACK_IDS) {
      const items = PREDICT_ME_PROMPTS.filter((p) => p.pack === pack);
      expect(items.length).toBeGreaterThanOrEqual(20);
      for (const item of items) {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
      }
    }
  });

  it("draws unique prompts deterministically", () => {
    const a = drawPredictMePrompts("couples", 8, 99);
    const b = drawPredictMePrompts("couples", 8, 99);
    expect(a).toEqual(b);
    expect(a).toHaveLength(8);
  });
});
