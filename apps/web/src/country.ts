import { isCountry } from "@whizard/game-core";
import { useSyncExternalStore } from "react";

/**
 * The player's country, which their rooms' questions lean to: the one they picked in Settings,
 * remembered on this device so guests have it too, or else where they are, which the server
 * works out.
 */

const KEY = "whizard:country";
const HERE_KEY = "whizard:countryHere";

function read(key: string): string | null {
  try {
    const value = localStorage.getItem(key);
    return isCountry(value) ? value : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Not remembered, but still on for now.
  }
}

interface MyCountry {
  /** The one that counts; null when there's nothing to go by. */
  country: string | null;
  /** The one picked in Settings, if any. */
  picked: string | null;
  /** Where they are: as last time, until the server has said. */
  here: string | null;
}

let picked = read(KEY);
let here = read(HERE_KEY);
let asked = false;
let snapshot: MyCountry = { country: picked ?? here, picked, here };
const listeners = new Set<() => void>();

function publish() {
  snapshot = { country: picked ?? here, picked, here };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    fetch("/api/geo")
      .then((response) => response.json() as Promise<{ country?: unknown }>)
      .then(
        ({ country }) => {
          here = isCountry(country) ? country : null;
          write(HERE_KEY, here);
          publish();
        },
        () => {
          asked = false;
        },
      );
  }
  return () => {
    listeners.delete(listener);
  };
}

export const useMyCountry = (): MyCountry => useSyncExternalStore(subscribe, () => snapshot);

/** The country picked in Settings, for the server to use over where the player is. */
export const pickedCountry = (): string | null => picked;

/** Picks a country, or null to go by where they are. */
export function pickCountry(country: string | null): void {
  picked = country;
  write(KEY, country);
  publish();
}
