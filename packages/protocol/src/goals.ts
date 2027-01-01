/** What a goal can count. The first two add up from 1 January; the rest are totals. */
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
 * How a goal is doing against the current quarter's target. `hit`: it's reached. `on-track`,
 * `slipping` and `off-track`: against an even climb to it. `missed`: the year ended short.
 * `waiting`: not started yet, or nothing counted yet.
 */
export type GoalStatus = "hit" | "on-track" | "slipping" | "off-track" | "missed" | "waiting";

export type GoalTargets = [number, number, number, number];

export interface Goal {
  metric: GoalMetric;
  /** Where to be by the end of each quarter. The last is the goal for the year. */
  targets: GoalTargets;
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

/** Something the team does for a goal, again every day or every week. */
export interface GoalTask {
  id: number;
  metric: GoalMetric;
  title: string;
  every: "day" | "week";
  /** Who did it today or this week. null: nobody yet. */
  done: { username: string; name: string; avatar: string | null; you: boolean } | null;
}

export interface AdminGoals {
  year: number;
  /** The quarter to look at, 1 to 4: today's, or the nearest one in another year. */
  quarter: number;
  /** The ones with goals and this one, and from October the next, oldest first. */
  years: number[];
  /** The quarter's last day. */
  ends: string;
  goals: Goal[];
  /** The daily ones first. */
  tasks: GoalTask[];
  followers: FollowerCount[];
}
