// The parts that are painted rather than modelled, on canvases the size of the grid (hair has 200
// pixels of room above it): hair made of curls picked from the "Short curls" art, cropped hair,
// twists, beards, freckles and the big smile. Hair and beards are grey, for the hair colour.

const W = 1024;
const ABOVE = 200;
const MID = 513;
const sheet = (above = 0) => new OffscreenCanvas(W, W + above);

/** The same numbers every time, so making the art again gives the same art. */
function dice(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const load = async (path) => createImageBitmap(await (await fetch(`/front/${path}.webp`)).blob());
const grey = (v, a = 1) => `rgb(${v} ${v} ${v} / ${a})`;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** How far a point is from an ellipse's middle: 1 on its edge. */
const oval = (x, y, [cx, cy, rx, ry]) => Math.hypot((x - cx) / rx, (y - cy) / ry);
/** The skin hair leaves bare: the face, up to the hairline. */
const FACE = [MID, 505, 218, 258];
const SKULL = [MID, 375, 252, 224];

// Curls ----------------------------------------------------------------------------------------

/** Where the best curls are on the Short curls art: x, y (with the room above) and size. */
const CURLS = [
  [482, 391, 33],
  [547, 378, 34],
  [612, 393, 31],
  [495, 340, 29],
  [363, 348, 27],
  [425, 355, 28],
  [352, 418, 27],
  [665, 418, 26],
  [585, 335, 28],
  [650, 362, 26],
];

async function curls() {
  const art = await load("hair/hc2/front");
  return CURLS.map(([x, y, r]) => {
    const size = Math.ceil(r * 2);
    const c = new OffscreenCanvas(size, size);
    const ctx = c.getContext("2d");
    ctx.drawImage(art, x - r, y - r, size, size, 0, 0, size, size);
    // Soft at its edge, so curls sit into each other.
    const fade = ctx.createRadialGradient(r, r, r * 0.86, r, r, r);
    fade.addColorStop(0, "#000");
    fade.addColorStop(1, "transparent");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, size, size);
    return c;
  });
}

/**
 * Fills a shape with curls, lit from above on the left like the rest of the art. `ball` is the
 * oval whose roundness lights them; `inside` says whether a curl may sit at a point.
 */
function fillCurls(ctx, sprites, { ball, inside, size = 1, seed = 7, light = 1 }) {
  const random = dice(seed);
  const [cx, cy, rx, ry] = ball;
  const step = 33 * size;
  const spots = [];
  for (let y = cy - ry - step; y < cy + ry + step; y += step * 0.86) {
    for (let x = cx - rx - step; x < cx + rx + step; x += step) {
      const px = x + (random() - 0.5) * step;
      const py = y + (random() - 0.5) * step;
      if (inside(px, py)) spots.push([px, py, oval(px, py, ball)]);
    }
  }
  // From the outside in, so the nearest curls are on top.
  spots.sort((a, b) => b[2] - a[2]);
  for (const [x, y, d] of spots) {
    ctx.fillStyle = grey(30, 0.8);
    ctx.beginPath();
    ctx.arc(x + 1, y + 3, 28 * size, 0, 7);
    ctx.fill();
    const nx = (x - cx) / rx;
    const ny = (y - cy) / ry;
    const nz = Math.sqrt(Math.max(0, 1 - d * d));
    const lit = clamp((-0.4 * nx - 0.62 * ny + 0.66 * nz) * 0.62 + 0.4, 0.34, 0.95) * light;
    const s = sprites[Math.floor(random() * sprites.length)];
    const w = s.width * size * (1.12 + random() * 0.35);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((random() - 0.5) * 1.8);
    if (random() < 0.5) ctx.scale(-1, 1);
    ctx.filter = `brightness(${lit.toFixed(2)}) contrast(0.92)`;
    ctx.drawImage(s, -w / 2, -w / 2, w, w);
    ctx.restore();
  }
}

/** Hair cut close to the head: tiny strokes, thinning out to the skin at the edges. */
function cropped(ctx, { inside, density = 26000, seed = 3, long = 7, dark = 1 }) {
  const random = dice(seed);
  for (let i = 0; i < density; i++) {
    const x = MID + (random() - 0.5) * 540;
    const y = 130 + random() * 640;
    const cover = inside(x, y);
    if (cover <= 0 || random() > cover * 1.25) continue;
    const nx = (x - MID) / 252;
    const ny = (y - 375) / 224;
    const lit = clamp(0.62 - nx * 0.22 - ny * 0.34, 0.3, 1);
    const angle = Math.atan2(y - 250, x - MID) + (random() - 0.5) * 1.4;
    const l = long * (0.6 + random() * 0.8);
    ctx.strokeStyle = grey(Math.round((58 + random() * 120) * lit * dark), 0.35 + 0.6 * cover);
    ctx.lineWidth = 1.6 + random() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * l, y + Math.sin(angle) * l);
    ctx.stroke();
  }
}

/** A solid, soft-edged base under strokes, so skin doesn't show between them. */
function under(ctx, inside, tone, most = 0.94) {
  const { width, height } = ctx.canvas;
  const t = ctx.getTransform();
  const image = ctx.getImageData(0, 0, width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = clamp(inside(x, y - t.f)) * most;
      if (a <= 0) continue;
      const i = (y * width + x) * 4;
      const v = tone * clamp(1.05 - (x - MID) / 900 - (y - t.f - 250) / 900, 0.6, 1.2);
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
      image.data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** The top of the skull above a sharp hairline: 1 well inside, 0 outside, soft between. */
const scalp =
  (soft = 26, low = 455) =>
  (x, y) => {
    const head = clamp((1.03 - oval(x, y, SKULL)) * 50);
    const line = clamp(((oval(x, y, FACE) - 1) * 230) / soft + 0.15);
    const side = clamp((low - y) / 90);
    return head * line * side;
  };

const hairSheet = () => {
  const c = sheet(ABOVE);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.translate(0, ABOVE);
  return [c, ctx];
};

/** The hair's soft shadow on the skin: the hair itself, dark, blurred and a little lower. */
async function shadowOf(front) {
  const [c, ctx] = hairSheet();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = "blur(13px) brightness(0)";
  ctx.globalAlpha = 0.5;
  ctx.drawImage(front, 0, 17);
  ctx.filter = "none";
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(await load("face-shape/classic/head-4"), 0, ABOVE);
  return c;
}

async function afro() {
  const sprites = await curls();
  const ball = [MID, 325, 345, 300];
  const [back, b] = hairSheet();
  fillCurls(b, sprites, {
    ball,
    inside: (x, y) => oval(x, y, ball) < 0.95 && y < 590,
    light: 0.62,
    seed: 5,
  });
  const [front, f] = hairSheet();
  fillCurls(f, sprites, {
    ball,
    inside: (x, y) =>
      oval(x, y, ball) < 0.95 && oval(x, y, FACE) > 1.07 && y < 430 + Math.abs(x - MID) * 0.05,
    seed: 11,
  });
  return { back, front, shadow: await shadowOf(front) };
}

async function curlyTop() {
  const sprites = await curls();
  const [front, f] = hairSheet();
  const sides = scalp(34, 440);
  under(f, sides, 44, 0.86);
  cropped(f, { inside: sides, long: 6 });
  const ball = [MID - 6, 190, 236, 132];
  fillCurls(f, sprites, {
    ball,
    inside: (x, y) => oval(x, y, ball) < 0.95 && oval(x, y, FACE) > 1.045,
    size: 1.08,
    seed: 19,
  });
  return { front, shadow: await shadowOf(front) };
}

async function lowCut() {
  const [front, f] = hairSheet();
  const inside = scalp(16, 450);
  under(f, inside, 66, 0.93);
  cropped(f, { inside, long: 6, density: 42000 });
  return { front, shadow: await shadowOf(front) };
}

/** Hair pulled back flat over the skull, in strands towards a point on each side. */
function sleek(ctx, aim) {
  const inside = scalp(14, 480);
  under(ctx, inside, 58);
  const random = dice(23);
  for (let i = 0; i < 5200; i++) {
    const x = MID + (random() - 0.5) * 520;
    const y = 140 + random() * 340;
    const cover = inside(x, y);
    if (cover < 0.3) continue;
    const [ax, ay] = aim(x);
    const angle = Math.atan2(ay - y, ax - x);
    const l = 26 + random() * 30;
    const shine = Math.exp(-(((y - 215 + Math.abs(x - MID) * 0.12) / 26) ** 2));
    ctx.strokeStyle = grey(Math.round(40 + random() * 66 + shine * 90), 0.55 * cover);
    ctx.lineWidth = 1 + random() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * l, y + Math.sin(angle) * l);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "destination-in";
  const mask = new OffscreenCanvas(ctx.canvas.width, ctx.canvas.height);
  const m = mask.getContext("2d", { willReadFrequently: true });
  m.translate(0, ABOVE);
  under(m, inside, 0, 1);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(mask, 0, 0);
  ctx.restore();
  ctx.globalCompositeOperation = "source-over";
}

/** A shiny hair tie, as a short thick band. */
function tie(ctx, x, y, angle, colour, dark) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createLinearGradient(-44, 0, 44, 0);
  g.addColorStop(0, dark);
  g.addColorStop(0.35, colour);
  g.addColorStop(0.45, "#fff3c4");
  g.addColorStop(0.58, colour);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-44, -13, 88, 26, 13);
  ctx.fill();
  ctx.restore();
}

async function puffs() {
  const sprites = await curls();
  const [front, f] = hairSheet();
  sleek(f, (x) => (x < MID ? [330, 150] : [696, 150]));
  // The parting.
  const part = f.createLinearGradient(MID - 7, 0, MID + 7, 0);
  part.addColorStop(0, "transparent");
  part.addColorStop(0.5, "rgb(0 0 0 / 85%)");
  part.addColorStop(1, "transparent");
  f.globalCompositeOperation = "destination-out";
  f.fillStyle = part;
  f.fillRect(MID - 7, 150, 14, 110);
  f.globalCompositeOperation = "source-over";
  const [details, d] = hairSheet();
  for (const side of [-1, 1]) {
    const ball = [MID + side * 262, 92, 150, 142];
    fillCurls(f, sprites, {
      ball,
      inside: (x, y) => oval(x, y, ball) < 0.92,
      seed: 31 + side,
    });
    tie(d, MID + side * 178, 188, side * 0.86, "#ffc233", "#a8630f");
  }
  return { front, details, shadow: await shadowOf(front) };
}

/** Rope twists that start at the crown and fall round the face. */
async function twists() {
  const rope = (ctx, points, width, lit) => {
    const [a, b, c] = points;
    const n = 17;
    const at = (t) => [
      (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * b[0] + t * t * c[0],
      (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * b[1] + t * t * c[1],
    ];
    for (let i = 0; i <= n * 3; i++) {
      const t = i / (n * 3);
      const [x, y] = at(t);
      const r = (width / 2) * (t > 0.9 ? 1 - (t - 0.9) * 5 : 1);
      ctx.fillStyle = grey(20);
      ctx.beginPath();
      ctx.arc(x + 1.5, y + 2.5, r + 2, 0, 7);
      ctx.fill();
    }
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [x, y] = at(t);
      const [x2, y2] = at(Math.min(1, t + 0.02));
      const r = (width / 2) * (t > 0.9 ? 1 - (t - 0.9) * 5 : 1);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(y2 - y || 1, x2 - x || 0) + 0.75);
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 1, 0, 0, r * 1.15);
      g.addColorStop(0, grey(Math.round(215 * lit)));
      g.addColorStop(0.45, grey(Math.round(122 * lit)));
      g.addColorStop(1, grey(26));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.2, r * 0.72, 0, 0, 7);
      ctx.fill();
      ctx.restore();
    }
  };
  const random = dice(41);
  const [back, b] = hairSheet();
  for (let i = 0; i < 26; i++) {
    const t = i / 25 - 0.5;
    const x = MID + t * 640;
    rope(
      b,
      [
        [MID + t * 380, 260],
        [x, 330],
        [x + t * 40, 690 - Math.abs(t) * 60],
      ],
      32,
      0.55,
    );
  }
  const [front, f] = hairSheet();
  const inside = scalp(10, 430);
  under(f, inside, 30);
  // The crown, then each side from the back to the front.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 17; i++) {
      const t = (i + (row % 2) * 0.5) / 16.5 - 0.5;
      const side = Math.sign(t) || 1;
      const k = Math.abs(t) * 2;
      const start = [MID + side * k * 120 - 18, 128 + k * k * 46 + row * 12];
      const reach = 1 - row * 0.07;
      const end = [
        MID + side * (225 + k * 105) * reach + (random() - 0.5) * 18,
        300 + k * 250 - row * 26 + random() * 40,
      ];
      const bend = [MID + side * (150 + k * 215) * reach, 105 + k * 45 + row * 20];
      rope(f, [start, bend, end], 31, 1 - (side > 0 ? 0.16 : 0) - k * 0.12 + row * 0.05);
    }
  }
  // Under a hat, they come out from its edge and fall closer to the head.
  const [hatBack, hb] = hairSheet();
  for (let i = 0; i < 22; i++) {
    const t = i / 21 - 0.5;
    const x = MID + t * 560;
    rope(
      hb,
      [
        [MID + t * 440, 285],
        [x, 400],
        [x + t * 50, 680 - Math.abs(t) * 50],
      ],
      32,
      0.55,
    );
  }
  const [hatFront, hf] = hairSheet();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = MID + side * (268 - i * 15);
      rope(
        hf,
        [
          [MID + side * (232 - i * 9), 285],
          [x + side * 18, 380],
          [x + side * 14, 600 - i * 52 + random() * 20],
        ],
        30,
        side > 0 ? 0.8 : 0.95,
      );
    }
  }
  return {
    back,
    front,
    shadow: await shadowOf(front),
    "hat-back": hatBack,
    "hat-front": hatFront,
  };
}

/** What's behind the long straight hair: the hair at the back of the neck. */
async function longBack() {
  const [back, b] = hairSheet();
  const random = dice(53);
  b.fillStyle = grey(30);
  b.beginPath();
  b.roundRect(262, 330, 502, 640, 90);
  b.fill();
  for (let i = 0; i < 420; i++) {
    const x = 268 + random() * 490;
    b.strokeStyle = grey(Math.round(20 + random() * 42), 0.6);
    b.lineWidth = 1.5 + random() * 2.5;
    b.beginPath();
    b.moveTo(x, 420);
    b.lineTo(x + (x - MID) * 0.02, 968);
    b.stroke();
  }
  return { back };
}

// Beards ---------------------------------------------------------------------------------------

/** The lower face: 0 in the middle of the mouth's own space, rising to the jaw. */
const JAW = [MID, 530, 236, 227];
const LIPS = [510, 664, 104, 58];
const tash = (x, y) =>
  clamp((1 - oval(x, y, [510 + (x < 510 ? -44 : 44), 628 + Math.abs(x - 510) * 0.1, 52, 16])) * 3);

function beard(inside, { tone = 62, density = 60000 } = {}) {
  const c = sheet();
  const ctx = c.getContext("2d", { willReadFrequently: true });
  under(ctx, inside, tone, 0.8);
  cropped(ctx, { inside, density, long: 8, seed: 61 });
  return { "facial-hair": c };
}

const full = (x, y) => {
  const jaw = clamp((1 - oval(x, y, JAW)) * 26 + 0.25);
  const cheek = clamp((y - (540 + (1 - Math.abs(x - MID) / 236) * 122)) / 42);
  const mouth = clamp((oval(x, y, LIPS) - 1) * 6);
  return Math.max(jaw * cheek * mouth, tash(x, y));
};
const goatee = (x, y) => {
  const chin = clamp((1 - oval(x, y, [510, 738, 78, 40])) * 3.4);
  return Math.max(chin * clamp((1 - oval(x, y, JAW)) * 30 + 0.2), tash(x, y));
};

// Face ------------------------------------------------------------------------------------------

function freckles() {
  const c = sheet();
  const ctx = c.getContext("2d");
  const random = dice(71);
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    const x = 510 + side * (52 + random() * 118);
    const y = 566 + random() * 52 - Math.abs(x - 510) * 0.12;
    ctx.fillStyle = `rgb(92 34 14 / ${0.26 + random() * 0.24})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 2.6 + random() * 2.6, 2.3 + random() * 2, random() * 3, 0, 7);
    ctx.fill();
  }
  return { accessory: c };
}

/** Skin tones, lightest first: the same as the skin palette in parts.ts. */
const SKIN = [
  "#f7ac7a",
  "#ee9e67",
  "#dd844e",
  "#d2703b",
  "#c25e34",
  "#be5c2e",
  "#863e24",
  "#622d1e",
];
const toward = (colour, target, t) => {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [a, b] = [p(colour), p(target)];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(" ")})`;
};

/** A big open smile, with the lips in a shade of each skin tone. */
function smile() {
  const files = {};
  SKIN.forEach((skin, tone) => {
    const c = sheet();
    const ctx = c.getContext("2d");
    ctx.translate(510, 640);
    const open = new Path2D(
      "M-86 -6 C-56 9 -30 13 0 13 C30 13 56 9 86 -6 C84 42 46 74 0 74 C-46 74 -84 42 -86 -6Z",
    );
    const lips = new Path2D(
      "M-97 -11 C-62 1 -34 -1 -12 -3 C-5 -3.500 5 -3.500 12 -3 C34 -1 62 1 97 -11 C96 46 54 87 0 87 C-54 87 -96 46 -97 -11Z",
    );
    // A little shade under the lip, and creases at the corners.
    ctx.save();
    ctx.filter = "blur(9px)";
    ctx.fillStyle = "rgb(50 12 6 / 38%)";
    ctx.beginPath();
    ctx.ellipse(0, 88, 48, 9, 0, 0, 7);
    ctx.fill();
    ctx.filter = "blur(3px)";
    ctx.strokeStyle = "rgb(60 14 6 / 50%)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 99, -24);
      ctx.quadraticCurveTo(s * 110, -10, s * 98, 4);
      ctx.stroke();
    }
    ctx.restore();
    const lip = ctx.createLinearGradient(0, -10, 0, 88);
    lip.addColorStop(0, toward(skin, "#5a1408", 0.5));
    lip.addColorStop(0.7, toward(skin, "#a8301c", 0.42));
    lip.addColorStop(0.9, toward(skin, "#e07a5c", 0.42));
    lip.addColorStop(1, toward(skin, "#8a2a16", 0.45));
    ctx.fillStyle = lip;
    ctx.fill(lips);
    ctx.save();
    ctx.clip(open);
    const inside = ctx.createLinearGradient(0, 0, 0, 74);
    inside.addColorStop(0, "#2a0706");
    inside.addColorStop(1, "#5c1310");
    ctx.fillStyle = inside;
    ctx.fill(open);
    // Tongue.
    const tongue = ctx.createRadialGradient(-8, 54, 4, 0, 70, 52);
    tongue.addColorStop(0, "#ff8a80");
    tongue.addColorStop(0.6, "#ee4f4c");
    tongue.addColorStop(1, "#b92a30");
    ctx.fillStyle = tongue;
    ctx.beginPath();
    ctx.ellipse(0, 78, 49, 27, 0, 0, 7);
    ctx.fill();
    // Teeth, whitest in the middle.
    const teeth = ctx.createLinearGradient(-86, 0, 86, 0);
    teeth.addColorStop(0, "#b9a29a");
    teeth.addColorStop(0.24, "#fdf8f3");
    teeth.addColorStop(0.7, "#ffffff");
    teeth.addColorStop(1, "#a8918a");
    ctx.fillStyle = teeth;
    ctx.fill(new Path2D("M-92 -14 L92 -14 L80 14 C62 34 32 40 0 40 C-32 40 -62 34 -80 14Z"));
    ctx.strokeStyle = "rgb(150 110 100 / 26%)";
    ctx.lineWidth = 1.6;
    for (const x of [-57, -38, -19, 0, 19, 38, 57]) {
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x * 0.96, 38);
      ctx.stroke();
    }
    // The lip's shadow on the teeth.
    ctx.filter = "blur(4px)";
    ctx.strokeStyle = "rgb(60 10 6 / 55%)";
    ctx.lineWidth = 9;
    ctx.stroke(open);
    ctx.restore();
    // Shine on the lower lip.
    ctx.filter = "blur(2.5px)";
    ctx.strokeStyle = "rgb(255 225 210 / 42%)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-30, 77);
    ctx.quadraticCurveTo(0, 84, 24, 78);
    ctx.stroke();
    ctx.filter = "none";
    files[`mouth-${tone}`] = c;
  });
  return files;
}

export const PAINTED = [
  { out: "hair/hc1", paint: longBack },
  { out: "hair/hd1", paint: afro },
  { out: "hair/hd2", paint: puffs },
  { out: "hair/hd3", paint: lowCut },
  { out: "hair/hd4", paint: curlyTop },
  { out: "hair/hd5", paint: twists },
  { out: "facial-hair/beard", paint: () => beard(full) },
  { out: "facial-hair/goatee", paint: () => beard(goatee) },
  { out: "facial-hair/tash", paint: () => beard(tash) },
  { out: "accessory/freckles", paint: freckles },
  { out: "mouth/m30", paint: smile },
];
