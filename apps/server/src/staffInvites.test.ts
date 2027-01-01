import type { AdminStaff, StaffInviteSent } from "@whizard/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { createSession } from "./sessions";
import { addUser, testDb } from "./testDb";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function setUp(key?: string) {
  const env = { DB: await testDb(), ...(key && { RESEND_API_KEY: key }) } as unknown as Env;
  for (const id of ["boss", "ada", "bola"]) await addUser(env.DB, id);
  await env.DB.prepare("UPDATE users SET is_admin = 1 WHERE id = 'boss'").run();
  const as = async (id: string | null) => {
    const cookie = id ? (await createSession(env, id, Date.now())).split(";")[0]! : "";
    return (method: string, path: string, body?: unknown) =>
      app.fetch(
        new Request(`http://localhost/api/${path}`, {
          method,
          headers: {
            Cookie: cookie,
            Origin: "http://localhost",
            "Content-Type": "application/json",
          },
          ...(body !== undefined && { body: JSON.stringify(body) }),
        }),
        env,
        ctx,
      );
  };
  const boss = await as("boss");
  const invite = async (email = "Ada@Example.com") => {
    const sent = (await (
      await boss("POST", "admin/staff/invites", { email })
    ).json()) as StaffInviteSent;
    return { ...sent, code: new URL(sent.link).searchParams.get("code")! };
  };
  const staff = async () => (await (await boss("GET", "admin/staff")).json()) as AdminStaff;
  return {
    env,
    boss,
    invite,
    staff,
    ada: await as("ada"),
    bola: await as("bola"),
    guest: await as(null),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("staff invites", () => {
  it("makes the first person to use the link a game master, and nobody after", async () => {
    const { ada, bola, guest, boss, invite, staff } = await setUp();
    const { code, emailed } = await invite();
    expect(emailed).toBe(false);
    expect((await staff()).invites).toMatchObject([{ email: "ada@example.com" }]);

    expect((await guest("POST", "staff-invite/check", { code })).status).toBe(200);
    expect((await guest("POST", "staff-invite", { code })).status).toBe(401);
    // An admin trying the link doesn't use it up.
    expect((await boss("POST", "staff-invite", { code })).status).toBe(400);
    expect((await ada("GET", "admin/whose-eyes")).status).toBe(403);
    expect((await ada("POST", "staff-invite", { code })).status).toBe(200);
    expect((await ada("GET", "admin/whose-eyes")).status).toBe(200);
    expect((await ada("GET", "admin/users")).status).toBe(403);

    expect((await bola("POST", "staff-invite", { code })).status).toBe(404);
    expect((await bola("GET", "admin/whose-eyes")).status).toBe(403);
    const after = await staff();
    expect(after.invites).toEqual([]);
    expect(after.staff.filter((m) => m.type !== "admin")).toMatchObject([
      { username: "ada", type: "game-master", activity: [{ what: "joined" }] },
    ]);
  });

  it("gives an invite sent before there were types what it gave then", async () => {
    const { env, ada, invite, staff } = await setUp();
    const { code } = await invite();
    await env.DB.prepare("UPDATE staff_invites SET type = NULL").run();
    expect((await ada("POST", "staff-invite", { code })).status).toBe(200);
    expect((await staff()).staff.find((m) => m.username === "ada")!.type).toBe("limited");
    expect((await ada("GET", "admin/games")).status).toBe(403);
  });

  it("stops a link that was replaced, cancelled or is out of date", async () => {
    const { env, ada, boss, invite, staff } = await setUp();
    const first = await invite();
    const second = await invite();
    expect((await ada("POST", "staff-invite", { code: first.code })).status).toBe(404);
    const [waiting, ...others] = (await staff()).invites;
    expect(others).toEqual([]);
    await boss("DELETE", `admin/staff/invites/${waiting!.id}`);
    expect((await ada("POST", "staff-invite", { code: second.code })).status).toBe(404);

    const third = await invite();
    await env.DB.prepare("UPDATE staff_invites SET expires_at = ?").bind(Date.now()).run();
    expect((await ada("POST", "staff-invite", { code: third.code })).status).toBe(404);
    expect((await staff()).staff.filter((m) => m.type !== "admin")).toEqual([]);
  });

  it("emails the link when there's a key, and says so when that fails", async () => {
    const send = vi.fn((...sent: [url: string, init: RequestInit]) =>
      Promise.resolve(new Response(sent.length ? "{}" : null)),
    );
    vi.stubGlobal("fetch", send);
    const { boss, invite } = await setUp("re_test");
    const { link, emailed } = await invite();
    expect(emailed).toBe(true);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    const email = JSON.parse(init.body as string) as {
      to: string;
      text: string;
      html: string;
    };
    expect(email.to).toBe("ada@example.com");
    expect(email.text).toContain(link);
    expect(email.html).toContain(link);

    vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockResolvedValueOnce(new Response("{}", { status: 422 }));
    expect((await invite()).emailed).toBe(false);
    expect((await boss("POST", "admin/staff/invites", { email: "nope" })).status).toBe(400);
  });
});
