import { describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { verifyBachsWebhookSignature } from "./payments";
import { extended, isProUser } from "./pro";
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
  init?: { method?: string; headers?: Record<string, string>; body?: BodyInit },
): Promise<Response> {
  return app.fetch(new Request(`http://localhost${path}`, init), env, ctx);
}

async function playerEnv(id: string): Promise<{ env: Env; headers: Record<string, string> }> {
  const env = {
    DB: await testDb(),
    BACHS_API_KEY: "sk_sandbox_123",
    BACHS_WEBHOOK_SECRET: "whsec_test",
  } as unknown as Env;
  await addUser(env.DB, id);
  const cookie = (await createSession(env, id, Date.now())).split(";")[0]!;
  return { env, headers: { Cookie: cookie, Origin: "http://localhost" } };
}

describe("isProUser", () => {
  it("returns false for non-member", async () => {
    const db = await testDb();
    await addUser(db, "u1");
    expect(await isProUser(db, "u1")).toBe(false);
  });

  it("returns false for expired member", async () => {
    const db = await testDb();
    await addUser(db, "u2");
    const past = Date.now() - 10000;
    await db
      .prepare(
        "INSERT INTO pro_memberships (user_id, since, until, source, updated_at) VALUES (?, ?, ?, 'paid', ?)",
      )
      .bind("u2", past - 100000, past, past)
      .run();

    expect(await isProUser(db, "u2")).toBe(false);
  });

  it("returns true for active member", async () => {
    const db = await testDb();
    await addUser(db, "u3");
    const future = Date.now() + 1000000;
    await db
      .prepare(
        "INSERT INTO pro_memberships (user_id, since, until, source, updated_at) VALUES (?, ?, ?, 'paid', ?)",
      )
      .bind("u3", Date.now(), future, Date.now())
      .run();

    expect(await isProUser(db, "u3")).toBe(true);
  });

  it("returns true for lifetime member (until is null)", async () => {
    const db = await testDb();
    await addUser(db, "u4");
    await db
      .prepare(
        "INSERT INTO pro_memberships (user_id, since, until, source, updated_at) VALUES (?, ?, NULL, 'free', ?)",
      )
      .bind("u4", Date.now(), Date.now())
      .run();

    expect(await isProUser(db, "u4")).toBe(true);
  });
});

describe("verifyBachsWebhookSignature", () => {
  it("verifies matching HMAC signature", async () => {
    const secret = "my_secret_key";
    const timestamp = "1729000000";
    const rawBody = JSON.stringify({ event: "checkout.completed", data: { id: "chk_1" } });

    // Compute expected HMAC in node
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sigBuffer = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(`${timestamp}.${rawBody}`),
    );
    const sigHex = [...new Uint8Array(sigBuffer)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    expect(await verifyBachsWebhookSignature(secret, timestamp, rawBody, sigHex)).toBe(true);
    expect(await verifyBachsWebhookSignature(secret, timestamp, rawBody, `sha256=${sigHex}`)).toBe(
      true,
    );
    expect(await verifyBachsWebhookSignature("wrong_secret", timestamp, rawBody, sigHex)).toBe(
      false,
    );
    expect(await verifyBachsWebhookSignature(secret, "wrong_time", rawBody, sigHex)).toBe(false);
  });
});

describe("getGeo endpoint", () => {
  it("defaults to USD for non-NG visitors", async () => {
    const env = { DB: await testDb() } as unknown as Env;
    const res = await call(env, "/api/geo");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { currency: string; price: number };
    expect(body.currency).toBe("USD");
    expect(body.price).toBe(5);
  });
});

describe("createBachsCheckout", () => {
  it("fails if user is not signed in", async () => {
    const env = { DB: await testDb(), BACHS_API_KEY: "sk_sandbox_test" } as unknown as Env;
    const res = await call(env, "/api/payments/bachs/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost" },
      body: JSON.stringify({ currency: "NGN" }),
    });
    expect(res.status).toBe(401);
  });

  it("initiates checkout with Bachs and returns checkoutUrl", async () => {
    const { env, headers } = await playerEnv("buyer_1");

    // Mock fetch to simulate Bachs API
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("bachs.io")) {
        return new Response(
          JSON.stringify({ checkout_url: "https://sandbox-checkout.bachs.io/pay_xyz" }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      return originalFetch(url);
    });

    try {
      const res = await call(env, "/api/payments/bachs/checkout", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ currency: "NGN", people: 100, returnTo: "/room/ABC123" }),
      });
      expect(res.status).toBe(200);
      const sent = vi.mocked(globalThis.fetch).mock.calls[0]![1]!.body as string;
      expect(JSON.parse(sent)).toMatchObject({
        pricing: { amount: "10000.00", currency: "NGN" },
        success_url: "http://localhost/room/ABC123?payment=success",
        cancel_url: "http://localhost/room/ABC123?payment=cancelled",
        metadata: { people: "100" },
      });
      const body = (await res.json()) as { checkoutUrl: string };
      expect(body.checkoutUrl).toBe("https://sandbox-checkout.bachs.io/pay_xyz");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

const DAY = 24 * 60 * 60 * 1000;

describe("extended", () => {
  const now = Date.UTC(2026, 11, 1);
  const month = Date.UTC(2027, 0, 1);

  it("starts a month from today without Pro, or once it has ended", () => {
    expect(extended(null, 1, 100, now)).toEqual({ until: month, people: 100 });
    expect(extended({ until: now - 1, people: 50 }, 1, 50, now)).toEqual({
      until: month,
      people: 50,
    });
  });

  it("adds a month after the time left", () => {
    const left = extended({ until: month, people: 50 }, 1, 50, now);
    expect(left.until).toBe(Date.UTC(2027, 1, 1));
  });

  it("keeps the worth of the time left when the size changes", () => {
    const bigger = extended({ until: now + 20 * DAY, people: 50 }, 1, 100, now);
    expect(bigger).toEqual({ until: Date.UTC(2027, 0, 11), people: 100 });
    const smaller = extended({ until: now + 10 * DAY, people: 100 }, 1, 50, now);
    expect(smaller).toEqual({ until: Date.UTC(2027, 0, 21), people: 50 });
  });

  it("never puts an end on Pro that has none", () => {
    expect(extended({ until: null, people: 100 }, 1, 50, now)).toEqual({
      until: null,
      people: 100,
    });
  });
});

describe("handleBachsWebhook", () => {
  const secret = "test_webhook_secret";

  async function webhook(env: Env, payload: unknown, at = Date.now()): Promise<Response> {
    const timestamp = String(Math.floor(at / 1000));
    const body = JSON.stringify(payload);
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
    return call(env, "/api/payments/bachs/webhook", {
      method: "POST",
      headers: {
        "X-Bachs-Signature": [...new Uint8Array(signed)]
          .map((b) => b.toString(16).padStart(2, "0"))
          .join(""),
        "X-Bachs-Timestamp": timestamp,
      },
      body,
    });
  }

  async function shop() {
    const db = await testDb();
    await addUser(db, "ada");
    return { db, env: { DB: db, BACHS_WEBHOOK_SECRET: secret } as unknown as Env };
  }

  const payment = (type: string, checkout: string, people = "50") => ({
    id: `evt_${type}_${checkout}`,
    type,
    data: {
      checkout_id: checkout,
      ...(type === "checkout.completed" ? { payment_status: "paid" } : { status: "SUCCEEDED" }),
      amount: "5000.00",
      currency: "NGN",
      metadata: { userId: "ada", username: "ada", currency: "NGN", people },
    },
  });

  const proOf = (db: D1Database) =>
    db
      .prepare("SELECT until, people FROM pro_memberships WHERE user_id = 'ada'")
      .first<{ until: number; people: number }>();

  it("gives one month for one payment, however many events arrive", async () => {
    const { db, env } = await shop();
    expect((await webhook(env, payment("checkout.completed", "chk_1"))).status).toBe(200);
    const first = await proOf(db);
    expect(first!.until).toBeLessThan(Date.now() + 32 * DAY);
    await webhook(env, payment("collection.succeeded", "chk_1"));
    await webhook(env, payment("checkout.completed", "chk_1"));
    expect(await proOf(db)).toEqual(first);
    const { n } = (await db.prepare("SELECT COUNT(*) AS n FROM payments").first<{ n: number }>())!;
    expect(n).toBe(1);

    // A second payment is another month.
    await webhook(env, payment("collection.succeeded", "chk_2"));
    expect((await proOf(db))!.until).toBeGreaterThan(first!.until + 27 * DAY);
  });

  it("gives the size that was paid for", async () => {
    const { db, env } = await shop();
    await webhook(env, payment("collection.succeeded", "chk_1", "150"));
    expect((await proOf(db))!.people).toBe(150);
  });

  it("refuses unsigned, old and unverifiable events", async () => {
    const { db, env } = await shop();
    const unsigned = await call(env, "/api/payments/bachs/webhook", {
      method: "POST",
      body: JSON.stringify(payment("checkout.completed", "chk_1")),
    });
    expect(unsigned.status).toBe(401);
    const old = await webhook(env, payment("checkout.completed", "chk_1"), Date.now() - DAY);
    expect(old.status).toBe(401);
    const noSecret = { DB: db } as unknown as Env;
    expect((await webhook(noSecret, payment("checkout.completed", "chk_1"))).status).toBe(503);
    expect(await proOf(db)).toBeNull();
  });

  it("ignores events that aren’t a payment, and payments from someone who has gone", async () => {
    const { db, env } = await shop();
    await webhook(env, payment("checkout.expired", "chk_1"));
    expect(await proOf(db)).toBeNull();
    const gone = payment("collection.succeeded", "chk_2");
    gone.data.metadata.userId = "nobody";
    expect((await webhook(env, gone)).status).toBe(200);
  });
});
