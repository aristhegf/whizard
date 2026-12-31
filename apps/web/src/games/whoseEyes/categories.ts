import { WHOSE_EYES_TOPICS, type WhoseEyesDifficultyChoice } from "@whizard/game-core";
import { useSyncExternalStore } from "react";
import { fetchWhoseEyesCategories, type WhoseEyesCategoryInfo } from "../../api";

/** Asked for again after this long, so a category made since turns up. */
const FRESH_MS = 30_000;

// The ones that ship with the game, until the live list is in.
let list: WhoseEyesCategoryInfo[] = [...WHOSE_EYES_TOPICS];
let askedAt = 0;
const listeners = new Set<() => void>();

/** Loads the live categories, unless that was done a moment ago. */
export function refreshCategories(): void {
  const now = Date.now();
  if (now - askedAt < FRESH_MS) return;
  askedAt = now;
  fetchWhoseEyesCategories().then(
    (live) => {
      list = live;
      listeners.forEach((listener) => listener());
    },
    () => {
      askedAt = 0;
    },
  );
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  refreshCategories();
  return () => {
    listeners.delete(listener);
  };
}

/** Every Whose Eyes? category, live. */
export const useCategories = () => useSyncExternalStore(subscribe, () => list);

/** What a category is called; one that's gone or not loaded yet, from its id. */
export const categoryName = (id: string): string =>
  list.find((c) => c.id === id)?.name ??
  id.replace(
    /(^|-)([a-z])/g,
    (_, dash: string, letter: string) => `${dash && " "}${letter.toUpperCase()}`,
  );

/** The categories being played: "All categories", "Football", "Music and Football", "3 categories". */
export function categoriesLabel(ids: readonly string[]): string {
  if (ids.length === 0) return "All categories";
  return ids.length <= 2 ? ids.map(categoryName).join(" and ") : `${ids.length} categories`;
}

const DIFFICULTY_NAMES: Record<WhoseEyesDifficultyChoice, string> = {
  auto: "Auto",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
  insane: "Insane",
};
export const whoseEyesDifficultyName = (d: WhoseEyesDifficultyChoice) => DIFFICULTY_NAMES[d];
