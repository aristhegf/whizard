import { BLUFF_TOPICS } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import { BLUFF_SETS, drawBluffSets, drawContent } from "./index";
import { normalize } from "./quality";

describe("bluff master sets", () => {
  it("has at least 200 sets, with plenty in every topic", () => {
    expect(BLUFF_SETS.length).toBeGreaterThanOrEqual(200);
    for (const { id } of BLUFF_TOPICS) {
      if (id === "mixed") continue;
      expect(BLUFF_SETS.filter((s) => s.topic === id).length, id).toBeGreaterThanOrEqual(25);
    }
  });

  it("gives every statement a note, and every lie a source for its correction", () => {
    for (const set of BLUFF_SETS) {
      for (const s of [...set.truths, set.lie]) {
        expect(s.text.trim(), set.id).toBe(s.text);
        expect(s.note.trim().length, set.id).toBeGreaterThan(7);
        expect(/[.!?]$/.test(s.text), `${set.id}: ${s.text}`).toBe(true);
      }
      expect(set.source.trim().length, set.id).toBeGreaterThan(2);
      // The correction says something new, not the lie again.
      expect(normalize(set.lie.note), set.id).not.toBe(normalize(set.lie.text));
    }
  });

  it("has unique ids, three different statements in a set, and no statement twice", () => {
    expect(new Set(BLUFF_SETS.map((s) => s.id)).size).toBe(BLUFF_SETS.length);
    const all = BLUFF_SETS.flatMap((s) => [...s.truths, s.lie].map((x) => normalize(x.text)));
    expect(new Set(all).size).toBe(all.length);
  });

  it("draws different sets, keeping to a topic or taking them in turn for Mixed", () => {
    const animals = drawBluffSets("animals", 15, 3);
    expect(animals).toHaveLength(15);
    expect(new Set(animals.map((s) => s.id)).size).toBe(15);
    expect(animals.every((s) => s.topic === "animals")).toBe(true);
    const mixed = drawBluffSets("mixed", 14, 3);
    expect(new Set(mixed.map((s) => s.topic)).size).toBe(7);
    expect(drawContent({ kind: "bluff-sets", topic: "nigeria", count: 5 }, 1)).toHaveLength(5);
  });
});
