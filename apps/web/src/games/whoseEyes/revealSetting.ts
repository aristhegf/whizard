import { useSyncExternalStore } from "react";

/**
 * When this player sees who the eyes in Whose Eyes? belonged to: after each round, or only with
 * the results, skipping the pause between rounds by itself. Their own choice, not the room's, and
 * remembered on this device, so guests have it too.
 */

const KEY = "whizard:eyesAnswers";

let eachRound = read();
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "end";
  } catch {
    return true;
  }
}

export const REVEAL_CHOICES = [
  ["After each round", true],
  ["At the end", false],
] as const;

export function setRevealEachRound(value: boolean): void {
  eachRound = value;
  try {
    localStorage.setItem(KEY, value ? "each" : "end");
  } catch {
    // Not remembered, but still on for now.
  }
  for (const listener of listeners) listener();
}

export function useRevealEachRound(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => eachRound,
  );
}
