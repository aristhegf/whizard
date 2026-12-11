/**
 * The crops a Whose Eyes? upload is cut into, in the photo's own pixels: the strip of eyes
 * (10 by 3, shown while players guess) and the head-and-shoulders photo around it (4 by 5,
 * shown at the reveal). The admin places the eyes box; the photo box follows it.
 */

export const EYES_ASPECT = 10 / 3;
export const PHOTO_ASPECT = 4 / 5;
export const EYES_SIZE = { width: 800, height: 240 };
export const PHOTO_SIZE = { width: 640, height: 800 };

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The smallest eyes box allowed, so the strip isn't blown up from a few pixels. */
export const MIN_EYES_WIDTH = 120;

/** Keeps a box inside the picture, moving it in rather than shrinking it where it can. */
export function clampBox(box: Box, width: number, height: number): Box {
  const w = Math.min(box.width, width);
  const h = Math.min(box.height, height);
  return {
    x: Math.min(Math.max(box.x, 0), width - w),
    y: Math.min(Math.max(box.y, 0), height - h),
    width: w,
    height: h,
  };
}

/** An eyes box of the given width (kept to 10:3 and to the picture), centred on a point. */
export function eyesBoxAt(
  cx: number,
  cy: number,
  boxWidth: number,
  width: number,
  height: number,
): Box {
  const w = Math.max(
    Math.min(boxWidth, width, height * EYES_ASPECT),
    Math.min(MIN_EYES_WIDTH, width),
  );
  const h = w / EYES_ASPECT;
  return clampBox({ x: cx - w / 2, y: cy - h / 2, width: w, height: h }, width, height);
}

/** Where the eyes usually are in a portrait: half its width, a little above the middle. */
export function initialEyesBox(width: number, height: number): Box {
  return eyesBoxAt(width / 2, height * 0.38, width * 0.5, width, height);
}

/**
 * The reveal's photo around the eyes: about 1.8 times as wide as the strip, the eyes 40% of the
 * way down, as large as the picture allows and inside it.
 */
export function photoBoxFor(eyes: Box, width: number, height: number): Box {
  const w = Math.min(eyes.width * 1.8, width, height * PHOTO_ASPECT);
  const h = w / PHOTO_ASPECT;
  const cx = eyes.x + eyes.width / 2;
  const cy = eyes.y + eyes.height / 2;
  return clampBox({ x: cx - w / 2, y: cy - h * 0.4, width: w, height: h }, width, height);
}

/** How wide the strip is next to the gap between the eyes: they sit about 30% in from each end. */
export const EYES_SPAN = 2.5;

/**
 * The strip around two eyes a face detector found: centred between them, a little above, so
 * the eyebrows are in and the nose stays out, and as wide as `EYES_SPAN` gaps.
 */
export function eyesBoxFromEyes(
  a: { x: number; y: number },
  b: { x: number; y: number },
  width: number,
  height: number,
): Box {
  const gap = Math.hypot(a.x - b.x, a.y - b.y);
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2 - gap * 0.12;
  return eyesBoxAt(cx, cy, gap * EYES_SPAN, width, height);
}

/** The smallest reveal photo allowed, so it isn't blown up from a few pixels. */
export const MIN_PHOTO_WIDTH = 160;

/** A 4:5 reveal photo box of the given width (kept to the picture), centred on a point. */
export function photoBoxAt(
  cx: number,
  cy: number,
  boxWidth: number,
  width: number,
  height: number,
): Box {
  const w = Math.max(
    Math.min(boxWidth, width, height * PHOTO_ASPECT),
    Math.min(MIN_PHOTO_WIDTH, width, height * PHOTO_ASPECT),
  );
  const h = w / PHOTO_ASPECT;
  return clampBox({ x: cx - w / 2, y: cy - h / 2, width: w, height: h }, width, height);
}
