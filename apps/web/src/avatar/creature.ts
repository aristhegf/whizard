import {
  CREATURE_FIELDS,
  isCreatureAvatar,
  type CreatureAvatar,
  type CreatureField,
} from "@whizard/protocol";
import { hex, MAIN_GREY, mix, type Layer } from "./layers";
import { NONE, PALETTES as SHARED, type Swatch } from "./parts";

// The Whizard creatures: what the avatar creator can put together, and how it's drawn. Every part
// is modelled on each head shape by scripts/avatar-art/creatures.js, so any mix fits. The art is
// /art/creature-parts/<head shape>/<part>/<option id>/: `front` is grey, in the colour the player picks, and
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
  /** Head shapes: how much higher than on the round one everything on top sits. */
  lift?: number;
  /** Shown together in the creator, under their own heading. */
  nigerian?: boolean;
}

export type CreatureCategory =
  | "shape"
  | "kind"
  | "pattern"
  | "cheeks"
  | "eyes"
  | "brows"
  | "mouth"
  | "glasses"
  | "hat"
  | "outfit";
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
const nigerian = (option: CreatureOption): CreatureOption => ({ ...option, nigerian: true });

export const CREATURE_PARTS: Record<CreatureCategory, readonly CreatureOption[]> = {
  shape: [
    { id: "wide", name: "Wide", files: [], lift: 6 },
    { id: "round", name: "Round", files: [], lift: 0 },
    { id: "square", name: "Square", files: [], lift: 42 },
  ],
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
    coloured("beanie", "Beanie", { top: 48, covers: true }),
    coloured("party", "Party hat", { top: -62, covers: true }),
    coloured("headphones", "Headphones", { top: 134 }),
    coloured("bow", "Bow", { top: 150 }),
    coloured("flowers", "Flowers", { top: 190 }),
    nigerian(coloured("gele", "Gele", { top: -20, covers: true })),
    nigerian(coloured("fila", "Fila", { top: 40, covers: true })),
    nigerian(coloured("hula", "Hausa cap", { top: 80, covers: true })),
    nigerian({ ...plain("okpu", "Okpu agu"), top: 0, covers: true }),
    nigerian({ ...plain("okuku", "Coral crown"), top: -50, covers: true }),
  ],
  outfit: [
    none,
    coloured("tee", "Whizard tee"),
    coloured("cape", "Cape"),
    coloured("collar", "High collar"),
    coloured("robe", "Star robe"),
    coloured("scarf", "Scarf"),
    coloured("bowtie", "Bow tie"),
    nigerian(coloured("agbada", "Agbada")),
    nigerian(coloured("isiagu", "Isiagu")),
    nigerian(coloured("kaftan", "Kaftan")),
    nigerian(coloured("ankara", "Ankara")),
    nigerian(coloured("coral", "Coral beads")),
  ],
};

// Colours are only ever added to the end.
const swatches = (list: [string, string][]): Swatch[] =>
  list.map(([name, colour], i) => ({ id: String(i), name, colour }));

/**
 * The creatures' colours, each with the richer one it turns in the shade and the brighter one in
 * the light, as on the Whizard characters: purple goes from violet to pink, orange from red to
 * yellow.
 */
const SKINS: readonly { name: string; shade: string; colour: string; light: string }[] = [
  { name: "Whizard purple", shade: "#3a0a9e", colour: "#8b3df5", light: "#f08cff" },
  { name: "Blue", shade: "#0a3ccf", colour: "#2f8dff", light: "#7fd8ff" },
  { name: "Orange", shade: "#f04a00", colour: "#ff9a1f", light: "#ffdc4a" },
  { name: "Pink", shade: "#d81f86", colour: "#ff6fb5", light: "#ffc0e6" },
  { name: "Green", shade: "#077a4a", colour: "#35c04f", light: "#a6f25a" },
  { name: "Yellow", shade: "#f07c00", colour: "#ffc21f", light: "#fff07a" },
  { name: "Red", shade: "#a80f35", colour: "#f5394a", light: "#ff9a7a" },
  { name: "Teal", shade: "#05708f", colour: "#1fc2c0", light: "#8ff7dc" },
  { name: "Lime", shade: "#2f8f1a", colour: "#8fdc32", light: "#e4ff7a" },
  { name: "Indigo", shade: "#1a0f66", colour: "#4030c8", light: "#9a86ff" },
  { name: "Lilac", shade: "#7a4fe0", colour: "#b98cff", light: "#f2d4ff" },
  { name: "Cocoa", shade: "#5a2412", colour: "#a85a30", light: "#f0a868" },
  { name: "Cloud", shade: "#b9a6f0", colour: "#f3ecff", light: "#ffffff" },
  { name: "Midnight", shade: "#120a38", colour: "#3a2478", light: "#8f62e8" },
];

export const CREATURE_PALETTES: Record<CreaturePalette, readonly Swatch[]> = {
  skin: SKINS.map(({ name, colour }, i) => ({ id: String(i), name, colour })),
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
  shape: { category: "shape" },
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
  outfit: "tee",
  outfitColour: "0",
  background: "0",
  shape: "wide",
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

/** `colour`, darker, for eyebrows. */
const dark = (colour: string) =>
  `#${mix(hex(colour), [0, 0, 0], 0.25)
    .map((v) => Math.round(v).toString(16).padStart(2, "0"))
    .join("")}`;

/** The files that make up a creature, back to front. */
export function creatureLayers(creature: Creature): Layer[] {
  const layers: Layer[] = [];
  const shape = creatureOption("shape", creature.shape).id;
  const add = (folder: string, option: CreatureOption, tint: string) => {
    for (const file of option.files) {
      const layer: Layer = { src: `${BASE}/${shape}/${folder}/${file}.webp`, window: WINDOW };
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
  part("brows", dark(SKINS.find((s) => s.colour === skin)!.shade));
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
  const top = Math.min(head, hat.top ?? head) - creatureOption("shape", creature.shape).lift!;
  const bottom = 1000;
  const size = Math.min(1260, Math.max(1010, (bottom - top) / 0.93));
  return { x: 512 - size / 2, y: bottom - size, size };
}

/**
 * Colours a grey part along a ramp, from shade through the colour itself to light. Unlike
 * `tintTable`, neither end goes grey: a creature's colour has its own, and a cloth's are a deeper
 * and a brighter version of it.
 */
export function creatureTable(colour: string): Uint8ClampedArray {
  const main = hex(colour);
  const skin = SKINS.find((s) => s.colour === colour);
  const shade = skin ? hex(skin.shade) : main.map((v) => (v / 255) ** 1.7 * 255 * 0.34 + v * 0.06);
  const light = skin ? hex(skin.light) : mix(main, [255, 255, 255], 0.36);
  const table = new Uint8ClampedArray(256 * 3);
  for (let grey = 0; grey < 256; grey++) {
    const rgb =
      grey <= SHADE_GREY
        ? mix([0, 0, 0], shade, 0.55 + (0.45 * grey) / SHADE_GREY)
        : grey <= MAIN_GREY
          ? mix(shade, main, (grey - SHADE_GREY) / (MAIN_GREY - SHADE_GREY))
          : grey <= LIGHT_GREY
            ? mix(main, light, (grey - MAIN_GREY) / (LIGHT_GREY - MAIN_GREY))
            : mix(light, [255, 255, 255], ((grey - LIGHT_GREY) / (255 - LIGHT_GREY)) * 0.7);
    table.set(rgb.map(Math.round), grey * 3);
  }
  return table;
}
const SHADE_GREY = 70;
const LIGHT_GREY = 225;
