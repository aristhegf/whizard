import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { usernameBase } from "@whizard/protocol";
import { TOKEN_URL, displayNameFrom, safeNext } from "./google";
import { createSession } from "./sessions";
import { addUser, testDb } from "./testDb";

// The Worker's Durable Object base isn't Node's to load; the routes under test never touch one.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const ORIGIN = "https://whizard.test";
const CLIENT_ID = "client-123.apps.googleusercontent.com";

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function newEnv(configured = true): Promise<Env> {
  const env = { DB: await testDb() } as unknown as Env;
  if (configured) {
    env.GOOGLE_CLIENT_ID = CLIENT_ID;
    env.GOOGLE_CLIENT_SECRET = "shh";
  }
  return env;
}

function call(env: Env, path: string, headers: Record<string, string> = {}, method = "GET") {
  return app.fetch(new Request(`${ORIGIN}${path}`, { method, headers }), env, ctx);
}

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

interface Claims {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
  aud?: string;
  iss?: string;
  exp?: number;
}

/** Google's token endpoint, answering with an id_token carrying these claims. */
function mockGoogle(claims: Claims) {
  const idToken = [
    b64({ alg: "RS256", typ: "JWT" }),
    b64({
      iss: "https://accounts.google.com",
      aud: CLIENT_ID,
      exp: Math.floor(Date.now() / 1000) + 3600,
      email_verified: true,
      ...claims,
    }),
    "signature",
  ].join(".");
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(String(input)).toBe(TOKEN_URL);
    const body = new URLSearchParams(String(init?.body));
    expect(body.get("client_secret")).toBe("shh");
    expect(body.get("code")).toBe("the-code");
    expect(body.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(body.get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    return Response.json({ id_token: idToken, access_token: "x" });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const cookieOf = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((c) => c.startsWith(`${name}=`))
    ?.split(";")[0];

/** Starts a flow, then comes back from Google with a code, as the browser would. */
async function roundTrip(
  env: Env,
  query: string,
  headers: Record<string, string> = {},
  tamper?: (state: string, cookie: string) => { state: string; cookie: string },
) {
  const start = await call(env, `/api/auth/google/start?${query}`, headers);
  expect(start.status).toBe(302);
  const google = new URL(start.headers.get("Location")!);
  expect(google.origin).toBe("https://accounts.google.com");
  let state = google.searchParams.get("state")!;
  let cookie = cookieOf(start, "__Host-whizard_google")!;
  if (tamper) ({ state, cookie } = tamper(state, cookie));
  const callbackHeaders = {
    ...headers,
    Cookie: [headers.Cookie, cookie].filter(Boolean).join("; "),
  };
  const response = await call(
    env,
    `/api/auth/google/callback?state=${encodeURIComponent(state)}&code=the-code`,
    callbackHeaders,
  );
  expect(response.status).toBe(302);
  return { response, location: response.headers.get("Location")!, state, cookie };
}

/** Answers "I'm new" (or links, when `headers` are signed in) after a round trip. */
async function answer(env: Env, from: Response, path = "", headers: Record<string, string> = {}) {
  const cookie = cookieOf(from, "__Host-whizard_google_new")!;
  return call(
    env,
    `/api/auth/google/new${path}`,
    { Origin: ORIGIN, ...headers, Cookie: [headers.Cookie, cookie].filter(Boolean).join("; ") },
    "POST",
  );
}

/** Signs up with a Google account nobody has used here. */
async function signUp(env: Env, query = "mode=signin") {
  const trip = await roundTrip(env, query);
  const response = await answer(env, trip.response);
  expect(response.status).toBe(200);
  return { ...trip, response };
}

const users = async (env: Env) =>
  (await env.DB.prepare("SELECT id, username, display_name FROM users ORDER BY created_at").all())
    .results as { id: string; username: string; display_name: string }[];

async function signedIn(env: Env, id: string) {
  await addUser(env.DB, id);
  const cookie = (await createSession(env, id, Date.now())).split(";")[0]!;
  return { Cookie: cookie, Origin: ORIGIN };
}

async function addPasskey(env: Env, userId: string, id = `pk-${userId}`) {
  await env.DB.prepare(
    "INSERT INTO passkeys (id, user_id, public_key, counter, created_at) VALUES (?, ?, 'k', 0, 0)",
  )
    .bind(id, userId)
    .run();
}

describe("Google sign-in: start", () => {
  it("sends the browser to Google with PKCE and a state cookie", async () => {
    const env = await newEnv();
    const response = await call(env, "/api/auth/google/start?mode=signin&next=/dashboard");
    const google = new URL(response.headers.get("Location")!);
    expect(google.pathname).toBe("/o/oauth2/v2/auth");
    expect(google.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(google.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/api/auth/google/callback`);
    expect(google.searchParams.get("scope")).toBe("openid email profile");
    expect(google.searchParams.get("code_challenge_method")).toBe("S256");
    expect(google.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const cookie = response.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-whizard_google"));
    expect(cookie).toContain(`=${google.searchParams.get("state")};`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("is hidden and refused while the client id or secret is missing", async () => {
    const env = await newEnv(false);
    expect(await (await call(env, "/api/auth/google")).json()).toEqual({ enabled: false });
    const response = await call(env, "/api/auth/google/start");
    expect(response.headers.get("Location")).toBe("/account?google_error=unavailable");

    env.GOOGLE_CLIENT_ID = CLIENT_ID;
    expect(await (await call(env, "/api/auth/google")).json()).toEqual({ enabled: false });
    env.GOOGLE_CLIENT_SECRET = "shh";
    expect(await (await call(env, "/api/auth/google")).json()).toEqual({ enabled: true });
  });

  it("only links for someone signed in", async () => {
    const env = await newEnv();
    const response = await call(env, "/api/auth/google/start?mode=link");
    expect(response.headers.get("Location")).toBe("/account?google_error=signed_out");
  });

  it("only goes back to paths on this site", () => {
    for (const bad of [
      "//evil.example",
      "/\\evil.example",
      "https://evil.example/",
      "evil",
      "/api/me",
      null,
    ]) {
      expect(safeNext(bad, "signin", ORIGIN), String(bad)).toBe("/account");
    }
    expect(safeNext("/dashboard?x=1#top", "signin", ORIGIN)).toBe("/dashboard?x=1#top");
    expect(safeNext(null, "link", ORIGIN)).toBe("/account/settings#sign-in");
  });
});

describe("Google sign-in: callback", () => {
  it("asks before creating an account, then signs back into it", async () => {
    const env = await newEnv();
    mockGoogle({ sub: "g-1", email: "ada@example.com", name: "Ada Lovelace" });
    const first = await roundTrip(env, "mode=signin&next=/dashboard");
    expect(first.location).toBe("/account?google_new=1&next=%2Fdashboard");
    expect(cookieOf(first.response, "__Host-whizard_session")).toBeUndefined();
    expect(await users(env)).toHaveLength(0);
    const waiting = cookieOf(first.response, "__Host-whizard_google_new")!;
    const asked = await call(env, "/api/auth/google/new", { Cookie: waiting });
    expect(await asked.json()).toEqual({
      google: { email: "ada@example.com", name: "Ada Lovelace" },
    });
    // Without this browser's cookie there's nothing to see or answer.
    expect(await (await call(env, "/api/auth/google/new")).json()).toEqual({ google: null });
    // The state cookie is cleared.
    expect(first.response.headers.getSetCookie().join("\n")).toMatch(
      /__Host-whizard_google=;.*Max-Age=0/,
    );
    const made = await answer(env, first.response);
    expect(made.status).toBe(200);
    // It can only be answered once.
    expect((await answer(env, first.response)).status).toBe(400);
    const [created] = await users(env);
    expect(created).toMatchObject({ username: "ada_lovelace", display_name: "Ada Lovelace" });

    const session = cookieOf(made, "__Host-whizard_session")!;
    const me = (await (await call(env, "/api/me/google", { Cookie: session })).json()) as {
      google: { email: string } | null;
    };
    expect(me.google?.email).toBe("ada@example.com");

    const again = await roundTrip(env, "mode=signin");
    expect(again.location).toBe("/account");
    expect(await users(env)).toHaveLength(1);
  });

  it("links the new Google account to the one they already had", async () => {
    const env = await newEnv();
    mockGoogle({ sub: "g-1", email: "ada@example.com", name: "Ada" });
    const trip = await roundTrip(env, "mode=signin");
    expect((await answer(env, trip.response, "/link")).status).toBe(401);
    const ada = await signedIn(env, "ada");
    expect(await (await answer(env, trip.response, "/link", ada)).json()).toEqual({ linked: true });
    expect(await users(env)).toHaveLength(1);
    expect((await roundTrip(env, "mode=signin")).location).toBe("/account");

    // A second Google account doesn't replace the first.
    mockGoogle({ sub: "g-2", email: "other@example.com" });
    const other = await roundTrip(env, "mode=signin");
    expect(await (await answer(env, other.response, "/link", ada)).json()).toEqual({
      linked: false,
    });
    expect(await users(env)).toHaveLength(1);
  });

  it("only takes an answer from our own pages", async () => {
    const env = await newEnv();
    mockGoogle({ sub: "g-1", name: "Ada" });
    const trip = await roundTrip(env, "mode=signin");
    const foreign = await answer(env, trip.response, "", { Origin: "https://evil.example" });
    expect(foreign.status).toBe(403);
    expect(await users(env)).toHaveLength(0);
  });

  it("picks a free username with a number on the end", async () => {
    const env = await newEnv();
    await addUser(env.DB, "ada_lovelace");
    mockGoogle({ sub: "g-1", name: "Ada Lovelace" });
    await signUp(env);
    expect((await users(env)).map((u) => u.username)).toContain("ada_lovelace2");
  });

  it("never joins an account just because the email matches", async () => {
    const env = await newEnv();
    mockGoogle({ sub: "g-1", email: "same@example.com", name: "First" });
    await signUp(env);
    mockGoogle({ sub: "g-2", email: "same@example.com", name: "Second" });
    const second = await signUp(env);
    expect(second.location).toBe("/account?google_new=1&next=%2Faccount");
    expect(await users(env)).toHaveLength(2);
  });

  it("links Google to the signed-in account", async () => {
    const env = await newEnv();
    const headers = await signedIn(env, "ada");
    mockGoogle({ sub: "g-ada", email: "ada@example.com" });
    const { location, response } = await roundTrip(env, "mode=link", headers);
    expect(location).toBe("/account/settings?google=linked#sign-in");
    expect(cookieOf(response, "__Host-whizard_session")).toBeUndefined();
    const linked = await env.DB.prepare("SELECT user_id, email FROM google_identities").all();
    expect(linked.results).toEqual([{ user_id: "ada", email: "ada@example.com" }]);

    // Signing in with that Google account now reaches the same account.
    const signIn = await roundTrip(env, "mode=signin");
    expect(signIn.location).toBe("/account");
    expect(await users(env)).toHaveLength(1);
  });

  it("won't link a Google account that's already linked to someone else", async () => {
    const env = await newEnv();
    mockGoogle({ sub: "g-taken", email: "bo@example.com", name: "Bo" });
    await signUp(env);
    const headers = await signedIn(env, "ada");
    const { location } = await roundTrip(env, "mode=link", headers);
    expect(location).toBe("/account/settings?google_error=taken#sign-in");
    const ada = await env.DB.prepare(
      "SELECT 1 FROM google_identities WHERE user_id = 'ada'",
    ).first();
    expect(ada).toBeNull();
  });

  it("won't link a second Google account over the first", async () => {
    const env = await newEnv();
    const headers = await signedIn(env, "ada");
    mockGoogle({ sub: "g-1" });
    await roundTrip(env, "mode=link", headers);
    mockGoogle({ sub: "g-2" });
    const { location } = await roundTrip(env, "mode=link", headers);
    expect(location).toBe("/account/settings?google_error=other_google#sign-in");
  });

  it("turns away a state that doesn't match this browser's cookie, or is used twice", async () => {
    const env = await newEnv();
    const fetchMock = mockGoogle({ sub: "g-1" });
    const forged = await roundTrip(env, "mode=signin", {}, (state) => ({
      state,
      cookie: "__Host-whizard_google=someone-elses",
    }));
    expect(forged.location).toBe("/account?google_error=state");
    const missing = await roundTrip(env, "mode=signin", {}, (state) => ({ state, cookie: "" }));
    expect(missing.location).toBe("/account?google_error=state");

    const ok = await roundTrip(env, "mode=signin");
    const replay = await call(env, `/api/auth/google/callback?state=${ok.state}&code=the-code`, {
      Cookie: ok.cookie,
    });
    expect(replay.headers.get("Location")).toBe("/account?google_error=state");
    // Only the one good round trip reached Google's token endpoint.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses a Google account whose email isn't verified", async () => {
    const env = await newEnv();
    mockGoogle({ sub: "g-1", email: "x@example.com", email_verified: false });
    const { location, response } = await roundTrip(env, "mode=signin&next=/dashboard");
    expect(location).toBe("/account?google_error=unverified&next=%2Fdashboard");
    expect(cookieOf(response, "__Host-whizard_session")).toBeUndefined();
    expect(await users(env)).toHaveLength(0);
  });

  it("refuses an id_token meant for another app, from elsewhere, or expired", async () => {
    for (const claims of [
      { aud: "someone-else" },
      { iss: "https://evil.example" },
      { exp: Math.floor(Date.now() / 1000) - 10 },
    ]) {
      const env = await newEnv();
      mockGoogle({ sub: "g-1", ...claims });
      const { location } = await roundTrip(env, "mode=signin");
      expect(location, JSON.stringify(claims)).toBe("/account?google_error=failed");
      expect(await users(env)).toHaveLength(0);
    }
  });

  it("goes back quietly when the person cancels at Google", async () => {
    const env = await newEnv();
    const start = await call(env, "/api/auth/google/start");
    const state = new URL(start.headers.get("Location")!).searchParams.get("state")!;
    const response = await call(
      env,
      `/api/auth/google/callback?state=${state}&error=access_denied`,
      {
        Cookie: cookieOf(start, "__Host-whizard_google")!,
      },
    );
    expect(response.headers.get("Location")).toBe("/account?google_error=cancelled");
  });

  it("doesn't create accounts while sign-ups are paused, but still signs in linked ones", async () => {
    const env = await newEnv();
    mockGoogle({ sub: "g-old" });
    await signUp(env);
    await env.DB.prepare(
      "INSERT INTO site_settings (key, value, updated_at) VALUES ('signups_paused', '1', 0)",
    ).run();
    const { forgetSettings } = await import("./settings");
    forgetSettings();
    try {
      mockGoogle({ sub: "g-new" });
      expect((await roundTrip(env, "mode=signin")).location).toBe(
        "/account?google_error=signups_paused",
      );
      mockGoogle({ sub: "g-old" });
      expect((await roundTrip(env, "mode=signin")).location).toBe("/account");
    } finally {
      forgetSettings();
    }
  });
});

describe("Google sign-in: unlinking", () => {
  async function linkedAccount(withPasskey: boolean) {
    const env = await newEnv();
    const headers = await signedIn(env, "ada");
    if (withPasskey) await addPasskey(env, "ada");
    mockGoogle({ sub: "g-ada", email: "ada@example.com" });
    await roundTrip(env, "mode=link", headers);
    return { env, headers };
  }

  it("unlinks while a passkey still signs them in", async () => {
    const { env, headers } = await linkedAccount(true);
    expect((await call(env, "/api/me/google", headers, "DELETE")).status).toBe(200);
    const me = (await (await call(env, "/api/me/google", headers)).json()) as { google: unknown };
    expect(me.google).toBeNull();
  });

  it("won't unlink Google when it's the only way in", async () => {
    const { env, headers } = await linkedAccount(false);
    const response = await call(env, "/api/me/google", headers, "DELETE");
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "last_sign_in",
    );
  });

  it("lets the last passkey go only while Google is linked", async () => {
    const env = await newEnv();
    const headers = await signedIn(env, "ada");
    await addPasskey(env, "ada");
    expect((await call(env, "/api/me/passkeys/pk-ada", headers, "DELETE")).status).toBe(400);

    mockGoogle({ sub: "g-ada" });
    await roundTrip(env, "mode=link", headers);
    expect((await call(env, "/api/me/passkeys/pk-ada", headers, "DELETE")).status).toBe(200);
  });

  it("is in the data export and goes with the account", async () => {
    const { env, headers } = await linkedAccount(true);
    const exported = (await (await call(env, "/api/me/export", headers)).json()) as {
      googleAccount: { email: string } | null;
    };
    expect(exported.googleAccount?.email).toBe("ada@example.com");
    expect((await call(env, "/api/me", headers, "DELETE")).status).toBe(200);
    expect(await env.DB.prepare("SELECT * FROM google_identities").first()).toBeNull();
  });
});

describe("names from Google", () => {
  it("makes a valid username from a name", () => {
    expect(usernameBase("Ada Lovelace")).toBe("ada_lovelace");
    expect(usernameBase("Zoë O'Brien")).toBe("zoe_o_brien");
    expect(usernameBase("1st Place")).toBe("st_place");
    expect(usernameBase("李雷")).toBe("player");
    expect(usernameBase(null)).toBe("player");
    expect(usernameBase("A Very Long Name Indeed Here").length).toBeLessThanOrEqual(15);
  });

  it("keeps display names within the limit", () => {
    expect(displayNameFrom({ name: "Ada Lovelace", givenName: "Ada" })).toBe("Ada Lovelace");
    expect(
      displayNameFrom({ name: "Augusta Ada King, Countess of Lovelace", givenName: "Augusta" }),
    ).toBe("Augusta");
    expect(displayNameFrom({ name: null, givenName: null })).toBe("Player");
  });
});
