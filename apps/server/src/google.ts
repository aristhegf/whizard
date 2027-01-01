// Sign in with Google, beside passkeys. A hand-written OAuth 2.0 authorization-code flow with PKCE:
// `GET /api/auth/google/start` → Google → `GET /api/auth/google/callback`. A Google account is
// tied to a Whizard account by Google's stable `sub`, never by email: emails people type aren't
// verified, so matching on them would let anyone claim someone else's account. The email is kept
// only to show which Google account is linked. There are no passwords anywhere.

import { normalizeNickname, randomToken } from "@whizard/game-core";
import {
  usernameBase,
  usernameCandidates,
  usernameProblem,
  type GoogleLink,
} from "@whizard/protocol";
import { requireUser } from "./account";
import { count, countryCode, logActivity } from "./analytics";
import type { Env } from "./env";
import { HttpError, requireSameOrigin, withinLimit, type RequestContext } from "./http";
import { claimGuestGames } from "./matches";
import { recordName, refusedName } from "./moderation";
import { usernameTaken } from "./passkeys";
import { createSession, currentSession, readCookie, toAccountUser, type UserRow } from "./sessions";
import { siteSettings } from "./settings";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

const STATE_COOKIE = "__Host-whizard_google";
/** Long enough to pick an account and get through Google's consent screen. */
const FLOW_TTL_MS = 10 * 60_000;

/** Holds a Google account nobody here uses yet, while its owner says what to do with it. */
const NEW_COOKIE = "__Host-whizard_google_new";
const NEW_TTL_MS = 30 * 60_000;

type Mode = "signin" | "link";

interface Flow {
  mode: Mode;
  next: string;
  /** Who started a link, so it can only finish on the same account. */
  userId: string | null;
  guestId: string | null;
}

/** What Google told us about the person, from the id_token. */
export interface GoogleIdentity {
  sub: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  givenName: string | null;
}

/** Why a Google sign-in or link didn't work; the page shows a message for each. */
export type GoogleErrorCode =
  | "unavailable"
  | "too_many"
  | "state"
  | "cancelled"
  | "failed"
  | "unverified"
  | "taken"
  | "other_google"
  | "signed_out"
  | "suspended"
  | "signups_paused";

class GoogleError extends Error {
  constructor(readonly code: GoogleErrorCode) {
    super(code);
  }
}

function googleConfig(env: Env): { clientId: string; clientSecret: string } | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export const googleEnabled = (env: Env): boolean => googleConfig(env) !== null;

const redirectUri = (url: URL) => `${url.origin}/api/auth/google/callback`;

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decodeBase64url(text: string): string {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

const defaultNext = (mode: Mode) => (mode === "link" ? "/account/settings#sign-in" : "/account");

/** Only a path on this site, so the flow can't be used to send someone elsewhere. */
export function safeNext(next: string | null, mode: Mode, origin: string): string {
  if (!next || next.length > 512 || !next.startsWith("/") || /^\/[/\\]/.test(next)) {
    return defaultNext(mode);
  }
  try {
    const url = new URL(next, origin);
    if (url.origin !== origin || url.pathname.startsWith("/api/")) return defaultNext(mode);
    return url.pathname + url.search + url.hash;
  } catch {
    return defaultNext(mode);
  }
}

/** A path with one more query parameter, keeping any #section at the end. */
function withParam(path: string, key: string, value: string, origin: string): string {
  const url = new URL(path, origin);
  url.searchParams.set(key, value);
  return url.pathname + url.search + url.hash;
}

function stateCookie(value: string, maxAgeMs: number, name = STATE_COOKIE): string {
  const maxAge = Math.max(0, Math.floor(maxAgeMs / 1000));
  // Lax, so it comes back with Google's top-level redirect to the callback.
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function redirect(location: string, cookie?: string): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

/** Where a failure lands: back where the person can try again, with the reason to show. */
function failurePath(code: GoogleErrorCode, flow: Pick<Flow, "mode" | "next">, origin: string) {
  if (flow.mode === "link") {
    const settings = code === "signed_out" ? "/account" : "/account/settings#sign-in";
    return withParam(settings, "google_error", code, origin);
  }
  const page = withParam("/account", "google_error", code, origin);
  return flow.next === "/account" ? page : withParam(page, "next", flow.next, origin);
}

// Start ------------------------------------------------------------------------------------------

/** `GET /api/auth/google/start?mode=signin|link&next=/path`: off to Google's account picker. */
export async function googleStart(context: RequestContext): Promise<Response> {
  const { env, request, url } = context;
  const mode: Mode = url.searchParams.get("mode") === "link" ? "link" : "signin";
  const next = safeNext(url.searchParams.get("next"), mode, url.origin);
  const fail = (code: GoogleErrorCode) => redirect(failurePath(code, { mode, next }, url.origin));

  const config = googleConfig(env);
  if (!config) return fail("unavailable");
  if (env.AUTH_LIMIT && !(await withinLimit(env.AUTH_LIMIT, request))) return fail("too_many");

  let userId: string | null = null;
  if (mode === "link") {
    // Linking is started from our own settings page, never from another site.
    if (request.headers.get("Sec-Fetch-Site") === "cross-site") return fail("state");
    const session = await currentSession(request, env, Date.now());
    if (!session) return fail("signed_out");
    userId = session.user.id;
  }
  const guest = url.searchParams.get("guest");
  const flow: Flow = {
    mode,
    next,
    userId,
    guestId: guest && guest.length <= 64 ? guest : null,
  };

  const state = randomToken(24);
  const verifier = randomToken(48);
  const challenge = base64url(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_challenges WHERE expires_at < ?").bind(now),
    env.DB.prepare(
      "INSERT INTO auth_challenges (id, kind, challenge, data, expires_at) VALUES (?, 'google', ?, ?, ?)",
    ).bind(state, verifier, JSON.stringify(flow), now + FLOW_TTL_MS),
  ]);

  const google = new URL(AUTHORIZE_URL);
  google.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri(url),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return redirect(google.toString(), stateCookie(state, FLOW_TTL_MS));
}

// Callback ---------------------------------------------------------------------------------------

/** Swaps the code for tokens and reads who signed in from the id_token. */
async function exchangeCode(
  config: { clientId: string; clientSecret: string },
  code: string,
  verifier: string,
  url: URL,
  now: number,
): Promise<GoogleIdentity> {
  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        code_verifier: verifier,
        grant_type: "authorization_code",
        redirect_uri: redirectUri(url),
      }).toString(),
    });
  } catch {
    throw new GoogleError("failed");
  }
  if (!response.ok) throw new GoogleError("failed");
  const body = (await response.json().catch(() => null)) as { id_token?: unknown } | null;
  if (typeof body?.id_token !== "string") throw new GoogleError("failed");
  return readIdToken(body.id_token, config.clientId, now);
}

/**
 * The id_token's claims. It came straight from Google's token endpoint over TLS, so its signature
 * needn't be checked, but it must be for us, from Google, and current.
 */
export function readIdToken(idToken: string, clientId: string, now: number): GoogleIdentity {
  let claims: Record<string, unknown>;
  try {
    const payload = idToken.split(".")[1];
    if (!payload) throw new Error("no payload");
    claims = JSON.parse(decodeBase64url(payload)) as Record<string, unknown>;
  } catch {
    throw new GoogleError("failed");
  }
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    !audience.includes(clientId) ||
    typeof claims.iss !== "string" ||
    !ISSUERS.has(claims.iss) ||
    typeof claims.exp !== "number" ||
    claims.exp * 1000 <= now ||
    typeof claims.sub !== "string" ||
    claims.sub.length === 0 ||
    claims.sub.length > 255
  ) {
    throw new GoogleError("failed");
  }
  const text = (value: unknown, max: number) =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
  return {
    sub: claims.sub,
    email: text(claims.email, 320),
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name: text(claims.name, 200),
    givenName: text(claims.given_name, 200),
  };
}

/** `GET /api/auth/google/callback`: where Google sends the person back. */
export async function googleCallback(context: RequestContext): Promise<Response> {
  const { env, request, url } = context;
  const clearCookie = stateCookie("", 0);
  const fallback: Flow = { mode: "signin", next: "/account", userId: null, guestId: null };
  const fail = (code: GoogleErrorCode, flow: Flow = fallback) =>
    redirect(failurePath(code, flow, url.origin), clearCookie);

  if (env.AUTH_LIMIT && !(await withinLimit(env.AUTH_LIMIT, request))) return fail("too_many");

  // The state must match the cookie this browser got at the start, so nobody can finish a sign-in
  // they started into someone else's browser. Each flow is taken out of the table: used once.
  const state = url.searchParams.get("state");
  if (!state || state.length > 64 || readCookie(request, STATE_COOKIE) !== state) {
    return fail("state");
  }
  const now = Date.now();
  const row = await env.DB.prepare("DELETE FROM auth_challenges WHERE id = ? RETURNING *")
    .bind(state)
    .first<{ kind: string; challenge: string; data: string; expires_at: number }>();
  if (!row || row.kind !== "google" || row.expires_at < now) return fail("state");
  const flow = JSON.parse(row.data) as Flow;

  if (url.searchParams.has("error")) return fail("cancelled", flow);
  const config = googleConfig(env);
  if (!config) return fail("unavailable", flow);
  const code = url.searchParams.get("code");
  if (!code) return fail("failed", flow);

  try {
    const identity = await exchangeCode(config, code, row.challenge, url, now);
    if (!identity.emailVerified) throw new GoogleError("unverified");
    if (flow.mode === "link") {
      await linkGoogle(context, flow, identity, now);
      return redirect(withParam(flow.next, "google", "linked", url.origin), clearCookie);
    }
    const userId = await linkedAccount(env, identity);
    if (!userId) {
      // Nobody uses it yet. It may be the wrong one, so ask before making an account for it.
      if ((await siteSettings(env)).signupsPaused) throw new GoogleError("signups_paused");
      const response = redirect(
        withParam("/account?google_new=1", "next", flow.next, url.origin),
        clearCookie,
      );
      response.headers.append("Set-Cookie", await keepNewGoogle(env, { flow, identity }, now));
      return response;
    }
    if (flow.guestId) await claimGuestGames(env, flow.guestId, userId);
    const response = redirect(flow.next, clearCookie);
    response.headers.append("Set-Cookie", await createSession(env, userId, now));
    return response;
  } catch (error) {
    if (error instanceof GoogleError) return fail(error.code, flow);
    throw error;
  }
}

async function linkGoogle(
  { env, request }: RequestContext,
  flow: Flow,
  identity: GoogleIdentity,
  now: number,
): Promise<void> {
  const session = await currentSession(request, env, now);
  if (!session || session.user.id !== flow.userId) throw new GoogleError("signed_out");
  await linkTo(env, session.user.id, identity, now);
}

async function linkTo(
  env: Env,
  userId: string,
  identity: GoogleIdentity,
  now: number,
): Promise<void> {
  const [owner, mine] = await Promise.all([
    env.DB.prepare("SELECT user_id FROM google_identities WHERE sub = ?")
      .bind(identity.sub)
      .first<{ user_id: string }>(),
    env.DB.prepare("SELECT sub FROM google_identities WHERE user_id = ?")
      .bind(userId)
      .first<{ sub: string }>(),
  ]);
  if (owner && owner.user_id !== userId) throw new GoogleError("taken");
  if (mine && mine.sub !== identity.sub) throw new GoogleError("other_google");
  if (mine) {
    await env.DB.prepare("UPDATE google_identities SET email = ? WHERE user_id = ?")
      .bind(identity.email, userId)
      .run();
    return;
  }
  try {
    await env.DB.prepare(
      "INSERT INTO google_identities (user_id, sub, email, linked_at) VALUES (?, ?, ?, ?)",
    )
      .bind(userId, identity.sub, identity.email, now)
      .run();
  } catch {
    // Linked elsewhere a moment ago.
    throw new GoogleError("taken");
  }
}

/** The account linked to this Google account, if any. Never matched by email. */
async function linkedAccount(env: Env, identity: GoogleIdentity): Promise<string | null> {
  const linked = await env.DB.prepare(
    `SELECT u.id, u.suspended_at FROM google_identities g JOIN users u ON u.id = g.user_id
      WHERE g.sub = ?`,
  )
    .bind(identity.sub)
    .first<{ id: string; suspended_at: number | null }>();
  if (!linked) return null;
  if (linked.suspended_at !== null) throw new GoogleError("suspended");
  await env.DB.prepare("UPDATE google_identities SET email = ? WHERE user_id = ?")
    .bind(identity.email, linked.id)
    .run();
  return linked.id;
}

// A Google account nobody uses yet ----------------------------------------------------------------

interface NewGoogle {
  flow: Flow;
  identity: GoogleIdentity;
}

/** Keeps it for this browser only, and returns the cookie that finds it again. */
async function keepNewGoogle(env: Env, data: NewGoogle, now: number): Promise<string> {
  const id = randomToken(24);
  await env.DB.prepare(
    "INSERT INTO auth_challenges (id, kind, challenge, data, expires_at) VALUES (?, 'google_new', '', ?, ?)",
  )
    .bind(id, JSON.stringify(data), now + NEW_TTL_MS)
    .run();
  return stateCookie(id, NEW_TTL_MS, NEW_COOKIE);
}

async function newGoogle({ env, request }: RequestContext, take: boolean) {
  const id = readCookie(request, NEW_COOKIE);
  if (!id || id.length > 64) return null;
  const which = "auth_challenges WHERE id = ? AND kind = 'google_new' AND expires_at > ?";
  const row = await env.DB.prepare(
    take ? `DELETE FROM ${which} RETURNING data` : `SELECT data FROM ${which}`,
  )
    .bind(id, Date.now())
    .first<{ data: string }>();
  return row ? (JSON.parse(row.data) as NewGoogle) : null;
}

async function takeNewGoogle(context: RequestContext): Promise<NewGoogle> {
  const waiting = await newGoogle(context, true);
  if (!waiting) {
    throw new HttpError(400, "state", "That took too long. Please continue with Google again.");
  }
  return waiting;
}

/** `GET /api/auth/google/new`: the Google account waiting for an answer, to show its email. */
export async function getNewGoogle(context: RequestContext): Promise<Response> {
  const waiting = await newGoogle(context, false);
  return Response.json(
    {
      google: waiting
        ? { email: waiting.identity.email, name: displayNameFrom(waiting.identity) }
        : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** `POST /api/auth/google/new`: they really are new, so this makes the account. */
export async function createFromGoogle(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { env } = context;
  if ((await siteSettings(env)).signupsPaused) {
    throw new HttpError(403, "signups_paused", "New accounts are paused for now.");
  }
  const { flow, identity } = await takeNewGoogle(context);
  const now = Date.now();
  let user: UserRow;
  try {
    user = await newAccount(context, identity, now);
  } catch (error) {
    if (!(error instanceof GoogleError)) throw error;
    throw new HttpError(409, error.code, "Couldn’t make the account. Continue with Google again.");
  }
  if (flow.guestId) await claimGuestGames(env, flow.guestId, user.id);
  const response = Response.json({ user: toAccountUser(user) });
  response.headers.append("Set-Cookie", await createSession(env, user.id, now));
  response.headers.append("Set-Cookie", stateCookie("", 0, NEW_COOKIE));
  return response;
}

/**
 * `POST /api/auth/google/new/link`: they already had an account and have just signed in to it
 * another way, so this Google account becomes a second way in to that one.
 */
export async function linkNewGoogle(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireUser(context);
  const { identity } = await takeNewGoogle(context);
  let linked = true;
  try {
    await linkTo(context.env, user.id, identity, Date.now());
  } catch (error) {
    // Their account has another Google account on it already. They're signed in, which is enough.
    if (!(error instanceof GoogleError)) throw error;
    linked = false;
  }
  return Response.json({ linked }, { headers: { "Set-Cookie": stateCookie("", 0, NEW_COOKIE) } });
}

async function newAccount(
  context: RequestContext,
  identity: GoogleIdentity,
  now: number,
): Promise<UserRow> {
  const { env } = context;
  const user = await createGoogleAccount(context, identity, now);
  context.ctx.waitUntil(
    Promise.all([
      count(env, { accounts_created: 1 }, now),
      recordName(env, {
        name: user.display_name,
        kind: "account",
        target: user.id,
        detail: `@${user.username}`,
      }),
      logActivity(env, "account_created", {
        country: countryCode((context.request.cf as { country?: unknown } | undefined)?.country),
      }),
    ]),
  );
  return user;
}

async function freeUsername(context: RequestContext, base: string): Promise<string> {
  for (const candidate of usernameCandidates(base)) {
    if (usernameProblem(candidate)) continue;
    if (!(await usernameTaken(context, candidate))) return candidate;
  }
  throw new GoogleError("failed");
}

/** A display name from Google: the full name if it fits, else the first name, else cut short. */
export function displayNameFrom(identity: Pick<GoogleIdentity, "name" | "givenName">): string {
  const graphemes = (s: string) => [...new Intl.Segmenter().segment(s)].map((g) => g.segment);
  for (const candidate of [identity.name, identity.givenName]) {
    const name = candidate && normalizeNickname(candidate);
    if (name) return name;
  }
  const cut = identity.givenName ?? identity.name;
  return (cut && normalizeNickname(graphemes(cut).slice(0, 20).join(""))) || "Player";
}

async function createGoogleAccount(
  context: RequestContext,
  identity: GoogleIdentity,
  now: number,
): Promise<UserRow> {
  const { env } = context;
  let base = usernameBase(identity.name ?? identity.givenName);
  let displayName = displayNameFrom(identity);
  // A name the blocked-word list refuses gives way to a plain one; they can pick another later.
  if (await refusedName(env, displayName)) displayName = "Player";
  if (await refusedName(env, base)) base = "player";

  for (let attempt = 0; attempt < 3; attempt++) {
    const username = await freeUsername(context, base);
    const id = randomToken(12);
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO users (id, username, display_name, show_explanations, created_at)
             VALUES (?, ?, ?, 1, ?)`,
        ).bind(id, username, displayName, now),
        env.DB.prepare(
          "INSERT INTO google_identities (user_id, sub, email, linked_at) VALUES (?, ?, ?, ?)",
        ).bind(id, identity.sub, identity.email, now),
      ]);
    } catch {
      // The username was just taken, or this Google account was just linked in another tab.
      const raced = await env.DB.prepare("SELECT user_id FROM google_identities WHERE sub = ?")
        .bind(identity.sub)
        .first<{ user_id: string }>();
      if (raced) throw new GoogleError("taken");
      continue;
    }
    const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
    if (user) return user;
  }
  throw new GoogleError("failed");
}

// Settings ---------------------------------------------------------------------------------------

/** `GET /api/auth/google`: whether the Google button should show at all. */
export async function getGoogleStatus({ env }: RequestContext): Promise<Response> {
  return Response.json(
    { enabled: googleEnabled(env) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function googleLinkOf(env: Env, userId: string): Promise<GoogleLink | null> {
  const row = await env.DB.prepare(
    "SELECT email, linked_at FROM google_identities WHERE user_id = ?",
  )
    .bind(userId)
    .first<{ email: string | null; linked_at: number }>();
  return row ? { email: row.email, linkedAt: row.linked_at } : null;
}

/** `GET /api/me/google`: the linked Google account, if any, and whether linking is possible. */
export async function getMyGoogle(context: RequestContext): Promise<Response> {
  const { user } = await requireUser(context);
  return Response.json(
    { google: await googleLinkOf(context.env, user.id), enabled: googleEnabled(context.env) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** `DELETE /api/me/google`: unlinks Google, as long as a passkey still signs them in. */
export async function unlinkGoogle(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireUser(context);
  const passkeys = await context.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?",
  )
    .bind(user.id)
    .first<{ n: number }>();
  if (!passkeys?.n) {
    throw new HttpError(
      400,
      "last_sign_in",
      "Google is your only way to sign in. Add a passkey first, then you can unlink Google.",
    );
  }
  await context.env.DB.prepare("DELETE FROM google_identities WHERE user_id = ?")
    .bind(user.id)
    .run();
  return Response.json({ ok: true });
}
