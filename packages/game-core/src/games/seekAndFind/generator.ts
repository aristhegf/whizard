import { seededRng, shuffled, type Rng } from "../../random";
import {
  SEEK_DIFFICULTY_SPECS,
  SEEK_PLAYABLE_THEMES,
  type SeekDifficulty,
  type SeekPlayableTheme,
  type SeekThemeChoice,
} from "./settings";
import { SEEK_THEME_DEFINITIONS, type FurnitureTemplate, type ItemTemplate } from "./themes";
import {
  validateRoomLayout,
  type Aabb2D,
  type FurniturePlacement,
  type GeneratedRoom,
  type RoomContainer,
  type RoomProp,
  type Vec3,
} from "./validator";

interface StructuralSlot {
  id: string;
  zone: "wall" | "corner" | "center";
  /** Wall anchor center or island center. For wall slots, placed flush against wall. */
  wall?: "north" | "south" | "east" | "west";
  /** Position along the wall or world center. */
  along: number;
  x?: number;
  z?: number;
  rotY: number;
  maxWidth: number;
}

interface CandidateSpot {
  id: string;
  pos: Vec3;
  radius: number;
  furnitureId: string;
}

const ROOM_SIZES = [
  { width: 11.4, depth: 10.2, height: 4.2 },
  { width: 12.2, depth: 10.6, height: 4.2 },
  { width: 12.8, depth: 11.0, height: 4.3 },
] as const;

const WALL_MARGIN = 0.08;
const MAX_GENERATION_ATTEMPTS = 16;

function rotateLocal(x: number, z: number, rotY: number): [number, number] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return [x * c + z * s, -x * s + z * c];
}

function furnitureAabb(x: number, z: number, width: number, depth: number, rotY: number): Aabb2D {
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  const halfX = (width * c + depth * s) / 2;
  const halfZ = (width * s + depth * c) / 2;
  return {
    minX: x - halfX,
    maxX: x + halfX,
    minZ: z - halfZ,
    maxZ: z + halfZ,
  };
}

function buildSlots(width: number, depth: number, rng: Rng): StructuralSlot[] {
  const halfW = width / 2;
  const halfD = depth / 2;
  const spreadX = halfW - 2.35;
  const spreadZ = halfD - 2.25;
  const jitter = () => (rng() - 0.5) * 0.28;

  const slots: StructuralSlot[] = [
    // North wall (z = -halfD, facing +Z -> rotY = 0)
    { id: "n1", zone: "wall", wall: "north", along: -spreadX + jitter(), rotY: 0, maxWidth: 2.1 },
    { id: "n2", zone: "wall", wall: "north", along: jitter(), rotY: 0, maxWidth: 2.1 },
    { id: "n3", zone: "wall", wall: "north", along: spreadX + jitter(), rotY: 0, maxWidth: 2.1 },
    // South wall (z = +halfD, facing -Z -> rotY = PI)
    {
      id: "s1",
      zone: "wall",
      wall: "south",
      along: -spreadX + jitter(),
      rotY: Math.PI,
      maxWidth: 2.1,
    },
    { id: "s2", zone: "wall", wall: "south", along: jitter(), rotY: Math.PI, maxWidth: 2.1 },
    {
      id: "s3",
      zone: "wall",
      wall: "south",
      along: spreadX + jitter(),
      rotY: Math.PI,
      maxWidth: 2.1,
    },
    // West wall (x = -halfW, facing +X -> rotY = +PI/2)
    {
      id: "w1",
      zone: "wall",
      wall: "west",
      along: -spreadZ * 0.55 + jitter(),
      rotY: Math.PI / 2,
      maxWidth: 2.0,
    },
    {
      id: "w2",
      zone: "wall",
      wall: "west",
      along: spreadZ * 0.55 + jitter(),
      rotY: Math.PI / 2,
      maxWidth: 2.0,
    },
    // East wall (x = +halfW, facing -X -> rotY = -PI/2)
    {
      id: "e1",
      zone: "wall",
      wall: "east",
      along: -spreadZ * 0.55 + jitter(),
      rotY: -Math.PI / 2,
      maxWidth: 2.0,
    },
    {
      id: "e2",
      zone: "wall",
      wall: "east",
      along: spreadZ * 0.55 + jitter(),
      rotY: -Math.PI / 2,
      maxWidth: 2.0,
    },
    // Four corners (angled inward)
    {
      id: "c_nw",
      zone: "corner",
      x: -halfW + 0.92,
      z: -halfD + 0.92,
      along: 0,
      rotY: Math.PI / 4,
      maxWidth: 1.2,
    },
    {
      id: "c_ne",
      zone: "corner",
      x: halfW - 0.92,
      z: -halfD + 0.92,
      along: 0,
      rotY: -Math.PI / 4,
      maxWidth: 1.2,
    },
    {
      id: "c_sw",
      zone: "corner",
      x: -halfW + 0.92,
      z: halfD - 0.92,
      along: 0,
      rotY: (3 * Math.PI) / 4,
      maxWidth: 1.2,
    },
    {
      id: "c_se",
      zone: "corner",
      x: halfW - 0.92,
      z: halfD - 0.92,
      along: 0,
      rotY: (-3 * Math.PI) / 4,
      maxWidth: 1.2,
    },
  ];

  // Center islands: offset well clear of spawn (0, 0)
  const islandMode = Math.floor(rng() * 3);
  if (islandMode === 0) {
    slots.push(
      {
        id: "i1",
        zone: "center",
        x: -2.4,
        z: -1.45,
        along: 0,
        rotY: rng() > 0.5 ? 0 : Math.PI / 2,
        maxWidth: 1.95,
      },
      {
        id: "i2",
        zone: "center",
        x: 2.4,
        z: 1.45,
        along: 0,
        rotY: rng() > 0.5 ? Math.PI : -Math.PI / 2,
        maxWidth: 1.95,
      },
    );
  } else if (islandMode === 1) {
    slots.push(
      { id: "i1", zone: "center", x: 2.35, z: -1.5, along: 0, rotY: Math.PI, maxWidth: 1.95 },
      { id: "i2", zone: "center", x: -2.35, z: 1.5, along: 0, rotY: 0, maxWidth: 1.95 },
    );
  } else {
    slots.push(
      { id: "i1", zone: "center", x: 0, z: -2.15, along: 0, rotY: 0, maxWidth: 1.95 },
      { id: "i2", zone: "center", x: 0, z: 2.15, along: 0, rotY: Math.PI, maxWidth: 1.95 },
    );
  }

  return slots;
}

function slotPosition(
  slot: StructuralSlot,
  template: FurnitureTemplate,
  width: number,
  depth: number,
): [number, number] {
  const halfW = width / 2;
  const halfD = depth / 2;
  if (slot.zone !== "wall") {
    return [slot.x ?? 0, slot.z ?? 0];
  }
  const offset = template.depth / 2 + WALL_MARGIN;
  switch (slot.wall) {
    case "north":
      return [slot.along, -halfD + offset];
    case "south":
      return [slot.along, halfD - offset];
    case "west":
      return [-halfW + offset, slot.along];
    case "east":
      return [halfW - offset, slot.along];
    default:
      return [0, 0];
  }
}

function boxesOverlap(a: Aabb2D, b: Aabb2D, margin: number): boolean {
  return (
    a.minX < b.maxX + margin &&
    a.maxX > b.minX - margin &&
    a.minZ < b.maxZ + margin &&
    a.maxZ > b.minZ - margin
  );
}

/** Resolves "random" theme choice deterministically from the room seed. */
export function resolveSeekTheme(choice: SeekThemeChoice, seed: number): SeekPlayableTheme {
  if (choice !== "random") return choice;
  const rng = seededRng(seed ^ 0x51a7c3d1);
  return SEEK_PLAYABLE_THEMES[Math.floor(rng() * SEEK_PLAYABLE_THEMES.length)]!;
}

function generateAttempt(
  seed: number,
  attempt: number,
  themeId: SeekPlayableTheme,
  difficulty: SeekDifficulty,
): GeneratedRoom {
  const attemptSeed = (seed + Math.imul(attempt, 0x9e3779b1)) >>> 0;
  const rng = seededRng(attemptSeed);
  const theme = SEEK_THEME_DEFINITIONS[themeId];
  const spec = SEEK_DIFFICULTY_SPECS[difficulty];
  const bounds = { ...ROOM_SIZES[Math.floor(rng() * ROOM_SIZES.length)]! };
  const halfW = bounds.width / 2;
  const halfD = bounds.depth / 2;
  const paletteIndex = Math.floor(rng() * theme.palettes.length);

  // Spawn pad around (0, 0) stays clear
  const spawn = { x: 0, z: 0, yaw: rng() * Math.PI * 2 };
  const spawnPad: Aabb2D = { minX: -1.05, maxX: 1.05, minZ: -1.05, maxZ: 1.05 };

  const slots = shuffled(buildSlots(bounds.width, bounds.depth, rng), rng);
  const furniture: FurniturePlacement[] = [];
  const colliders: Aabb2D[] = [];
  const containers: RoomContainer[] = [];
  const openSpots: CandidateSpot[] = [];

  // Ensure a rich mix of container-bearing furniture first so we always have enough hiding spots.
  const containerTemplates = theme.furniture.filter((f) => f.containers.length > 0);
  const nonContainerTemplates = theme.furniture.filter((f) => f.containers.length === 0);

  let furnitureIndex = 0;
  for (const slot of slots) {
    // Skip ~12% of wall/corner slots for extra layout silhouette variation
    if (slot.zone !== "center" && furniture.length >= 9 && rng() < 0.14) continue;

    const candidates = shuffled(
      (containers.length < spec.maxContainers + 2
        ? [...containerTemplates, ...nonContainerTemplates]
        : theme.furniture
      ).filter((f) => f.zones.includes(slot.zone) && f.width <= slot.maxWidth),
      rng,
    );

    let placed = false;
    for (const template of candidates) {
      const [fx, fz] = slotPosition(slot, template, bounds.width, bounds.depth);
      const aabb = furnitureAabb(fx, fz, template.width, template.depth, slot.rotY);

      if (
        aabb.minX < -halfW + 0.02 ||
        aabb.maxX > halfW - 0.02 ||
        aabb.minZ < -halfD + 0.02 ||
        aabb.maxZ > halfD - 0.02
      ) {
        continue;
      }
      if (boxesOverlap(aabb, spawnPad, 0.12)) continue;
      if (colliders.some((c) => boxesOverlap(aabb, c, 0.24))) continue;

      const fId = `f_${furnitureIndex++}`;
      furniture.push({ id: fId, kind: template.kind, x: fx, z: fz, rotY: slot.rotY, aabb });
      colliders.push(aabb);

      for (let sIdx = 0; sIdx < template.spots.length; sIdx++) {
        const local = template.spots[sIdx]!;
        const [rx, rz] = rotateLocal(local.x, local.z, slot.rotY);
        const jitterX = (rng() - 0.5) * 0.08;
        const jitterZ = (rng() - 0.5) * 0.08;
        const px = Math.max(-halfW + 0.18, Math.min(halfW - 0.18, fx + rx + jitterX));
        const pz = Math.max(-halfD + 0.18, Math.min(halfD - 0.18, fz + rz + jitterZ));
        openSpots.push({
          id: `${fId}_s${sIdx}`,
          pos: { x: px, y: local.y, z: pz },
          radius: local.radius,
          furnitureId: fId,
        });
      }

      for (const localC of template.containers) {
        const [cx, cz] = rotateLocal(localC.x, localC.z, slot.rotY);
        const [ix, iz] = rotateLocal(localC.x, localC.z + 0.9, slot.rotY);
        containers.push({
          id: `${fId}_${localC.suffix}`,
          kind: localC.kind,
          furnitureId: fId,
          anchor: { x: fx + cx, y: localC.y, z: fz + cz },
          facing: slot.rotY,
          interactPos: [
            Math.max(-halfW + 0.45, Math.min(halfW - 0.45, fx + ix)),
            Math.max(-halfD + 0.45, Math.min(halfD - 0.45, fz + iz)),
          ],
        });
      }
      placed = true;
      break;
    }
    if (!placed) continue;
  }

  // Layer 2 & 3: Select target items, assign containers + open spots, then fill clutter & decoys
  const chosenTargets = shuffled(theme.targets, rng).slice(0, spec.targets);
  const shuffledContainers = shuffled(containers, rng);
  const shuffledSpots = shuffled(openSpots, rng);

  const containerTargetCount = Math.min(
    shuffledContainers.length,
    spec.minContainers + Math.floor(rng() * (spec.maxContainers - spec.minContainers + 1)),
  );

  const props: RoomProp[] = [];
  const targetIds: string[] = [];
  const usedContainerIds = new Set<string>();
  let propIdx = 0;

  const makeProp = (
    item: ItemTemplate,
    pos: Vec3,
    containerId: string | null,
    isTarget: boolean,
    isDecoy: boolean,
  ): RoomProp => {
    const id = isTarget ? `target_${item.kind}` : `prop_${propIdx++}_${item.kind}`;
    if (isTarget) targetIds.push(id);
    return {
      id,
      kind: item.kind,
      label: item.label,
      clue: item.clue,
      icon: item.icon,
      color: item.color,
      accent: item.accent,
      pos,
      rotY: rng() * Math.PI * 2,
      scale: item.scale,
      radius: item.radius,
      containerId,
      isTarget,
      isDecoy,
    };
  };

  // Place container targets
  const furnitureMap = new Map(furniture.map((f) => [f.id, f]));
  for (let i = 0; i < containerTargetCount; i++) {
    const item = chosenTargets[i]!;
    const container = shuffledContainers[i]!;
    const parent = furnitureMap.get(container.furnitureId)!;
    const template = theme.furniture.find((f) => f.kind === parent.kind)!;
    const specC = template.containers.find((c) => `${parent.id}_${c.suffix}` === container.id)!;
    const [rx, rz] = rotateLocal(specC.inside.x, specC.inside.z, parent.rotY);
    const pos: Vec3 = {
      x: Math.max(-halfW + 0.14, Math.min(halfW - 0.14, parent.x + rx)),
      y: specC.inside.y,
      z: Math.max(-halfD + 0.14, Math.min(halfD - 0.14, parent.z + rz)),
    };
    usedContainerIds.add(container.id);
    props.push(makeProp(item, pos, container.id, true, false));
  }

  // Place remaining targets on open spots
  let spotCursor = 0;
  for (let i = containerTargetCount; i < chosenTargets.length; i++) {
    const item = chosenTargets[i]!;
    const spot = shuffledSpots[spotCursor++];
    if (!spot) break;
    props.push(makeProp(item, { ...spot.pos }, null, true, false));
  }

  // Place decoys (non-chosen items from target pool on Medium/Hard so players look closely)
  const chosenKinds = new Set(chosenTargets.map((t) => t.kind));
  const decoyPool = shuffled(
    theme.targets.filter((t) => !chosenKinds.has(t.kind)),
    rng,
  );
  for (
    let d = 0;
    d < spec.decoys && d < decoyPool.length && spotCursor < shuffledSpots.length;
    d++
  ) {
    const spot = shuffledSpots[spotCursor++]!;
    props.push(makeProp(decoyPool[d]!, { ...spot.pos }, null, false, true));
  }

  // Place decorative clutter inside some unused containers + remaining open spots
  for (const container of shuffledContainers) {
    if (usedContainerIds.has(container.id)) continue;
    if (rng() > 0.45) continue;
    const parent = furnitureMap.get(container.furnitureId)!;
    const template = theme.furniture.find((f) => f.kind === parent.kind)!;
    const specC = template.containers.find((c) => `${parent.id}_${c.suffix}` === container.id)!;
    const [rx, rz] = rotateLocal(specC.inside.x, specC.inside.z, parent.rotY);
    const clutterItem = theme.clutter[Math.floor(rng() * theme.clutter.length)]!;
    props.push(
      makeProp(
        clutterItem,
        {
          x: Math.max(-halfW + 0.14, Math.min(halfW - 0.14, parent.x + rx)),
          y: specC.inside.y,
          z: Math.max(-halfD + 0.14, Math.min(halfD - 0.14, parent.z + rz)),
        },
        container.id,
        false,
        false,
      ),
    );
  }

  while (spotCursor < shuffledSpots.length) {
    const spot = shuffledSpots[spotCursor++]!;
    if (rng() > spec.clutterDensity) continue;
    const clutterItem = theme.clutter[Math.floor(rng() * theme.clutter.length)]!;
    props.push(makeProp(clutterItem, { ...spot.pos }, null, false, false));
  }

  const rug = {
    x: (rng() - 0.5) * 0.6,
    z: (rng() - 0.5) * 0.6,
    width: 3.4 + rng() * 1.4,
    depth: 2.6 + rng() * 1.1,
    rotY: rng() > 0.5 ? 0 : Math.PI / 2,
  };

  return {
    seed,
    attempt,
    theme: themeId,
    difficulty,
    bounds,
    spawn,
    paletteIndex,
    rug,
    colliders,
    furniture,
    containers,
    props,
    targetIds,
  };
}

/**
 * Generates a deterministic, validated 3D room from (seed, theme, difficulty).
 * Identical on Cloudflare Worker and browser so server validation and 3D rendering match 1:1.
 */
export function generateSeekRoom(
  seed: number,
  themeChoice: SeekThemeChoice,
  difficulty: SeekDifficulty,
): GeneratedRoom {
  const theme = resolveSeekTheme(themeChoice, seed);
  let lastReasons: string[] = [];
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
    const room = generateAttempt(seed, attempt, theme, difficulty);
    const check = validateRoomLayout(room);
    if (check.ok) return room;
    lastReasons = check.reasons;
  }
  throw new Error(
    `Failed to generate valid Seek & Find room for seed=${seed} theme=${theme} diff=${difficulty}: ${lastReasons.join(", ")}`,
  );
}
