/** What a quarterly goal can count. The first two add up over the quarter; the rest are totals. */
export const GOAL_METRICS = [
  "visitors",
  "games",
  "accounts",
  "pro",
  "instagram",
  "tiktok",
  "youtube",
  "x",
] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export const FOLLOWER_PLATFORMS = ["instagram", "tiktok", "youtube", "x"] as const;
export type FollowerPlatform = (typeof FOLLOWER_PLATFORMS)[number];

/**
 * `hit`: the target is reached. `on-track`, `slipping` and `off-track`: against an even climb to
 * it. `missed`: the quarter ended short. `waiting`: not started yet, or nothing counted yet.
 */
export type GoalStatus = "hit" | "on-track" | "slipping" | "off-track" | "missed" | "waiting";

export interface Goal {
  metric: GoalMetric;
  target: number;
  /** null: nobody has entered a count yet. */
  value: number | null;
  status: GoalStatus;
}

export interface FollowerCount {
  platform: FollowerPlatform;
  /** null: never entered. */
  count: number | null;
  /** The UTC day it was counted. */
  day: string | null;
  /** Read from the platform every night, so nobody has to type it. */
  automatic: boolean;
  /** It could be read for us once an admin connects the account. */
  connectable: boolean;
}

export interface AdminGoals {
  /** e.g. "2027-Q1". */
  quarter: string;
  /** The ones with goals, this one and the next, oldest first. */
  quarters: string[];
  goals: Goal[];
  followers: FollowerCount[];
}
