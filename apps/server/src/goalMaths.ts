import type { GoalStatus } from "@whizard/protocol";

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Whole days from one UTC day to another. */
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY_MS);

/** The Monday of a UTC day's week. */
export function weekOf(day: string): string {
  const since = (new Date(at(day)).getUTCDay() + 6) % 7;
  return new Date(at(day) - since * DAY_MS).toISOString().slice(0, 10);
}

/** The quarter of `year` to look at on a UTC day: the one it's in, or the nearest. */
export function quarterIn(year: number, day: string): number {
  const now = Number(day.slice(0, 4));
  if (now !== year) return now < year ? 1 : 4;
  return Math.ceil(Number(day.slice(5, 7)) / 3);
}

/** A quarter's first and last days. */
export function quarterDays(year: number, quarter: number): { firstDay: string; lastDay: string } {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return {
    firstDay: day(Date.UTC(year, (quarter - 1) * 3, 1)),
    lastDay: day(Date.UTC(year, quarter * 3, 0)),
  };
}

/** Short of an even climb, but with at least this much of it done, a goal is only slipping. */
const SLIPPING = 0.75;

/** How a goal is doing against an even climb from `start` on `startDay` to `target`. */
export function goalStatus(goal: {
  value: number | null;
  start: number | null;
  /** The day `start` was counted, or the quarter's first day. */
  startDay: string;
  target: number;
  firstDay: string;
  lastDay: string;
  today: string;
}): GoalStatus {
  const { value, start, target, firstDay, lastDay, today } = goal;
  if (today < firstDay || value === null || start === null) return "waiting";
  if (value >= target) return "hit";
  if (today > lastDay) return "missed";
  const from = goal.startDay < firstDay ? firstDay : goal.startDay;
  // Today isn't over, so it isn't held against the goal.
  const gone = daysBetween(from, today) / (daysBetween(from, lastDay) + 1);
  const due = Math.floor((target - start) * gone);
  const gained = value - start;
  if (gained >= due) return "on-track";
  return gained >= due * SLIPPING ? "slipping" : "off-track";
}
