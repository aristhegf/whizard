import { describe, expect, it } from "vitest";
import type { Env } from "./env";
import { browsersWithFreeGame, recordFreeGames } from "./freeGames";
import { testDb } from "./testDb";

describe("free games", () => {
  it("remembers which browsers have had one, without keeping their guest IDs", async () => {
    const env = { DB: await testDb() } as Env;
    expect(await browsersWithFreeGame(env, ["ada"])).toEqual(new Set());
    await recordFreeGames(env, ["ada", "tolu"], 1);
    await recordFreeGames(env, ["ada"], 2);
    expect(await browsersWithFreeGame(env, ["ada", "bola"])).toEqual(new Set(["ada"]));
    const { results } = await env.DB.prepare("SELECT * FROM free_games").all();
    expect(results).toHaveLength(2);
    expect(JSON.stringify(results)).not.toContain("ada");
  });

  it("looks up a big room's worth at once", async () => {
    const env = { DB: await testDb() } as Env;
    const ids = Array.from({ length: 200 }, (_, i) => `g${i}`);
    await recordFreeGames(env, ids, 1);
    expect((await browsersWithFreeGame(env, ids)).size).toBe(200);
  });

  it("lets people play if the database can't be reached", async () => {
    const DB = {
      prepare: () => {
        throw new Error("down");
      },
    } as unknown as D1Database;
    expect(await browsersWithFreeGame({ DB } as Env, ["ada"])).toEqual(new Set());
    await expect(recordFreeGames({ DB } as Env, ["ada"], 1)).resolves.toBeUndefined();
  });
});
