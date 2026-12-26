import { useSyncExternalStore } from "react";

/**
 * Whether to keep things still. The device's own reduced-motion setting decides until the player
 * uses "Reduce animations"; from then on their choice, remembered on this device, wins both ways.
 */

const REDUCE_MOTION_KEY = "whizard:reduceMotion";
const device =
  typeof matchMedia === "undefined" ? null : matchMedia("(prefers-reduced-motion: reduce)");

/** What the player chose here, or null until they do. */
let chosen = readChoice();
const listeners = new Set<() => void>();

function readChoice(): boolean | null {
  try {
    const saved = localStorage.getItem(REDUCE_MOTION_KEY);
    return saved === null ? null : saved === "1";
  } catch {
    return null;
  }
}

/** Whether to keep things still, from the player's choice or else the device. */
export function prefersStill(): boolean {
  return chosen ?? device?.matches ?? false;
}

/** The styles keep still while the page carries this mark (see `reducedMotionCss.ts`). */
function update() {
  if (typeof document !== "undefined") {
    document.documentElement.toggleAttribute("data-reduce-motion", prefersStill());
  }
  for (const listener of listeners) listener();
}
update();
device?.addEventListener("change", update);

export function setReduceMotion(value: boolean): void {
  chosen = value;
  try {
    localStorage.setItem(REDUCE_MOTION_KEY, value ? "1" : "0");
  } catch {
    // Not remembered, but still on for now.
  }
  update();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** {@link prefersStill}, kept up to date. */
export function usePrefersStill(): boolean {
  return useSyncExternalStore(subscribe, prefersStill, () => false);
}
