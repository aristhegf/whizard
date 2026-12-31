import {
  SEEK_TRIAL_DURATION_MS,
  SEEK_TRIAL_MAX,
  type Player,
  type PlayerAccessGrant,
  type SeekAndFindContent,
} from "@whizard/game-core";
import type { Env } from "./env";
import { isProUser } from "./pro";
import type { RequestContext } from "./http";
import { viewerKey } from "./seen";
import { currentSession } from "./sessions";

export const SEEK_GAME_ID = "seek-and-find";

/** Reads how many trials each viewer key has already used for a Pro-gated game. */
export async function loadGameTrials(
  env: Env,
  viewers: string[],
  gameId: string,
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const unique = [...new Set(viewers)].slice(0, 90);
  if (unique.length === 0) return counts;
  try {
    const { results } = await env.DB.prepare(
      `SELECT viewer, trials_used
         FROM game_trials
        WHERE game_id = ? AND viewer IN (${unique.map(() => "?").join(", ")})`,
    )
      .bind(gameId, ...unique)
      .all<{ viewer: string; trials_used: number }>();
    for (const row of results) {
      counts.set(row.viewer, row.trials_used);
    }
  } catch (error) {
    console.error("Couldn’t load game trials", error);
  }
  return counts;
}

/** Records one consumed trial per non-Pro viewer who entered a trial match. */
export async function consumeGameTrials(
  env: Env,
  viewers: string[],
  gameId: string,
  now: number,
): Promise<void> {
  const unique = [...new Set(viewers)].slice(0, 90);
  if (unique.length === 0) return;
  const statements = unique.map((viewer) =>
    env.DB.prepare(
      `INSERT INTO game_trials (viewer, game_id, trials_used, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT (viewer, game_id) DO UPDATE SET
         trials_used = game_trials.trials_used + 1,
         updated_at = excluded.updated_at`,
    ).bind(viewer, gameId, now),
  );
  try {
    await env.DB.batch(statements);
  } catch (error) {
    console.error("Couldn’t save game trial usage", error);
  }
}

export type TrialPlayer = Pick<Player, "id" | "account" | "guestId">;

/**
 * Resolves per-player Seek & Find access for every connected player in a room (host or invited):
 * - Active Pro members get full unlimited play (`tier: "pro"`).
 * - Non-Pro players with `< 3` trials used get a timed trial (`tier: "trial"`) and are queued for
 *   trial consumption once the match actually starts.
 * - Non-Pro players who have already used all 3 trials are locked (`tier: "locked"`).
 */
export async function resolveSeekAccess(
  env: Env,
  players: readonly TrialPlayer[],
  now: number,
): Promise<{ content: SeekAndFindContent; consumeViewers: string[] }> {
  const proIds = new Set<string>();
  const signedIn = players.filter((p) => p.account?.userId);
  await Promise.all(
    signedIn.map(async (p) => {
      const ok = await isProUser(env.DB, p.account!.userId, now).catch(() => false);
      if (ok) proIds.add(p.id);
    }),
  );

  const nonPro = players.filter((p) => !proIds.has(p.id));
  const viewerByPlayer = new Map<string, string>();
  for (const p of nonPro) {
    const key = viewerKey(p) ?? `p:${p.id}`;
    viewerByPlayer.set(p.id, key);
  }
  const usedMap = await loadGameTrials(env, [...viewerByPlayer.values()], SEEK_GAME_ID);

  const access: Record<string, PlayerAccessGrant> = {};
  const consumeViewers: string[] = [];

  for (const p of players) {
    if (proIds.has(p.id)) {
      access[p.id] = { tier: "pro", trialsUsed: 0, trialsMax: SEEK_TRIAL_MAX };
      continue;
    }
    const key = viewerByPlayer.get(p.id)!;
    const used = usedMap.get(key) ?? 0;
    if (used < SEEK_TRIAL_MAX) {
      access[p.id] = { tier: "trial", trialsUsed: used + 1, trialsMax: SEEK_TRIAL_MAX };
      consumeViewers.push(key);
    } else {
      access[p.id] = { tier: "locked", trialsUsed: used, trialsMax: SEEK_TRIAL_MAX };
    }
  }

  return { content: { access }, consumeViewers };
}

/**
 * `GET /api/games/seek-and-find/access?guestId=...`
 * Tells the lobby and game cards whether this player has Pro or how many free trials remain.
 */
export async function getSeekAccess({ env, request, url }: RequestContext): Promise<Response> {
  const now = Date.now();
  const session = await currentSession(request, env, now).catch(() => null);
  if (session && (await isProUser(env.DB, session.user.id, now).catch(() => false))) {
    return Response.json(
      {
        tier: "pro",
        trialsUsed: 0,
        trialsRemaining: SEEK_TRIAL_MAX,
        trialsMax: SEEK_TRIAL_MAX,
        trialSeconds: Math.round(SEEK_TRIAL_DURATION_MS / 1000),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawGuest = url.searchParams.get("guestId")?.trim() ?? "";
  const guestId = /^[A-Za-z0-9_-]{8,64}$/.test(rawGuest) ? rawGuest : null;
  const key = session ? `u:${session.user.id}` : guestId ? `g:${guestId}` : null;
  const usedMap = key ? await loadGameTrials(env, [key], SEEK_GAME_ID) : new Map<string, number>();
  const trialsUsed = key ? (usedMap.get(key) ?? 0) : 0;
  const trialsRemaining = Math.max(0, SEEK_TRIAL_MAX - trialsUsed);

  return Response.json(
    {
      tier: trialsRemaining > 0 ? "trial" : "locked",
      trialsUsed,
      trialsRemaining,
      trialsMax: SEEK_TRIAL_MAX,
      trialSeconds: Math.round(SEEK_TRIAL_DURATION_MS / 1000),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
