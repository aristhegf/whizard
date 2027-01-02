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
  // From before there were types: on the staff, with the starting set or what was ticked.
  await env.DB.prepare("UPDATE users SET is_staff = 1 WHERE id = 'helper'").run();
  const allow = (can: string[]) =>
    env.DB.prepare("UPDATE users SET staff_can = ? WHERE id = 'helper'")
      .bind(JSON.stringify(can))
      .run();
  const staff = async () => (await (await boss("GET", "staff")).json()) as AdminStaff;
  return { env, boss, helper, player, staff, allow };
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

  it("lets a game master run the games, and nothing that deletes or belongs to full admins", async () => {
    const { boss, helper } = await setUp();
    expect((await boss("PATCH", "staff/helper", { type: "game-master" })).status).toBe(200);
    const shut: string[] = [];
    for (const [method, path] of await adminRoutes()) {
      const body = method === "GET" || method === "DELETE" ? undefined : {};
      if ((await helper(method, path, body)).status === 403) shut.push(`${method} ${path}`);
    }
    expect(shut.sort()).toEqual([
      "DELETE goals/1/1",
      "DELETE goals/tasks/1",
      "DELETE moderation/words/1",
      "DELETE pro/1",
      "DELETE staff/1",
      "DELETE staff/invites/1",
      "DELETE topics/1",
      "DELETE whose-eyes/1",
      "DELETE whose-eyes/categories/1",
      "DELETE whose-eyes/photos/1",
      "GET moderation",
      "GET payments",
      "GET settings",
      "GET tiktok/callback",
      "GET tiktok/start",
      "GET users",
      "PATCH staff/1",
      "POST goals/followers",
      "POST goals/tasks",
      "POST moderation/names/1",
      "POST moderation/words",
      "POST payments",
      "POST pro",
      "POST rooms/1/close",
      "POST staff",
      "POST staff/invites",
      "POST users/1",
      "PUT goals/1/1",
    ]);
  });

  it("lets a game master undo an edit to a question, but not delete one that was added", async () => {
    const { boss, helper, staff } = await setUp();
    await boss("PATCH", "staff/helper", { type: "game-master" });
    const question = {
      category: "bible",
      topic: "Testing",
      difficulty: "easy",
      reference: "John 3:16",
      prompt: "Which of these is a made-up test question for game masters?",
      choices: ["This one", "That one", "Another one", "None of them"],
      explanation: "It was written by a test, so it is this one.",
    };
    const added = await helper("POST", "questions", question);
    expect(added.status, await added.clone().text()).toBe(201);
    const { id } = (await added.json()) as { id: string };
    expect((await helper("DELETE", `questions/${id}`)).status).toBe(403);
    expect((await boss("DELETE", `questions/${id}`)).status).toBe(200);

    const shipped = (await (await helper("GET", "questions")).json()) as {
      questions: { id: string }[];
    };
    const edited = shipped.questions[0]!.id;
    const { category, ...wording } = question;
    expect(category).toBe("bible");
    expect((await helper("PATCH", `questions/${edited}`, wording)).status).toBe(200);
    expect((await helper("DELETE", `questions/${edited}`)).status).toBe(200);
    const member = (await staff()).staff.find((m) => m.username === "helper")!;
    expect(member.activity.map((a) => a.what)).toEqual([
      "question-edit",
      "question-edit",
      "question-add",
      "game-master",
    ]);
  });

  it("lets a game master save the games settings and none of the others", async () => {
    const { boss, helper } = await setUp();
    const save = (update: object) => helper("PATCH", "settings", update);
    expect((await save({ gamesOff: ["word-chain"] })).status).toBe(403);
    await boss("PATCH", "staff/helper", { type: "game-master" });
    expect((await save({ gamesOff: ["word-chain"] })).status).toBe(200);
    for (const update of [
      { announcement: "Hello" },
      { seasonMode: "off" },
      { roomsPaused: true },
      { signupsPaused: true },
      { gamesOff: [], roomsPaused: true },
    ]) {
      expect((await save(update)).status).toBe(403);
    }
    const { settings } = (await (await boss("GET", "settings")).json()) as AdminSettings;
    expect(settings).toMatchObject({ gamesOff: ["word-chain"], roomsPaused: false });
  });

  it("changes someone's type both ways, but never your own", async () => {
    const { boss, helper, player, staff } = await setUp();
    const type = async (name: string) =>
      (await staff()).staff.find((m) => m.username === name)?.type;
    expect(await type("helper")).toBe("limited");
    expect((await boss("PATCH", "staff/helper", { type: "admin" })).status).toBe(200);
    expect(await type("helper")).toBe("admin");
    expect((await helper("GET", "users")).status).toBe(200);
    expect((await boss("PATCH", "staff/helper", { type: "game-master" })).status).toBe(200);
    expect(await type("helper")).toBe("game-master");
    expect((await helper("GET", "users")).status).toBe(403);

    expect((await helper("PATCH", "staff/helper", { type: "admin" })).status).toBe(403);
    expect((await boss("PATCH", "staff/boss", { type: "game-master" })).status).toBe(400);
    expect((await boss("DELETE", "staff/boss")).status).toBe(400);
    expect((await boss("PATCH", "staff/player", { type: "admin" })).status).toBe(404);
    expect((await boss("PATCH", "staff/helper", { type: "limited" })).status).toBe(400);

    expect((await boss("POST", "staff", { username: "player", type: "admin" })).status).toBe(200);
    expect((await player("GET", "users")).status).toBe(200);
    expect((await boss("DELETE", "staff/player")).status).toBe(200);
    expect((await player("GET", "users")).status).toBe(403);
  });

  it("keeps what was ticked for someone from before there were types", async () => {
    const { allow, helper } = await setUp();
    const rename = () =>
      helper("PATCH", "whose-eyes/categories/nigerian-music", { name: "Afrobeats" });
    expect((await rename()).status).toBe(403);
    await allow(["whose-eyes:rename"]);
    expect((await rename()).status).toBe(200);
    expect((await helper("POST", "whose-eyes/categories", { name: "Gospel" })).status).toBe(403);
    expect((await helper("GET", "analytics")).status).toBe(403);
    await allow([]);
    expect((await helper("GET", "whose-eyes")).status).toBe(403);
    expect((await helper("GET", "staff")).status).toBe(403);
  });

  it("lets only those who may set how hard people are, and games see it", async () => {
    const { env, boss, helper, staff, allow } = await setUp();
    const grade = (as: typeof boss, id: string, difficulty: unknown) =>
      as("PATCH", `whose-eyes/${id}/difficulty`, { difficulty });
    expect((await grade(helper, STARTER, "easy")).status).toBe(403);
    // Sent along with a new person by someone who may not set it, it's left out.
    const added = (await (
      await helper("POST", "whose-eyes", { ...person("Ada Star"), difficulty: "easy" })
    ).json()) as { person: { id: string } };

    const can = ["whose-eyes:photos", "whose-eyes:difficulty"];
    await allow(can);
    const levels = async () => {
      const { people } = (await (await helper("GET", "whose-eyes")).json()) as {
        people: { id: string; name: string; difficulty?: string }[];
      };
      // Starter people come with a level of their own, so only these three are followed.
      const followed = ["Tiwa Savage", "Ada Star", "Bisi Moon"];
      return Object.fromEntries(
        people
          .filter((p) => p.difficulty && followed.includes(p.name))
          .map((p) => [p.name, p.difficulty]),
      );
    };
    const builtIn = await levels();
    expect(Object.keys(builtIn)).toEqual(["Tiwa Savage"]);
    expect(builtIn["Tiwa Savage"]).not.toBe("insane");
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
    expect(await levels()).toEqual({ ...builtIn, "Bisi Moon": "easy" });
    const left = await env.DB.prepare("SELECT person_id FROM whose_eyes_difficulty").all();
    expect(left.results).toHaveLength(1);
  });

  it("lets only those who may move people do it, and lists it", async () => {
    const { helper, staff, allow } = await setUp();
    const move = () => helper("PATCH", `whose-eyes/${STARTER}/category`, { topic: "football" });
    expect((await move()).status).toBe(403);
    await allow(["whose-eyes:move"]);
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
    expect(bossMember).toMatchObject({ username: "boss", type: "admin" });
    expect(bossMember.people).toMatchObject({ today: { value: 1 }, total: 1 });
    expect(bossMember.photos).toMatchObject({ today: { value: 2 }, total: 2 });

    expect(member).toMatchObject({ username: "helper", type: "limited" });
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
      type: null,
      photos: { total: 1 },
    });
  });

  it("refuses unknown accounts, admins and people already on it", async () => {
    const { boss } = await setUp();
    expect((await boss("POST", "staff", { username: "nobody_here", type: "admin" })).status).toBe(
      404,
    );
    expect((await boss("POST", "staff", { username: "boss", type: "admin" })).status).toBe(400);
    expect((await boss("POST", "staff", { username: "helper", type: "admin" })).status).toBe(400);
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
