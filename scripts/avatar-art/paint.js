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

// Straight and wavy hair ------------------------------------------------------------------------

const along = ([a, b, c, d], t) => {
  const u = 1 - t;
  return [0, 1].map(
    (i) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i],
  );
};

/**
 * One lock: strands side by side along a curve (four points), wide in the middle and coming to
 * a point (less so if `blunt` is under 1), dark at its edges with a band of light across it. `wave` bends it from side to side.
 */
function lock(
  ctx,
  random,
  curve,
  { width = 44, lit = 1, shineAt = 0.34, wave = 0, root = 0.55, blunt = 1 } = {},
) {
  const steps = 26;
  const spine = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [x, y] = along(curve, t);
    const [x2, y2] = along(curve, Math.min(1, t + 0.01));
    const [x1, y1] = along(curve, Math.max(0, t - 0.01));
    const l = Math.hypot(x2 - x1, y2 - y1) || 1;
    const n = [-(y2 - y1) / l, (x2 - x1) / l];
    const sway = Math.sin(t * 9 + curve[0][0]) * wave * t;
    const half =
      (width / 2) *
      (t < 0.35 ? root + (1 - root) * (t / 0.35) : 1) *
      (1 - Math.max(0, t - 0.55) ** 1.6 * 3.2 * blunt);
    spine.push({ x: x + n[0] * sway, y: y + n[1] * sway, n, half: Math.max(0.6, half), t });
  }
  // The body, with a dark edge that parts it from the lock beneath.
  const outline = (grow) => {
    ctx.beginPath();
    spine.forEach((p, i) => {
      const at = [p.x + p.n[0] * (p.half + grow), p.y + p.n[1] * (p.half + grow)];
      if (i) ctx.lineTo(...at);
      else ctx.moveTo(...at);
    });
    for (const p of [...spine].reverse())
      ctx.lineTo(p.x - p.n[0] * (p.half + grow), p.y - p.n[1] * (p.half + grow));
    ctx.closePath();
  };
  ctx.fillStyle = grey(26, 0.55);
  outline(3);
  ctx.fill();
  ctx.fillStyle = grey(Math.round(74 * lit));
  outline(0);
  ctx.fill();
  const strands = Math.round(width * 0.9);
  for (let s = 0; s < strands; s++) {
    const across = (s / (strands - 1)) * 2 - 1;
    const round = Math.sqrt(1 - (across * 0.92) ** 2);
    const own = 0.82 + random() * 0.36;
    ctx.lineWidth = 1 + random() * 1.3;
    for (let i = 0; i < steps; i++) {
      const [p, q] = [spine[i], spine[i + 1]];
      const shine = Math.exp(-(((p.t - shineAt) / 0.17) ** 2));
      const v = (42 + 66 * round + 92 * shine * round) * own * lit;
      ctx.strokeStyle = grey(Math.round(clamp(v, 18, 225)), 0.85);
      ctx.beginPath();
      ctx.moveTo(p.x + p.n[0] * p.half * across, p.y + p.n[1] * p.half * across);
      ctx.lineTo(q.x + q.n[0] * q.half * across, q.y + q.n[1] * q.half * across);
      ctx.stroke();
    }
  }
}

/** Short at the sides, longer on top and combed across the forehead from a parting. */
async function sideSweep() {
  const random = dice(83);
  const [front, f] = hairSheet();
  const sides = scalp(22, 470);
  under(f, sides, 62, 0.95);
  cropped(f, { inside: sides, long: 15, density: 30000, seed: 85 });
  const part = MID + 108;
  // The short side of the parting.
  for (let i = 0; i < 8; i++) {
    const k = i / 7;
    lock(
      f,
      random,
      [
        [part + 4, 200 - k * 50],
        [part + 60 + k * 6, 134 + (1 - k) * 60],
        [part + 128, 196 + (1 - k) * 40],
        [part + 146 - (1 - k) * 30, 352 - k * 12 + random() * 16],
      ],
      { width: 46, lit: 0.78, shineAt: 0.4 },
    );
  }
  // The long side, from the back of the head to the front.
  for (let i = 0; i < 13; i++) {
    const k = i / 12;
    lock(
      f,
      random,
      [
        [part + 26 - k * 22, 134 + k * 92],
        [part - 130 + k * 24, 34 + k * 112],
        [MID - 212 + k * 60, 72 + k * 150],
        [MID - 268 + k * 62 + random() * 12, 338 - k * 14 + random() * 12],
      ],
      { width: 58, lit: 0.9 + k * 0.16 },
    );
  }
  return { front, shadow: await shadowOf(front) };
}

/** Loose waves on top, falling a little onto the forehead. */
async function shortWaves() {
  const random = dice(91);
  const [front, f] = hairSheet();
  const sides = scalp(22, 480);
  under(f, sides, 60, 0.95);
  cropped(f, { inside: sides, long: 16, density: 30000, seed: 93 });
  for (let row = 0; row < 3; row++) {
    const count = 13 - row;
    for (let i = 0; i < count; i++) {
      // From the outside in, so the middle ones lie on top.
      const o = i % 2 ? count - 1 - (i >> 1) : i >> 1;
      const t = o / (count - 1) - 0.5;
      const k = Math.abs(t) * 2;
      const s = Math.sign(t) || 1;
      const y = 134 + row * 24 + k * 34;
      lock(
        f,
        random,
        [
          [MID + 24 + t * 170, y],
          [MID + 10 + t * 380, y - 104 + row * 34 + k * 40],
          [MID + t * (528 - row * 40), y - 10 + k * 50],
          [
            MID + s * k * (256 - row * 24) + (random() - 0.5) * 34,
            256 + k * 104 - row * 2 + random() * 22,
          ],
        ],
        { width: 54, wave: 15, lit: 0.95 - (s > 0 ? 0.12 : 0) + row * 0.06, shineAt: 0.45 },
      );
    }
  }
  return { front, shadow: await shadowOf(front) };
}

/** A straight bob to the chin, with a fringe. */
async function bob() {
  const random = dice(101);
  const [back, b] = hairSheet();
  for (let i = 0; i < 17; i++) {
    const t = i / 16 - 0.5;
    lock(
      b,
      random,
      [
        [MID + t * 380, 220],
        [MID + t * 620, 330],
        [MID + t * 640, 560],
        [MID + t * 520, 716],
      ],
      { width: 70, lit: 0.5, root: 1 },
    );
  }
  const [front, f] = hairSheet();
  const inside = scalp(14, 420);
  under(f, inside, 60);
  for (const s of [-1, 1]) {
    // Down each side, turning in under the jaw, from the back to the front.
    for (let i = 0; i < 9; i++) {
      const k = i / 8;
      lock(
        f,
        random,
        [
          [MID - s * (14 - k * 26), 130 + k * 18],
          [MID + s * (250 - k * 46), 96 + k * 44],
          [MID + s * (352 - k * 62), 420],
          [MID + s * (276 - k * 40), 722 - k * 28 + random() * 10],
        ],
        { width: 62, lit: (s < 0 ? 1 : 0.84) * (0.86 + k * 0.14), shineAt: 0.36, root: 0.8 },
      );
    }
  }
  // The fringe, from its ends to the middle: a layer to fill it, then one on top.
  for (const row of [0, 1]) {
    for (let i = 0; i < 17; i++) {
      const o = i % 2 ? 16 - (i >> 1) : i >> 1;
      const t = (o + row * 0.5) / 16.5 - 0.5;
      lock(
        f,
        random,
        [
          [MID + t * 90, 140],
          [MID + t * 250, 146],
          [MID + t * 376, 236],
          [MID + t * 400, 338 + Math.abs(t) * 40 + random() * 14 - row * 8],
        ],
        { width: 58, lit: 0.98 - (t > 0 ? t * 0.3 : 0), shineAt: 0.62, root: 0.7, blunt: 0.5 },
      );
    }
  }
  return { back, front, shadow: await shadowOf(front) };
}

// Fair skin -------------------------------------------------------------------------------------

/** Skin tones made from the lightest painted head: their number, and how each colour changes. */
const FAIR = { 8: [1.0, 1.15, 1.34], 9: [0.955, 1.08, 1.2] };

async function recoloured(path, change) {
  const art = await load(path);
  const c = new OffscreenCanvas(art.width, art.height);
  const ctx = c.getContext("2d");
  ctx.drawImage(art, 0, 0);
  const image = ctx.getImageData(0, 0, c.width, c.height);
  const d = image.data;
  // Brightest colours ease off towards white instead of being cut short.
  const ease = (v) => (v < 200 ? v : 200 + 55 * Math.tanh((v - 200) / 55));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    for (let k = 0; k < 3; k++) {
      const v = d[i + k];
      d[i + k] = change[k] === 1 ? v : Math.max(Math.min(v, 255), ease(v * change[k]));
      if (change[k] < 1) d[i + k] = v * change[k];
    }
  }
  ctx.putImageData(image, 0, 0);
  return c;
}
const fair =
  (path, name, strength = 1) =>
  async () =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(FAIR).map(async ([tone, change]) => [
          `${name}-${tone}`,
          await recoloured(
            `${path}/${name}-0`,
            change.map((v) => 1 + (v - 1) * strength),
          ),
        ]),
      ),
    );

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

/** Skin tones by number: the same as the skin palette in parts.ts. */
const SKIN = [
  "#f7ac7a",
  "#ee9e67",
  "#dd844e",
  "#d2703b",
  "#c25e34",
  "#be5c2e",
  "#863e24",
  "#622d1e",
  "#f7c6a4",
  "#ebba92",
];
const toward = (colour, target, t) => {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const [a, b] = [p(colour), p(target)];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(" ")})`;
};

/**
 * A smile, with the lips in a shade of each skin tone. `half` is half its width and `depth` how
 * far it opens; `lift` how much the corners turn up; `lip` how full the lips are. The teeth are
 * the top row, both rows shut (`both`) or a top row with a gap; `tilt` makes it lopsided.
 */
function smile({
  half: w = 86,
  depth = 74,
  lift = 19,
  lip = 13,
  teeth = "top",
  tongue = true,
  tilt = 0,
} = {}) {
  const files = {};
  const corner = 13 - lift;
  // The gap between the lips, and the outside of the lips round it.
  const open = new Path2D(
    `M${-w} ${corner} C${-w * 0.65} 9 ${-w * 0.35} 13 0 13 C${w * 0.35} 13 ${w * 0.65} 9 ${w} ${corner} ` +
      `C${w * 0.98} ${depth * 0.57} ${w * 0.53} ${depth} 0 ${depth} ` +
      `C${-w * 0.53} ${depth} ${-w * 0.98} ${depth * 0.57} ${-w} ${corner}Z`,
  );
  const o = w + 11;
  const top = 10 - lip;
  const low = depth + lip;
  const bow = lip * 0.16;
  const lips = new Path2D(
    `M${-o} ${corner - 5} C${-o * 0.64} ${top + 3} ${-o * 0.35} ${top} ${-o * 0.13} ${top - bow} ` +
      `C${-o * 0.05} ${top + bow} ${o * 0.05} ${top + bow} ${o * 0.13} ${top - bow} ` +
      `C${o * 0.35} ${top} ${o * 0.64} ${top + 3} ${o} ${corner - 5} ` +
      `C${o * 0.99} ${low * 0.53} ${o * 0.56} ${low} 0 ${low} ` +
      `C${-o * 0.56} ${low} ${-o * 0.99} ${low * 0.53} ${-o} ${corner - 5}Z`,
  );
  const both = teeth === "both";
  const long = both ? depth + 6 : 13 + (depth - 13) * 0.44;
  const row = new Path2D(
    `M${-w * 1.07} -20 L${w * 1.07} -20 L${w * 0.93} ${long * 0.35} ` +
      `C${w * 0.72} ${long * 0.85} ${w * 0.37} ${long} 0 ${long} ` +
      `C${-w * 0.37} ${long} ${-w * 0.72} ${long * 0.85} ${-w * 0.93} ${long * 0.35}Z`,
  );
  SKIN.forEach((skin, tone) => {
    const c = sheet();
    const ctx = c.getContext("2d");
    ctx.translate(510, 640);
    ctx.rotate((tilt * Math.PI) / 180);
    // A little shade under the lip, and creases at the corners.
    ctx.save();
    ctx.filter = "blur(9px)";
    ctx.fillStyle = "rgb(50 12 6 / 38%)";
    ctx.beginPath();
    ctx.ellipse(0, low + 1, w * 0.56, 9, 0, 0, 7);
    ctx.fill();
    ctx.restore();
    creases(ctx, o + 2, corner - 18);
    const paint = ctx.createLinearGradient(0, top, 0, low);
    paint.addColorStop(0, toward(skin, "#5a1408", 0.5));
    paint.addColorStop(0.7, toward(skin, "#a8301c", 0.42));
    paint.addColorStop(0.9, toward(skin, "#e07a5c", 0.42));
    paint.addColorStop(1, toward(skin, "#8a2a16", 0.45));
    ctx.fillStyle = paint;
    ctx.fill(lips);
    ctx.save();
    ctx.clip(open);
    const inside = ctx.createLinearGradient(0, 0, 0, depth);
    inside.addColorStop(0, "#2a0706");
    inside.addColorStop(1, "#5c1310");
    ctx.fillStyle = inside;
    ctx.fill(open);
    if (tongue) {
      const red = ctx.createRadialGradient(-8, depth - 20, 4, 0, depth - 4, w * 0.6);
      red.addColorStop(0, "#ff8a80");
      red.addColorStop(0.6, "#ee4f4c");
      red.addColorStop(1, "#b92a30");
      ctx.fillStyle = red;
      ctx.beginPath();
      ctx.ellipse(0, depth + 4, w * 0.57, depth * 0.36, 0, 0, 7);
      ctx.fill();
    }
    // Teeth, whitest in the middle.
    const white = ctx.createLinearGradient(-w, 0, w, 0);
    white.addColorStop(0, "#b9a29a");
    white.addColorStop(0.24, "#fdf8f3");
    white.addColorStop(0.7, "#ffffff");
    white.addColorStop(1, "#a8918a");
    ctx.fillStyle = white;
    ctx.fill(row);
    ctx.strokeStyle = "rgb(150 110 100 / 28%)";
    ctx.lineWidth = 1.6;
    for (let x = -Math.floor(w / 19) * 19; x < w; x += 19) {
      ctx.beginPath();
      ctx.moveTo(x, corner);
      ctx.lineTo(x * 0.96, long - 2);
      ctx.stroke();
    }
    if (teeth === "gap") {
      ctx.fillStyle = "#3a0b09";
      ctx.beginPath();
      ctx.roundRect(-4.5, 8, 9, long, 3);
      ctx.fill();
    }
    if (both) {
      // Where the two rows meet.
      ctx.beginPath();
      ctx.moveTo(-w, corner + depth * 0.12);
      ctx.quadraticCurveTo(0, depth * 1.12, w, corner + depth * 0.12);
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "rgb(110 70 62 / 60%)";
      ctx.stroke();
    }
    // The lip's shadow on the teeth.
    ctx.filter = "blur(4px)";
    ctx.strokeStyle = "rgb(60 10 6 / 55%)";
    ctx.lineWidth = both ? 6 : 9;
    ctx.stroke(open);
    ctx.restore();
    shine(ctx, w * 0.35, depth + lip * 0.3, Math.max(4, lip * 0.32));
    files[`mouth-${tone}`] = c;
  });
  return files;
}

/** The little folds at each end of a smile. */
function creases(ctx, x, y) {
  ctx.save();
  ctx.filter = "blur(3px)";
  ctx.strokeStyle = "rgb(60 14 6 / 50%)";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * x, y);
    ctx.quadraticCurveTo(s * (x + 11), y + 14, s * (x - 1), y + 28);
    ctx.stroke();
  }
  ctx.restore();
}

/** Light on the lower lip. */
function shine(ctx, half, y, width) {
  ctx.save();
  ctx.filter = "blur(2.5px)";
  ctx.strokeStyle = "rgb(255 225 210 / 42%)";
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(-half, y);
  ctx.quadraticCurveTo(0, y + 7, half * 0.8, y + 1);
  ctx.stroke();
  ctx.restore();
}

/** A wide smile with the lips together. */
function shutSmile() {
  const files = {};
  const line = new Path2D("M-74 -10 C-48 16 -24 20 0 19 C24 20 48 16 74 -10");
  const lips = new Path2D(
    "M-80 -14 C-52 2 -28 4 -13 1 C-6 0 -4 5 0 5 C4 5 6 0 13 1 C28 4 52 2 80 -14 C62 30 34 47 0 47 C-34 47 -62 30 -80 -14Z",
  );
  SKIN.forEach((skin, tone) => {
    const c = sheet();
    const ctx = c.getContext("2d");
    ctx.translate(510, 648);
    ctx.save();
    ctx.filter = "blur(8px)";
    ctx.fillStyle = "rgb(50 12 6 / 36%)";
    ctx.beginPath();
    ctx.ellipse(0, 50, 42, 8, 0, 0, 7);
    ctx.fill();
    ctx.restore();
    creases(ctx, 80, -27);
    const paint = ctx.createLinearGradient(0, -4, 0, 47);
    paint.addColorStop(0, toward(skin, "#7a2010", 0.42));
    paint.addColorStop(0.42, toward(skin, "#6a1a0c", 0.5));
    paint.addColorStop(0.72, toward(skin, "#d8604a", 0.42));
    paint.addColorStop(1, toward(skin, "#8a2a16", 0.42));
    ctx.fillStyle = paint;
    ctx.fill(lips);
    ctx.save();
    ctx.filter = "blur(2px)";
    ctx.strokeStyle = "rgb(50 8 4 / 85%)";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.stroke(line);
    ctx.restore();
    shine(ctx, 26, 33, 5);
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
  { out: "hair/hd6", paint: sideSweep },
  { out: "hair/hd7", paint: shortWaves },
  { out: "hair/hd8", paint: bob },
  { out: "face-shape/classic", paint: fair("face-shape/classic", "head") },
  // The mouths painted elsewhere, for the fair tones.
  ...[1, 3, 6, 13, 15, 16, 19, 20, 21, 22, 24, 28].map((n) => ({
    out: `mouth/m${n}`,
    paint: fair(`mouth/m${n}`, "mouth", 0.5),
  })),
  { out: "facial-hair/beard", paint: () => beard(full) },
  { out: "facial-hair/goatee", paint: () => beard(goatee) },
  { out: "facial-hair/tash", paint: () => beard(tash) },
  { out: "accessory/freckles", paint: freckles },
  { out: "mouth/m30", paint: () => smile() },
  {
    out: "mouth/m31",
    paint: () => smile({ half: 80, depth: 52, lift: 22, teeth: "both", tongue: false }),
  },
  {
    out: "mouth/m32",
    paint: () => smile({ half: 58, depth: 46, lift: 16, lip: 12, tongue: false }),
  },
  {
    out: "mouth/m33",
    paint: () => smile({ half: 68, depth: 50, lift: 20, tongue: false, tilt: -9 }),
  },
  { out: "mouth/m34", paint: () => smile({ half: 76, depth: 66, teeth: "gap" }) },
  { out: "mouth/m36", paint: () => smile({ half: 66, depth: 52, lift: 17, lip: 21 }) },
  { out: "mouth/m35", paint: shutSmile },
];
