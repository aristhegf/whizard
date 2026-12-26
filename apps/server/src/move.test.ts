import { OLD_ORIGIN, SITE_ORIGIN } from "@whizard/protocol";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { createSession } from "./sessions";
import { addUser, testDb } from "./testDb";

// The Worker's Durable Object base isn't Node's to load; the routes under test never touch one.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;

async function signedIn() {
  const env = { DB: await testDb() } as unknown as Env;
  await addUser(env.DB, "ada");
  const user = await env.DB.prepare("SELECT id FROM users").first<{ id: string }>();
  const cookie = (await createSession(env, user!.id, Date.now())).split(";")[0]!;
  return { env, cookie };
}

function post(env: Env, address: string, body: BodyInit | null, headers: Record<string, string>) {
  return app.fetch(new Request(address, { method: "POST", body, headers }), env, ctx);
}

async function newCode(env: Env, cookie?: string) {
  const response = await post(env, `${OLD_ORIGIN}/api/move/code`, null, {
    Origin: OLD_ORIGIN,
    ...(cookie ? { Cookie: cookie } : {}),
  });
  return ((await response.json()) as { code: string | null }).code;
}

const swap = (env: Env, code: string | null, origin = SITE_ORIGIN) =>
  post(env, `${SITE_ORIGIN}/api/move/sign-in`, JSON.stringify({ code }), { Origin: origin });

function moveIn(env: Env, origin: string, fields: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return post(env, `${SITE_ORIGIN}/api/move`, form, { Origin: origin });
}

/** Runs the page's script against a browser that already keeps `kept`. */
async function open(html: string, kept: Record<string, string> = {}) {
  const [json, script] = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
  const store = new Map(Object.entries(kept));
  const fetch = vi.fn(async () => Response.json({ ok: true }));
  const went = new Promise<string>((resolve) => {
    new Function("document", "localStorage", "fetch", "location", script!)(
      { getElementById: () => ({ textContent: json }) },
      {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
      fetch,
      { replace: resolve },
    );
  });
  return {
    next: await went,
    kept: Object.fromEntries(store),
    signedIn: fetch.mock.calls.length > 0,
  };
}

describe("moving to the new address", () => {
  it("brings the sign-in over with a code that works once", async () => {
    const { env, cookie } = await signedIn();
    const code = await newCode(env, cookie);
    const response = await swap(env, code);
    expect(response.status).toBe(200);
    const moved = response.headers.getSetCookie()[0]!.split(";")[0]!;
    const me = await app.fetch(
      new Request(`${SITE_ORIGIN}/api/me`, { headers: { Cookie: moved } }),
      env,
      ctx,
    );
    expect(((await me.json()) as { user: { username: string } }).user.username).toBe("ada");
    expect((await swap(env, code)).status).toBe(400);
  });

  it("gives a guest no code", async () => {
    const { env } = await signedIn();
    expect(await newCode(env)).toBeNull();
  });

  it("refuses a late code, and one from another site", async () => {
    const { env, cookie } = await signedIn();
    const code = await newCode(env, cookie);
    expect((await swap(env, code, "https://evil.example")).status).toBe(403);
    await env.DB.prepare("UPDATE auth_challenges SET expires_at = 1").run();
    expect((await swap(env, code)).status).toBe(400);
  });

  it("only takes details posted by the old address", async () => {
    const { env } = await signedIn();
    const response = await moveIn(env, "https://evil.example", { next: "/r/ABCDEF", code: "x" });
    expect(response.status).toBe(303);
    expect(response.headers.get("Location")).toBe("/");
  });

  it("keeps the details, joining both addresses' open rooms", async () => {
    const { env } = await signedIn();
    const data = {
      "whizard:nickname": '"</script>Ada"',
      "whizard:guest": '"old"',
      "whizard:sessions": '{"AAAAAA":{"savedAt":1},"BBBBBB":{"savedAt":1}}',
      other: "x",
    };
    const response = await moveIn(env, OLD_ORIGIN, {
      next: "/r/AAAAAA?x=1#y",
      code: "abc",
      data: JSON.stringify(data),
    });
    const page = await open(await response.text(), {
      "whizard:guest": '"new"',
      "whizard:sessions": '{"BBBBBB":{"savedAt":2}}',
    });
    expect(page.next).toBe("/r/AAAAAA?x=1#y");
    expect(page.signedIn).toBe(true);
    expect(page.kept).toEqual({
      "whizard:nickname": '"</script>Ada"',
      "whizard:guest": '"new"',
      "whizard:sessions": '{"AAAAAA":{"savedAt":1},"BBBBBB":{"savedAt":2}}',
      "whizard:moved-in": "1",
    });
  });

  it("changes nothing on later visits, except for an old passkey's sign-in", async () => {
    const { env } = await signedIn();
    const fields = { next: "/", code: "abc", data: '{"whizard:nickname":"\\"Old\\""}' };
    const again = await (await moveIn(env, OLD_ORIGIN, fields)).text();
    const kept = { "whizard:moved-in": "1" };
    expect(await open(again, kept)).toEqual({ next: "/", kept, signedIn: false });
    const passkey = await (await moveIn(env, OLD_ORIGIN, { ...fields, signIn: "1" })).text();
    expect(await open(passkey, kept)).toEqual({ next: "/", kept, signedIn: true });
  });

  it("never sends anyone off the site", async () => {
    const { env } = await signedIn();
    const html = await (await moveIn(env, OLD_ORIGIN, { next: "//evil.example" })).text();
    expect((await open(html)).next).toBe("/account");
  });
});
