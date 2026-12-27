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

/** The widest eyes box a picture has room for. */
export const maxEyesWidth = (width: number, height: number) =>
  Math.min(width, height * EYES_ASPECT);

/**
 * The narrowest: a share of the picture, so it goes just as small on screen whatever the photo's
 * size, down to a few pixels. How small is too blurry is the admin's call.
 */
export const minEyesWidth = (width: number, height: number) =>
  Math.min(Math.max(width * 0.03, 8), maxEyesWidth(width, height));

/** Where a box's width sits between the smallest (0) and the biggest (1), in equal zooms. */
export function eyesSize(boxWidth: number, width: number, height: number): number {
  const min = minEyesWidth(width, height);
  const max = maxEyesWidth(width, height);
  if (max <= min) return 0;
  return Math.min(Math.max(Math.log(boxWidth / min) / Math.log(max / min), 0), 1);
}

/** The width at a size from 0 to 1: `eyesSize` the other way round. */
export function eyesWidthAt(size: number, width: number, height: number): number {
  const min = minEyesWidth(width, height);
  return min * (maxEyesWidth(width, height) / min) ** Math.min(Math.max(size, 0), 1);
}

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
  const w = Math.max(Math.min(boxWidth, maxEyesWidth(width, height)), minEyesWidth(width, height));
  const h = w / EYES_ASPECT;
  return clampBox({ x: cx - w / 2, y: cy - h / 2, width: w, height: h }, width, height);
}

/** Where the eyes usually are in a portrait: half its width, a little above the middle. */
export function initialEyesBox(width: number, height: number): Box {
  return eyesBoxAt(width / 2, height * 0.38, width * 0.5, width, height);
}

/**
 * The reveal's photo around the eyes: about 1.8 times as wide as the strip, the eyes 40% of the
 * way down, as large as the picture allows and inside it. A tiny strip still gets a photo of some
 * size, so the answer shows a face rather than an eye.
 */
export function photoBoxFor(eyes: Box, width: number, height: number): Box {
  const w = Math.min(Math.max(eyes.width * 1.8, width * 0.3), width, height * PHOTO_ASPECT);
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
