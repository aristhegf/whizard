export const STAGE_WIDTH = 1600;
export const STAGE_HEIGHT = 900;

export type WorkshopViewpointId =
  "overview" | "workbench" | "bookshelf" | "potion-cabinet" | "treasure-chest" | "fireplace";

export interface RelicCatalogEntry {
  id: string;
  label: string;
  sprite: string;
  /** Aspect ratio (height / width) of the trimmed sprite WebP for crisp layout before load. */
  aspect: number;
  clue: string;
}

export interface HotspotDefinition {
  id: string;
  targetViewpoint: Exclude<WorkshopViewpointId, "overview">;
  label: string;
  /** Bounding box in 1600x900 stage coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Optional custom anchor (0..1 within hotspot box) for the floating inspection pill. */
  beaconX?: number;
  beaconY?: number;
}

export interface ContainerCoverDefinition {
  id: string;
  label: string;
  /** Pixel-aligned closed overlay WebP position & size in 1600x900 stage coordinates. */
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  mode: "morph" | "hinge-left" | "hinge-right";
  /** Clickable hitbox on the closed container in 1600x900 stage coordinates. */
  hitX: number;
  hitY: number;
  hitWidth: number;
  hitHeight: number;
}

export interface PlacedSceneObject {
  id: string;
  relicId: string;
  viewpoint: WorkshopViewpointId;
  isTarget: boolean;
  /** Center position in 1600x900 stage coordinates. */
  x: number;
  y: number;
  /** Rendered width in 1600x900 stage pixels (height derived from relic aspect). */
  width: number;
  /** Resting angle in degrees. */
  rotation: number;
  /** If set, object sits inside this container cavity and stays occluded until opened. */
  coverId?: string;
  /** Local ambient color-temperature & shadow integration CSS filter. */
  filter?: string;
  /** Directional ground contact shadow offset matching local light source. */
  shadowOffset?: string;
  /** Optional CSS clip-path to tuck bottom/side behind a rim or book edge. */
  clipPath?: string;
  /** Whether to render the grounded elliptical contact shadow underneath. */
  groundShadow?: boolean;
}

export interface ViewpointDefinition {
  id: WorkshopViewpointId;
  title: string;
  subtitle: string;
  src: string;
  srcMobile: string;
  hotspots: HotspotDefinition[];
  covers: ContainerCoverDefinition[];
}

export const WORKSHOP_RELICS: Record<string, RelicCatalogEntry> = {
  "starry-hat": {
    id: "starry-hat",
    label: "Starry Wizard Hat",
    sprite: "/art/seek/workshop/items/starry-hat.webp",
    aspect: 192 / 260,
    clue: "An indigo velvet pointed hat stitched with golden stars.",
  },
  "phoenix-quill": {
    id: "phoenix-quill",
    label: "Phoenix Quill",
    sprite: "/art/seek/workshop/items/phoenix-quill.webp",
    aspect: 260 / 174,
    clue: "A fiery crimson-and-gold feather pen tipped with brass.",
  },
  "pocket-watch": {
    id: "pocket-watch",
    label: "Pocket Watch",
    sprite: "/art/seek/workshop/items/pocket-watch.webp",
    aspect: 256 / 260,
    clue: "An antique Roman-numeral timepiece on a curled brass chain.",
  },
  "wise-owl": {
    id: "wise-owl",
    label: "Wise Owl Idol",
    sprite: "/art/seek/workshop/items/wise-owl.webp",
    aspect: 260 / 154,
    clue: "A watchful brass-and-ivory owl figurine.",
  },
  "crimson-grimoire": {
    id: "crimson-grimoire",
    label: "Crimson Grimoire",
    sprite: "/art/seek/workshop/items/crimson-grimoire.webp",
    aspect: 186 / 260,
    clue: "A ruby-clasped spellbook bound in red leather.",
  },
  "crystal-orb": {
    id: "crystal-orb",
    label: "Scrying Orb",
    sprite: "/art/seek/workshop/items/crystal-orb.webp",
    aspect: 260 / 215,
    clue: "A violet crystal sphere cradled in three bronze talons.",
  },
  "golden-bell": {
    id: "golden-bell",
    label: "Ritual Handbell",
    sprite: "/art/seek/workshop/items/golden-bell.webp",
    aspect: 260 / 173,
    clue: "A cast-gold bell with a turned walnut handle.",
  },
  "silver-goblet": {
    id: "silver-goblet",
    label: "Silver Chalice",
    sprite: "/art/seek/workshop/items/silver-goblet.webp",
    aspect: 260 / 181,
    clue: "A ceremonial silver cup set with purple amethysts.",
  },
  "crescent-wand": {
    id: "crescent-wand",
    label: "Crescent Wand",
    sprite: "/art/seek/workshop/items/crescent-wand.webp",
    aspect: 260 / 222,
    clue: "An ebony wand crowned with a golden crescent moon.",
  },
  "golden-crown": {
    id: "golden-crown",
    label: "Enchanted Crown",
    sprite: "/art/seek/workshop/items/golden-crown.webp",
    aspect: 199 / 260,
    clue: "A jewelled royal circlet lined with crimson velvet.",
  },
  "emerald-amulet": {
    id: "emerald-amulet",
    label: "Emerald Amulet",
    sprite: "/art/seek/workshop/items/emerald-amulet.webp",
    aspect: 260 / 184,
    clue: "An octagonal bronze talisman set with a green emerald.",
  },
  "ruby-ring": {
    id: "ruby-ring",
    label: "Ruby Signet Ring",
    sprite: "/art/seek/workshop/items/ruby-ring.webp",
    aspect: 260 / 231,
    clue: "A heavy gold ring holding a glowing crimson gem.",
  },
  "rune-cube": {
    id: "rune-cube",
    label: "Obsidian Rune Cube",
    sprite: "/art/seek/workshop/items/rune-cube.webp",
    aspect: 260 / 241,
    clue: "A dark stone cube etched with amber runes.",
  },
  "copper-inkwell": {
    id: "copper-inkwell",
    label: "Copper Inkwell",
    sprite: "/art/seek/workshop/items/copper-inkwell.webp",
    aspect: 260 / 242,
    clue: "A stoppered copper pot of midnight ink.",
  },
};

export const WORKSHOP_VIEWPOINTS: Record<WorkshopViewpointId, ViewpointDefinition> = {
  overview: {
    id: "overview",
    title: "Wizard’s Workshop",
    subtitle: "Inspect an area to zoom in, or pan and search the room",
    src: "/art/seek/workshop/overview.webp",
    srcMobile: "/art/seek/workshop/overview-960.webp",
    hotspots: [
      {
        id: "hs-workbench",
        targetViewpoint: "workbench",
        label: "Alchemy Workbench",
        x: 24,
        y: 445,
        width: 590,
        height: 430,
        beaconX: 0.52,
        beaconY: 0.44,
      },
      {
        id: "hs-bookshelf",
        targetViewpoint: "bookshelf",
        label: "Arcane Bookshelf",
        x: 436,
        y: 126,
        width: 304,
        height: 515,
        beaconX: 0.5,
        beaconY: 0.52,
      },
      {
        id: "hs-potion-cabinet",
        targetViewpoint: "potion-cabinet",
        label: "Potion Cabinet",
        x: 818,
        y: 215,
        width: 246,
        height: 435,
        beaconX: 0.5,
        beaconY: 0.52,
      },
      {
        id: "hs-fireplace",
        targetViewpoint: "fireplace",
        label: "Enchanted Hearth",
        x: 1126,
        y: 250,
        width: 386,
        height: 410,
        beaconX: 0.48,
        beaconY: 0.52,
      },
      {
        id: "hs-treasure-chest",
        targetViewpoint: "treasure-chest",
        label: "Runed Chest",
        x: 960,
        y: 604,
        width: 505,
        height: 274,
        beaconX: 0.54,
        beaconY: 0.5,
      },
    ],
    covers: [],
  },

  workbench: {
    id: "workbench",
    title: "Alchemy Workbench",
    subtitle: "Check the parchment and carved oak drawers",
    src: "/art/seek/workshop/workbench.webp",
    srcMobile: "/art/seek/workshop/workbench-960.webp",
    hotspots: [],
    covers: [
      {
        id: "workbench-drawer",
        label: "Open Carved Drawer",
        src: "/art/seek/workshop/cover-workbench.webp",
        x: 710,
        y: 521,
        width: 714,
        height: 379,
        mode: "morph",
        hitX: 748,
        hitY: 552,
        hitWidth: 468,
        hitHeight: 152,
      },
    ],
  },

  bookshelf: {
    id: "bookshelf",
    title: "Arcane Bookshelf",
    subtitle: "Search between the leather tomes and secret cubby",
    src: "/art/seek/workshop/bookshelf.webp",
    srcMobile: "/art/seek/workshop/bookshelf-960.webp",
    hotspots: [],
    covers: [
      {
        id: "bookshelf-cubby",
        label: "Unlock Secret Cubby",
        src: "/art/seek/workshop/cover-bookshelf.webp",
        x: 665,
        y: 365,
        width: 275,
        height: 243,
        mode: "hinge-right",
        hitX: 665,
        hitY: 365,
        hitWidth: 275,
        hitHeight: 243,
      },
    ],
  },

  "potion-cabinet": {
    id: "potion-cabinet",
    title: "Potion Cabinet",
    subtitle: "Inspect the alcove stones and lower apothecary cupboard",
    src: "/art/seek/workshop/potion-cabinet.webp",
    srcMobile: "/art/seek/workshop/potion-cabinet-960.webp",
    hotspots: [],
    covers: [
      {
        id: "potion-cupboard",
        label: "Open Cupboard Door",
        src: "/art/seek/workshop/cover-potion-cabinet.webp",
        x: 775,
        y: 569,
        width: 471,
        height: 317,
        mode: "morph",
        hitX: 804,
        hitY: 594,
        hitWidth: 224,
        hitHeight: 244,
      },
    ],
  },

  "treasure-chest": {
    id: "treasure-chest",
    title: "Runed Treasure Chest",
    subtitle: "Lift the brass-bound lid and inspect the wizard’s rug",
    src: "/art/seek/workshop/treasure-chest.webp",
    srcMobile: "/art/seek/workshop/treasure-chest-960.webp",
    hotspots: [],
    covers: [
      {
        id: "chest-lid",
        label: "Lift Runed Chest Lid",
        src: "/art/seek/workshop/cover-treasure-chest.webp",
        x: 315,
        y: 0,
        width: 1081,
        height: 697,
        mode: "morph",
        hitX: 360,
        hitY: 235,
        hitWidth: 940,
        hitHeight: 350,
      },
    ],
  },

  fireplace: {
    id: "fireplace",
    title: "Enchanted Hearth",
    subtitle: "Search the carved stone mantel, hearth, and secret wall hatch",
    src: "/art/seek/workshop/fireplace.webp",
    srcMobile: "/art/seek/workshop/fireplace-960.webp",
    hotspots: [],
    covers: [
      {
        id: "fireplace-hatch",
        label: "Open Stone Hatch",
        src: "/art/seek/workshop/cover-fireplace.webp",
        x: 290,
        y: 605,
        width: 130,
        height: 153,
        mode: "hinge-left",
        hitX: 290,
        hitY: 605,
        hitWidth: 130,
        hitHeight: 153,
      },
    ],
  },
};

/**
 * Hand-calibrated Phase 1 Wizard's Workshop placement (10 mission targets + 4 natural decoys)
 * covering the overview room, all 5 close-up viewpoints, and all 5 interactive containers.
 */
export const PROTOTYPE_PLACEMENTS: PlacedSceneObject[] = [
  // Overview: resting naturally on the stone flagstones between bookshelf and rug
  {
    id: "obj-starry-hat",
    relicId: "starry-hat",
    viewpoint: "overview",
    isTarget: true,
    x: 742,
    y: 726,
    width: 132,
    rotation: -4,
    groundShadow: true,
    shadowOffset: "translate(5px, 6px)",
    filter: "brightness(0.92) saturate(0.95) drop-shadow(0 6px 8px rgba(10, 6, 22, 0.55))",
  },
  {
    id: "decoy-overview-inkwell",
    relicId: "copper-inkwell",
    viewpoint: "overview",
    isTarget: false,
    x: 662,
    y: 758,
    width: 52,
    rotation: 3,
    groundShadow: true,
    shadowOffset: "translate(3px, 4px)",
    filter: "brightness(0.88) saturate(0.92) drop-shadow(0 4px 6px rgba(10, 6, 22, 0.5))",
  },

  // Alchemy Workbench: Phoenix Quill lying on the parchment + Pocket Watch inside velvet drawer
  {
    id: "obj-phoenix-quill",
    relicId: "phoenix-quill",
    viewpoint: "workbench",
    isTarget: true,
    x: 846,
    y: 492,
    width: 96,
    rotation: 46,
    groundShadow: true,
    shadowOffset: "translate(4px, 7px)",
    filter: "brightness(0.96) sepia(0.08) drop-shadow(3px 6px 7px rgba(28, 16, 8, 0.52))",
  },
  {
    id: "obj-pocket-watch",
    relicId: "pocket-watch",
    viewpoint: "workbench",
    isTarget: true,
    x: 1052,
    y: 636,
    width: 92,
    rotation: -14,
    coverId: "workbench-drawer",
    groundShadow: true,
    shadowOffset: "translate(3px, 5px)",
    clipPath: "polygon(0% 0%, 100% 0%, 100% 79%, 0% 96%)",
    filter: "brightness(0.82) saturate(0.92) drop-shadow(0 5px 9px rgba(8, 3, 18, 0.76))",
  },
  {
    id: "decoy-workbench-cube",
    relicId: "rune-cube",
    viewpoint: "workbench",
    isTarget: false,
    x: 652,
    y: 472,
    width: 74,
    rotation: -8,
    groundShadow: true,
    shadowOffset: "translate(5px, 6px)",
    filter: "brightness(0.92) drop-shadow(3px 6px 8px rgba(18, 10, 8, 0.55))",
  },

  // Arcane Bookshelf: Crimson Grimoire on top shelf, Wise Owl on middle shelf, Scrying Orb inside secret cubby
  {
    id: "obj-crimson-grimoire",
    relicId: "crimson-grimoire",
    viewpoint: "bookshelf",
    isTarget: true,
    x: 836,
    y: 286,
    width: 136,
    rotation: -2,
    groundShadow: true,
    shadowOffset: "translate(2px, 6px)",
    filter: "brightness(0.86) saturate(0.92) drop-shadow(0 6px 10px rgba(12, 6, 6, 0.65))",
  },
  {
    id: "obj-wise-owl",
    relicId: "wise-owl",
    viewpoint: "bookshelf",
    isTarget: true,
    x: 1072,
    y: 506,
    width: 88,
    rotation: 0,
    groundShadow: true,
    shadowOffset: "translate(-3px, 6px)",
    filter: "brightness(0.86) sepia(0.08) drop-shadow(-3px 6px 10px rgba(14, 7, 5, 0.68))",
  },
  {
    id: "obj-crystal-orb",
    relicId: "crystal-orb",
    viewpoint: "bookshelf",
    isTarget: true,
    x: 798,
    y: 498,
    width: 114,
    rotation: 0,
    coverId: "bookshelf-cubby",
    groundShadow: true,
    shadowOffset: "translate(0px, 6px)",
    filter: "brightness(0.88) drop-shadow(0 8px 14px rgba(8, 4, 14, 0.78))",
  },

  // Potion Cabinet: Ritual Handbell on lit stone floor + Silver Chalice inside lower oak cupboard
  {
    id: "obj-golden-bell",
    relicId: "golden-bell",
    viewpoint: "potion-cabinet",
    isTarget: true,
    x: 454,
    y: 814,
    width: 82,
    rotation: -12,
    groundShadow: true,
    shadowOffset: "translate(6px, 5px)",
    filter: "brightness(0.9) saturate(0.94) drop-shadow(4px 6px 9px rgba(10, 6, 20, 0.62))",
  },
  {
    id: "obj-silver-goblet",
    relicId: "silver-goblet",
    viewpoint: "potion-cabinet",
    isTarget: true,
    x: 912,
    y: 726,
    width: 96,
    rotation: 0,
    coverId: "potion-cupboard",
    groundShadow: true,
    shadowOffset: "translate(2px, 6px)",
    filter: "brightness(0.8) sepia(0.12) drop-shadow(0 8px 12px rgba(8, 4, 6, 0.8))",
  },

  // Runed Treasure Chest: Crescent Wand across leather book stack + Enchanted Crown & Emerald Amulet inside open chest
  {
    id: "obj-crescent-wand",
    relicId: "crescent-wand",
    viewpoint: "treasure-chest",
    isTarget: true,
    x: 204,
    y: 598,
    width: 146,
    rotation: 26,
    groundShadow: true,
    shadowOffset: "translate(-4px, 6px)",
    filter: "brightness(0.94) sepia(0.06) drop-shadow(-3px 6px 8px rgba(18, 8, 24, 0.56))",
  },
  {
    id: "obj-golden-crown",
    relicId: "golden-crown",
    viewpoint: "treasure-chest",
    isTarget: true,
    x: 745,
    y: 492,
    width: 162,
    rotation: -6,
    coverId: "chest-lid",
    groundShadow: true,
    shadowOffset: "translate(-4px, 7px)",
    clipPath: "inset(0% 0% 10% 0%)",
    filter: "brightness(0.88) saturate(0.96) drop-shadow(0 8px 14px rgba(10, 4, 24, 0.78))",
  },
  {
    id: "decoy-chest-amulet",
    relicId: "emerald-amulet",
    viewpoint: "treasure-chest",
    isTarget: false,
    x: 968,
    y: 516,
    width: 96,
    rotation: 18,
    coverId: "chest-lid",
    groundShadow: true,
    shadowOffset: "translate(-3px, 5px)",
    clipPath: "inset(0% 0% 12% 0%)",
    filter: "brightness(0.86) drop-shadow(0 6px 12px rgba(10, 4, 24, 0.75))",
  },

  // Enchanted Hearth: Ruby Signet Ring inside secret stone hatch + decoy Copper Inkwell on stone hearth step
  {
    id: "obj-ruby-ring",
    relicId: "ruby-ring",
    viewpoint: "fireplace",
    isTarget: true,
    x: 356,
    y: 696,
    width: 68,
    rotation: 10,
    coverId: "fireplace-hatch",
    groundShadow: true,
    shadowOffset: "translate(-2px, 5px)",
    filter: "brightness(0.88) drop-shadow(0 5px 10px rgba(6, 4, 14, 0.82))",
  },
  {
    id: "decoy-fireplace-inkwell",
    relicId: "copper-inkwell",
    viewpoint: "fireplace",
    isTarget: false,
    x: 522,
    y: 786,
    width: 74,
    rotation: -4,
    groundShadow: true,
    shadowOffset: "translate(-7px, 5px)",
    filter: "brightness(0.94) sepia(0.1) drop-shadow(-5px 5px 9px rgba(14, 8, 22, 0.6))",
  },
];
