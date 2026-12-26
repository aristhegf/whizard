import type { TestAway } from "@whizard/protocol";
import { useEffect } from "react";

/** Shorter than this is a reload, or a notification pulled down and let go. */
const IGNORED_MS = 3000;

/** The totals with one more absence added, or the same ones if it was too short to count. */
export function addAbsence(away: TestAway, from: number, to: number): TestAway {
  const ms = to - from;
  return ms < IGNORED_MS
    ? away
    : { times: away.times + 1, seconds: away.seconds + Math.round(ms / 1000) };
}

/**
 * Tells when this page stops being what the person is looking at (another tab, app or window, or
 * a locked screen) and when they're back.
 */
export function useAway(onLeave: () => void, onReturn: () => void): void {
  useEffect(() => {
    const check = () => {
      if (document.hidden || !document.hasFocus()) onLeave();
      else onReturn();
    };
    const events = ["blur", "focus", "pageshow"] as const;
    document.addEventListener("visibilitychange", check);
    for (const event of events) window.addEventListener(event, check);
    window.addEventListener("pagehide", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", check);
      for (const event of events) window.removeEventListener(event, check);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [onLeave, onReturn]);
}
