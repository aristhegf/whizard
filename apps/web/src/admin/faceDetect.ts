// Finds the eyes in a photo an admin picked, so the Whose Eyes? cropper can start on them. It
// runs in the browser (MediaPipe's face detector, WebAssembly): the photo never leaves the page,
// and the detector is only loaded on the admin page, the first time it's needed.

import type { FaceDetector } from "@mediapipe/tasks-vision";

const MODEL = "/models/face-detector.tflite";
/** Served as they are by the `mediapipe-wasm` plugin in vite.config.ts. */
const WASM = {
  wasmLoaderPath: "/mediapipe/vision_wasm_internal.js",
  wasmBinaryPath: "/mediapipe/vision_wasm_internal.wasm",
};

export interface Point {
  x: number;
  y: number;
}

let detector: Promise<FaceDetector> | null = null;

function loadDetector(): Promise<FaceDetector> {
  detector ??= import("@mediapipe/tasks-vision")
    .then(({ FaceDetector }) =>
      FaceDetector.createFromOptions(WASM, {
        baseOptions: { modelAssetPath: MODEL },
        runningMode: "IMAGE",
      }),
    )
    .catch((error: unknown) => {
      // Let a later photo try again.
      detector = null;
      throw error;
    });
  return detector;
}

/**
 * The two eyes of the biggest face in the photo, in its own pixels, or null if there's no face
 * (or the detector can't run here). Never throws: the cropper then starts on its usual guess.
 */
export async function findEyes(image: HTMLImageElement): Promise<[Point, Point] | null> {
  try {
    const result = (await loadDetector()).detect(image);
    const face = result.detections
      .filter((d) => d.keypoints.length >= 2)
      .sort(
        (a, b) =>
          (b.boundingBox?.width ?? 0) * (b.boundingBox?.height ?? 0) -
          (a.boundingBox?.width ?? 0) * (a.boundingBox?.height ?? 0),
      )[0];
    if (!face) return null;
    // The first two keypoints are the eyes, given from 0 to 1 across the photo.
    const [a, b] = face.keypoints;
    const at = (k: { x: number; y: number }) => ({
      x: k.x * image.naturalWidth,
      y: k.y * image.naturalHeight,
    });
    return [at(a!), at(b!)];
  } catch (error) {
    console.warn("Couldn't look for a face in that photo", error);
    return null;
  }
}
