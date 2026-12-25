import {
  CREATURE_FIELDS,
  isCreatureAvatar,
  type CreatureAvatar,
  type CreatureField,
} from "@whizard/protocol";
import { hex, HIGHLIGHT_GREY, MAIN_GREY, mix, type Layer } from "./layers";
import { NONE, PALETTES as SHARED, type Swatch } from "./parts";

// The Whizard creatures: what the avatar creator can put together, and how it's drawn. Every part
// is modelled on the same head by scripts/avatar-art/creatures.js, so any mix fits. The art is
// /art/creature-parts/<part>/<option id>/: `front` is grey, in the colour the player picks, and
// `details` has its own colours and the shadows it casts. A new option needs a line here and its
// shape there.

export interface CreatureOption {
  /** Goes in the avatar code, so never rename one: lowercase letters, digits and hyphens. */
  id: string;
  name: string;
  files: readonly ("front" | "details")[];
  /** Takes the colour the player picks for it. */
  coloured?: boolean;
  /** How high it reaches on the grid, for kinds and hats. */
  top?: number;
  /** Hats that cover the head: horns and the like are tucked away under them. */
  covers?: boolean;
  /** Kinds with something on top to tuck away, and how high they reach without it. */
  tuckedTop?: number;
}

export type CreatureCategory =
  "kind" | "pattern" | "cheeks" | "eyes" | "brows" | "mouth" | "glasses" | "hat" | "outfit";
export type CreaturePalette = "skin" | "eyes" | "clothes" | "background";

const none: CreatureOption = { id: NONE, name: "None", files: [] };
const plain = (id: string, name: string): CreatureOption => ({ id, name, files: ["details"] });
const both = (id: string, name: string, extra: Partial<CreatureOption> = {}): CreatureOption => ({
  id,
  name,
  files: ["front", "details"],
  ...extra,
});
const coloured = (id: string, name: string, extra: Partial<CreatureOption> = {}) =>
  both(id, name, { coloured: true, ...extra });

export const CREATURE_PARTS: Record<CreatureCategory, readonly CreatureOption[]> = {
  kind: [
    both("whizzy", "Whizzy", { top: 205 }),
    both("bear", "Bear", { top: 190 }),
    both("cat", "Cat", { top: 90 }),
    both("bunny", "Bunny", { top: -66 }),
    both("pup", "Pup", { top: 200 }),
    both("dragon", "Dragon", { top: 100, tuckedTop: 100 }),
    both("unicorn", "Unicorn", { top: -6, tuckedTop: 116 }),
    both("martian", "Martian", { top: 32, tuckedTop: 112 }),
    both("elf", "Elf", { top: 205 }),
    both("ember", "Ember", { top: 48, tuckedTop: 205 }),
  ],
  pattern: [
    none,
    plain("belly", "Pale tummy"),
    plain("spots", "Spots"),
    plain("stripes", "Stripes"),
    plain("moon", "Moon"),
  ],
  cheeks: [
    none,
    plain("blush", "Rosy"),
    plain("freckles", "Freckles"),
    plain("stars", "Gold stars"),
  ],
  eyes: [
    plain("button", "Button"),
    coloured("big", "Big"),
    coloured("slit", "Cat eyes"),
    plain("starry", "Starry"),
    coloured("sleepy", "Sleepy"),
    plain("joy", "Joyful"),
    plain("wink", "Wink"),
  ],
  brows: [
    none,
    both("soft", "Soft"),
    both("bold", "Bold"),
    both("brave", "Brave"),
    both("worried", "Worried"),
    both("raised", "One up"),
  ],
  mouth: [
    plain("grin", "Big grin"),
    plain("smile", "Smile"),
    plain("cheer", "Cheer"),
    plain("smirk", "Smirk"),
    plain("kitty", "Kitty"),
    plain("cheeky", "Cheeky"),
    plain("cheese", "Cheese"),
    plain("gappy", "Gappy"),
    plain("fangs", "Fangs"),
    plain("wow", "Wow"),
    plain("hmm", "Hmm"),
  ],
  glasses: [
    none,
    plain("round", "Gold rounds"),
    plain("square", "Black frames"),
    plain("shades", "Shades"),
    plain("hearts", "Hearts"),
    plain("monocle", "Monocle"),
  ],
  hat: [
    none,
    coloured("wizard", "Wizard hat", { top: -138, covers: true }),
    { ...plain("crown", "Crown"), top: -33 },
    coloured("fila", "Fila", { top: 40, covers: true }),
    coloured("beanie", "Beanie", { top: 48, covers: true }),
    coloured("party", "Party hat", { top: -62, covers: true }),
    coloured("headphones", "Headphones", { top: 134 }),
    coloured("bow", "Bow", { top: 150 }),
    coloured("flowers", "Flowers", { top: 190 }),
  ],
  outfit: [
    none,
    coloured("cape", "Cape"),
    coloured("collar", "High collar"),
    coloured("robe", "Star robe"),
    coloured("scarf", "Scarf"),
    coloured("bowtie", "Bow tie"),
  ],
};

// Colours are only ever added to the end.
const swatches = (list: [string, string][]): Swatch[] =>
  list.map(([name, colour], i) => ({ id: String(i), name, colour }));

export const CREATURE_PALETTES: Record<CreaturePalette, readonly Swatch[]> = {
  skin: swatches([
    ["Whizard purple", "#8b46f0"],
    ["Blue", "#3f9bff"],
    ["Orange", "#ff9a3c"],
    ["Pink", "#ff86b8"],
    ["Green", "#3ccf7e"],
    ["Yellow", "#ffd447"],
    ["Red", "#ff5a3c"],
    ["Teal", "#35c4c0"],
    ["Lime", "#9be04a"],
    ["Indigo", "#4a4fd8"],
    ["Lilac", "#c9a6ff"],
    ["Cocoa", "#a8683f"],
    ["Cloud", "#f4f0ff"],
    ["Midnight", "#4b4266"],
  ]),
  eyes: swatches([
    ["Brown", "#8a4b20"],
    ["Blue", "#4aa8ff"],
    ["Green", "#35c48a"],
    ["Purple", "#8f5cf5"],
    ["Pink", "#e8478c"],
    ["Amber", "#f59a1f"],
  ]),
  clothes: SHARED.clothes,
  background: SHARED.background,
};

/** Where each part of a creature's code comes from. */
export const CREATURE_SOURCES: Record<
  CreatureField,
  { category: CreatureCategory } | { palette: CreaturePalette }
> = {
  kind: { category: "kind" },
  colour: { palette: "skin" },
  pattern: { category: "pattern" },
  cheeks: { category: "cheeks" },
  eyes: { category: "eyes" },
  eyeColour: { palette: "eyes" },
  brows: { category: "brows" },
  mouth: { category: "mouth" },
  glasses: { category: "glasses" },
  hat: { category: "hat" },
  hatColour: { palette: "clothes" },
  outfit: { category: "outfit" },
  outfitColour: { palette: "clothes" },
  background: { palette: "background" },
};

/** A creature: one option or colour id for each of its parts. */
export type Creature = Record<CreatureField, string>;

export const DEFAULT_CREATURE: Creature = {
  kind: "whizzy",
  colour: "0",
  pattern: NONE,
  cheeks: "blush",
  eyes: "button",
  eyeColour: "0",
  brows: "soft",
  mouth: "grin",
  glasses: NONE,
  hat: NONE,
  hatColour: "0",
  outfit: "cape",
  outfitColour: "0",
  background: "0",
};

export function creatureOption(category: CreatureCategory, id: string): CreatureOption {
  const options = CREATURE_PARTS[category];
  return options.find((o) => o.id === id) ?? options[0]!;
}

export function creatureSwatch(palette: CreaturePalette, id: string): Swatch {
  const list = CREATURE_PALETTES[palette];
  return list.find((s) => s.id === id) ?? list[0]!;
}

const choicesOf = (field: CreatureField): readonly { id: string }[] => {
  const source = CREATURE_SOURCES[field];
  return "category" in source ? CREATURE_PARTS[source.category] : CREATURE_PALETTES[source.palette];
};

export function encodeCreature(creature: Creature): CreatureAvatar {
  return `w2.${CREATURE_FIELDS.map((field) => creature[field]).join(".")}`;
}

/** The parts of a creature's code. Anything this version of the site doesn't know is the default. */
export function decodeCreature(code: string): Creature {
  const creature = { ...DEFAULT_CREATURE };
  if (!isCreatureAvatar(code)) return creature;
  const ids = code.split(".").slice(1);
  CREATURE_FIELDS.forEach((field, i) => {
    const id = ids[i];
    if (id !== undefined && choicesOf(field).some((o) => o.id === id)) creature[field] = id;
  });
  return creature;
}

/** How often a random creature gets each optional extra. */
const EXTRA_CHANCE: Partial<Record<CreatureField, number>> = {
  pattern: 0.45,
  cheeks: 0.7,
  brows: 0.8,
  glasses: 0.3,
  hat: 0.6,
  outfit: 0.9,
};

export function randomCreature(random: () => number = Math.random): Creature {
  const pick = (list: readonly { id: string }[]) => list[Math.floor(random() * list.length)]!.id;
  const creature = { ...DEFAULT_CREATURE };
  for (const field of CREATURE_FIELDS) {
    const chance = EXTRA_CHANCE[field];
    if (chance === undefined) creature[field] = pick(choicesOf(field));
    else
      creature[field] =
        random() < chance ? pick(choicesOf(field).filter((o) => o.id !== NONE)) : NONE;
  }
  return creature;
}

const BASE = "/art/creature-parts";
/** The part of the grid the art covers (WINDOW in scripts/avatar-art/creatures.js). */
const WINDOW = { x: -88, y: -190, size: 1200 };

/** `colour`, much darker, for eyebrows. */
const dark = (colour: string) =>
  `#${mix(hex(colour), [0, 0, 0], 0.78)
    .map((v) => Math.round(v).toString(16).padStart(2, "0"))
    .join("")}`;

/** The files that make up a creature, back to front. */
export function creatureLayers(creature: Creature): Layer[] {
  const layers: Layer[] = [];
  const add = (folder: string, option: CreatureOption, tint: string) => {
    for (const file of option.files) {
      const layer: Layer = { src: `${BASE}/${folder}/${file}.webp`, window: WINDOW };
      layers.push(file === "front" ? { ...layer, tint, table: creatureTable } : layer);
    }
  };
  const part = (category: CreatureCategory, tint: string) => {
    const option = creatureOption(category, creature[category]);
    add(`${category}/${option.id}`, option, tint);
  };
  const skin = creatureSwatch("skin", creature.colour).colour;
  const clothes = (id: string) => creatureSwatch("clothes", id).colour;
  const kind = creatureOption("kind", creature.kind);
  const hat = creatureOption("hat", creature.hat);
  const tucked = hat.covers && kind.tuckedTop !== undefined;

  add(`kind/${kind.id}${tucked ? "-tucked" : ""}`, kind, skin);
  part("pattern", skin);
  part("cheeks", skin);
  part("outfit", clothes(creature.outfitColour));
  part("mouth", skin);
  part("eyes", creatureSwatch("eyes", creature.eyeColour).colour);
  part("brows", dark(skin));
  // Hats are made for each kind, with its ears coming through.
  add(`hat/${hat.id}/${kind.id}`, hat, clothes(creature.hatColour));
  part("glasses", skin);
  return layers;
}

/** The square of the grid that fills the circle: closer in when there's nothing tall on top. */
export function creatureFrame(creature: Creature): { x: number; y: number; size: number } {
  const kind = creatureOption("kind", creature.kind);
  const hat = creatureOption("hat", creature.hat);
  const head = hat.covers ? (kind.tuckedTop ?? kind.top!) : kind.top!;
  const top = Math.min(head, hat.top ?? head);
  const bottom = 1000;
  const size = Math.min(1190, Math.max(950, (bottom - top) / 0.93));
  return { x: 512 - size / 2, y: bottom - size, size };
}

/**
 * Colours a grey part like `tintTable`, but with shadows that keep their colour instead of going
 * towards black, for skin and cloth that look lit from inside.
 */
export function creatureTable(colour: string): Uint8ClampedArray {
  const main = hex(colour);
  const shadow = main.map((v) => (v / 255) ** 1.7 * 255 * 0.34 + v * 0.06);
  const highlight = mix(main, [255, 255, 255], 0.55);
  const table = new Uint8ClampedArray(256 * 3);
  for (let grey = 0; grey < 256; grey++) {
    const rgb =
      grey <= MAIN_GREY
        ? mix(shadow, main, grey / MAIN_GREY)
        : grey <= HIGHLIGHT_GREY
          ? mix(main, highlight, (grey - MAIN_GREY) / (HIGHLIGHT_GREY - MAIN_GREY))
          : mix(highlight, [255, 255, 255], (grey - HIGHLIGHT_GREY) / (255 - HIGHLIGHT_GREY));
    table.set(rgb.map(Math.round), grey * 3);
  }
  return table;
}
