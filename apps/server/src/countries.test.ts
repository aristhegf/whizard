import { describe, expect, it, vi } from "vitest";
import { countriesOf } from "./adminImport";
import { forgetBank } from "./bank";
import type { Env } from "./env";
import { createSession } from "./sessions";
import { addUser, testDb } from "./testDb";
import { forgetTopics } from "./topics";

// The Worker's Durable Object base isn't Node's to load; rooms are stood in for below.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

async function setUp() {
  forgetBank();
  forgetTopics();
  const create = vi.fn<(...args: unknown[]) => Promise<boolean>>(async () => true);
  const env = {
    DB: await testDb(),
    ROOMS: { getByName: () => ({ create }) },
  } as unknown as Env;
  for (const id of ["boss", "helper"]) await addUser(env.DB, id);
  await env.DB.prepare("UPDATE users SET is_admin = 1 WHERE id = 'boss'").run();
  const as = async (id: string) => {
    const cookie = (await createSession(env, id, Date.now())).split(";")[0]!;
    return async (method: string, path: string, body?: unknown, cf?: unknown) => {
      const request = new Request<unknown, IncomingRequestCfProperties>(
        `http://localhost/api/${path}`,
        {
          method,
          headers: {
            Cookie: cookie,
            Origin: "http://localhost",
            "Content-Type": "application/json",
          },
          ...(body !== undefined && { body: JSON.stringify(body) }),
        },
      );
      if (cf) Object.defineProperty(request, "cf", { value: cf });
      return app.fetch(request, env, ctx);
    };
  };
  return { env, create, boss: await as("boss"), helper: await as("helper") };
}

const WAJE = "whose-eyes-music-waje";

describe("countries", () => {
  it("gives a person countries, which decides who is offered their category", async () => {
    const { boss } = await setUp();
    // She has a category to herself, and ships as Nigeria's.
    const made = await boss("POST", "admin/whose-eyes/categories", { name: "Legends" });
    const { id } = (await made.json()) as { id: string };
    const moved = await boss("PATCH", `admin/whose-eyes/${WAJE}/category`, { topic: id });
    expect(moved.status).toBe(200);
    const legends = async () => {
      const response = await boss("GET", "whose-eyes/categories");
      const { categories } = (await response.json()) as {
        categories: { id: string; countries?: string[] }[];
      };
      return categories.find((c) => c.id === id);
    };
    expect(await legends()).toEqual({ id, name: "Legends", countries: ["NG"] });

    const set = (countries: unknown) =>
      boss("PATCH", `admin/whose-eyes/${WAJE}/countries`, { countries });
    expect((await set(["NG", "GB"])).status).toBe(200);
    expect((await legends())?.countries?.sort()).toEqual(["GB", "NG"]);
    expect((await set([])).status).toBe(200);
    expect(await legends()).toEqual({ id, name: "Legends" });

    // Known everywhere and one of Nigeria's own: offered to everyone.
    expect((await set(["NG", "general"])).status).toBe(200);
    expect(await legends()).toEqual({ id, name: "Legends" });
    expect((await set(["general"])).status).toBe(400);

    expect((await set(["Nigeria"])).status).toBe(400);
    expect((await set(["NG", "NG"])).status).toBe(400);
  });

  it("lets a game master do that, but not staff it was never ticked for", async () => {
    const { env, boss, helper } = await setUp();
    await env.DB.prepare("UPDATE users SET is_staff = 1 WHERE id = 'helper'").run();
    const set = () => helper("PATCH", `admin/whose-eyes/${WAJE}/countries`, { countries: ["GH"] });
    expect((await set()).status).toBe(403);
    await boss("PATCH", "admin/staff/helper", { type: "game-master" });
    expect((await set()).status).toBe(200);
  });

  it("saves a question's countries apart from its wording, and filters by them", async () => {
    const { boss } = await setUp();
    type Listed = { id: string; origin: string; countries: string[] };
    const list = async (country: string) => {
      const response = await boss(
        "GET",
        `admin/questions?category=geography&country=${country}&q=geography-us-001`,
      );
      return ((await response.json()) as { questions: Listed[] }).questions;
    };
    const [question] = await list("US");
    expect(question).toMatchObject({ id: "geography-us-001", countries: ["US"] });
    expect(await list("general")).toEqual([]);

    const saved = await boss("PATCH", "admin/questions/geography-us-001", {
      ...question,
      countries: [],
    });
    expect(saved.status).toBe(200);
    expect(await list("US")).toEqual([]);
    expect(await list("general")).toMatchObject([{ origin: "bank", countries: [] }]);
  });

  it("offers a topic that is all one country's to that country only", async () => {
    const { boss } = await setUp();
    const { categories } = (await (await boss("GET", "quiz/categories")).json()) as {
      categories: { id: string; countries?: string[] }[];
    };
    expect(categories.filter((c) => c.countries)).toMatchObject([
      { id: "nigerian-culture", countries: ["NG"] },
    ]);
  });

  it("starts a room in the country its host picked, or else where they are", async () => {
    const { create, boss } = await setUp();
    const countries = async (body: object, cf?: object) => {
      create.mockClear();
      await boss("POST", "rooms", body, cf);
      return create.mock.calls[0]?.at(-1);
    };
    expect(await countries({ country: "CA" }, { country: "NG" })).toEqual(["CA"]);
    expect(await countries({}, { country: "NG" })).toEqual(["NG"]);
    expect(await countries({ country: "Mars" }, { country: "GB" })).toEqual(["GB"]);
    expect(await countries({})).toEqual([]);
  });

  it("reads a file's countries by name or code", () => {
    expect(countriesOf("Nigeria; usa, GB")).toEqual(["NG", "US", "GB"]);
    expect(countriesOf("UK")).toEqual(["GB"]);
    expect(countriesOf("General")).toEqual([]);
    expect(countriesOf(undefined)).toEqual([]);
    expect(countriesOf("Narnia")).toBeNull();
  });
});

describe("the move to countries", () => {
  it("marks what admins had added for Nigeria, and folds the two extra categories in", async () => {
    // Named at run time, so the Worker's type check doesn't look for Node's modules.
    const [sqliteModule, fsModule] = ["node:sqlite", "node:fs"];
    const { DatabaseSync } = (await import(sqliteModule)) as {
      DatabaseSync: new (path: string) => {
        exec(sql: string): void;
        prepare(sql: string): { all(): Record<string, unknown>[] };
      };
    };
    const fs = (await import(fsModule)) as {
      readdirSync(path: URL): string[];
      readFileSync(path: URL, encoding: "utf8"): string;
    };
    const folder = new URL("../migrations/", (import.meta as ImportMeta & { url: string }).url);
    const db = new DatabaseSync(":memory:");
    const files = fs.readdirSync(folder).filter((f) => f.endsWith(".sql"));
    const run = (file: string) => db.exec(fs.readFileSync(new URL(file, folder), "utf8"));
    files.filter((f) => f < "0043").forEach(run);

    const person = (id: string, topic: string) =>
      db.exec(
        `INSERT INTO whose_eyes_people (id, topic, name, answers, eyes, eyes_type, eyes_key, photo, photo_type,
          photo_key, author, license, license_url, source, created_at) VALUES
         ('${id}', '${topic}', '${id}', '[]', x'00', 'image/webp', 'e-${id}', x'00', 'image/jpeg',
          'p-${id}', '', '', '', '', 1)`,
      );
    person("burna", "nigerian-music");
    person("adele", "int-music");
    person("denzel", "international-movies");
    person("messi", "football");
    const question = (id: string, category: string, prompt: string) =>
      db.exec(
        `INSERT INTO custom_questions (id, category, topic, difficulty, prompt, choices, explanation, created_at,
           updated_at)
         VALUES ('${id}', '${category}', 'T', 'easy', '${prompt}', '[]', '', 1, 1)`,
      );
    question("music-300", "music", "Which Lagos singer?");
    question("music-301", "music", "Which Swedish band?");
    files.filter((f) => f.startsWith("0043")).forEach(run);

    const rows = db.prepare("SELECT item_id, countries FROM content_countries ORDER BY 1").all();
    expect(rows.map((r) => ({ ...r }))).toEqual([
      { item_id: "music-300", countries: '["NG"]' },
      { item_id: "whose-eyes-up-burna", countries: '["NG"]' },
    ]);
    const topics = db.prepare("SELECT id, topic FROM whose_eyes_people ORDER BY id").all();
    expect(Object.fromEntries(topics.map((r) => [r.id, r.topic]))).toEqual({
      adele: "nigerian-music",
      burna: "nigerian-music",
      denzel: "nollywood",
      messi: "football",
    });
  });
});
