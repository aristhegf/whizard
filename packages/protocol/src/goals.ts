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
 * `hit`: the target is reached. `on-track` and `behind`: against an even climb to it.
 * `missed`: the quarter ended short. `waiting`: not started yet, or nothing counted yet.
 */
export type GoalStatus = "hit" | "on-track" | "behind" | "missed" | "waiting";

export interface Goal {
  metric: GoalMetric;
  target: number;
  /** Who looks after it, as typed; "" for nobody yet. */
  owner: string;
  /** What the team does each week to get there. */
  plan: string;
  /** null: nobody has entered a count yet. */
  value: number | null;
  /** Where it stood when counting began; 0 for what adds up over the quarter. */
  start: number | null;
  /** Where an even climb would be today. */
  expected: number | null;
  /** How many more each week, from now to the last day. null once it's hit or over. */
  perWeek: number | null;
  /**
   * How far along the quarter's race it is, 0 to 1, on the same scale as `AdminGoals.today`: level
   * with today is an even climb. null while it's waiting.
   */
  place: number | null;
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
  /** The quarters to choose from, oldest first. */
  quarters: string[];
  firstDay: string;
  lastDay: string;
  /** Days left, today included; 0 once it's over. */
  daysLeft: number;
  /** How much of the quarter has gone, 0 to 1. */
  today: number;
  goals: Goal[];
  followers: FollowerCount[];
}
