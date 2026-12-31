import type { AdminSettings, AdminStaff } from "@whizard/protocol";
import { describe, expect, it, vi } from "vitest";
import { photoCounts } from "./adminStaff";
import type { Env } from "./env";
import { createSession } from "./sessions";
import { uploadedPeople, withDifficulty } from "./whoseEyes";
import { addUser, testDb } from "./testDb";

// The Worker's Durable Object base isn't Node's to load; the routes under test never touch one.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

/** Every admin endpoint in the Worker's route table, as a method and a path to call. */
async function adminRoutes(): Promise<[string, string][]> {
  // Read from the source: the Worker's entry file can only export handlers.
  const fsModule = "node:fs";
  const fs = (await import(fsModule)) as { readFileSync(path: URL, encoding: "utf8"): string };
  const url = new URL("index.ts", (import.meta as ImportMeta & { url: string }).url);
  const table = fs.readFileSync(url, "utf8");
  return [...table.matchAll(/\["([A-Z]+)", \/\^\\\/api\\\/admin\\\/(.+?)\$\/,/g)].map((m) => [
    m[1]!,
    m[2]!.replace(/\([^)]*\)/g, "1").replaceAll("\\/", "/"),
  ]);
}

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

const JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4));
const PICTURES = { eyes: JPEG, photo: JPEG };
const STARTER = "whose-eyes-music-tiwa-savage";

async function setUp() {
  const env = { DB: await testDb() } as unknown as Env;
  for (const id of ["boss", "helper", "player"]) await addUser(env.DB, id);
  await env.DB.prepare("UPDATE users SET is_admin = 1 WHERE id = 'boss'").run();
  const as = async (id: string) => {
    const cookie = (await createSession(env, id, Date.now())).split(";")[0]!;
    return (method: string, path: string, body?: unknown) =>
      app.fetch(
        new Request(`http://localhost/api/admin/${path}`, {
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
  const helper = await as("helper");
  const player = await as("player");
  expect((await boss("POST", "staff", { username: "helper" })).status).toBe(200);
  const staff = async () => (await (await boss("GET", "staff")).json()) as AdminStaff;
  return { env, boss, helper, player, staff };
}

const person = (name: string, also: string[] = []) => ({
  topic: "nollywood",
  name,
  also,
  ...PICTURES,
});

describe("staff", () => {
  it("lets staff into only their allowed admin endpoints, and players into none", async () => {
    const { helper, player } = await setUp();
    const open: string[] = [];
    const routes = await adminRoutes();
    expect(routes.length).toBeGreaterThan(35);
    for (const [method, path] of routes) {
      const body = method === "GET" || method === "DELETE" ? undefined : {};
      expect((await player(method, path, body)).status, `${method} ${path}`).toBe(403);
      if ((await helper(method, path, body)).status !== 403) open.push(`${method} ${path}`);
    }
    expect(open.sort()).toEqual([
      "GET analytics",
      "GET staff",
      "GET whose-eyes",
      "PATCH whose-eyes/1/photo",
      "PATCH whose-eyes/photos/1",
      "POST whose-eyes",
      "POST whose-eyes/1/photos",
      "POST whose-eyes/categories",
    ]);
  });

  it("gives each person only what an admin ticked", async () => {
    const { boss, helper, player, staff } = await setUp();
    const helperMember = async () => (await staff()).staff.find((m) => m.username === "helper")!;
    const allow = (can: string[]) => boss("PATCH", "staff/helper", { can });
    const rename = (name: string) =>
      helper("PATCH", "whose-eyes/categories/nigerian-music", { name });
    expect((await helperMember()).can).toEqual([
      "whose-eyes:photos",
      "whose-eyes:categories",
      "analytics",
    ]);
    expect((await rename("Afrobeats")).status).toBe(403);

    expect((await allow(["whose-eyes:rename"])).status).toBe(200);
    expect((await rename("Afrobeats")).status).toBe(200);
    expect((await rename("football")).status).toBe(409);
    expect((await helper("POST", "whose-eyes/categories", { name: "Gospel" })).status).toBe(403);
    expect((await helper("POST", `whose-eyes/${STARTER}/photos`, PICTURES)).status).toBe(403);
    expect((await helper("GET", "analytics")).status).toBe(403);
    const list = (await (await helper("GET", "whose-eyes")).json()) as {
      topics: { id: string; name: string; custom: boolean }[];
    };
    expect(list.topics.filter((t) => t.id === "nigerian-music")).toEqual([
      { id: "nigerian-music", name: "Afrobeats", custom: false },
    ]);
    expect((await helperMember()).activity[0]).toMatchObject({ what: "rename" });

    // Nobody can give themselves more, and permissions are nothing without the role.
    expect((await helper("PATCH", "staff/helper", { can: ["analytics"] })).status).toBe(403);
    expect((await boss("PATCH", "staff/player", { can: ["analytics"] })).status).toBe(404);
    expect((await player("GET", "analytics")).status).toBe(403);
    expect((await allow(["everything"])).status).toBe(400);

    expect((await allow([])).status).toBe(200);
    expect((await helper("GET", "whose-eyes")).status).toBe(403);
    expect((await helper("GET", "staff")).status).toBe(403);

    // Off the staff and back on: the starting set again.
    await boss("DELETE", "staff/helper");
    await boss("POST", "staff", { username: "helper" });
    expect((await helperMember()).can).toHaveLength(3);
  });

  it("lets only those who may set how hard people are, and games see it", async () => {
    const { env, boss, helper, staff } = await setUp();
    const grade = (as: typeof boss, id: string, difficulty: unknown) =>
      as("PATCH", `whose-eyes/${id}/difficulty`, { difficulty });
    expect((await grade(helper, STARTER, "easy")).status).toBe(403);
    // Sent along with a new person by someone who may not set it, it's left out.
    const added = (await (
      await helper("POST", "whose-eyes", { ...person("Ada Star"), difficulty: "easy" })
    ).json()) as { person: { id: string } };

    const can = ["whose-eyes:photos", "whose-eyes:difficulty"];
    await boss("PATCH", "staff/helper", { can });
    const levels = async () => {
      const { people } = (await (await helper("GET", "whose-eyes")).json()) as {
        people: { id: string; name: string; difficulty?: string }[];
      };
      return Object.fromEntries(
        people.filter((p) => p.difficulty).map((p) => [p.name, p.difficulty]),
      );
    };
    expect(await levels()).toEqual({});
    expect((await grade(helper, STARTER, "easy")).status).toBe(200);
    expect((await grade(helper, STARTER, "insane")).status).toBe(200);
    expect((await grade(boss, added.person.id, "hard")).status).toBe(200);
    await helper("POST", "whose-eyes", { ...person("Bisi Moon"), difficulty: "easy" });
    expect(await levels()).toEqual({
      "Tiwa Savage": "insane",
      "Ada Star": "hard",
      "Bisi Moon": "easy",
    });
    expect((await grade(boss, STARTER, "extreme")).status).toBe(400);
    expect((await grade(boss, "nobody", "easy")).status).toBe(404);
    const drawn = await withDifficulty(env, await uploadedPeople(env, ["nollywood"]));
    expect(drawn.map((p) => p.difficulty).sort()).toEqual(["easy", "hard"]);
    const helperMember = (await staff()).staff.find((m) => m.username === "helper")!;
    expect(helperMember.activity).toContainEqual(
      expect.objectContaining({ what: "difficulty", name: "Tiwa Savage", level: "insane" }),
    );

    expect((await grade(helper, STARTER, null)).status).toBe(200);
    expect((await boss("DELETE", `whose-eyes/${added.person.id}`)).status).toBe(204);
    expect(await levels()).toEqual({ "Bisi Moon": "easy" });
    const left = await env.DB.prepare("SELECT person_id FROM whose_eyes_difficulty").all();
    expect(left.results).toHaveLength(1);
  });

  it("lets only those who may move people do it, and lists it", async () => {
    const { boss, helper, staff } = await setUp();
    const move = () => helper("PATCH", `whose-eyes/${STARTER}/category`, { topic: "football" });
    expect((await move()).status).toBe(403);
    await boss("PATCH", "staff/helper", { can: ["whose-eyes:move"] });
    expect((await move()).status).toBe(200);
    const member = (await staff()).staff.find((m) => m.username === "helper")!;
    expect(member.activity).toContainEqual(
      expect.objectContaining({ what: "move", name: "Tiwa Savage", to: "Football" }),
    );
  });

  it("lets staff add people and photos, but not change anyone's names", async () => {
    const { env, helper } = await setUp();
    expect((await helper("POST", "whose-eyes", person("Ada Test-Star"))).status).toBe(201);
    expect((await helper("POST", `whose-eyes/${STARTER}/photos`, PICTURES)).status).toBe(201);
    // Adding by a name already in gives them the photo, and leaves their names alone.
    const again = await helper("POST", "whose-eyes", person("Ada Test-Star", ["Zzyzx"]));
    expect(((await again.json()) as { added: string }).added).toBe("photo");
    const row = await env.DB.prepare("SELECT answers FROM whose_eyes_people").first("answers");
    expect(JSON.parse(row as string)).toEqual(["Ada Test-Star"]);
  });

  it("tracks people and photos for both admins and staff, and lets staff view the tracker safely", async () => {
    const { boss, helper, staff } = await setUp();
    const added = (await (await helper("POST", "whose-eyes", person("Ada Test-Star"))).json()) as {
      person: { id: string };
    };
    await helper("POST", `whose-eyes/${added.person.id}/photos`, PICTURES);
    await helper("POST", `whose-eyes/${STARTER}/photos`, PICTURES);
    // Resizing a photo does not add to the people or photo counts.
    await helper("PATCH", `whose-eyes/${added.person.id}/photo`, { eyes: JPEG });
    // An admin's own additions are tracked on their own tracker card too.
    await boss("POST", "whose-eyes", person("Boss Star"));
    await boss("POST", `whose-eyes/${STARTER}/photos`, PICTURES);
    // Create a pending invite to verify staff cannot see invite emails.
    await boss("POST", "staff/invites", { email: "secret@example.com" });

    const first = (await staff()).staff;
    expect(first).toHaveLength(2);
    const bossMember = first.find((m) => m.username === "boss")!;
    let member = first.find((m) => m.username === "helper")!;
    expect(bossMember).toMatchObject({ username: "boss", admin: true });
    expect(bossMember.people).toMatchObject({ today: { value: 1 }, total: 1 });
    expect(bossMember.photos).toMatchObject({ today: { value: 2 }, total: 2 });

    expect(member).toMatchObject({ username: "helper", admin: false, active: true });
    expect(member.people).toMatchObject({ today: { value: 1 }, total: 1 });
    expect(member.photos).toMatchObject({ today: { value: 3 }, total: 3 });
    expect(member.activity).toContainEqual(
      expect.objectContaining({ what: "resize", name: "Ada Test-Star" }),
    );
    expect(member.latest.map((p) => [p.person, p.newPerson])).toEqual([
      ["Tiwa Savage", false],
      ["Ada Test-Star", false],
      ["Ada Test-Star", true],
    ]);
    expect(member.latest.every((p) => p.photo?.startsWith("/api/whose-eyes/pictures/"))).toBe(true);

    // Staff can read the tracker for both admin and staff, without invites or permissions.
    const staffViewRes = await helper("GET", "staff");
    expect(staffViewRes.status).toBe(200);
    const staffView = (await staffViewRes.json()) as AdminStaff;
    expect(staffView.invites).toEqual([]);
    expect(staffView.staff).toHaveLength(2);
    expect(staffView.staff.every((m) => m.can.length === 0)).toBe(true);
    expect(staffView.staff.find((m) => m.username === "boss")!.photos.total).toBe(2);
    expect(staffView.staff.find((m) => m.username === "helper")!.people.total).toBe(1);

    await boss("DELETE", `whose-eyes/${added.person.id}`);
    member = (await staff()).staff.find((m) => m.username === "helper")!;
    expect(member.people.total).toBe(1);
    expect(member.photos.total).toBe(3);
    expect(member.latest[2]).toMatchObject({ person: null, photo: null });

    // The admins' own record isn't filled up with staff photos.
    const settings = (await (await boss("GET", "settings")).json()) as AdminSettings;
    expect(settings.log.map((l) => `${l.admin} ${l.action}`)).toEqual([
      "boss whose-eyes:delete",
      "boss staff:invite",
      "boss whose-eyes:photo-add",
      "boss whose-eyes:add",
      "boss staff:grant",
    ]);
  });

  it("shuts someone out as soon as they're off the staff, and keeps their history", async () => {
    const { boss, helper, staff } = await setUp();
    await helper("POST", `whose-eyes/${STARTER}/photos`, PICTURES);
    expect((await boss("DELETE", "staff/helper")).status).toBe(200);
    expect((await helper("GET", "whose-eyes")).status).toBe(403);
    expect((await helper("GET", "staff")).status).toBe(403);
    expect((await helper("GET", "analytics")).status).toBe(403);
    expect((await staff()).staff.find((m) => m.username === "helper")).toMatchObject({
      active: false,
      photos: { total: 1 },
    });
  });

  it("refuses unknown accounts, admins and people already on it", async () => {
    const { boss } = await setUp();
    expect((await boss("POST", "staff", { username: "nobody_here" })).status).toBe(404);
    expect((await boss("POST", "staff", { username: "boss" })).status).toBe(400);
    expect((await boss("POST", "staff", { username: "helper" })).status).toBe(400);
  });
});

describe("photoCounts", () => {
  it("counts days, weeks from Sunday and calendar months", () => {
    // Friday 1 January 2027: the Sunday-start week reaches back to Sunday 2026-12-27;
    // Saturday 2026-12-26 falls in last week (Sun 2026-12-20 .. Sat 2026-12-26).
    const days = [
      "2027-01-01",
      "2027-01-01",
      "2026-12-31",
      "2026-12-28",
      "2026-12-27",
      "2026-12-26",
    ];
    const counts = photoCounts([...days, "2026-12-01", "2026-11-30"], "2027-01-01");
    expect(counts.today).toEqual({ value: 2, previous: 1 });
    expect(counts.week).toEqual({ value: 5, previous: 1 });
    expect(counts.month).toEqual({ value: 2, previous: 5 });
    expect(counts.perDay).toHaveLength(30);
    expect(counts.perDay.at(-1)).toEqual({ day: "2027-01-01", count: 2 });

    // On Sunday itself, the new week begins fresh and Saturday belongs to last week.
    const onSunday = photoCounts(["2026-12-27", "2026-12-26", "2026-12-20"], "2026-12-27");
    expect(onSunday.week).toEqual({ value: 1, previous: 2 });
  });
});
