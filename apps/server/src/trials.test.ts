import { describe, expect, it } from "vitest";
import type { Env } from "./env";
import { consumeGameTrials, resolveSeekAccess, SEEK_GAME_ID } from "./trials";

function mockEnv(proUsers: Set<string>, initialTrials: Record<string, number> = {}): Env {
  const trials = new Map<string, number>(Object.entries(initialTrials));
  const DB = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args = values;
          return stmt;
        },
        async first<T>() {
          if (sql.includes("FROM pro_memberships")) {
            const userId = String(args[0] ?? "");
            return (proUsers.has(userId) ? { until: null, people: 50 } : null) as T;
          }
          return null as T;
        },
        async all<T>() {
          if (sql.includes("FROM game_trials")) {
            const viewers = args.slice(1).map(String);
            const results = viewers
              .filter((v) => trials.has(v))
              .map((v) => ({ viewer: v, trials_used: trials.get(v)! }));
            return { results: results as T[] };
          }
          return { results: [] as T[] };
        },
        _exec() {
          if (sql.includes("INSERT INTO game_trials")) {
            const viewer = String(args[0] ?? "");
            trials.set(viewer, (trials.get(viewer) ?? 0) + 1);
          }
        },
      };
      return stmt;
    },
    async batch(statements: { _exec?: () => void }[]) {
      for (const s of statements) s._exec?.();
      return [];
    },
  };
  return { DB } as unknown as Env;
}

describe("Seek & Find Pro + 3-trial server enforcement", () => {
  it("grants Pro users unlimited play and caps free hosts & guests at 3 trials", async () => {
    const env = mockEnv(new Set(["pro-user-1"]));
    const players = [
      { id: "p_pro", account: { userId: "pro-user-1", username: "pro" }, guestId: null },
      { id: "p_free_acct", account: { userId: "free-user-2", username: "free" }, guestId: null },
      { id: "p_guest", account: null, guestId: "guest-browser-1234" },
    ];

    // Runs 1, 2, 3: free account and guest each consume 1 trial; Pro stays unlimited
    for (let run = 1; run <= 3; run++) {
      const { content, consumeViewers } = await resolveSeekAccess(env, players, 10_000 + run);
      expect(content.access.p_pro?.tier).toBe("pro");
      expect(content.access.p_free_acct).toEqual({ tier: "trial", trialsUsed: run, trialsMax: 3 });
      expect(content.access.p_guest).toEqual({ tier: "trial", trialsUsed: run, trialsMax: 3 });
      expect(consumeViewers).toEqual(["u:free-user-2", "g:guest-browser-1234"]);
      await consumeGameTrials(env, consumeViewers, SEEK_GAME_ID, 10_000 + run);
    }

    // Run 4: both non-Pro players are locked (host or guest), Pro still plays freely
    const run4 = await resolveSeekAccess(env, players, 20_000);
    expect(run4.content.access.p_pro?.tier).toBe("pro");
    expect(run4.content.access.p_free_acct).toEqual({
      tier: "locked",
      trialsUsed: 3,
      trialsMax: 3,
    });
    expect(run4.content.access.p_guest).toEqual({ tier: "locked", trialsUsed: 3, trialsMax: 3 });
    expect(run4.consumeViewers).toEqual([]);
  });
});
