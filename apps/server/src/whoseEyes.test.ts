import { WHOSE_EYES_PEOPLE } from "@whizard/content";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { createSession } from "./sessions";
import { addUser, testDb } from "./testDb";
import {
  extraPhotos,
  nameClash,
  pictureType,
  starterPeople,
  uploadedPeople,
  withPictures,
} from "./whoseEyes";

// The Worker's Durable Object base isn't Node's to load; the routes under test never touch one.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

const call = (
  env: Env,
  path: string,
  init?: { method?: string; headers?: Record<string, string>; body?: BodyInit },
) => app.fetch(new Request(`http://localhost${path}`, init), env, ctx);

async function adminEnv(): Promise<{ env: Env; headers: Record<string, string> }> {
  const env = { DB: await testDb() } as unknown as Env;
  await addUser(env.DB, "boss");
  await env.DB.prepare("UPDATE users SET is_admin = 1 WHERE id = 'boss'").run();
  const cookie = (await createSession(env, "boss", Date.now())).split(";")[0]!;
  return { env, headers: { Cookie: cookie, Origin: "http://localhost" } };
}

// The smallest pictures each type check accepts: a JPEG's and a WebP's first bytes.
const JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4));
const WEBP = btoa("RIFF\x10\x00\x00\x00WEBPVP8 ");

const person = (overrides: Record<string, unknown> = {}) => ({
  topic: "nollywood",
  name: "Ada Test-Star",
  also: ["Ada Star"],
  eyes: WEBP,
  photo: JPEG,
  ...overrides,
});

const post = (env: Env, headers: Record<string, string>, body: unknown) =>
  call(env, "/api/admin/whose-eyes", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** The person a new upload made, out of the response's envelope. */
const personIn = async <T>(response: Response) =>
  ((await response.json()) as { added: string; person: T }).person;

const errorOf = async (response: Response) =>
  ((await response.json()) as { error: { message: string } }).error.message;

describe("whose eyes uploads", () => {
  it("tells JPEG and WebP apart and refuses anything else", () => {
    const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    expect(pictureType(bytes(JPEG))).toBe("image/jpeg");
    expect(pictureType(bytes(WEBP))).toBe("image/webp");
    expect(pictureType(new TextEncoder().encode("<svg></svg>"))).toBeNull();
  });

  it("adds a person, serves both pictures under unrelated keys, and lets a game draw them", async () => {
    const { env, headers } = await adminEnv();
    const response = await post(env, headers, person());
    expect(response.status).toBe(201);
    const added = await personIn<{ id: string; eyes: string; photo: string }>(response);
    expect(added.eyes).toMatch(/^\/api\/whose-eyes\/pictures\/[0-9a-f]{32}$/);
    expect(added.eyes).not.toBe(added.photo);
    expect(added.eyes).not.toContain(added.id.replace("whose-eyes-up-", ""));

    const eyes = await call(env, added.eyes);
    expect(eyes.status).toBe(200);
    expect(eyes.headers.get("Content-Type")).toBe("image/webp");
    const photo = await call(env, added.photo);
    expect(photo.headers.get("Content-Type")).toBe("image/jpeg");

    const drawn = await uploadedPeople(env, ["nollywood"]);
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toMatchObject({
      name: "Ada Test-Star",
      answers: ["Ada Test-Star", "Ada Star"],
    });
    expect(await uploadedPeople(env, ["football"])).toEqual([]);

    const list = (await (await call(env, "/api/admin/whose-eyes", { headers })).json()) as {
      people: { id: string; starter: boolean }[];
    };
    expect(list.people.find((p) => p.id === added.id)?.starter).toBe(false);
  });

  it("takes no credit for the photo", async () => {
    const { env, headers } = await adminEnv();
    const response = await post(env, headers, person({ author: "Jo", license: "Own photo" }));
    const added = await personIn<{ credit: Record<string, string> }>(response);
    expect(added.credit).toEqual({ author: "", license: "", licenseUrl: "", source: "" });
  });

  it("makes a category, fills it, and lets a game draw from it", async () => {
    const { env, headers } = await adminEnv();
    const json = { ...headers, "Content-Type": "application/json" };
    const make = (name: string) =>
      call(env, "/api/admin/whose-eyes/categories", {
        method: "POST",
        headers: json,
        body: JSON.stringify({ name }),
      });
    const remove = (id: string) =>
      call(env, `/api/admin/whose-eyes/categories/${id}`, { method: "DELETE", headers });
    const offered = async () =>
      (
        (await (await call(env, "/api/whose-eyes/categories")).json()) as {
          categories: { id: string; name: string }[];
        }
      ).categories;

    const made = await make("  Gospel   Stars ");
    expect(made.status).toBe(201);
    expect(await made.json()).toEqual({ id: "gospel-stars", name: "Gospel Stars", custom: true });
    expect((await make("gospel stars")).status).toBe(409);
    expect((await make("Movies & TV")).status).toBe(409);
    expect((await make("  ")).status).toBe(400);
    // Hosts aren't offered it until someone is in it, and are never told how many are.
    expect((await offered()).map((c) => c.id)).not.toContain("gospel-stars");

    const added = await personIn<{ id: string }>(
      await post(env, headers, person({ topic: "gospel-stars" })),
    );
    expect((await offered()).at(-1)).toEqual({ id: "gospel-stars", name: "Gospel Stars" });
    expect(await uploadedPeople(env, ["gospel-stars"])).toHaveLength(1);
    // Auto takes everyone.
    expect(await uploadedPeople(env, [])).toHaveLength(1);
    expect((await post(env, headers, person({ topic: "no-such" }))).status).toBe(400);

    // Only an empty one can go, and never one that ships with the game.
    expect((await remove("gospel-stars")).status).toBe(409);
    await call(env, `/api/admin/whose-eyes/${added.id}`, { method: "DELETE", headers });
    expect((await remove("gospel-stars")).status).toBe(204);
    expect((await remove("football")).status).toBe(404);
  });

  it("deletes an upload, and its pictures go with it", async () => {
    const { env, headers } = await adminEnv();
    const added = await personIn<{ id: string; eyes: string }>(await post(env, headers, person()));
    const gone = await call(env, `/api/admin/whose-eyes/${added.id}`, {
      method: "DELETE",
      headers,
    });
    expect(gone.status).toBe(204);
    expect((await call(env, added.eyes)).status).toBe(404);
    expect(
      (await call(env, `/api/admin/whose-eyes/${added.id}`, { method: "DELETE", headers })).status,
    ).toBe(404);
  });

  it("refuses pictures that aren't JPEG or WebP, and ones too big", async () => {
    const { env, headers } = await adminEnv();
    const svg = await post(env, headers, person({ eyes: btoa("<svg></svg>") }));
    expect(svg.status).toBe(415);
    const huge = btoa("RIFF\x10\x00\x00\x00WEBP" + "x".repeat(90 * 1024));
    expect((await post(env, headers, person({ eyes: huge }))).status).toBe(413);
  });

  it("adds the photo to someone already in, instead of a second of them", async () => {
    const { env, headers } = await adminEnv();
    const first = await personIn<{ id: string }>(await post(env, headers, person()));
    // The same person, the name typed a little differently, with a new name of theirs.
    const again = await post(env, headers, person({ name: "Ada Test Star", also: ["Ada T"] }));
    expect(again.status).toBe(201);
    const body = (await again.json()) as {
      added: string;
      person: { id: string; answers: string[] };
      photo: { eyes: string };
    };
    expect(body.added).toBe("photo");
    expect(body.person.id).toBe(first.id);
    expect(body.person.answers).toContain("Ada T");
    expect((await call(env, body.photo.eyes)).status).toBe(200);
    expect(await uploadedPeople(env, ["nollywood"])).toHaveLength(1);
    // A starter person too: Omah Lay is in the starter set.
    const omah = await post(env, headers, person({ topic: "nigerian-music", name: "Omah Lay" }));
    const omahBody = (await omah.json()) as { added: string; person: { id: string } };
    expect(omahBody).toMatchObject({ added: "photo", person: { id: "whose-eyes-music-omah-lay" } });
  });

  it("refuses another name of theirs that's someone else's, naming it", async () => {
    const { env, headers } = await adminEnv();
    const clash = await post(
      env,
      headers,
      person({ topic: "nigerian-politics", name: "Mikel Obi Junior", also: ["Obi"] }),
    );
    expect(clash.status).toBe(409);
    expect(await errorOf(clash)).toContain("“Obi” is already one of Peter Obi’s names");
    // The same name is fine in another topic.
    expect((await post(env, headers, person({ topic: "football" }))).status).toBe(201);
  });

  it("edits an upload's display name and other names, refusing someone else's", async () => {
    const { env, headers } = await adminEnv();
    const someone = await personIn<{ id: string }>(await post(env, headers, person()));
    const patch = (body: Record<string, unknown>) =>
      call(env, `/api/admin/whose-eyes/${someone.id}`, {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const saved = await patch({ also: ["Ada", "The Star of Lagos"] });
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { answers: string[] }).answers).toEqual([
      "Ada Test-Star",
      "Ada",
      "The Star of Lagos",
    ]);
    expect((await uploadedPeople(env, ["nollywood"]))[0]!.answers).toContain("The Star of Lagos");

    // Rename the display name too; the new name becomes answers[0] and shows up in games.
    const renamed = await patch({ name: "Ada Super", also: ["Ada", "The Star of Lagos"] });
    expect(renamed.status).toBe(200);
    expect(await renamed.json()).toMatchObject({
      name: "Ada Super",
      answers: ["Ada Super", "Ada", "The Star of Lagos"],
    });
    expect((await uploadedPeople(env, ["nollywood"]))[0]).toMatchObject({
      name: "Ada Super",
      answers: ["Ada Super", "Ada", "The Star of Lagos"],
    });

    // Genevieve Nnaji is in Nollywood's starter set.
    expect((await patch({ also: ["Genevieve"] })).status).toBe(409);
    expect((await patch({ name: "Genevieve Nnaji" })).status).toBe(409);
    // The starter set's names aren't edited here.
    const starter = await call(env, "/api/admin/whose-eyes/whose-eyes-music-tiwa-savage", {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Tiwa", also: ["Tiwa"] }),
    });
    expect(starter.status).toBe(403);
  });

  it("resizes an uploaded person's first photo and extra photos under new immutable keys", async () => {
    const { env, headers } = await adminEnv();
    const added = await personIn<{ id: string; eyes: string; photo: string }>(
      await post(env, headers, person()),
    );
    const cropPrimary = await call(env, `/api/admin/whose-eyes/${added.id}/photo`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ eyes: JPEG }),
    });
    expect(cropPrimary.status).toBe(200);
    const updatedPrimary = (await cropPrimary.json()) as { eyes: string; photo: string };
    expect(updatedPrimary.eyes).not.toBe(added.eyes);
    expect(updatedPrimary.photo).toBe(added.photo);
    expect((await call(env, updatedPrimary.eyes)).headers.get("Content-Type")).toBe("image/jpeg");
    expect((await call(env, added.eyes)).status).toBe(404);

    // Starter person's built-in first photo can't be replaced, but extra photos added to them can.
    const extra = (await (
      await call(env, "/api/admin/whose-eyes/whose-eyes-music-tiwa-savage/photos", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ eyes: WEBP, photo: JPEG }),
      })
    ).json()) as { id: string; eyes: string; photo: string };

    const cropExtra = await call(env, `/api/admin/whose-eyes/photos/${extra.id}`, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ eyes: JPEG, photo: WEBP }),
    });
    expect(cropExtra.status).toBe(200);
    const updatedExtra = (await cropExtra.json()) as { id: string; eyes: string; photo: string };
    expect(updatedExtra.eyes).not.toBe(extra.eyes);
    expect(updatedExtra.photo).not.toBe(extra.photo);
    expect((await call(env, updatedExtra.eyes)).headers.get("Content-Type")).toBe("image/jpeg");
    expect((await call(env, updatedExtra.photo)).headers.get("Content-Type")).toBe("image/webp");
    expect((await call(env, extra.eyes)).status).toBe(404);
  });

  it("adds more photos of a starter person, and a game can show any of them", async () => {
    const { env, headers } = await adminEnv();
    const tiwa = "whose-eyes-music-tiwa-savage";
    const add = () =>
      call(env, `/api/admin/whose-eyes/${tiwa}/photos`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ eyes: WEBP, photo: JPEG }),
      });
    const first = (await (await add()).json()) as { id: string; eyes: string; photo: string };
    await add();
    expect(first.eyes).toMatch(/^\/api\/whose-eyes\/pictures\/[0-9a-f]{32}$/);
    expect((await call(env, first.eyes)).headers.get("Content-Type")).toBe("image/webp");

    const list = (await (await call(env, "/api/admin/whose-eyes", { headers })).json()) as {
      people: { id: string; photos: { id: string }[] }[];
    };
    expect(list.people.find((p) => p.id === tiwa)?.photos).toHaveLength(2);

    // Over many games, every one of her three photos turns up.
    const extras = await extraPhotos(env, { topics: ["nigerian-music"] });
    const tiwaPerson = WHOSE_EYES_PEOPLE.find((p) => p.id === tiwa)!;
    const shown = new Set<string>();
    for (let seed = 1; seed <= 60; seed++)
      shown.add(withPictures([tiwaPerson], extras, seed)[0]!.eyes);
    expect(shown.size).toBe(3);
    expect(shown.has(tiwaPerson.eyes)).toBe(true);
    // An added photo has no credit; her own keeps hers.
    const other = withPictures([tiwaPerson], extras, 1)[0]!;
    if (other.eyes !== tiwaPerson.eyes) expect(other.credit.author).toBe("");

    // Removing one leaves the other.
    const gone = await call(env, `/api/admin/whose-eyes/photos/${first.id}`, {
      method: "DELETE",
      headers,
    });
    expect(gone.status).toBe(204);
    expect((await call(env, first.eyes)).status).toBe(404);
    expect((await extraPhotos(env, { personId: tiwa })).get(tiwa)).toHaveLength(1);
  });

  it("moves an upload and its photos to another category, unless a name clashes there", async () => {
    const { env, headers } = await adminEnv();
    const patch = (id: string, topic: unknown) =>
      call(env, `/api/admin/whose-eyes/${id}/category`, {
        method: "PATCH",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ topic }),
      });
    const ada = await personIn<{ id: string }>(await post(env, headers, person()));
    await call(env, `/api/admin/whose-eyes/${ada.id}/photos`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ eyes: WEBP, photo: JPEG }),
    });
    expect((await patch(ada.id, "football")).status).toBe(200);
    expect(await uploadedPeople(env, ["nollywood"])).toEqual([]);
    expect((await uploadedPeople(env, ["football"])).map((p) => p.id)).toEqual([ada.id]);
    expect((await extraPhotos(env, { topics: ["football"] })).get(ada.id)).toHaveLength(1);
    expect((await extraPhotos(env, { topics: ["nollywood"] })).size).toBe(0);

    // Someone with her name is in Nollywood by now, so she can't go back.
    expect((await post(env, headers, person())).status).toBe(201);
    const back = await patch(ada.id, "nollywood");
    expect(back.status).toBe(409);
    expect(await errorOf(back)).toContain("Ada Test-Star’s names in Movies & TV");
    expect((await patch(ada.id, "nowhere")).status).toBe(400);
    expect((await patch(ada.id, 7)).status).toBe(400);
    expect((await patch("whose-eyes-up-nobody", "football")).status).toBe(404);
  });

  it("says whose the photos are, on a page of their own", async () => {
    const { env } = await adminEnv();
    const response = await call(env, "/api/whose-eyes/credits");
    const { credits } = (await response.json()) as { credits: Record<string, string>[] };
    const asked = WHOSE_EYES_PEOPLE.filter((p) => p.credit.author);
    expect(credits).toHaveLength(asked.length);
    expect(credits).toContainEqual({ name: asked[0]!.name, ...asked[0]!.credit });
  });

  it("leaves a starter person out while an admin's own entry for them is in the category", async () => {
    const { env } = await adminEnv();
    const shipped = WHOSE_EYES_PEOPLE.find((p) => p.id === "whose-eyes-music-tiwa-savage")!;
    const add = (id: string, topic: string) =>
      env.DB.prepare(
        `INSERT INTO whose_eyes_people
          (id, topic, name, answers, author, license, license_url, source, eyes_key, eyes, eyes_type,
           photo_key, photo, photo_type, created_at, created_by)
         VALUES (?1, ?2, 'Tiwa', '["Tiwa","tiwa savage"]', '', '', '', '', ?1 || 'e', x'00',
           'image/webp', ?1 || 'p', x'00', 'image/webp', 1, 'boss')`,
      )
        .bind(id, topic)
        .run();
    const isIn = async () => (await starterPeople(env)).some((p) => p.id === shipped.id);
    await add("a", "football");
    expect(await isIn()).toBe(true);
    await add("b", shipped.topic);
    expect(await isIn()).toBe(false);
  });

  it("moves a starter person and resizes their first photo, for games too", async () => {
    const { env, headers } = await adminEnv();
    const tiwa = "whose-eyes-music-tiwa-savage";
    const shipped = WHOSE_EYES_PEOPLE.find((p) => p.id === tiwa)!;
    const send = (path: string, method: string, body?: unknown) =>
      call(env, `/api/admin/whose-eyes/${path}`, {
        method,
        headers: { ...headers, "Content-Type": "application/json" },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    const now = async () => (await starterPeople(env)).find((p) => p.id === tiwa)!;
    const made = (await (await send("categories", "POST", { name: "Legends" })).json()) as {
      id: string;
    };
    await send(`${tiwa}/photos`, "POST", { eyes: WEBP, photo: JPEG });

    // The eyes alone first: the answer photo and its credit stay as they ship.
    expect((await send(`${tiwa}/photo`, "PATCH", { eyes: WEBP })).status).toBe(200);
    const resized = await now();
    expect(resized).toEqual({ ...shipped, eyes: resized.eyes });
    expect((await call(env, resized.eyes)).headers.get("Content-Type")).toBe("image/webp");

    expect((await send(`${tiwa}/category`, "PATCH", { topic: made.id })).status).toBe(200);
    expect((await send(`${tiwa}/photo`, "PATCH", { eyes: WEBP, photo: JPEG })).status).toBe(200);
    const both = await now();
    expect(both.topic).toBe(made.id);
    expect((await call(env, both.photo)).headers.get("Content-Type")).toBe("image/jpeg");
    expect((await call(env, resized.eyes)).status).toBe(404);
    expect((await extraPhotos(env, { topics: [made.id] })).get(tiwa)).toHaveLength(1);

    // She fills the category for hosts, and it can't be deleted from under her.
    const picks = (await (await call(env, "/api/whose-eyes/categories")).json()) as {
      categories: { id: string }[];
    };
    expect(picks.categories.map((c) => c.id)).toContain(made.id);
    expect((await send(`categories/${made.id}`, "DELETE")).status).toBe(409);
    expect((await send(`${tiwa}/category`, "PATCH", { topic: shipped.topic })).status).toBe(200);
    expect((await send(`categories/${made.id}`, "DELETE")).status).toBe(204);
  });

  it("adds photos to an upload, and they go when the person does", async () => {
    const { env, headers } = await adminEnv();
    const someone = await personIn<{ id: string }>(await post(env, headers, person()));
    const added = await call(env, `/api/admin/whose-eyes/${someone.id}/photos`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ eyes: WEBP, photo: JPEG }),
    });
    expect(added.status).toBe(201);
    const photo = (await added.json()) as { eyes: string };
    await call(env, `/api/admin/whose-eyes/${someone.id}`, { method: "DELETE", headers });
    expect((await call(env, photo.eyes)).status).toBe(404);
  });

  it("refuses a photo for someone who isn't in the game", async () => {
    const { env, headers } = await adminEnv();
    const response = await call(env, "/api/admin/whose-eyes/whose-eyes-nobody/photos", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ eyes: WEBP, photo: JPEG }),
    });
    expect(response.status).toBe(404);
  });

  it("is for admins only", async () => {
    const env = { DB: await testDb() } as unknown as Env;
    await addUser(env.DB, "pleb");
    const cookie = (await createSession(env, "pleb", Date.now())).split(";")[0]!;
    const headers = { Cookie: cookie, Origin: "http://localhost" };
    expect((await post(env, headers, person())).status).toBe(403);
    expect((await call(env, "/api/admin/whose-eyes", { headers })).status).toBe(403);
  });

  it("finds name clashes either way round", () => {
    const others = [
      {
        id: "x",
        topic: "football" as const,
        name: "Mikel John Obi",
        answers: ["Mikel John Obi", "Mikel"],
        eyes: "",
        photo: "",
        credit: { author: "", license: "", licenseUrl: "", source: "" },
      },
    ];
    expect(nameClash(["Mikel"], others)).toBe("Mikel John Obi");
    expect(nameClash(["Victor Osimhen", "Osimhen"], others)).toBeNull();
    // Only the very same name is a clash, however it's typed.
    expect(nameClash(["MIKEL "], others)).toBe("Mikel John Obi");
    expect(nameClash(["Mikey", "Mikell"], others)).toBeNull();
  });

  it("lets two people with nearly the same name into one category", async () => {
    const { env, headers } = await adminEnv();
    const add = (name: string, also: string[]) =>
      post(env, headers, person({ topic: "football", name, also }));
    expect((await add("Kevin Durant", ["Kevin", "Durant"])).status).toBe(201);
    const devin = await add("Devin Booker", ["Devin", "Booker"]);
    expect(devin.status).toBe(201);
    expect(((await devin.json()) as { added: string }).added).toBe("person");
    // Nor does a photo of someone go to the person whose name is a letter away.
    for (const name of ["Devin Durant", "Kevon"]) {
      expect(((await (await add(name, [])).json()) as { added: string }).added).toBe("person");
    }
  });
});
