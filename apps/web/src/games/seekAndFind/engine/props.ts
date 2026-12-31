import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  RingGeometry,
  SRGBColorSpace,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import type {
  ContainerKind,
  FurniturePlacement,
  GeneratedRoom,
  RoomContainer,
  RoomProp,
  ThemePalette,
} from "@whizard/game-core";
import { FURNITURE_TEMPLATES } from "@whizard/game-core";

export class ResourceBin {
  private geos: BufferGeometry[] = [];
  private mats: Material[] = [];
  private texs: Texture[] = [];

  geo<T extends BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  mat<T extends Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  tex<T extends Texture>(t: T): T {
    this.texs.push(t);
    return t;
  }

  dispose() {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.texs) t.dispose();
    this.geos = [];
    this.mats = [];
    this.texs = [];
  }
}

export interface InteractiveContainerMesh {
  id: string;
  kind: ContainerKind;
  pivot: Object3D;
  closedPos: [number, number, number];
  closedRot: [number, number, number];
  progress: number;
  targetProgress: number;
  anchor: [number, number, number];
  facing: number;
  label: string;
}

export interface InteractivePropMesh {
  id: string;
  label: string;
  isTarget: boolean;
  containerId: string | null;
  group: Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  collected: boolean;
  collectAnim: number;
  shakeTimer: number;
}

export interface BuiltScene {
  root: Group;
  containers: Map<string, InteractiveContainerMesh>;
  props: Map<string, InteractivePropMesh>;
  raycastTargets: Object3D[];
}

function tagTree(obj: Object3D, data: Record<string, unknown>) {
  obj.traverse((child) => {
    Object.assign(child.userData, data);
  });
}

function checkerTexture(bin: ResourceBin, a: string, b: string, trim: string): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillRect(128, 128, 128, 128);
  ctx.strokeStyle = trim;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.strokeRect(128, 0, 1, 256);
  ctx.strokeRect(0, 128, 256, 1);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.repeat.set(6, 6);
  tex.wrapS = 1000;
  tex.wrapT = 1000;
  return bin.tex(tex);
}

function contactShadowTexture(bin: ResourceBin): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, "rgba(6, 3, 18, 0.55)");
  grad.addColorStop(0.65, "rgba(6, 3, 18, 0.22)");
  grad.addColorStop(1, "rgba(6, 3, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return bin.tex(new CanvasTexture(c));
}

function glossyMat(
  bin: ResourceBin,
  color: string,
  roughness = 0.28,
  metalness = 0.12,
  emissive?: string,
) {
  return bin.mat(
    new MeshStandardMaterial({
      color,
      roughness,
      metalness,
      ...(emissive ? { emissive, emissiveIntensity: 0.32 } : {}),
    }),
  );
}

function stdMat(bin: ResourceBin, color: string, roughness = 0.65, metalness = 0.06) {
  return bin.mat(new MeshStandardMaterial({ color, roughness, metalness }));
}

function buildPropMesh(bin: ResourceBin, prop: RoomProp): Group {
  const g = new Group();
  const mainMat = glossyMat(
    bin,
    prop.color,
    0.28,
    prop.kind.includes("gold") ||
      prop.kind.includes("brass") ||
      prop.kind.includes("silver") ||
      prop.kind.includes("crown") ||
      prop.kind.includes("key") ||
      prop.kind.includes("coin")
      ? 0.55
      : 0.08,
    prop.kind.includes("potion") ||
      prop.kind.includes("orb") ||
      prop.kind.includes("rune") ||
      prop.kind.includes("gem") ||
      prop.kind.includes("lantern") ||
      prop.kind.includes("candle")
      ? prop.color
      : undefined,
  );
  const accentMat = glossyMat(
    bin,
    prop.accent,
    0.25,
    0.35,
    prop.kind.includes("candle") || prop.kind.includes("lantern") ? prop.accent : undefined,
  );

  const kind = prop.kind;
  if (kind.includes("key")) {
    const ring = new Mesh(bin.geo(new TorusGeometry(0.065, 0.018, 10, 18)), mainMat);
    ring.position.set(-0.07, 0.04, 0);
    ring.rotation.x = Math.PI / 2;
    const shaft = new Mesh(bin.geo(new CylinderGeometry(0.014, 0.014, 0.19, 10)), mainMat);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0.05, 0.04, 0);
    const tooth1 = new Mesh(bin.geo(new BoxGeometry(0.025, 0.02, 0.05)), accentMat);
    tooth1.position.set(0.11, 0.04, 0.03);
    const tooth2 = new Mesh(bin.geo(new BoxGeometry(0.022, 0.02, 0.038)), accentMat);
    tooth2.position.set(0.075, 0.04, 0.025);
    g.add(ring, shaft, tooth1, tooth2);
  } else if (kind.includes("orb") || kind.includes("pearl") || kind.includes("skull")) {
    const base = new Mesh(bin.geo(new CylinderGeometry(0.08, 0.1, 0.055, 14)), accentMat);
    base.position.y = 0.028;
    const sphere = new Mesh(bin.geo(new SphereGeometry(0.115, 18, 14)), mainMat);
    sphere.position.y = 0.15;
    const halo = new Mesh(bin.geo(new TorusGeometry(0.135, 0.012, 8, 22)), accentMat);
    halo.position.y = 0.15;
    halo.rotation.x = Math.PI / 3;
    g.add(base, sphere, halo);
  } else if (kind.includes("hat")) {
    const brim = new Mesh(bin.geo(new CylinderGeometry(0.17, 0.18, 0.024, 18)), mainMat);
    brim.position.y = 0.012;
    const band = new Mesh(bin.geo(new CylinderGeometry(0.105, 0.115, 0.04, 16)), accentMat);
    band.position.y = 0.04;
    const cone = new Mesh(bin.geo(new ConeGeometry(0.105, 0.25, 16)), mainMat);
    cone.position.y = 0.165;
    cone.rotation.z = 0.12;
    g.add(brim, band, cone);
  } else if (kind.includes("potion") || kind.includes("bottle") || kind.includes("jar")) {
    const bulb = new Mesh(bin.geo(new SphereGeometry(0.095, 14, 12)), mainMat);
    bulb.position.y = 0.095;
    const neck = new Mesh(bin.geo(new CylinderGeometry(0.036, 0.048, 0.085, 12)), mainMat);
    neck.position.y = 0.195;
    const cork = new Mesh(bin.geo(new CylinderGeometry(0.032, 0.028, 0.038, 10)), accentMat);
    cork.position.y = 0.25;
    g.add(bulb, neck, cork);
  } else if (kind.includes("scroll") || kind.includes("map")) {
    const roll = new Mesh(bin.geo(new CylinderGeometry(0.045, 0.045, 0.24, 14)), mainMat);
    roll.rotation.z = Math.PI / 2;
    roll.position.y = 0.048;
    const ribbon = new Mesh(bin.geo(new CylinderGeometry(0.05, 0.05, 0.045, 14)), accentMat);
    ribbon.rotation.z = Math.PI / 2;
    ribbon.position.y = 0.048;
    g.add(roll, ribbon);
  } else if (kind.includes("hourglass")) {
    const bot = new Mesh(bin.geo(new CylinderGeometry(0.085, 0.09, 0.026, 14)), mainMat);
    bot.position.y = 0.013;
    const top = new Mesh(bin.geo(new CylinderGeometry(0.09, 0.085, 0.026, 14)), mainMat);
    top.position.y = 0.25;
    const c1 = new Mesh(bin.geo(new ConeGeometry(0.068, 0.115, 12)), accentMat);
    c1.position.y = 0.075;
    const c2 = new Mesh(bin.geo(new ConeGeometry(0.068, 0.115, 12)), accentMat);
    c2.rotation.x = Math.PI;
    c2.position.y = 0.185;
    g.add(bot, top, c1, c2);
  } else if (kind.includes("crown") || kind.includes("mask")) {
    const band = new Mesh(bin.geo(new CylinderGeometry(0.115, 0.1, 0.09, 16)), mainMat);
    band.position.y = 0.05;
    g.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new Mesh(bin.geo(new ConeGeometry(0.032, 0.085, 6)), mainMat);
      spike.position.set(Math.cos(a) * 0.095, 0.125, Math.sin(a) * 0.095);
      const jewel = new Mesh(bin.geo(new SphereGeometry(0.02, 8, 8)), accentMat);
      jewel.position.set(Math.cos(a) * 0.112, 0.055, Math.sin(a) * 0.112);
      g.add(spike, jewel);
    }
  } else if (
    kind.includes("goblet") ||
    kind.includes("chalice") ||
    kind.includes("mug") ||
    kind.includes("vase") ||
    kind.includes("bowl")
  ) {
    const foot = new Mesh(bin.geo(new CylinderGeometry(0.055, 0.075, 0.028, 14)), mainMat);
    foot.position.y = 0.014;
    const stem = new Mesh(bin.geo(new CylinderGeometry(0.022, 0.024, 0.085, 10)), mainMat);
    stem.position.y = 0.068;
    const cup = new Mesh(bin.geo(new CylinderGeometry(0.09, 0.055, 0.12, 16)), mainMat);
    cup.position.y = 0.16;
    const rim = new Mesh(bin.geo(new TorusGeometry(0.09, 0.012, 8, 18)), accentMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.22;
    g.add(foot, stem, cup, rim);
  } else if (kind.includes("gem") || kind.includes("diamond") || kind.includes("scarab")) {
    const gem = new Mesh(bin.geo(new OctahedronGeometry(0.105, 0)), mainMat);
    gem.scale.set(0.9, 1.35, 0.9);
    gem.position.y = 0.135;
    const collar = new Mesh(bin.geo(new TorusGeometry(0.075, 0.014, 8, 16)), accentMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.03;
    g.add(gem, collar);
  } else if (kind.includes("candle")) {
    const dish = new Mesh(bin.geo(new CylinderGeometry(0.095, 0.085, 0.022, 14)), accentMat);
    dish.position.y = 0.011;
    const wax = new Mesh(bin.geo(new CylinderGeometry(0.048, 0.052, 0.19, 14)), mainMat);
    wax.position.y = 0.115;
    const flame = new Mesh(bin.geo(new ConeGeometry(0.028, 0.075, 10)), accentMat);
    flame.position.y = 0.245;
    g.add(dish, wax, flame);
  } else if (kind.includes("lantern")) {
    const bot = new Mesh(bin.geo(new CylinderGeometry(0.09, 0.1, 0.035, 8)), mainMat);
    bot.position.y = 0.018;
    const core = new Mesh(bin.geo(new CylinderGeometry(0.068, 0.068, 0.17, 8)), accentMat);
    core.position.y = 0.115;
    const roof = new Mesh(bin.geo(new ConeGeometry(0.115, 0.085, 8)), mainMat);
    roof.position.y = 0.235;
    g.add(bot, core, roof);
  } else if (kind.includes("book") || kind.includes("grimoire")) {
    const cover = new Mesh(bin.geo(new BoxGeometry(0.22, 0.065, 0.165)), mainMat);
    cover.position.y = 0.033;
    const pages = new Mesh(
      bin.geo(new BoxGeometry(0.205, 0.046, 0.15)),
      stdMat(bin, "#f8fafc", 0.7),
    );
    pages.position.set(0.008, 0.033, 0);
    const clasp = new Mesh(bin.geo(new BoxGeometry(0.045, 0.072, 0.045)), accentMat);
    clasp.position.set(0, 0.034, 0.08);
    g.add(cover, pages, clasp);
  } else if (kind.includes("ring") || kind.includes("locket")) {
    const band = new Mesh(bin.geo(new TorusGeometry(0.068, 0.018, 10, 20)), accentMat);
    band.position.y = 0.072;
    const stone = new Mesh(bin.geo(new OctahedronGeometry(0.042, 0)), mainMat);
    stone.position.y = 0.148;
    g.add(band, stone);
  } else if (
    kind.includes("wand") ||
    kind.includes("dagger") ||
    kind.includes("spyglass") ||
    kind.includes("quill")
  ) {
    const stick = new Mesh(bin.geo(new CylinderGeometry(0.015, 0.026, 0.3, 10)), mainMat);
    stick.rotation.z = Math.PI / 2 - 0.16;
    stick.position.y = 0.055;
    const tip = new Mesh(bin.geo(new OctahedronGeometry(0.045, 0)), accentMat);
    tip.position.set(0.14, 0.085, 0);
    g.add(stick, tip);
  } else if (kind.includes("compass") || kind.includes("watch") || kind.includes("coin")) {
    const disc = new Mesh(bin.geo(new CylinderGeometry(0.095, 0.095, 0.032, 20)), mainMat);
    disc.position.y = 0.018;
    const face = new Mesh(bin.geo(new CylinderGeometry(0.076, 0.076, 0.036, 18)), accentMat);
    face.position.y = 0.019;
    const knob = new Mesh(bin.geo(new TorusGeometry(0.026, 0.008, 8, 12)), mainMat);
    knob.position.set(0, 0.03, -0.105);
    g.add(disc, face, knob);
  } else if (kind.includes("bell") || kind.includes("pouch") || kind.includes("signet")) {
    const body = new Mesh(bin.geo(new ConeGeometry(0.095, 0.17, 16)), mainMat);
    body.position.y = 0.09;
    const handle = new Mesh(bin.geo(new SphereGeometry(0.034, 10, 10)), accentMat);
    handle.position.y = 0.19;
    g.add(body, handle);
  } else if (kind.includes("astrolabe")) {
    const stand = new Mesh(bin.geo(new CylinderGeometry(0.075, 0.09, 0.04, 14)), mainMat);
    stand.position.y = 0.02;
    const r1 = new Mesh(bin.geo(new TorusGeometry(0.11, 0.014, 8, 22)), mainMat);
    r1.position.y = 0.15;
    const r2 = new Mesh(bin.geo(new TorusGeometry(0.085, 0.012, 8, 20)), accentMat);
    r2.position.y = 0.15;
    r2.rotation.y = Math.PI / 2;
    const core = new Mesh(bin.geo(new SphereGeometry(0.035, 10, 10)), accentMat);
    core.position.y = 0.15;
    g.add(stand, r1, r2, core);
  } else if (kind.includes("owl") || kind.includes("idol")) {
    const body = new Mesh(bin.geo(new CylinderGeometry(0.075, 0.09, 0.19, 12)), mainMat);
    body.position.y = 0.095;
    const head = new Mesh(bin.geo(new SphereGeometry(0.075, 12, 10)), mainMat);
    head.position.y = 0.21;
    const eyeL = new Mesh(bin.geo(new SphereGeometry(0.022, 8, 8)), accentMat);
    eyeL.position.set(-0.032, 0.22, 0.062);
    const eyeR = new Mesh(bin.geo(new SphereGeometry(0.022, 8, 8)), accentMat);
    eyeR.position.set(0.032, 0.22, 0.062);
    g.add(body, head, eyeL, eyeR);
  } else if (kind.includes("plant")) {
    const pot = new Mesh(
      bin.geo(new CylinderGeometry(0.09, 0.065, 0.12, 12)),
      stdMat(bin, "#9a3412", 0.7),
    );
    pot.position.y = 0.06;
    const bush = new Mesh(bin.geo(new DodecahedronGeometry(0.115, 0)), mainMat);
    bush.position.y = 0.18;
    g.add(pot, bush);
  } else {
    // Rune cube, gold bullion, ivory dice, wooden box
    const cube = new Mesh(
      bin.geo(
        kind.includes("bar")
          ? new BoxGeometry(0.22, 0.085, 0.12)
          : new BoxGeometry(0.155, 0.155, 0.155),
      ),
      mainMat,
    );
    cube.position.y = kind.includes("bar") ? 0.045 : 0.08;
    const inlay = new Mesh(bin.geo(new IcosahedronGeometry(0.055, 0)), accentMat);
    inlay.position.y = kind.includes("bar") ? 0.095 : 0.165;
    g.add(cube, inlay);
  }

  g.scale.setScalar(prop.scale);
  return g;
}

function buildFurniturePiece(
  bin: ResourceBin,
  placement: FurniturePlacement,
  palette: ThemePalette,
  roomContainers: RoomContainer[],
  shadowMat: Material,
  containersOut: Map<string, InteractiveContainerMesh>,
  raycastTargets: Object3D[],
): Group {
  const tpl = FURNITURE_TEMPLATES[placement.kind];
  const group = new Group();
  group.position.set(placement.x, 0, placement.z);
  group.rotation.y = placement.rotY;

  const wood = stdMat(bin, palette.wood, 0.58, 0.08);
  const woodDark = stdMat(bin, palette.woodDark, 0.65, 0.08);
  const metal = glossyMat(bin, palette.metal, 0.28, 0.65);
  const accent = glossyMat(bin, palette.accent, 0.32, 0.18);
  const marble = glossyMat(bin, "#d8d4e8", 0.26, 0.1);

  // Soft contact shadow on floor
  const shadow = new Mesh(
    bin.geo(new PlaneGeometry(tpl.width * 1.25, tpl.depth * 1.25)),
    shadowMat,
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.008;
  group.add(shadow);

  const w = tpl.width;
  const h = tpl.height;
  const d = tpl.depth;

  const addBox = (
    bw: number,
    bh: number,
    bd: number,
    x: number,
    y: number,
    z: number,
    mat: Material,
    parent: Object3D = group,
  ) => {
    const m = new Mesh(bin.geo(new BoxGeometry(bw, bh, bd)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };

  if (placement.kind === "bookshelf" || placement.kind === "potion_rack") {
    // Open shelving unit: back panel, 2 side pillars, 4 horizontal shelves, ornate top crown
    addBox(w, h, 0.06, 0, h / 2, -d / 2 + 0.03, woodDark);
    addBox(0.08, h, d, -w / 2 + 0.04, h / 2, 0, wood);
    addBox(0.08, h, d, w / 2 - 0.04, h / 2, 0, wood);
    addBox(w + 0.06, 0.09, d + 0.06, 0, h - 0.045, 0, woodDark);
    const shelfYs =
      placement.kind === "bookshelf" ? [0.06, 0.58, 1.2, 1.8] : [0.08, 0.72, 1.28, 1.85];
    for (const sy of shelfYs) {
      addBox(w - 0.08, 0.055, d - 0.04, 0, sy, 0.01, wood);
    }
    // Decorative trim bar on crown
    addBox(w - 0.1, 0.03, 0.03, 0, h - 0.045, d / 2 + 0.03, metal);
  } else if (placement.kind === "alchemist_desk" || placement.kind === "treasure_table") {
    // Tabletop + two pedestal legs + open knee space
    addBox(w, 0.08, d, 0, h - 0.04, 0, wood);
    addBox(w + 0.02, 0.025, d + 0.02, 0, h - 0.01, 0, metal);
    // Left & right cabinets under desk
    addBox(0.58, h - 0.08, d - 0.08, -w / 2 + 0.34, (h - 0.08) / 2, -0.02, woodDark);
    addBox(0.58, h - 0.08, d - 0.08, w / 2 - 0.34, (h - 0.08) / 2, -0.02, woodDark);
    // Center back modesty panel
    addBox(w - 1.1, h - 0.24, 0.05, 0, (h - 0.24) / 2 + 0.08, -d / 2 + 0.08, woodDark);
  } else if (placement.kind === "arcane_chest" || placement.kind === "iron_chest") {
    // Hollow open-top chest body (4 thin walls + floor) so items inside are revealed when lid lifts!
    const bodyH = 0.54;
    addBox(w, 0.06, d, 0, 0.03, 0, woodDark);
    addBox(w, bodyH, 0.06, 0, bodyH / 2, -d / 2 + 0.03, wood);
    addBox(w, bodyH, 0.06, 0, bodyH / 2, d / 2 - 0.03, wood);
    addBox(0.06, bodyH, d - 0.12, -w / 2 + 0.03, bodyH / 2, 0, wood);
    addBox(0.06, bodyH, d - 0.12, w / 2 - 0.03, bodyH / 2, 0, wood);
    // Metal straps & keyhole plate
    addBox(0.08, bodyH + 0.02, d + 0.02, -w * 0.28, bodyH / 2, 0, metal);
    addBox(0.08, bodyH + 0.02, d + 0.02, w * 0.28, bodyH / 2, 0, metal);
    addBox(0.14, 0.14, 0.04, 0, bodyH - 0.12, d / 2 + 0.015, metal);
  } else if (placement.kind === "tall_cabinet" || placement.kind === "vault_locker") {
    // Upper open curio shelves + lower cabinet recess closed by swinging door
    addBox(w, h, 0.06, 0, h / 2, -d / 2 + 0.03, woodDark);
    addBox(0.07, h, d, -w / 2 + 0.035, h / 2, 0, wood);
    addBox(0.07, h, d, w / 2 - 0.035, h / 2, 0, wood);
    addBox(w - 0.08, 0.06, d - 0.04, 0, 0.06, 0, woodDark);
    addBox(w - 0.08, 0.06, d - 0.04, 0, 1.34, 0, wood);
    addBox(w - 0.08, 0.06, d - 0.04, 0, 1.84, 0, wood);
    addBox(w + 0.06, 0.09, d + 0.06, 0, h - 0.045, 0, woodDark);
    addBox(w - 0.1, 0.03, 0.03, 0, h - 0.045, d / 2 + 0.03, metal);
  } else if (placement.kind === "display_case") {
    // Velvet-topped display plinth with lower drawer
    addBox(w, h - 0.08, d, 0, (h - 0.08) / 2, 0, woodDark);
    addBox(w + 0.04, 0.08, d + 0.04, 0, h - 0.04, 0, accent);
    addBox(w + 0.06, 0.03, d + 0.06, 0, h - 0.085, 0, metal);
  } else if (placement.kind === "crystal_pedestal" || placement.kind === "marble_pedestal") {
    const colMat = placement.kind === "marble_pedestal" ? marble : woodDark;
    addBox(w, 0.12, d, 0, 0.06, 0, colMat);
    const col = new Mesh(bin.geo(new CylinderGeometry(w * 0.34, w * 0.4, h - 0.24, 12)), colMat);
    col.position.y = h / 2;
    group.add(col);
    addBox(w, 0.12, d, 0, h - 0.06, 0, colMat);
    addBox(w * 0.84, 0.03, d * 0.84, 0, h + 0.005, 0, metal);
  } else if (placement.kind === "side_table") {
    const top = new Mesh(bin.geo(new CylinderGeometry(w / 2, w / 2, 0.08, 20)), wood);
    top.position.y = h - 0.04;
    const apron = new Mesh(bin.geo(new CylinderGeometry(w * 0.42, w * 0.42, 0.22, 16)), woodDark);
    apron.position.y = h - 0.19;
    const leg = new Mesh(bin.geo(new CylinderGeometry(0.11, 0.2, h - 0.28, 12)), woodDark);
    leg.position.y = (h - 0.28) / 2;
    const foot = new Mesh(bin.geo(new CylinderGeometry(0.32, 0.36, 0.06, 16)), metal);
    foot.position.y = 0.03;
    group.add(top, apron, leg, foot);
  } else if (placement.kind === "crate_stack") {
    // Left hollow crate (interactive lid) + right tall sealed crate
    addBox(0.58, 0.56, 0.62, -0.32, 0.28, 0, woodDark);
    addBox(0.58, 1.22, 0.64, 0.28, 0.61, -0.02, wood);
    addBox(0.6, 0.06, 0.66, 0.28, 1.23, -0.02, metal);
  }

  // Tag solid furniture as occluders (blocks raycasting behind furniture!)
  tagTree(group, { kind: "furniture", furnitureId: placement.id });
  raycastTargets.push(group);

  // Build interactive container doors / drawers / lids attached to this furniture
  const myContainers = roomContainers.filter((c) => c.furnitureId === placement.id);
  for (const rc of myContainers) {
    const localSpec = tpl.containers.find((s) => `${placement.id}_${s.suffix}` === rc.id);
    if (!localSpec) continue;

    const pivot = new Group();
    let label: string;
    if (rc.kind === "drawer") {
      pivot.position.set(localSpec.x, localSpec.y, localSpec.z);
      const dw = placement.kind === "bookshelf" ? 0.92 : 0.48;
      const dh = 0.2;
      const dd = 0.46;
      // Drawer front face + side rails + bottom tray + golden knob
      addBox(dw, dh, 0.04, 0, 0, 0, wood, pivot);
      addBox(dw - 0.06, 0.03, dd, 0, -dh / 2 + 0.02, -dd / 2, woodDark, pivot);
      addBox(0.03, dh - 0.03, dd, -dw / 2 + 0.02, 0, -dd / 2, woodDark, pivot);
      addBox(0.03, dh - 0.03, dd, dw / 2 - 0.02, 0, -dd / 2, woodDark, pivot);
      const knob = new Mesh(bin.geo(new SphereGeometry(0.032, 10, 10)), metal);
      knob.position.set(0, 0, 0.045);
      pivot.add(knob);
      label = "Open Drawer";
    } else if (rc.kind === "cabinet") {
      // Hinge on left edge of cabinet front so door swings cleanly outward
      const doorW = w - 0.16;
      const doorH = 1.18;
      pivot.position.set(-doorW / 2, localSpec.y, localSpec.z);
      addBox(doorW, doorH, 0.045, doorW / 2, 0, 0, wood, pivot);
      addBox(doorW - 0.14, doorH - 0.18, 0.055, doorW / 2, 0, 0.005, woodDark, pivot);
      const handle = new Mesh(bin.geo(new CylinderGeometry(0.016, 0.016, 0.16, 10)), metal);
      handle.position.set(doorW - 0.1, 0, 0.048);
      pivot.add(handle);
      label = "Open Cabinet";
    } else {
      // Chest or crate lid hinged at the back edge
      const lidW = rc.kind === "lid" ? 0.6 : w + 0.02;
      const lidD = rc.kind === "lid" ? 0.64 : d + 0.02;
      pivot.position.set(localSpec.x, localSpec.y, -lidD / 2 + (rc.kind === "lid" ? 0 : 0));
      addBox(lidW, 0.14, lidD, 0, 0.07, lidD / 2, woodDark, pivot);
      addBox(lidW - 0.06, 0.04, 0.04, 0, 0.06, lidD + 0.01, metal, pivot);
      label = rc.kind === "chest" ? "Open Chest" : "Lift Lid";
    }

    tagTree(pivot, { kind: "container", containerId: rc.id, label });
    group.add(pivot);
    raycastTargets.push(pivot);

    containersOut.set(rc.id, {
      id: rc.id,
      kind: rc.kind,
      pivot,
      closedPos: [pivot.position.x, pivot.position.y, pivot.position.z],
      closedRot: [pivot.rotation.x, pivot.rotation.y, pivot.rotation.z],
      progress: 0,
      targetProgress: 0,
      anchor: [rc.anchor.x, rc.anchor.y, rc.anchor.z],
      facing: rc.facing,
      label,
    });
  }

  return group;
}

/** Builds the complete stylized 3D room, furniture, interactive containers, and props from a GeneratedRoom. */
export function buildSeekScene(
  bin: ResourceBin,
  room: GeneratedRoom,
  palette: ThemePalette,
): BuiltScene {
  const root = new Group();
  const containers = new Map<string, InteractiveContainerMesh>();
  const props = new Map<string, InteractivePropMesh>();
  const raycastTargets: Object3D[] = [];

  const { width, depth, height } = room.bounds;
  const halfW = width / 2;
  const halfD = depth / 2;

  // Floor with stylized tile pattern
  const floorTex = checkerTexture(bin, palette.floor, palette.floorAlt, palette.trim);
  const floorMat = bin.mat(
    new MeshStandardMaterial({ map: floorTex, roughness: 0.62, metalness: 0.08 }),
  );
  const floor = new Mesh(bin.geo(new PlaneGeometry(width, depth)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  tagTree(floor, { kind: "room" });
  root.add(floor);
  raycastTargets.push(floor);

  // Ceiling
  const ceiling = new Mesh(
    bin.geo(new PlaneGeometry(width, depth)),
    stdMat(bin, palette.ceiling, 0.85, 0.02),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = height;
  root.add(ceiling);

  // Four walls + lower wainscoting + gold trim molding
  const wallMat = stdMat(bin, palette.wall, 0.78, 0.04);
  const wainscotMat = stdMat(bin, palette.wallLower, 0.7, 0.06);
  const trimMat = glossyMat(bin, palette.trim, 0.3, 0.55);

  const addWall = (w: number, x: number, z: number, rotY: number) => {
    const wg = new Group();
    wg.position.set(x, 0, z);
    wg.rotation.y = rotY;
    const upper = new Mesh(bin.geo(new PlaneGeometry(w, height)), wallMat);
    upper.position.y = height / 2;
    const lower = new Mesh(bin.geo(new BoxGeometry(w, 1.05, 0.06)), wainscotMat);
    lower.position.set(0, 0.525, 0.03);
    const rail = new Mesh(bin.geo(new BoxGeometry(w, 0.07, 0.09)), trimMat);
    rail.position.set(0, 1.07, 0.045);
    const crown = new Mesh(bin.geo(new BoxGeometry(w, 0.14, 0.12)), trimMat);
    crown.position.set(0, height - 0.07, 0.06);
    wg.add(upper, lower, rail, crown);
    tagTree(wg, { kind: "room" });
    root.add(wg);
    raycastTargets.push(wg);
  };

  addWall(width, 0, -halfD, 0);
  addWall(width, 0, halfD, Math.PI);
  addWall(depth, -halfW, 0, Math.PI / 2);
  addWall(depth, halfW, 0, -Math.PI / 2);

  // Glowing high fantasy window on North & South walls for warm atmospheric depth
  const windowGlow = bin.mat(
    new MeshBasicMaterial({ color: palette.accent, transparent: true, opacity: 0.35 }),
  );
  for (const [wx, wz, ry] of [
    [0, -halfD + 0.08, 0],
    [0, halfD - 0.08, Math.PI],
  ] as const) {
    const frame = new Mesh(bin.geo(new RingGeometry(0.62, 0.78, 24)), trimMat);
    frame.position.set(wx, 3.0, wz);
    frame.rotation.y = ry;
    const pane = new Mesh(bin.geo(new CircleGeometry(0.62, 24)), windowGlow);
    pane.position.set(wx, 3.0, wz);
    pane.rotation.y = ry;
    root.add(frame, pane);
  }

  // Hanging ceiling chandelier ring
  const chandelier = new Group();
  chandelier.position.set(0, height - 0.55, 0);
  const rod = new Mesh(bin.geo(new CylinderGeometry(0.03, 0.03, 0.55, 10)), trimMat);
  rod.position.y = 0.275;
  const ring = new Mesh(bin.geo(new TorusGeometry(0.75, 0.045, 10, 28)), trimMat);
  ring.rotation.x = Math.PI / 2;
  chandelier.add(rod, ring);
  const bulbMat = bin.mat(new MeshBasicMaterial({ color: "#fff5d6" }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const bulb = new Mesh(bin.geo(new SphereGeometry(0.07, 10, 10)), bulbMat);
    bulb.position.set(Math.cos(a) * 0.75, 0.06, Math.sin(a) * 0.75);
    chandelier.add(bulb);
  }
  root.add(chandelier);

  // Decorative woven rug in the center
  const rugGroup = new Group();
  rugGroup.position.set(room.rug.x, 0.012, room.rug.z);
  rugGroup.rotation.y = room.rug.rotY;
  const rugBorder = new Mesh(
    bin.geo(new PlaneGeometry(room.rug.width + 0.18, room.rug.depth + 0.18)),
    stdMat(bin, palette.rugTrim, 0.85, 0.15),
  );
  rugBorder.rotation.x = -Math.PI / 2;
  const rugInner = new Mesh(
    bin.geo(new PlaneGeometry(room.rug.width, room.rug.depth)),
    stdMat(bin, palette.rug, 0.9, 0.05),
  );
  rugInner.rotation.x = -Math.PI / 2;
  rugInner.position.y = 0.004;
  rugGroup.add(rugBorder, rugInner);
  root.add(rugGroup);

  // Contact shadow shared material
  const shadowMat = bin.mat(
    new MeshBasicMaterial({
      map: contactShadowTexture(bin),
      transparent: true,
      depthWrite: false,
    }),
  );

  // Furniture + interactive containers
  for (const placement of room.furniture) {
    const piece = buildFurniturePiece(
      bin,
      placement,
      palette,
      room.containers,
      shadowMat,
      containers,
      raycastTargets,
    );
    root.add(piece);
  }

  // Props (targets, decoys, and clutter). Props inside closed containers stay hidden until opened.
  for (const prop of room.props) {
    const group = buildPropMesh(bin, prop);
    group.position.set(prop.pos.x, prop.pos.y, prop.pos.z);
    group.rotation.y = prop.rotY;
    group.visible = prop.containerId === null;
    tagTree(group, {
      kind: "prop",
      propId: prop.id,
      isTarget: prop.isTarget,
      containerId: prop.containerId,
      label: prop.label,
    });
    root.add(group);
    raycastTargets.push(group);
    props.set(prop.id, {
      id: prop.id,
      label: prop.label,
      isTarget: prop.isTarget,
      containerId: prop.containerId,
      group,
      baseX: prop.pos.x,
      baseY: prop.pos.y,
      baseZ: prop.pos.z,
      collected: false,
      collectAnim: 0,
      shakeTimer: 0,
    });
  }

  return { root, containers, props, raycastTargets };
}
