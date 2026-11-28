import { FAVOURITES_MAX } from "@whizard/protocol";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { createSession } from "./sessions";
import { addUser, testDb } from "./testDb";

// The Worker's Durable Object base isn't Node's to load; the routes under test never touch one.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function call(
  env: Env,
  path: string,
  init?: { method?: string; headers?: Record<string, string> },
): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, init), env, ctx);
}

/** A database with one signed-in player, and the headers their browser would send. */
async function playerEnv(id: string): Promise<{ env: Env; headers: Record<string, string> }> {
  const env = { DB: await testDb() } as unknown as Env;
  await addUser(env.DB, id);
  const cookie = (await createSession(env, id, Date.now())).split(";")[0]!;
  return { env, headers: { Cookie: cookie, Origin: "http://localhost" } };
}

async function games(response: Response): Promise<string[]> {
  expect(response.status).toBe(200);
  return ((await response.json()) as { games: string[] }).games;
}

describe("favourite games", () => {
  it("adds, lists newest first, and removes favourites", async () => {
    const { env, headers } = await playerEnv("ada");
    expect(await games(await call(env, "/api/favourites", { headers }))).toEqual([]);

    await call(env, "/api/favourites/logic", { method: "PUT", headers });
    await call(env, "/api/favourites/quiz%3Abible", { method: "PUT", headers });
    expect(await games(await call(env, "/api/favourites", { headers }))).toEqual([
      "quiz:bible",
      "logic",
    ]);

    const removed = await call(env, "/api/favourites/logic", { method: "DELETE", headers });
    expect(await games(removed)).toEqual(["quiz:bible"]);
    // Removing one that isn't there is fine too.
    await games(await call(env, "/api/favourites/logic", { method: "DELETE", headers }));
  });

  it("adds the same game once, however often it's added", async () => {
    const { env, headers } = await playerEnv("ada");
    await call(env, "/api/favourites/jigsaw", { method: "PUT", headers });
    const again = await call(env, "/api/favourites/jigsaw", { method: "PUT", headers });
    expect(await games(again)).toEqual(["jigsaw"]);
  });

  it("keeps each player's favourites to themselves", async () => {
    const { env, headers } = await playerEnv("ada");
    await addUser(env.DB, "bo");
    const bo = (await createSession(env, "bo", Date.now())).split(";")[0]!;
    await call(env, "/api/favourites/memory", { method: "PUT", headers });
    const theirs = await call(env, "/api/favourites", { headers: { Cookie: bo } });
    expect(await games(theirs)).toEqual([]);
  });

  it("turns away ids that aren't game ids", async () => {
    const { env, headers } = await playerEnv("ada");
    for (const bad of ["Logic", "quiz:", "a%20b", "x".repeat(41), "other:bible", "%E0%A4%A"]) {
      const response = await call(env, `/api/favourites/${bad}`, { method: "PUT", headers });
      expect(response.status, bad).toBe(400);
    }
    expect(await games(await call(env, "/api/favourites", { headers }))).toEqual([]);
  });

  it("caps a player's favourites", async () => {
    const { env, headers } = await playerEnv("ada");
    for (let i = 0; i < FAVOURITES_MAX; i++) {
      const response = await call(env, `/api/favourites/game-${i}`, { method: "PUT", headers });
      expect(response.status).toBe(200);
    }
    const over = await call(env, "/api/favourites/one-more", { method: "PUT", headers });
    expect(over.status).toBe(409);
    // One already there is still fine to add again.
    const again = await call(env, "/api/favourites/game-3", { method: "PUT", headers });
    expect(again.status).toBe(200);
  });

  it("is for signed-in players, from Whizard's own pages", async () => {
    const { env, headers } = await playerEnv("ada");
    expect((await call(env, "/api/favourites")).status).toBe(401);
    const guest = await call(env, "/api/favourites/logic", {
      method: "PUT",
      headers: { Origin: "http://localhost" },
    });
    expect(guest.status).toBe(401);
    const foreign = await call(env, "/api/favourites/logic", {
      method: "PUT",
      headers: { ...headers, Origin: "https://evil.example" },
    });
    expect(foreign.status).toBe(403);
  });
});
