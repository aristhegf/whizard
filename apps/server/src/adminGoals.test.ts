import type { AdminGoals, GoalMetric } from "@whizard/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keepTotals } from "./adminGoals";
import type { Env } from "./env";
import { goalStatus, quarterDays, quarterIn, weekOf } from "./goalMaths";
import { createSession } from "./sessions";
import { addGame, addUser, testDb } from "./testDb";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;
const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

const NOW = Date.parse("2027-02-10T12:00:00Z");

async function setUp() {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  const env = { DB: await testDb() } as unknown as Env;
  await addUser(env.DB, "boss");
  await env.DB.prepare("UPDATE users SET is_admin = 1 WHERE id = 'boss'").run();
  const cookie = (await createSession(env, "boss", NOW)).split(";")[0]!;
  const call = (method: string, path: string, body?: unknown) =>
    app.fetch(
      new Request(`http://localhost/api/admin/${path}`, {
        method,
        headers: { Cookie: cookie, Origin: "http://localhost", "Content-Type": "application/json" },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      }),
      env,
      ctx,
    );
  const read = async (query = "") =>
    (await (await call("GET", `goals${query}`)).json()) as AdminGoals;
  const goal = async (metric: GoalMetric, query = "") =>
    (await read(query)).goals.find((g) => g.metric === metric);
  return { env, cookie, call, read, goal };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A year's goal with the same target all year, for when only one quarter matters. */
const flat = (target: number) => ({ targets: [target, target, target, target] });

describe("quarters", () => {
  it("knows each quarter's days, and which one to look at", () => {
    expect(quarterIn(2027, "2027-03-31")).toBe(1);
    expect(quarterIn(2027, "2027-04-01")).toBe(2);
    expect(quarterIn(2027, "2026-12-31")).toBe(1);
    expect(quarterIn(2027, "2028-01-01")).toBe(4);
    expect(quarterDays(2028, 1)).toEqual({ firstDay: "2028-01-01", lastDay: "2028-03-31" });
    expect(quarterDays(2027, 4)).toEqual({ firstDay: "2027-10-01", lastDay: "2027-12-31" });
  });
});

describe("how a goal is doing", () => {
  const base = {
    start: 0,
    startDay: "2027-01-01",
    target: 900,
    firstDay: "2027-01-01",
    lastDay: "2027-03-31",
  };

  it("compares with an even climb, not counting today", () => {
    // 45 of 90 days gone, so 450 is due.
    const on = (value: number) => goalStatus({ ...base, value, today: "2027-02-15" });
    expect([450, 449, 338, 337].map(on)).toEqual(["on-track", "slipping", "slipping", "off-track"]);
    expect(goalStatus({ ...base, value: 0, today: "2027-01-01" })).toBe("on-track");
  });

  it("climbs from where it stood when counting began", () => {
    const late = { ...base, start: 100, startDay: "2027-03-02", target: 400, today: "2027-03-17" };
    expect(goalStatus({ ...late, value: 250 })).toBe("on-track");
    expect(goalStatus({ ...late, value: 200 })).toBe("off-track");
  });

  it("says when it's reached, missed or not started", () => {
    expect(goalStatus({ ...base, value: 900, today: "2027-01-05" })).toBe("hit");
    expect(goalStatus({ ...base, value: 899, today: "2027-04-01" })).toBe("missed");
    expect(goalStatus({ ...base, value: 0, today: "2026-12-31" })).toBe("waiting");
    expect(goalStatus({ ...base, value: null, today: "2027-01-05" })).toBe("waiting");
  });
});

describe("the goals page", () => {
  it("counts only what happened in the year", async () => {
    const { env, call, goal } = await setUp();
    for (const [day, metric, count] of [
      ["2026-12-31", "visitors_new", 500],
      ["2027-01-01", "visitors_new", 10],
      ["2027-02-10", "visitors_new", 5],
      ["2027-02-10", "games_started", 3],
    ]) {
      await env.DB.prepare("INSERT INTO daily_counts (day, metric, count) VALUES (?, ?, ?)")
        .bind(day, metric, count)
        .run();
    }
    await call("PUT", "goals/2027/visitors", flat(100));
    await call("PUT", "goals/2027/games", flat(3));
    expect(await goal("visitors")).toMatchObject({ value: 15, status: "off-track" });
    expect(await goal("games")).toMatchObject({ value: 3, status: "hit" });
  });

  it("counts accounts in use and paid Pro only", async () => {
    const { env, call, goal } = await setUp();
    await addUser(env.DB, "never_used");
    await addUser(env.DB, "payer");
    await addUser(env.DB, "gifted");
    await addUser(env.DB, "lapsed");
    await addGame(env.DB, { finishedAt: NOW, players: [["payer", 10, 1]] });
    for (const [id, until, source] of [
      ["payer", NOW + 1000, "paid"],
      ["gifted", null, "free"],
      ["lapsed", NOW - 1000, "paid"],
    ]) {
      await env.DB.prepare(
        "INSERT INTO pro_memberships (user_id, since, until, source, updated_at) VALUES (?, 0, ?, ?, 0)",
      )
        .bind(id, until, source)
        .run();
    }
    await call("PUT", "goals/2027/accounts", flat(50));
    await call("PUT", "goals/2027/pro", flat(10));
    // The admin and the three with Pro; not the account nobody used.
    expect((await goal("accounts"))?.value).toBe(4);
    expect((await goal("pro"))?.value).toBe(1);
  });

  it("starts a follower goal once the first count is typed in, and lets it be corrected", async () => {
    const { call, goal, read } = await setUp();
    await call("PUT", "goals/2027/tiktok", flat(1000));
    expect(await goal("tiktok")).toMatchObject({ value: null, status: "waiting" });
    await call("POST", "goals/followers", { platform: "tiktok", count: 20 });
    await call("POST", "goals/followers", { platform: "tiktok", count: 200 });
    expect(await goal("tiktok")).toMatchObject({ value: 200, status: "on-track" });
    expect((await read()).followers).toContainEqual({
      platform: "tiktok",
      count: 200,
      day: "2027-02-10",
      automatic: false,
      connectable: false,
    });
  });

  it("climbs to each quarter's target in turn, from where the last one ended", async () => {
    const { env, call, read, goal } = await setUp();
    const targets = [100, 300, 600, 1000];
    await call("PUT", "goals/2027/visitors", { targets });
    const count = (day: string, n: number) =>
      env.DB.prepare("INSERT INTO daily_counts (day, metric, count) VALUES (?, 'visitors_new', ?)")
        .bind(day, n)
        .run();
    await count("2027-02-01", 100);
    expect(await goal("visitors")).toMatchObject({ targets, value: 100, status: "hit" });

    await env.DB.prepare("UPDATE sessions SET expires_at = ?")
      .bind(NOW * 2)
      .run();
    // 45 of the 91 days gone, so 98 of the next 200 are due on top of the first 100.
    vi.setSystemTime(Date.parse("2027-05-16T00:00:00Z"));
    await count("2027-05-01", 97);
    expect((await read()).quarter).toBe(2);
    expect(await goal("visitors")).toMatchObject({ value: 197, status: "slipping" });
    await count("2027-05-02", 1);
    expect(await goal("visitors")).toMatchObject({ value: 198, status: "on-track" });
  });

  it("keeps how a year ended, and offers the next one from October", async () => {
    const { env, call, goal, read } = await setUp();
    await call("PUT", "goals/2027/accounts", flat(5));
    expect((await read()).years).toEqual([2027]);
    for (const [day, value] of [
      ["2027-12-31", 4],
      ["2028-01-20", 9],
    ]) {
      await env.DB.prepare("INSERT INTO metric_days (metric, day, value) VALUES ('accounts', ?, ?)")
        .bind(day, value)
        .run();
    }
    await env.DB.prepare("UPDATE sessions SET expires_at = ?")
      .bind(NOW * 2)
      .run();
    vi.setSystemTime(Date.parse("2027-10-01T00:00:00Z"));
    expect((await read()).years).toEqual([2027, 2028]);
    expect(await read("?year=2028")).toMatchObject({ quarter: 1, goals: [] });
    vi.setSystemTime(Date.parse("2028-02-01T00:00:00Z"));
    expect(await goal("accounts", "?year=2027")).toMatchObject({ value: 4, status: "missed" });
  });

  it("removes a goal, and refuses what isn't one", async () => {
    const { call, read } = await setUp();
    await call("PUT", "goals/2027/games", flat(3));
    expect((await call("DELETE", "goals/2027/games")).status).toBe(200);
    expect((await read()).goals).toEqual([]);
    expect((await call("PUT", "goals/2027/likes", flat(3))).status).toBe(404);
    expect((await call("PUT", "goals/soon/games", flat(3))).status).toBe(404);
    expect((await call("PUT", "goals/2027/games", flat(0))).status).toBe(400);
    const down = { targets: [5, 4, 6, 7] };
    expect((await call("PUT", "goals/2027/games", down)).status).toBe(400);
    expect((await call("GET", "goals?year=soon")).status).toBe(400);
  });
});

describe("the team's tasks", () => {
  it("starts with some for every goal", async () => {
    const { tasks, ends } = await (await setUp()).read();
    expect(new Set(tasks.map((t) => t.metric))).toEqual(
      new Set(["visitors", "games", "accounts", "pro", "instagram", "tiktok", "youtube", "x"]),
    );
    expect(tasks.every((t) => t.done === null)).toBe(true);
    expect(ends).toBe("2027-03-31");
  });

  it("shows everyone who did it, until the next day or the next Monday", async () => {
    const { env, call, read } = await setUp();
    await addUser(env.DB, "ada");
    await env.DB.prepare("UPDATE users SET is_admin = 1 WHERE id = 'ada'").run();
    const ada = (await createSession(env, "ada", NOW)).split(";")[0]!;
    const asAda = (id: number, done: boolean) =>
      app.fetch(
        new Request(`http://localhost/api/admin/goals/tasks/${id}/done`, {
          method: "PUT",
          headers: { Cookie: ada, Origin: "http://localhost", "Content-Type": "application/json" },
          body: JSON.stringify({ done }),
        }),
        env,
        ctx,
      );
    const { tasks } = await read();
    const daily = tasks.find((t) => t.every === "day")!.id;
    const weekly = tasks.find((t) => t.every === "week")!.id;
    const doer = async (id: number) => (await read()).tasks.find((t) => t.id === id)?.done;

    await asAda(daily, true);
    await asAda(weekly, true);
    expect(await doer(daily)).toMatchObject({ username: "ada", you: false });
    // The first to do it stands, and nobody else can undo it.
    await call("PUT", `goals/tasks/${daily}/done`, { done: true });
    await call("PUT", `goals/tasks/${daily}/done`, { done: false });
    expect(await doer(daily)).toMatchObject({ username: "ada" });
    await asAda(daily, false);
    expect(await doer(daily)).toBeNull();
    await call("PUT", `goals/tasks/${daily}/done`, { done: true });
    expect(await doer(daily)).toMatchObject({ username: "boss", you: true });

    // 10 February 2027 is a Wednesday, so the week ends on Sunday the 14th.
    vi.setSystemTime(Date.parse("2027-02-14T23:00:00Z"));
    expect([await doer(daily), (await doer(weekly))?.username]).toEqual([null, "ada"]);
    vi.setSystemTime(Date.parse("2027-02-15T01:00:00Z"));
    expect(await doer(weekly)).toBeNull();
    expect(weekOf("2027-02-15")).toBe("2027-02-15");
  });

  it("adds and removes them", async () => {
    const { call, read } = await setUp();
    const task = { metric: "x", title: " Thank new followers ", every: "week" };
    expect((await call("POST", "goals/tasks", task)).status).toBe(200);
    const added = (await read()).tasks.find((t) => t.title === "Thank new followers")!;
    await call("PUT", `goals/tasks/${added.id}/done`, { done: true });
    expect((await call("DELETE", `goals/tasks/${added.id}`)).status).toBe(200);
    expect((await read()).tasks.some((t) => t.id === added.id)).toBe(false);
    expect((await call("DELETE", `goals/tasks/${added.id}`)).status).toBe(404);
    expect((await call("POST", "goals/tasks", { ...task, title: " " })).status).toBe(400);
  });
});

describe("the nightly count", () => {
  it("reads YouTube and X when it has their keys, and a failure loses nothing else", async () => {
    const { env, read } = await setUp();
    Object.assign(env, { YOUTUBE_API_KEY: "yt", X_BEARER_TOKEN: "x" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("googleapis")
        ? Response.json({ items: [{ statistics: { subscriberCount: "321" } }] })
        : new Response("no credit", { status: 402 }),
    );
    await keepTotals(env, NOW);
    const followers = (await read()).followers;
    expect(followers.find((f) => f.platform === "youtube")).toMatchObject({
      count: 321,
      automatic: true,
    });
    expect(followers.find((f) => f.platform === "x")).toMatchObject({
      count: null,
      automatic: true,
    });
    const kept = await env.DB.prepare(
      "SELECT value FROM metric_days WHERE metric = 'accounts' AND day = '2027-02-09'",
    ).first<{ value: number }>();
    expect(kept?.value).toBe(1);
  });
});

describe("connecting TikTok", () => {
  const followers = async (read: () => Promise<AdminGoals>) =>
    (await read()).followers.find((f) => f.platform === "tiktok");

  async function connected(answers: Record<string, unknown>[]) {
    const it = await setUp();
    Object.assign(it.env, { TIKTOK_CLIENT_KEY: "key", TIKTOK_CLIENT_SECRET: "secret" });
    const sent: string[] = [];
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.includes("/user/info/")) {
        return Response.json({ data: { user: { follower_count: 640 } }, error: { code: "ok" } });
      }
      sent.push(String(init.body));
      return Response.json(answers.shift());
    });
    const start = await it.call("GET", "tiktok/start");
    const state = new URL(start.headers.get("Location")!).searchParams.get("state")!;
    const back = (cookieState: string) =>
      app.fetch(
        new Request(`http://localhost/api/admin/tiktok/callback?code=abc&state=${state}`, {
          headers: { Cookie: `${it.cookie}; __Host-whizard_tiktok=${cookieState}` },
        }),
        it.env,
        ctx,
      );
    return { ...it, sent, state, back };
  }

  it("connects once, then reads the count every night with the newest token", async () => {
    const { env, read, sent, state, back } = await connected([
      { access_token: "a1", refresh_token: "r1" },
      { access_token: "a2", refresh_token: "r2" },
      { access_token: "a3", refresh_token: "r3" },
    ]);
    expect(await followers(read)).toMatchObject({ automatic: false, connectable: true });
    expect((await back(state)).headers.get("Location")).toBe("/admin/goals?tiktok=connected");
    expect(await followers(read)).toMatchObject({
      count: 640,
      automatic: true,
      connectable: false,
    });
    await keepTotals(env, NOW);
    await keepTotals(env, NOW);
    expect(sent[1]).toContain("refresh_token=r1");
    expect(sent[2]).toContain("refresh_token=r2");
  });

  it("refuses an answer nobody here asked for", async () => {
    const { sent, back } = await connected([]);
    expect((await back("someone-else")).headers.get("Location")).toBe("/admin/goals?tiktok=failed");
    expect(sent).toEqual([]);
  });

  it("offers to connect again once TikTok stops letting it in", async () => {
    const { env, read, state, back } = await connected([
      { access_token: "a1", refresh_token: "r1" },
      { error: "invalid_grant" },
    ]);
    await back(state);
    await keepTotals(env, NOW);
    expect(await followers(read)).toMatchObject({
      count: 640,
      automatic: false,
      connectable: true,
    });
  });
});
