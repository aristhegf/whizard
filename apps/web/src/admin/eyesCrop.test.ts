import { describe, expect, it } from "vitest";
import {
  EYES_ASPECT,
  PHOTO_ASPECT,
  EYES_SPAN,
  clampBox,
  eyesBoxAt,
  eyesBoxFromEyes,
  eyesSize,
  eyesWidthAt,
  maxEyesWidth,
  minEyesWidth,
  MIN_PHOTO_WIDTH,
  photoBoxAt,
  initialEyesBox,
  photoBoxFor,
  type Box,
} from "./eyesCrop";

const inside = (box: Box, width: number, height: number) =>
  box.x >= 0 &&
  box.y >= 0 &&
  box.x + box.width <= width + 1e-9 &&
  box.y + box.height <= height + 1e-9;

describe("eyes crop", () => {
  it("starts on a strip across the upper middle of a portrait", () => {
    const box = initialEyesBox(1000, 1250);
    expect(box.width).toBe(500);
    expect(box.width / box.height).toBeCloseTo(EYES_ASPECT);
    expect(box.x + box.width / 2).toBe(500);
    expect(box.y + box.height / 2).toBeCloseTo(475);
  });

  it("keeps the strip inside the picture, moving it rather than shrinking it", () => {
    const box = eyesBoxAt(980, 10, 300, 1000, 800);
    expect(box.width).toBe(300);
    expect(inside(box, 1000, 800)).toBe(true);
  });

  it("goes as small on screen for a small photo as for a big one", () => {
    // 265 pixels across is a photo that once couldn't go below nearly half its width.
    for (const [w, h] of [
      [265, 471],
      [1000, 1250],
      [4000, 3000],
    ] as const) {
      expect(eyesBoxAt(w / 2, h / 2, 0, w, h).width / w).toBeLessThan(0.04);
    }
  });

  it("turns widths into slider positions and back, smallest at 0 and biggest at 1", () => {
    for (const [w, h] of [
      [265, 471],
      [1000, 1250],
      [1600, 200],
    ] as const) {
      expect(eyesSize(minEyesWidth(w, h), w, h)).toBe(0);
      expect(eyesSize(maxEyesWidth(w, h), w, h)).toBe(1);
      for (const size of [0, 0.25, 0.5, 1]) {
        expect(eyesSize(eyesWidthAt(size, w, h), w, h)).toBeCloseTo(size);
      }
    }
  });

  it("never makes the strip smaller than the minimum or bigger than the picture", () => {
    expect(eyesBoxAt(500, 500, 10, 1000, 1000).width).toBe(minEyesWidth(1000, 1000));
    const wide = eyesBoxAt(500, 100, 5000, 1000, 200);
    expect(wide.width).toBeCloseTo(200 * EYES_ASPECT);
    expect(inside(wide, 1000, 200)).toBe(true);
  });

  it("frames the photo around the eyes, 4:5 and inside the picture", () => {
    const eyes = initialEyesBox(1200, 1500);
    const photo = photoBoxFor(eyes, 1200, 1500);
    expect(photo.width / photo.height).toBeCloseTo(PHOTO_ASPECT);
    expect(inside(photo, 1200, 1500)).toBe(true);
    // The eyes sit inside it, in the upper half.
    expect(photo.x).toBeLessThanOrEqual(eyes.x);
    expect(photo.x + photo.width).toBeGreaterThanOrEqual(eyes.x + eyes.width);
    expect(eyes.y + eyes.height / 2 - photo.y).toBeCloseTo(photo.height * 0.4);
  });

  it("fits the photo to a wide, short picture", () => {
    const eyes = eyesBoxAt(800, 200, 400, 1600, 500);
    const photo = photoBoxFor(eyes, 1600, 500);
    expect(photo.height).toBeCloseTo(500);
    expect(inside(photo, 1600, 500)).toBe(true);
  });

  it("clamps a box that hangs off the picture", () => {
    expect(clampBox({ x: -50, y: 900, width: 200, height: 200 }, 1000, 1000)).toEqual({
      x: 0,
      y: 800,
      width: 200,
      height: 200,
    });
  });
});

describe("eyes crop from a face detector", () => {
  it("centres the strip between the eyes, a little above, a few gaps wide", () => {
    const box = eyesBoxFromEyes({ x: 400, y: 500 }, { x: 600, y: 500 }, 1000, 1250);
    expect(box.width).toBeCloseTo(200 * EYES_SPAN);
    expect(box.x + box.width / 2).toBeCloseTo(500);
    expect(box.y + box.height / 2).toBeCloseTo(500 - 24);
    // Both eyes are inside it.
    for (const x of [400, 600]) {
      expect(x).toBeGreaterThan(box.x);
      expect(x).toBeLessThan(box.x + box.width);
    }
  });

  it("keeps to the picture for a face at its edge", () => {
    const box = eyesBoxFromEyes({ x: 20, y: 30 }, { x: 120, y: 30 }, 800, 600);
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
  });
});

describe("the reveal photo box", () => {
  it("is 4:5, centred where asked, and inside the picture", () => {
    const box = photoBoxAt(500, 400, 400, 1000, 1000);
    expect(box.width / box.height).toBeCloseTo(PHOTO_ASPECT);
    expect(box.x + box.width / 2).toBeCloseTo(500);
    expect(box.y + box.height / 2).toBeCloseTo(400);
    const edge = photoBoxAt(10, 990, 400, 1000, 1000);
    expect(inside(edge, 1000, 1000)).toBe(true);
  });

  it("never grows past the picture nor shrinks below the minimum", () => {
    expect(photoBoxAt(500, 500, 5000, 1000, 600).height).toBeCloseTo(600);
    expect(photoBoxAt(500, 500, 10, 1000, 1000).width).toBe(MIN_PHOTO_WIDTH);
  });
});
