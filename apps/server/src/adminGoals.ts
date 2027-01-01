import {
  FOLLOWER_PLATFORMS,
  GOAL_METRICS,
  type AdminGoals,
  type FollowerPlatform,
  type GoalMetric,
} from "@whizard/protocol";
import { z } from "zod";
import { logAdmin, requireAdmin } from "./admin";
import { UNUSED } from "./adminUsers";
import { dayOf } from "./analytics";
import type { Env } from "./env";
import { isAutomatic, readFollowers } from "./followers";
import {
  daysBetween,
  nextQuarter,
  progress,
  quarterDays,
  quarterGone,
  quarterOf,
} from "./goalMaths";
import { tiktokConnected, tiktokReady } from "./tiktok";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";

const DAY_MS = 24 * 60 * 60 * 1000;

/** What adds up over the quarter, by its name in `daily_counts`. */
const SUMMED: Partial<Record<GoalMetric, string>> = {
  visitors: "visitors_new",
  games: "games_started",
};

/** Accounts in use and paying Pro members, right now. Pro given for free isn't counted. */
async function liveTotals(db: D1Database, now: number) {
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM users u WHERE NOT ${UNUSED}) AS accounts,
              (SELECT COUNT(*) FROM pro_memberships
                WHERE source = 'paid' AND (until IS NULL OR until > ?)) AS pro`,
    )
    .bind(now)
    .first<{ accounts: number; pro: number }>();
  return { accounts: Number(row?.accounts ?? 0), pro: Number(row?.pro ?? 0) };
}

/** Saves a day's total. The first one of a day stands unless `replace` says otherwise. */
const saveTotal = (
  db: D1Database,
  metric: GoalMetric,
  day: string,
  value: number,
  replace = false,
) =>
  db
    .prepare(
      `INSERT INTO metric_days (metric, day, value) VALUES (?, ?, ?)
       ON CONFLICT (metric, day) DO ${replace ? "UPDATE SET value = excluded.value" : "NOTHING"}`,
    )
    .bind(metric, day, value);

/** `GET /api/admin/goals?quarter=2027-Q1`: the quarter's goals and how each is doing. */
export async function getAdminGoals(context: RequestContext): Promise<Response> {
  await requireAdmin(context);
  const { env, url } = context;
  const db = env.DB;
  const now = Date.now();
  const today = dayOf(now);
  const current = quarterOf(today);
  const asked = url.searchParams.get("quarter") ?? current;
  const days = quarterDays(asked);
  if (!days) throw new HttpError(400, "bad_quarter", "That isn’t a quarter.");
  const { firstDay, lastDay } = days;

  const [goals, quarters, sums, before, first, last, latest] = await db.batch<
    Record<string, unknown>
  >([
    db.prepare("SELECT metric, target, owner, plan FROM goals WHERE quarter = ?").bind(asked),
    db.prepare("SELECT DISTINCT quarter FROM goals"),
    db
      .prepare(
        `SELECT metric, SUM(count) AS value FROM daily_counts
          WHERE day >= ? AND day <= ? AND metric IN ('visitors_new', 'games_started')
          GROUP BY metric`,
      )
      .bind(firstDay, lastDay),
    // The last total before the quarter is where it starts from; failing that, the first in it.
    // SQLite fills `value` from the row that has the MAX or MIN.
    db
      .prepare(
        "SELECT metric, MAX(day) AS day, value FROM metric_days WHERE day < ? GROUP BY metric",
      )
      .bind(firstDay),
    db
      .prepare(
        `SELECT metric, MIN(day) AS day, value FROM metric_days
          WHERE day >= ? AND day <= ? GROUP BY metric`,
      )
      .bind(firstDay, lastDay),
    db
      .prepare(
        "SELECT metric, MAX(day) AS day, value FROM metric_days WHERE day <= ? GROUP BY metric",
      )
      .bind(lastDay),
    db.prepare("SELECT metric, MAX(day) AS day, value FROM metric_days GROUP BY metric"),
  ]);
  const byMetric = (result: typeof goals) =>
    new Map(
      ((result?.results ?? []) as { metric: string; day: string; value: number }[]).map((r) => [
        r.metric,
        r,
      ]),
    );
  const summed = byMetric(sums);
  const earlier = byMetric(before);
  const opening = byMetric(first);
  const closing = byMetric(last);
  const newest = byMetric(latest);
  const live = today <= lastDay ? await liveTotals(db, now) : null;

  const connected = await tiktokConnected(env);

  const standing = (metric: GoalMetric) => {
    const name = SUMMED[metric];
    if (name) {
      return { value: Number(summed.get(name)?.value ?? 0), start: 0, startDay: firstDay };
    }
    const from = earlier.get(metric) ?? opening.get(metric);
    const value =
      live && (metric === "accounts" || metric === "pro")
        ? live[metric]
        : (closing.get(metric)?.value ?? null);
    return { value, start: from?.value ?? value, startDay: from?.day ?? today };
  };

  const rows = (goals?.results ?? []) as {
    metric: GoalMetric;
    target: number;
    owner: string;
    plan: string;
  }[];
  const body: AdminGoals = {
    quarter: asked,
    quarters: [
      ...new Set([
        ...((quarters?.results ?? []) as { quarter: string }[]).map((q) => q.quarter),
        current,
        nextQuarter(current),
        asked,
      ]),
    ].sort(),
    firstDay,
    lastDay,
    daysLeft: today > lastDay ? 0 : daysBetween(today < firstDay ? firstDay : today, lastDay) + 1,
    today: quarterGone(firstDay, lastDay, today),
    goals: rows
      .filter((r) => GOAL_METRICS.includes(r.metric))
      .sort((a, b) => GOAL_METRICS.indexOf(a.metric) - GOAL_METRICS.indexOf(b.metric))
      .map(({ metric, target, owner, plan }) => {
        const { value, start, startDay } = standing(metric);
        return {
          metric,
          target,
          owner,
          plan,
          value,
          start,
          ...progress({ value, start, startDay, target, firstDay, lastDay, today }),
        };
      }),
    followers: FOLLOWER_PLATFORMS.map((platform) => ({
      platform,
      count: newest.get(platform)?.value ?? null,
      day: newest.get(platform)?.day ?? null,
      automatic: platform === "tiktok" ? connected : isAutomatic(env, platform),
      connectable: platform === "tiktok" && !connected && tiktokReady(env),
    })),
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

const goalSchema = z.object({
  target: z.number().int().min(1, "Set a target above 0.").max(1_000_000_000),
  owner: z.string().trim().max(40, "Keep the name under 40 characters.").default(""),
  plan: z.string().trim().max(300, "Keep the plan under 300 characters.").default(""),
});

/** The quarter and metric in a goal's address. */
function goalOf(params: string[]): { quarter: string; metric: GoalMetric } {
  const quarter = params[0] ?? "";
  const metric = params[1] as GoalMetric;
  if (!quarterDays(quarter) || !GOAL_METRICS.includes(metric)) {
    throw new HttpError(404, "not_found", "There’s no such goal.");
  }
  return { quarter, metric };
}

/** `PUT /api/admin/goals/:quarter/:metric` with `{ target, owner, plan }`: sets or changes it. */
export async function saveGoal(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { quarter, metric } = goalOf(context.params);
  const { target, owner, plan } = await readJson(context.request, goalSchema);
  const db = context.env.DB;
  const now = Date.now();
  const totals = await liveTotals(db, now);
  await db.batch([
    db
      .prepare(
        `INSERT INTO goals (quarter, metric, target, owner, plan, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (quarter, metric) DO UPDATE SET target = excluded.target,
           owner = excluded.owner, plan = excluded.plan, updated_at = excluded.updated_at`,
      )
      .bind(quarter, metric, target, owner, plan, now),
    // Where things stand when the first goal is set is where the climb starts.
    saveTotal(db, "accounts", dayOf(now), totals.accounts),
    saveTotal(db, "pro", dayOf(now), totals.pro),
    logAdmin(db, user.id, "goal:set", `${quarter} ${metric}`),
  ]);
  return Response.json({ ok: true });
}

/** `DELETE /api/admin/goals/:quarter/:metric` */
export async function removeGoal(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { quarter, metric } = goalOf(context.params);
  const db = context.env.DB;
  await db.batch([
    db.prepare("DELETE FROM goals WHERE quarter = ? AND metric = ?").bind(quarter, metric),
    logAdmin(db, user.id, "goal:remove", `${quarter} ${metric}`),
  ]);
  return Response.json({ ok: true });
}

const followersSchema = z.object({
  platform: z.enum(FOLLOWER_PLATFORMS),
  count: z.number().int().min(0, "Enter how many followers.").max(1_000_000_000),
});

/** `POST /api/admin/goals/followers` with `{ platform, count }`: today's count, typed in. */
export async function recordFollowers(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { platform, count } = await readJson(context.request, followersSchema);
  const db = context.env.DB;
  await db.batch([
    saveTotal(db, platform, dayOf(Date.now()), count, true),
    logAdmin(db, user.id, "goal:followers", platform),
  ]);
  return Response.json({ ok: true });
}

/** Every night: keeps the day's totals, and reads the follower counts that can be read. */
export async function keepTotals(env: Env, now: number): Promise<void> {
  const db = env.DB;
  const totals = await liveTotals(db, now);
  // It runs just after midnight UTC, so these are how the day before ended.
  const yesterday = dayOf(now - DAY_MS);
  const counts = await Promise.all(
    FOLLOWER_PLATFORMS.map(async (p): Promise<[FollowerPlatform, number | null]> => [
      p,
      await readFollowers(env, p),
    ]),
  );
  await db.batch([
    saveTotal(db, "accounts", yesterday, totals.accounts),
    saveTotal(db, "pro", yesterday, totals.pro),
    ...counts.flatMap(([platform, count]) =>
      count === null ? [] : [saveTotal(db, platform, dayOf(now), count, true)],
    ),
  ]);
}
