import type { Env } from "./env";

/** The guest ID as it's kept here: a code that can't be turned back into it. */
async function browserCode(guestId: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(guestId));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** D1 takes at most 100 values in one query. */
const AT_ONCE = 90;

/**
 * Which of these browsers (by guest ID) have had their free game. If the database can't be
 * reached, none of them: better an extra free game than a room that won't start.
 */
export async function browsersWithFreeGame(
  env: Env,
  guestIds: readonly string[],
): Promise<Set<string>> {
  const used = new Set<string>();
  try {
    const byCode = new Map<string, string>();
    for (const id of guestIds) byCode.set(await browserCode(id), id);
    const codes = [...byCode.keys()];
    for (let i = 0; i < codes.length; i += AT_ONCE) {
      const some = codes.slice(i, i + AT_ONCE);
      const { results } = await env.DB.prepare(
        `SELECT browser FROM free_games WHERE browser IN (${some.map(() => "?").join(", ")})`,
      )
        .bind(...some)
        .all<{ browser: string }>();
      for (const { browser } of results) used.add(byCode.get(browser)!);
    }
  } catch (error) {
    console.error("Couldn’t look up free games", error);
  }
  return used;
}

/** Notes that these browsers have had their free game. Never breaks the room it's called from. */
export async function recordFreeGames(env: Env, guestIds: readonly string[], now: number) {
  if (guestIds.length === 0) return;
  try {
    const codes = await Promise.all(guestIds.map(browserCode));
    const insert = env.DB.prepare(
      "INSERT OR IGNORE INTO free_games (browser, played_at) VALUES (?, ?)",
    );
    await env.DB.batch(codes.map((code) => insert.bind(code, now)));
  } catch (error) {
    console.error("Couldn’t record free games", error);
  }
}
