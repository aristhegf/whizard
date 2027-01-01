import {
  FOLLOWER_PLATFORMS,
  GOAL_METRICS,
  type AdminGoals,
  type FollowerPlatform,
  type GoalMetric,
  type GoalTask,
  type GoalTargets,
} from "@whizard/protocol";
import { z } from "zod";
import { logAdmin, requireAdmin, requireStaff } from "./admin";
import { UNUSED } from "./adminUsers";
import { dayOf } from "./analytics";
import type { Env } from "./env";
import { isAutomatic, readFollowers } from "./followers";
import { goalStatus, quarterDays, quarterIn, weekOf } from "./goalMaths";
import { tiktokConnected, tiktokReady } from "./tiktok";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";

const DAY_MS = 24 * 60 * 60 * 1000;

/** What adds up from 1 January, by its name in `daily_counts`. */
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

/** A year in an address, or null for anything else. */
const yearOf = (text: string | undefined) => (/^20\d{2}$/.test(text ?? "") ? Number(text) : null);

/** `GET /api/admin/goals?year=2027`: the year's goals and how each is doing. */
export async function getAdminGoals(context: RequestContext): Promise<Response> {
  const { user } = await requireStaff(context, "goals");
  const { env, url } = context;
  const db = env.DB;
  const now = Date.now();
  const today = dayOf(now);
  const thisYear = Number(today.slice(0, 4));
  const year = yearOf(url.searchParams.get("year") ?? String(thisYear));
  if (!year) throw new HttpError(400, "bad_year", "That isn’t a year.");
  const quarter = quarterIn(year, today);
  const { firstDay, lastDay } = quarterDays(year, quarter);

  const [goals, years, sums, before, first, last, latest, tasks] = await db.batch<
    Record<string, unknown>
  >([
    db.prepare("SELECT metric, q1, q2, q3, q4 FROM goals WHERE year = ?").bind(year),
    db.prepare("SELECT DISTINCT year FROM goals"),
    db
      .prepare(
        `SELECT metric, SUM(count) AS value,
                SUM(CASE WHEN day < ? THEN count ELSE 0 END) AS earlier
           FROM daily_counts
          WHERE day >= ? AND day <= ? AND metric IN ('visitors_new', 'games_started')
          GROUP BY metric`,
      )
      .bind(firstDay, `${year}-01-01`, lastDay),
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
    db
      .prepare(
        `SELECT t.id, t.metric, t.title, t.every, u.id AS user, u.username, u.display_name AS name,
                u.avatar
           FROM goal_tasks t
           LEFT JOIN goal_task_done d
             ON d.task_id = t.id AND d.period = CASE t.every WHEN 'day' THEN ? ELSE ? END
           LEFT JOIN users u ON u.id = d.user_id
          ORDER BY t.every, t.id`,
      )
      .bind(today, weekOf(today)),
  ]);
  const byMetric = (result: typeof goals) =>
    new Map(
      ((result?.results ?? []) as { metric: string; day: string; value: number }[]).map((r) => [
        r.metric,
        r,
      ]),
    );
  const summed = new Map(
    ((sums?.results ?? []) as { metric: string; value: number; earlier: number }[]).map((r) => [
      r.metric,
      r,
    ]),
  );
  const earlier = byMetric(before);
  const opening = byMetric(first);
  const closing = byMetric(last);
  const newest = byMetric(latest);
  const live = today <= lastDay ? await liveTotals(db, now) : null;

  const connected = await tiktokConnected(env);

  const standing = (metric: GoalMetric) => {
    const name = SUMMED[metric];
    if (name) {
      const sum = summed.get(name);
      return { value: sum?.value ?? 0, start: sum?.earlier ?? 0, startDay: firstDay };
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
    q1: number;
    q2: number;
    q3: number;
    q4: number;
  }[];
  const body: AdminGoals = {
    year,
    quarter,
    years: [
      ...new Set([
        ...((years?.results ?? []) as { year: number }[]).map((y) => y.year),
        thisYear,
        ...(quarterIn(thisYear, today) === 4 ? [thisYear + 1] : []),
        year,
      ]),
    ].sort((a, b) => a - b),
    goals: rows
      .filter((r) => GOAL_METRICS.includes(r.metric))
      .sort((a, b) => GOAL_METRICS.indexOf(a.metric) - GOAL_METRICS.indexOf(b.metric))
      .map(({ metric, q1, q2, q3, q4 }) => {
        const targets: GoalTargets = [q1, q2, q3, q4];
        const target = targets[quarter - 1]!;
        const { value, start, startDay } = standing(metric);
        const status = goalStatus({ value, start, startDay, target, firstDay, lastDay, today });
        return { metric, targets, value, status };
      }),
    ends: lastDay,
    tasks: (
      (tasks?.results ?? []) as (Omit<GoalTask, "done"> & {
        user: string | null;
        username: string;
        name: string;
        avatar: string | null;
      })[]
    ).map(({ user: doer, username, name, avatar, ...task }) => ({
      ...task,
      done: doer === null ? null : { username, name, avatar, you: doer === user.id },
    })),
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

const targetSchema = z.number().int().min(1, "Set a target above 0.").max(1_000_000_000);
const goalSchema = z.object({
  targets: z
    .tuple([targetSchema, targetSchema, targetSchema, targetSchema])
    .refine((t) => t.every((target, i) => i === 0 || target >= t[i - 1]!), {
      message: "Each quarter’s target has to be at least the one before.",
    }),
});

/** The year and metric in a goal's address. */
function goalOf(params: string[]): { year: number; metric: GoalMetric } {
  const year = yearOf(params[0]);
  const metric = params[1] as GoalMetric;
  if (!year || !GOAL_METRICS.includes(metric)) {
    throw new HttpError(404, "not_found", "There’s no such goal.");
  }
  return { year, metric };
}

/** `PUT /api/admin/goals/:year/:metric` with `{ targets }`: sets or changes it. */
export async function saveGoal(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { year, metric } = goalOf(context.params);
  const { targets } = await readJson(context.request, goalSchema);
  const db = context.env.DB;
  const now = Date.now();
  const totals = await liveTotals(db, now);
  await db.batch([
    db
      .prepare(
        `INSERT INTO goals (year, metric, q1, q2, q3, q4, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (year, metric) DO UPDATE SET q1 = excluded.q1, q2 = excluded.q2,
           q3 = excluded.q3, q4 = excluded.q4, updated_at = excluded.updated_at`,
      )
      .bind(year, metric, ...targets, now),
    // Where things stand when the first goal is set is where the climb starts.
    saveTotal(db, "accounts", dayOf(now), totals.accounts),
    saveTotal(db, "pro", dayOf(now), totals.pro),
    logAdmin(db, user.id, "goal:set", `${year} ${metric}`),
  ]);
  return Response.json({ ok: true });
}

/** `DELETE /api/admin/goals/:year/:metric` */
export async function removeGoal(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { year, metric } = goalOf(context.params);
  const db = context.env.DB;
  await db.batch([
    db.prepare("DELETE FROM goals WHERE year = ? AND metric = ?").bind(year, metric),
    logAdmin(db, user.id, "goal:remove", `${year} ${metric}`),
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

const taskSchema = z.object({
  metric: z.enum(GOAL_METRICS),
  title: z.string().trim().min(1, "Say what to do.").max(80, "Keep it under 80 letters."),
  every: z.enum(["day", "week"]),
});

/** `POST /api/admin/goals/tasks` with `{ metric, title, every }` */
export async function addGoalTask(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { metric, title, every } = await readJson(context.request, taskSchema);
  const db = context.env.DB;
  await db.batch([
    db
      .prepare("INSERT INTO goal_tasks (metric, title, every, created_at) VALUES (?, ?, ?, ?)")
      .bind(metric, title, every, Date.now()),
    logAdmin(db, user.id, "goal:task-add", title),
  ]);
  return Response.json({ ok: true });
}

async function findTask(context: RequestContext) {
  const task = await context.env.DB.prepare("SELECT id, title, every FROM goal_tasks WHERE id = ?")
    .bind(Number(context.params[0]))
    .first<Pick<GoalTask, "id" | "title" | "every">>();
  if (!task) throw new HttpError(404, "not_found", "That task has been removed.");
  return task;
}

/** `DELETE /api/admin/goals/tasks/:id` */
export async function removeGoalTask(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { id, title } = await findTask(context);
  const db = context.env.DB;
  await db.batch([
    db.prepare("DELETE FROM goal_task_done WHERE task_id = ?").bind(id),
    db.prepare("DELETE FROM goal_tasks WHERE id = ?").bind(id),
    logAdmin(db, user.id, "goal:task-remove", title),
  ]);
  return Response.json({ ok: true });
}

/**
 * `PUT /api/admin/goals/tasks/:id/done` with `{ done }`: marks it for today or this week. The
 * first to do so stands, and only they can take it back.
 */
export async function markGoalTask(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "goals");
  const { done } = await readJson(context.request, z.object({ done: z.boolean() }));
  const { id, every } = await findTask(context);
  const db = context.env.DB;
  const now = Date.now();
  const period = every === "day" ? dayOf(now) : weekOf(dayOf(now));
  await (
    done
      ? db
          .prepare(
            `INSERT INTO goal_task_done (task_id, period, user_id, done_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (task_id, period) DO NOTHING`,
          )
          .bind(id, period, user.id, now)
      : db
          .prepare("DELETE FROM goal_task_done WHERE task_id = ? AND period = ? AND user_id = ?")
          .bind(id, period, user.id)
  ).run();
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
