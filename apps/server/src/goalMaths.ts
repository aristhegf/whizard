import type { GoalStatus } from "@whizard/protocol";

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Whole days from one UTC day to another. */
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY_MS);

/** The quarter a UTC day falls in, e.g. "2027-Q1". */
export function quarterOf(day: string): string {
  return `${day.slice(0, 4)}-Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;
}

export function nextQuarter(quarter: string): string {
  const year = Number(quarter.slice(0, 4));
  const n = Number(quarter.slice(6));
  return n === 4 ? `${year + 1}-Q1` : `${year}-Q${n + 1}`;
}

/** Its first and last days, or null for anything that isn't a quarter. */
export function quarterDays(quarter: string): { firstDay: string; lastDay: string } | null {
  const match = /^(20\d{2})-Q([1-4])$/.exec(quarter);
  if (!match) return null;
  const year = Number(match[1]);
  const month = (Number(match[2]) - 1) * 3;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return {
    firstDay: day(Date.UTC(year, month, 1)),
    lastDay: day(Date.UTC(year, month + 3, 0)),
  };
}

/** How a goal is doing against an even climb from `start` on `startDay` to `target`. */
export function progress(goal: {
  value: number | null;
  start: number | null;
  /** The day `start` was counted, or the quarter's first day. */
  startDay: string;
  target: number;
  firstDay: string;
  lastDay: string;
  today: string;
}): { expected: number | null; perWeek: number | null; status: GoalStatus } {
  const { value, start, target, firstDay, lastDay, today } = goal;
  const waiting = { expected: null, perWeek: null, status: "waiting" as const };
  if (today < firstDay || value === null || start === null) return waiting;
  const over = today > lastDay;
  if (value >= target) return { expected: null, perWeek: null, status: "hit" };
  if (over) return { expected: null, perWeek: null, status: "missed" };
  const from = goal.startDay < firstDay ? firstDay : goal.startDay;
  // Today isn't over, so it isn't held against the goal.
  const gone = daysBetween(from, today) / (daysBetween(from, lastDay) + 1);
  const expected = Math.floor(start + (target - start) * gone);
  const daysLeft = daysBetween(today, lastDay) + 1;
  return {
    expected,
    perWeek: Math.ceil((target - value) / Math.max(1, daysLeft / 7)),
    status: value >= expected ? "on-track" : "behind",
  };
}
