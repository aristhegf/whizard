import {
  isSeasonMode,
  resolveActiveSeason,
  type ActiveSeason,
  type SeasonMode,
  type SiteSettings,
} from "@whizard/protocol";
import { useEffect, useSyncExternalStore } from "react";
import { fetchSite } from "./api";
import { useSearchParam } from "./router";

/**
 * Shared single-fetch cache for `GET /api/site` so the announcement bar, brand mark, ambient
 * seasonal layer, spotlight banner, and room reactions all read one copy with zero extra fetches.
 */

const FALLBACK_SITE: SiteSettings = {
  announcement: null,
  seasonMode: "auto",
  roomsPaused: false,
  signupsPaused: false,
  quizDefaults: {},
  topicsOff: [],
  gamesOff: [],
};

let snapshot: SiteSettings = FALLBACK_SITE;
let settled = false;
let fetching = false;
let generation = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of [...listeners]) listener();
}

export function ensureSite(): void {
  if (settled || fetching) return;
  const mine = ++generation;
  fetching = true;
  fetchSite().then(
    (site) => {
      if (mine !== generation) return;
      snapshot = site;
      fetching = false;
      settled = true;
      notify();
    },
    () => {
      if (mine !== generation) return;
      fetching = false;
      settled = true;
    },
  );
}

/** Forces a fresh `GET /api/site` read right after an admin saves site settings. */
export function invalidateSite(): void {
  generation++;
  settled = false;
  fetching = false;
  ensureSite();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  ensureSite();
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): SiteSettings => snapshot;

export function useSite(): SiteSettings {
  const site = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    ensureSite();
  }, []);
  return site;
}

/**
 * Returns the live festive season (`"holiday"`, `"new_year"`, or `null`).
 * Supports an optional `?season=holiday|new_year|off` query parameter for instant previewing.
 */
export function useActiveSeason(): ActiveSeason {
  const site = useSite();
  const preview = useSearchParam("season");
  const mode: SeasonMode = isSeasonMode(preview) ? preview : (site.seasonMode ?? "auto");
  return resolveActiveSeason(mode);
}
