import { existsSync } from "node:fs";
import { AVATAR_IDS, CREATURE_FIELDS, isCreatureAvatar } from "@whizard/protocol";
import { describe, expect, it } from "vitest";
import {
  CREATURE_PALETTES,
  CREATURE_PARTS,
  creatureFrame,
  creatureLayers,
  creatureTable,
  decodeCreature,
  DEFAULT_CREATURE,
  encodeCreature,
  randomCreature,
  type Creature,
} from "./creature";
import { MAIN_GREY } from "./layers";
import { SAMPLE_ORDER, SAMPLES, sampleCode } from "./samples";

const creature = (change: Partial<Creature>): Creature => ({ ...DEFAULT_CREATURE, ...change });
const srcs = (change: Partial<Creature>) => creatureLayers(creature(change)).map((l) => l.src);

describe("creature codes", () => {
  it("round-trips, and every code is one the server accepts", () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 200; i++) {
      const c = randomCreature(random);
      expect(isCreatureAvatar(encodeCreature(c))).toBe(true);
      expect(decodeCreature(encodeCreature(c))).toEqual(c);
    }
  });

  it("draws parts it doesn't know, or that a code leaves out, as the default", () => {
    const code = encodeCreature(creature({ kind: "yeti", colour: "99", mouth: "fangs" }));
    expect(decodeCreature(code)).toEqual(creature({ mouth: "fangs" }));
    expect(decodeCreature("w2.cat")).toEqual(creature({ kind: "cat" }));
    expect(decodeCreature("w1.classic.4")).toEqual(DEFAULT_CREATURE);
  });

  it("has ids short enough for the code", () => {
    const options = [
      ...Object.values(CREATURE_PARTS).flat(),
      ...Object.values(CREATURE_PALETTES).flat(),
    ];
    for (const { id } of options) expect(id).toMatch(/^[a-z0-9-]{1,16}$/);
    expect(CREATURE_FIELDS.every((f) => f in DEFAULT_CREATURE)).toBe(true);
  });
});

describe("creature art", () => {
  it("is there for every option on every head shape, and every hat on every kind", () => {
    const missing = new Set<string>();
    const check = (change: Partial<Creature>) => {
      for (const src of srcs(change))
        if (!existsSync(new URL(`../../public${src}`, import.meta.url))) missing.add(src);
    };
    for (const { id: shape } of CREATURE_PARTS.shape) {
      for (const [category, options] of Object.entries(CREATURE_PARTS))
        for (const { id } of options) check({ shape, [category]: id });
      for (const kind of CREATURE_PARTS.kind)
        for (const hat of CREATURE_PARTS.hat) check({ shape, kind: kind.id, hat: hat.id });
    }
    expect([...missing]).toEqual([]);
  });
});

describe("ready-made avatars", () => {
  it("show off Nigerian clothes, a different set on each", () => {
    const outfits = CREATURE_PARTS.outfit.filter((o) => o.nigerian).map((o) => o.id);
    const worn = Object.values(SAMPLES).map((s) => s.outfit);
    expect(outfits.length).toBeGreaterThan(0);
    for (const id of outfits) expect(worn.filter((w) => w === id)).toHaveLength(1);
  });
});

describe("drawing a creature", () => {
  it("draws every part made for the head's shape", () => {
    for (const src of srcs({ shape: "square", hat: "crown", glasses: "round" }))
      expect(src).toMatch(/^\/art\/creature-parts\/square\//);
  });

  it("stacks the parts back to front", () => {
    const list = srcs({ hat: "wizard", glasses: "round", pattern: "spots" });
    const folders = [...new Set(list.map((s) => s.split("/")[4]))];
    expect(folders).toEqual([
      ...["kind", "pattern", "cheeks", "outfit", "mouth", "eyes", "brows", "hat", "glasses"],
    ]);
  });

  it("draws the hat made for its kind, and tucks a horn away only under hats that cover", () => {
    const wizard = srcs({ kind: "unicorn", hat: "wizard" });
    expect(wizard).toContain("/art/creature-parts/wide/hat/wizard/unicorn/front.webp");
    expect(wizard).toContain("/art/creature-parts/wide/kind/unicorn-tucked/front.webp");
    expect(srcs({ kind: "unicorn", hat: "crown" })).toContain(
      "/art/creature-parts/wide/kind/unicorn/front.webp",
    );
    expect(srcs({ kind: "cat", hat: "wizard" })).toContain(
      "/art/creature-parts/wide/kind/cat/front.webp",
    );
  });

  it("colours the grey parts in the player's colours, and leaves details alone", () => {
    const layers = creatureLayers(creature({ colour: "4", outfitColour: "1" }));
    const tint = (part: string) => layers.find((l) => l.src.includes(part))?.tint;
    expect(tint("kind/whizzy/front")).toBe(CREATURE_PALETTES.skin[4]!.colour);
    expect(tint("outfit/tee/front")).toBe(CREATURE_PALETTES.clothes[1]!.colour);
    expect(tint("outfit/tee/details")).toBeUndefined();
    const main = creatureTable("#3d8bff").slice(MAIN_GREY * 3, MAIN_GREY * 3 + 3);
    expect([...main]).toEqual([0x3d, 0x8b, 0xff]);
  });

  it("always fits what's on top of the head in the circle", () => {
    for (const { id: kind, top } of CREATURE_PARTS.kind) {
      for (const hat of CREATURE_PARTS.hat) {
        const frame = creatureFrame(creature({ kind, hat: hat.id }));
        if (hat.top !== undefined) expect(frame.y).toBeLessThan(hat.top);
        if (!hat.covers) expect(frame.y).toBeLessThan(top!);
      }
    }
  });
});

describe("the ready-made avatars", () => {
  it("are made only of parts and colours the creator has", () => {
    for (const id of AVATAR_IDS) expect(decodeCreature(sampleCode(id))).toEqual(SAMPLES[id]);
  });

  it("are all offered, once each", () => {
    expect([...SAMPLE_ORDER].sort()).toEqual([...AVATAR_IDS]);
  });

  it("are a mix: every kind, and plenty of colours and mouths", () => {
    const count = (field: keyof Creature) =>
      new Set(AVATAR_IDS.map((id) => SAMPLES[id][field])).size;
    expect(count("kind")).toBe(CREATURE_PARTS.kind.length);
    expect(count("shape")).toBe(CREATURE_PARTS.shape.length);
    expect(count("colour")).toBeGreaterThanOrEqual(10);
    expect(count("mouth")).toBeGreaterThanOrEqual(8);
  });
});
