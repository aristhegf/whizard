import type { AdminGoals, GoalMetric } from "@whizard/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keepTotals } from "./adminGoals";
import type { Env } from "./env";
import { nextQuarter, progress, quarterDays, quarterOf } from "./goalMaths";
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

describe("quarters", () => {
  it("knows each quarter's days", () => {
    expect(quarterOf("2027-03-31")).toBe("2027-Q1");
    expect(quarterOf("2027-04-01")).toBe("2027-Q2");
    expect(nextQuarter("2027-Q4")).toBe("2028-Q1");
    expect(quarterDays("2028-Q1")).toEqual({ firstDay: "2028-01-01", lastDay: "2028-03-31" });
    expect(quarterDays("2027-Q5")).toBeNull();
  });
});

describe("progress", () => {
  const base = {
    start: 0,
    startDay: "2027-01-01",
    target: 900,
    firstDay: "2027-01-01",
    lastDay: "2027-03-31",
  };

  it("compares with an even climb, not counting today", () => {
    // 45 of 90 days gone; 45 left.
    const today = "2027-02-15";
    expect(progress({ ...base, value: 450, today })).toEqual({
      expected: 450,
      perWeek: 70,
      place: 0.5,
      status: "on-track",
    });
    expect(progress({ ...base, value: 449, today }).status).toBe("behind");
    expect(progress({ ...base, value: 0, today: "2027-01-01" }).status).toBe("on-track");
  });

  it("climbs from where it stood when counting began", () => {
    const late = { ...base, start: 100, startDay: "2027-03-02", target: 400 };
    expect(progress({ ...late, value: 250, today: "2027-03-17" }).expected).toBe(250);
    // Level with the day it is, though it began late.
    expect(progress({ ...late, value: 250, today: "2027-03-17" }).place).toBeCloseTo(75 / 90);
  });

  it("asks for everything that's left on the last day", () => {
    expect(progress({ ...base, value: 890, today: "2027-03-31" }).perWeek).toBe(10);
  });

  it("says when it's reached, missed or not started", () => {
    expect(progress({ ...base, value: 900, today: "2027-01-05" }).status).toBe("hit");
    expect(progress({ ...base, value: 899, today: "2027-04-01" }).status).toBe("missed");
    expect(progress({ ...base, value: 0, today: "2026-12-31" }).status).toBe("waiting");
    expect(progress({ ...base, value: null, today: "2027-01-05" }).status).toBe("waiting");
  });
});

describe("the goals page", () => {
  it("counts only what happened in the quarter", async () => {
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
    await call("PUT", "goals/2027-Q1/visitors", { target: 100, owner: "Ada", plan: "Post daily" });
    await call("PUT", "goals/2027-Q1/games", { target: 3 });
    expect(await goal("visitors")).toMatchObject({
      value: 15,
      owner: "Ada",
      plan: "Post daily",
      status: "behind",
    });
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
    await call("PUT", "goals/2027-Q1/accounts", { target: 50 });
    await call("PUT", "goals/2027-Q1/pro", { target: 10 });
    // The admin and the three with Pro; not the account nobody used.
    expect((await goal("accounts"))?.value).toBe(4);
    expect((await goal("pro"))?.value).toBe(1);
  });

  it("starts a follower goal once the first count is typed in, and lets it be corrected", async () => {
    const { call, goal, read } = await setUp();
    await call("PUT", "goals/2027-Q1/tiktok", { target: 1000 });
    expect(await goal("tiktok")).toMatchObject({ value: null, status: "waiting" });
    await call("POST", "goals/followers", { platform: "tiktok", count: 20 });
    await call("POST", "goals/followers", { platform: "tiktok", count: 200 });
    expect(await goal("tiktok")).toMatchObject({ value: 200, start: 200, status: "on-track" });
    expect((await read()).followers).toContainEqual({
      platform: "tiktok",
      count: 200,
      day: "2027-02-10",
      automatic: false,
      connectable: false,
    });
  });

  it("keeps how a quarter ended", async () => {
    const { env, call, goal } = await setUp();
    await call("PUT", "goals/2027-Q1/accounts", { target: 5 });
    for (const [day, value] of [
      ["2027-03-31", 4],
      ["2027-04-20", 9],
    ]) {
      await env.DB.prepare("INSERT INTO metric_days (metric, day, value) VALUES ('accounts', ?, ?)")
        .bind(day, value)
        .run();
    }
    vi.setSystemTime(Date.parse("2027-05-01T00:00:00Z"));
    await env.DB.prepare("UPDATE sessions SET expires_at = ?")
      .bind(Date.now() * 2)
      .run();
    expect(await goal("accounts", "?quarter=2027-Q1")).toMatchObject({
      value: 4,
      status: "missed",
    });
  });

  it("removes a goal, and refuses what isn't one", async () => {
    const { call, read } = await setUp();
    await call("PUT", "goals/2027-Q1/games", { target: 3 });
    expect((await call("DELETE", "goals/2027-Q1/games")).status).toBe(200);
    expect((await read()).goals).toEqual([]);
    expect((await call("PUT", "goals/2027-Q1/likes", { target: 3 })).status).toBe(404);
    expect((await call("PUT", "goals/2027-Q9/games", { target: 3 })).status).toBe(404);
    expect((await call("PUT", "goals/2027-Q1/games", { target: 0 })).status).toBe(400);
    expect((await call("GET", "goals?quarter=soon")).status).toBe(400);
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
