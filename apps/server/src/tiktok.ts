// Our own TikTok account's follower count. TikTok only gives it to an app the account has let in,
// so an admin connects it once from the Goals page: `GET /api/admin/tiktok/start` → TikTok →
// `GET /api/admin/tiktok/callback`. It gives a refresh token, kept in `server_keys`, which is
// swapped for a new one every time it's used and runs out after 180 days unused.

import { randomToken } from "@whizard/game-core";
import { requireAdmin } from "./admin";
import { dayOf } from "./analytics";
import type { Env } from "./env";
import type { RequestContext } from "./http";
import { readCookie } from "./sessions";

const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const USER_URL = "https://open.tiktokapis.com/v2/user/info/?fields=follower_count";
/** The first comes with every TikTok login; the second is the follower count. */
const SCOPE = "user.info.basic,user.info.stats";
const KEY_NAME = "tiktok_refresh";
const STATE_COOKIE = "__Host-whizard_tiktok";

/** Whether the app's keys are set, so there's something to connect to. */
export const tiktokReady = (env: Env): boolean =>
  Boolean(env.TIKTOK_CLIENT_KEY && env.TIKTOK_CLIENT_SECRET);

async function savedToken(db: D1Database): Promise<string | null> {
  const row = await db
    .prepare("SELECT value FROM server_keys WHERE name = ?")
    .bind(KEY_NAME)
    .first<{ value: string }>();
  return row?.value ?? null;
}

export const tiktokConnected = async (env: Env): Promise<boolean> =>
  tiktokReady(env) && (await savedToken(env.DB)) !== null;

/** Swaps a code or a refresh token for an access token, and keeps the new refresh token. */
async function accessToken(env: Env, grant: Record<string, string>): Promise<string> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: env.TIKTOK_CLIENT_KEY ?? "",
      client_secret: env.TIKTOK_CLIENT_SECRET ?? "",
      ...grant,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
  } | null;
  if (!body?.access_token || !body.refresh_token) {
    // No longer let in: forgotten, so the page offers to connect again.
    if (body?.error === "invalid_grant" && grant.refresh_token) {
      await env.DB.prepare("DELETE FROM server_keys WHERE name = ? AND value = ?")
        .bind(KEY_NAME, grant.refresh_token)
        .run();
    }
    throw new Error(`TikTok gave no token (${response.status} ${body?.error ?? ""})`);
  }
  // Before anything else can fail: the token just used won't work again.
  await env.DB.prepare(
    `INSERT INTO server_keys (name, value, created_at) VALUES (?, ?, ?)
     ON CONFLICT (name) DO UPDATE SET value = excluded.value, created_at = excluded.created_at`,
  )
    .bind(KEY_NAME, body.refresh_token, Date.now())
    .run();
  return body.access_token;
}

async function followerCount(token: string): Promise<number | null> {
  const response = await fetch(USER_URL, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`TikTok answered ${response.status}`);
  const body = (await response.json()) as { data?: { user?: { follower_count?: number } } };
  const count = body.data?.user?.follower_count;
  return typeof count === "number" && Number.isInteger(count) && count >= 0 ? count : null;
}

/** Our followers on TikTok now, or null if it isn't connected. Throws if TikTok refuses. */
export async function readTiktok(env: Env): Promise<number | null> {
  const token = tiktokReady(env) ? await savedToken(env.DB) : null;
  if (!token) return null;
  return followerCount(
    await accessToken(env, { grant_type: "refresh_token", refresh_token: token }),
  );
}

const redirectUri = (url: URL) => `${url.origin}/api/admin/tiktok/callback`;

const redirect = (location: string, cookie: string) =>
  new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store", "Set-Cookie": cookie },
  });
// Lax, so it comes back with TikTok's top-level redirect to the callback.
const stateCookie = (value: string, seconds: number) =>
  `${STATE_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
const finish = (result: "connected" | "failed") =>
  redirect(`/admin/goals?tiktok=${result}`, stateCookie("", 0));

/** `GET /api/admin/tiktok/start`: sends an admin to TikTok to let Whizard read the count. */
export async function startTiktok(context: RequestContext): Promise<Response> {
  await requireAdmin(context);
  const { env, url } = context;
  if (!tiktokReady(env)) return finish("failed");
  const state = randomToken(24);
  const to = new URL(AUTHORIZE_URL);
  to.search = new URLSearchParams({
    client_key: env.TIKTOK_CLIENT_KEY ?? "",
    response_type: "code",
    scope: SCOPE,
    redirect_uri: redirectUri(url),
    state,
  }).toString();
  return redirect(to.href, stateCookie(state, 600));
}

/** `GET /api/admin/tiktok/callback`: back from TikTok. Reads the count straight away. */
export async function finishTiktok(context: RequestContext): Promise<Response> {
  await requireAdmin(context);
  const { env, url, request } = context;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!tiktokReady(env) || !code || !state || readCookie(request, STATE_COOKIE) !== state) {
    return finish("failed");
  }
  try {
    const token = await accessToken(env, {
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(url),
    });
    const count = await followerCount(token);
    if (count === null) return finish("failed");
    await env.DB.prepare(
      `INSERT INTO metric_days (metric, day, value) VALUES ('tiktok', ?, ?)
       ON CONFLICT (metric, day) DO UPDATE SET value = excluded.value`,
    )
      .bind(dayOf(Date.now()), count)
      .run();
    return finish("connected");
  } catch (error) {
    console.error("Couldn’t connect TikTok", error);
    return finish("failed");
  }
}
