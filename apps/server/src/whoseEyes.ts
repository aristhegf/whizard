import { WHOSE_EYES_PEOPLE } from "@whizard/content";
import {
  WHOSE_EYES_DIFFICULTIES,
  WHOSE_EYES_TOPICS,
  answerKey,
  GENERAL,
  isGeneral,
  isPlaceList,
  seededRng,
  type WhoseEyesDifficulty,
  type WhoseEyesPerson,
  type WhoseEyesTopic,
} from "@whizard/game-core";
import type { StaffPermission } from "@whizard/protocol";
import { z } from "zod";
import { logAdmin, requireStaff } from "./admin";
import {
  WHOSE_EYES_SCOPE,
  countriesSet,
  forgettingCountries,
  savingCountries,
  withCountries,
} from "./countries";
import type { Env } from "./env";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";
import { permissionsOf } from "./sessions";

/**
 * Whose Eyes? people added by admins: each with a strip of their eyes and their whole photo,
 * cropped in the admin's browser and kept in D1. A game draws from these and the starter set
 * that ships with the code. The pictures are served under random keys of their own, unrelated
 * to each other and to the person, so a player's eyes URL says nothing about who it is.
 */

/** Every permission that needs the list of people. */
const ANY = [
  "whose-eyes:photos",
  "whose-eyes:categories",
  "whose-eyes:rename",
  "whose-eyes:difficulty",
  "whose-eyes:country",
  "whose-eyes:move",
  "whose-eyes:names",
  "whose-eyes:remove",
] as const satisfies StaffPermission[];

const NO_STORE = { "Cache-Control": "no-store" };
export const PICTURE_PATH = "/api/whose-eyes/pictures/";
const KEY = /^[0-9a-f]{32}$/;

/** A cropped eyes strip (800 by 240) is well under this; a 640 by 800 photo too. */
export const EYES_MAX_BYTES = 80 * 1024;
export const PHOTO_MAX_BYTES = 300 * 1024;
const NAME_MAX = 60;
const ANSWERS_MAX = 12;

const randomKey = () =>
  [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

/** The picture types a browser's canvas makes, told apart by their first bytes. */
export function pictureType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}

interface PersonRow {
  id: string;
  topic: string;
  name: string;
  answers: string;
  author: string;
  license: string;
  license_url: string;
  source: string;
  eyes_key: string;
  photo_key: string;
}

const COLUMNS =
  "id, topic, name, answers, author, license, license_url, source, eyes_key, photo_key";

function personOf(row: PersonRow): WhoseEyesPerson {
  return {
    id: `whose-eyes-up-${row.id}`,
    topic: row.topic as WhoseEyesTopic,
    name: row.name,
    answers: JSON.parse(row.answers) as string[],
    eyes: PICTURE_PATH + row.eyes_key,
    photo: PICTURE_PATH + row.photo_key,
    credit: {
      author: row.author,
      license: row.license,
      licenseUrl: row.license_url,
      source: row.source,
    },
  };
}

/** `IN (…)` for these categories; none means every one, as in a game on Auto. */
const inTopics = (topics: readonly string[]) =>
  topics.length === 0 ? "" : `WHERE topic IN (${topics.map(() => "?").join(", ")})`;

/** The people added to these categories, for a game to draw from with the starter set. */
export async function uploadedPeople(
  env: Env,
  topics: readonly string[],
): Promise<WhoseEyesPerson[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT ${COLUMNS} FROM whose_eyes_people ${inTopics(topics)}`,
    )
      .bind(...topics)
      .all<PersonRow>();
    return results.map(personOf);
  } catch (error) {
    // A game still starts with the starter set if D1 can't be read.
    console.error("whose eyes people", error);
    return [];
  }
}

/**
 * The starter set as it stands: with the categories and first photos admins have changed since,
 * and without anyone an admin had already added to the same category, whose own entry stays.
 */
export async function starterPeople(env: Env): Promise<WhoseEyesPerson[]> {
  const [starters, uploads] = await Promise.all([changedStarters(env), uploadedPeople(env, [])]);
  return starters.filter(
    (p) =>
      !samePerson(
        p.name,
        uploads.filter((u) => u.topic === p.topic),
      ),
  );
}

async function changedStarters(env: Env): Promise<WhoseEyesPerson[]> {
  try {
    const { results } = await env.DB.prepare(
      "SELECT person_id, topic, eyes_key, photo_key FROM whose_eyes_starters",
    ).all<{
      person_id: string;
      topic: string | null;
      eyes_key: string | null;
      photo_key: string | null;
    }>();
    const changed = new Map(results.map((r) => [r.person_id, r]));
    return WHOSE_EYES_PEOPLE.map((person) => {
      const to = changed.get(person.id);
      if (!to) return person;
      return {
        ...person,
        topic: (to.topic ?? person.topic) as WhoseEyesTopic,
        eyes: to.eyes_key ? PICTURE_PATH + to.eyes_key : person.eyes,
        photo: to.photo_key ? PICTURE_PATH + to.photo_key : person.photo,
      };
    });
  } catch (error) {
    // A game still starts, with the set as it ships, if D1 can't be read.
    console.error("whose eyes starters", error);
    return [...WHOSE_EYES_PEOPLE];
  }
}

/** Everyone in one category, starter set and uploads together. */
async function peopleIn(env: Env, topic: string): Promise<WhoseEyesPerson[]> {
  const [starters, uploads] = await Promise.all([starterPeople(env), uploadedPeople(env, [topic])]);
  return [...starters.filter((p) => p.topic === topic), ...uploads];
}

/** The difficulties set so far, by person id, for the starter set and uploads alike. */
async function difficulties(env: Env): Promise<Map<string, WhoseEyesDifficulty>> {
  try {
    const { results } = await env.DB.prepare(
      "SELECT person_id, difficulty FROM whose_eyes_difficulty",
    ).all<{ person_id: string; difficulty: WhoseEyesDifficulty }>();
    return new Map(results.map((r) => [r.person_id, r.difficulty]));
  } catch (error) {
    // A game still starts, with everyone as if theirs hadn't been set.
    console.error("whose eyes difficulty", error);
    return new Map();
  }
}

/** These people with the difficulty each has been given, if any. */
export async function withDifficulty<P extends WhoseEyesPerson>(
  env: Env,
  people: readonly P[],
): Promise<P[]> {
  const set = await difficulties(env);
  return people.map((p) => {
    const difficulty = set.get(p.id);
    return difficulty ? { ...p, difficulty } : p;
  });
}

/** These people with the countries they're for as things stand. */
export async function withPersonCountries<P extends WhoseEyesPerson>(
  env: Env,
  people: readonly P[],
): Promise<P[]> {
  const set = await countriesSet(env, WHOSE_EYES_SCOPE);
  return people.map((p) => {
    const countries = set.get(p.id);
    return countries ? withCountries(p, countries) : p;
  });
}

/** `GET /api/whose-eyes/pictures/:key`: an uploaded strip of eyes or whole photo. */
export async function getWhoseEyesPicture({ env, params }: RequestContext): Promise<Response> {
  const key = params[0] ?? "";
  if (!KEY.test(key)) throw new HttpError(404, "not_found", "No such picture.");
  // A person's own pictures, one of the photos added to them later, or a starter's resized one.
  const row = await env.DB.prepare(
    `SELECT CASE WHEN eyes_key = ?1 THEN eyes ELSE photo END AS data,
            CASE WHEN eyes_key = ?1 THEN eyes_type ELSE photo_type END AS type
       FROM whose_eyes_people WHERE eyes_key = ?1 OR photo_key = ?1
     UNION ALL
     SELECT CASE WHEN eyes_key = ?1 THEN eyes ELSE photo END AS data,
            CASE WHEN eyes_key = ?1 THEN eyes_type ELSE photo_type END AS type
       FROM whose_eyes_photos WHERE eyes_key = ?1 OR photo_key = ?1
     UNION ALL
     SELECT CASE WHEN eyes_key = ?1 THEN eyes ELSE photo END AS data,
            CASE WHEN eyes_key = ?1 THEN eyes_type ELSE photo_type END AS type
       FROM whose_eyes_starters WHERE eyes_key = ?1 OR photo_key = ?1
     LIMIT 1`,
  )
    .bind(key)
    .first<{ data: ArrayBuffer | Uint8Array | number[]; type: string }>();
  if (!row) throw new HttpError(404, "not_found", "No such picture.");
  const data = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data);
  return new Response(data, {
    headers: {
      "Content-Type": row.type,
      // A picture never changes under its key; a new one gets a new key.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** A photo added to a person after they were: their eyes and the reveal photo, by URL. */
export interface WhoseEyesExtraPhoto {
  id: string;
  eyes: string;
  photo: string;
}

/** The photos added to people, by person id: everyone in some categories (none: in all), or one person. */
export async function extraPhotos(
  env: Env,
  where: { topics: readonly string[] } | { personId: string },
): Promise<Map<string, WhoseEyesExtraPhoto[]>> {
  const byPerson = new Map<string, WhoseEyesExtraPhoto[]>();
  try {
    const sql = "SELECT id, person_id, eyes_key, photo_key FROM whose_eyes_photos";
    const statement =
      "topics" in where
        ? env.DB.prepare(`${sql} ${inTopics(where.topics)} ORDER BY created_at`).bind(
            ...where.topics,
          )
        : env.DB.prepare(`${sql} WHERE person_id = ? ORDER BY created_at`).bind(where.personId);
    const { results } = await statement.all<{
      id: string;
      person_id: string;
      eyes_key: string;
      photo_key: string;
    }>();
    for (const row of results) {
      const list = byPerson.get(row.person_id) ?? [];
      list.push({
        id: row.id,
        eyes: PICTURE_PATH + row.eyes_key,
        photo: PICTURE_PATH + row.photo_key,
      });
      byPerson.set(row.person_id, list);
    }
  } catch (error) {
    // A game still starts with everyone's own photo if D1 can't be read.
    console.error("whose eyes photos", error);
  }
  return byPerson;
}

/**
 * Each drawn person with one of their photos, picked at random from their own and any added
 * since, so the same face comes round looking different. Added photos carry no credit.
 */
export function withPictures(
  people: readonly WhoseEyesPerson[],
  extras: ReadonlyMap<string, readonly WhoseEyesExtraPhoto[]>,
  seed: number,
): WhoseEyesPerson[] {
  const rng = seededRng(seed);
  return people.map((person) => {
    const more = extras.get(person.id) ?? [];
    const pick = Math.floor(rng() * (more.length + 1));
    if (pick === 0) return person;
    const photo = more[pick - 1]!;
    return {
      ...person,
      eyes: photo.eyes,
      photo: photo.photo,
      credit: { author: "", license: "", licenseUrl: "", source: "" },
    };
  });
}

/** One row of the admin list: a starter's names can't be changed or taken out, an upload's can. */
export interface AdminWhoseEyesPerson extends WhoseEyesPerson {
  starter: boolean;
  /** Photos added to them since: a game picks from these and their own. */
  photos: WhoseEyesExtraPhoto[];
}

/** A category: one that ships with the code, or (`custom`) one made on the photo page. */
export interface WhoseEyesCategory {
  id: string;
  name: string;
  custom: boolean;
}

/**
 * Every category, the shipped ones first and then the rest, oldest first. A row with a shipped
 * one's id holds the name it was given since.
 */
export async function allCategories(env: Env): Promise<WhoseEyesCategory[]> {
  const { results } = await env.DB.prepare(
    "SELECT id, name FROM whose_eyes_categories ORDER BY created_at, id",
  ).all<{ id: string; name: string }>();
  const shipped = new Set<string>(WHOSE_EYES_TOPICS.map((t) => t.id));
  return [
    ...WHOSE_EYES_TOPICS.map((t) => ({
      id: t.id,
      name: results.find((c) => c.id === t.id)?.name ?? t.name,
      custom: false,
    })),
    ...results.filter((c) => !shipped.has(c.id)).map((c) => ({ ...c, custom: true })),
  ];
}

/**
 * `GET /api/whose-eyes/categories`: what a host can pick, which is each with someone in it. One
 * with nobody General in it says which countries it's for, so others aren't offered it.
 */
export async function getWhoseEyesCategories({ env }: RequestContext): Promise<Response> {
  const [categories, starters, uploads] = await Promise.all([
    allCategories(env),
    starterPeople(env),
    uploadedPeople(env, []),
  ]);
  const filled = new Map<string, { general: boolean; countries: Set<string> }>();
  for (const p of await withPersonCountries(env, [...starters, ...uploads])) {
    const so = filled.get(p.topic) ?? { general: false, countries: new Set() };
    if (isGeneral(p)) so.general = true;
    p.countries?.forEach((c) => c !== GENERAL && so.countries.add(c));
    filled.set(p.topic, so);
  }
  return Response.json(
    {
      categories: categories.flatMap(({ id, name }) => {
        const so = filled.get(id);
        return so ? [{ id, name, ...(!so.general && { countries: [...so.countries] }) }] : [];
      }),
    },
    { headers: NO_STORE },
  );
}

/** `GET /api/whose-eyes/credits`: whose each photo is, for the licences that ask for it. */
export async function getWhoseEyesCredits(): Promise<Response> {
  const credits = WHOSE_EYES_PEOPLE.filter((p) => p.credit.author)
    .map(({ name, credit }) => ({ name, ...credit }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return Response.json({ credits }, { headers: { "Cache-Control": "public, max-age=3600" } });
}

const CATEGORY_NAME_MAX = 30;
const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the category a name.")
    .max(CATEGORY_NAME_MAX, `Category names can be up to ${CATEGORY_NAME_MAX} characters.`),
});

/** The name sent for a category, tidied up. Refused if another one of these has it. */
async function categoryName(request: Request, others: WhoseEyesCategory[]): Promise<string> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "bad_request", "That wasn’t valid JSON.");
  }
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, "invalid_category", parsed.error.issues[0]?.message ?? "Check it.");
  }
  const name = parsed.data.name.replace(/\s+/g, " ");
  if (others.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    throw new HttpError(409, "category_exists", "There’s already a category with that name.");
  }
  return name;
}

/** `POST /api/admin/whose-eyes/categories` with `{ name }`: a new, empty category. */
export async function addWhoseEyesCategory(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:categories");
  const { env } = context;
  const known = await allCategories(env);
  const name = await categoryName(context.request, known);
  // The id comes from the name; one without Latin letters or digits gets a random one.
  const slug =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || randomKey().slice(0, 8);
  let id = slug;
  for (let n = 2; id === "mixed" || known.some((c) => c.id === id); n++) id = `${slug}-${n}`;
  const db = env.DB;
  await db.batch([
    db
      .prepare(
        "INSERT INTO whose_eyes_categories (id, name, created_at, created_by) VALUES (?, ?, ?, ?)",
      )
      .bind(id, name, Date.now(), user.id),
    logAdmin(db, user.id, "whose-eyes:category-add", name),
  ]);
  return Response.json({ id, name, custom: true } satisfies WhoseEyesCategory, {
    status: 201,
    headers: NO_STORE,
  });
}

/** `PATCH /api/admin/whose-eyes/categories/:id` with `{ name }`: renames any category. */
export async function renameWhoseEyesCategory(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:rename");
  const id = decodeURIComponent(context.params[0] ?? "");
  const known = await allCategories(context.env);
  const category = known.find((c) => c.id === id);
  if (!category) throw new HttpError(404, "not_found", "That category isn’t there any more.");
  const others = known.filter((c) => c.id !== id);
  const name = await categoryName(context.request, others);
  if (name !== category.name) {
    const db = context.env.DB;
    await db.batch([
      // The id stays, so the people in it and rooms already playing it aren't touched.
      db
        .prepare(
          `INSERT INTO whose_eyes_categories (id, name, created_at, created_by)
           VALUES (?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name`,
        )
        .bind(id, name, Date.now(), user.id),
      logAdmin(db, user.id, "whose-eyes:category-rename", `“${category.name}” to “${name}”`),
    ]);
  }
  return Response.json({ ...category, name } satisfies WhoseEyesCategory, { headers: NO_STORE });
}

/** `DELETE /api/admin/whose-eyes/categories/:id`: an added category, once nobody is in it. */
export async function deleteWhoseEyesCategory(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:remove");
  const id = decodeURIComponent(context.params[0] ?? "");
  const db = context.env.DB;
  const category = (await allCategories(context.env)).find((c) => c.id === id && c.custom);
  if (!category) throw new HttpError(404, "not_found", "That category isn’t one that was added.");
  const { meta } = await db
    .prepare(
      `DELETE FROM whose_eyes_categories
        WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM whose_eyes_people WHERE topic = ?1)
          AND NOT EXISTS (SELECT 1 FROM whose_eyes_starters WHERE topic = ?1)`,
    )
    .bind(id)
    .run();
  if (!meta.changes) {
    throw new HttpError(409, "not_empty", "Take the people out of that category first.");
  }
  await logAdmin(db, user.id, "whose-eyes:category-delete", category.name).run();
  return new Response(null, { status: 204, headers: NO_STORE });
}

/** `GET /api/admin/whose-eyes`: every person in every topic, starter set and uploads. */
export async function listWhoseEyes(context: RequestContext): Promise<Response> {
  await requireStaff(context, ...ANY);
  const { results } = await context.env.DB.prepare(
    `SELECT ${COLUMNS} FROM whose_eyes_people ORDER BY created_at`,
  ).all<PersonRow>();
  const extras = await extraPhotos(context.env, { topics: [] });
  const people: AdminWhoseEyesPerson[] = [
    ...(await starterPeople(context.env)).map((p) => ({ ...p, starter: true })),
    ...results.map((row) => ({ ...personOf(row), starter: false })),
  ].map((p) => ({ ...p, photos: extras.get(p.id) ?? [] }));
  return Response.json(
    {
      topics: await allCategories(context.env),
      people: await withPersonCountries(context.env, await withDifficulty(context.env, people)),
    },
    { headers: NO_STORE },
  );
}

const countriesSchema = z.array(z.string()).refine(isPlaceList, "Pick countries from the list.");

const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, message);

const uploadSchema = z.object({
  topic: z.string("Pick a category."),
  name: text(NAME_MAX, `Give their name, up to ${NAME_MAX} characters.`),
  /** Other names that count, besides `name`. */
  also: z
    .array(text(NAME_MAX, `Other names can be up to ${NAME_MAX} characters.`))
    .max(ANSWERS_MAX),
  /** Used from those who may set it; left out, it stays as it is. */
  difficulty: z.enum(WHOSE_EYES_DIFFICULTIES).optional(),
  /** Where a new person is known; none is General. Not used for someone already in. */
  countries: countriesSchema.optional(),
  /** Base64 of the cropped pictures, JPEG or WebP. */
  eyes: z.base64("The eyes picture didn’t come through."),
  photo: z.base64("The photo didn’t come through."),
});

function decodePicture(base64: string, max: number, what: string): [Uint8Array, string] {
  const binary = atob(base64);
  if (binary.length === 0) throw new HttpError(400, "bad_picture", `The ${what} is empty.`);
  if (binary.length > max) {
    throw new HttpError(
      413,
      "too_large",
      `The ${what} is too big. Keep it under ${max / 1024} KB.`,
    );
  }
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const type = pictureType(bytes);
  if (!type) throw new HttpError(415, "bad_picture", `The ${what} isn’t a JPEG or WebP picture.`);
  return [bytes, type];
}

/**
 * Whose name one of these already is, if anyone's: the same letters, whatever the case, accents
 * and spaces. One that's only close is fine ("Devin" and
 * "Kevin"), as a game only takes a name spelt right.
 */
export function nameClash(
  answers: readonly string[],
  others: readonly WhoseEyesPerson[],
): string | null {
  const keys = new Set(answers.map(answerKey).filter(Boolean));
  return others.find((other) => other.answers.some((a) => keys.has(answerKey(a))))?.name ?? null;
}

/**
 * Who a new person's name already belongs to in the category, if anyone: it's one of theirs. A
 * photo for them goes to that person.
 */
export function samePerson(
  name: string,
  others: readonly WhoseEyesPerson[],
): WhoseEyesPerson | null {
  const key = answerKey(name);
  if (!key) return null;
  return others.find((other) => other.answers.some((a) => answerKey(a) === key)) ?? null;
}

/** Stores another photo of someone already in, starter set or upload. */
async function insertPhoto(
  env: Env,
  userId: string,
  person: WhoseEyesPerson,
  [eyes, eyesType]: [Uint8Array, string],
  [photo, photoType]: [Uint8Array, string],
): Promise<WhoseEyesExtraPhoto> {
  const id = randomKey().slice(0, 16);
  const [eyesKey, photoKey] = [randomKey(), randomKey()];
  const db = env.DB;
  await db.batch([
    db
      .prepare(
        `INSERT INTO whose_eyes_photos
          (id, person_id, topic, eyes_key, eyes, eyes_type, photo_key, photo, photo_type,
           created_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        person.id,
        person.topic,
        eyesKey,
        eyes,
        eyesType,
        photoKey,
        photo,
        photoType,
        Date.now(),
        userId,
      ),
    logAdmin(db, userId, "whose-eyes:photo-add", `${person.id}/${id}`),
  ]);
  return { id, eyes: PICTURE_PATH + eyesKey, photo: PICTURE_PATH + photoKey };
}

/** `POST /api/admin/whose-eyes`: adds a person with their two cropped pictures. */
export async function addWhoseEyes(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:photos");
  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    throw new HttpError(400, "bad_request", "That wasn’t valid JSON.");
  }
  const parsed = uploadSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, "invalid_person", parsed.error.issues[0]?.message ?? "Check it.");
  }
  const input = parsed.data;
  const answers = [input.name, ...input.also.filter((a) => a !== input.name)];
  const [eyes, eyesType] = decodePicture(input.eyes, EYES_MAX_BYTES, "eyes picture");
  const [photo, photoType] = decodePicture(input.photo, PHOTO_MAX_BYTES, "photo");

  const { env } = context;
  if (!(await allCategories(env)).some((c) => c.id === input.topic)) {
    throw new HttpError(400, "unknown_category", "That category isn’t there any more.");
  }
  const others = await peopleIn(env, input.topic);
  const pictures: [[Uint8Array, string], [Uint8Array, string]] = [
    [eyes, eyesType],
    [photo, photoType],
  ];

  // Someone already in: the photo goes to them, and any new names with it from those who may change names.
  const same = samePerson(input.name, others);
  const difficulty = permissionsOf(user).includes("whose-eyes:difficulty")
    ? input.difficulty
    : undefined;
  if (same) {
    const added = await insertPhoto(env, user.id, same, ...pictures);
    if (difficulty) await env.DB.batch(savingDifficulty(env, user.id, same.id, difficulty));
    let person: WhoseEyesPerson = same;
    if (permissionsOf(user).includes("whose-eyes:names") && same.id.startsWith("whose-eyes-up-")) {
      const rest = others.filter((o) => o.id !== same.id);
      const fresh = answers.filter((a) => !nameClash([a], [same, ...rest]));
      if (fresh.length > 0)
        person = await saveAnswers(env, user.id, same, [...same.answers, ...fresh]);
    }
    return Response.json(
      {
        added: "photo",
        person: { ...person, starter: !same.id.startsWith("whose-eyes-up-") },
        photo: added,
      },
      { status: 201, headers: NO_STORE },
    );
  }

  const clash = clashOf(answers, others);
  if (clash) {
    throw new HttpError(
      409,
      "name_clash",
      `“${clash.answer}” is already one of ${clash.person}’s names in this category. Leave it out.`,
    );
  }

  const id = randomKey().slice(0, 16);
  const db = env.DB;
  await db.batch([
    db
      .prepare(
        `INSERT INTO whose_eyes_people
          (id, topic, name, answers, author, license, license_url, source,
           eyes_key, eyes, eyes_type, photo_key, photo, photo_type, created_at, created_by)
         VALUES (?, ?, ?, ?, '', '', '', '', ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.topic,
        input.name,
        JSON.stringify(answers),
        randomKey(),
        eyes,
        eyesType,
        randomKey(),
        photo,
        photoType,
        Date.now(),
        user.id,
      ),
    logAdmin(db, user.id, "whose-eyes:add", id),
    ...(difficulty ? savingDifficulty(env, user.id, `whose-eyes-up-${id}`, difficulty) : []),
    ...(input.countries?.length
      ? [savingPersonCountries(env, user.id, `whose-eyes-up-${id}`, input.countries)]
      : []),
  ]);
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM whose_eyes_people WHERE id = ?`)
    .bind(id)
    .first<PersonRow>();
  return Response.json(
    {
      added: "person",
      person: {
        ...withCountries(personOf(row!), input.countries ?? []),
        starter: false,
        photos: [],
      },
    },
    { status: 201, headers: NO_STORE },
  );
}

/** Which of these names is someone else’s in the topic, and whose it is, if any. */
export function clashOf(
  answers: readonly string[],
  others: readonly WhoseEyesPerson[],
): { answer: string; person: string } | null {
  for (const answer of answers) {
    const person = nameClash([answer], others);
    if (person) return { answer, person };
  }
  return null;
}

/** Saves an uploaded person's name and accepted names, and gives them back as games see them. */
async function saveAnswers(
  env: Env,
  userId: string,
  person: WhoseEyesPerson,
  answers: string[],
  name = person.name,
): Promise<WhoseEyesPerson> {
  const id = person.id.slice("whose-eyes-up-".length);
  const db = env.DB;
  await db.batch([
    db
      .prepare("UPDATE whose_eyes_people SET name = ?, answers = ? WHERE id = ?")
      .bind(name, JSON.stringify(answers), id),
    logAdmin(db, userId, "whose-eyes:names", id),
  ]);
  return { ...person, name, answers };
}

/** The statements that give someone a difficulty, or take it away (null). */
function savingDifficulty(
  env: Env,
  userId: string,
  personId: string,
  difficulty: WhoseEyesDifficulty | null,
): D1PreparedStatement[] {
  const db = env.DB;
  return [
    difficulty
      ? db
          .prepare(
            `INSERT INTO whose_eyes_difficulty (person_id, difficulty, set_at, set_by)
             VALUES (?, ?, ?, ?)
             ON CONFLICT (person_id) DO UPDATE
               SET difficulty = excluded.difficulty, set_at = excluded.set_at,
                   set_by = excluded.set_by`,
          )
          .bind(personId, difficulty, Date.now(), userId)
      : db.prepare("DELETE FROM whose_eyes_difficulty WHERE person_id = ?").bind(personId),
    logAdmin(db, userId, "whose-eyes:difficulty", `${personId}/${difficulty ?? "none"}`),
  ];
}

const difficultySchema = z.object({ difficulty: z.enum(WHOSE_EYES_DIFFICULTIES).nullable() });

/** `PATCH /api/admin/whose-eyes/:id/difficulty` with `{ difficulty }`: anyone's, null to unset. */
export async function setWhoseEyesDifficulty(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:difficulty");
  const { env } = context;
  const person = await personById(env, decodeURIComponent(context.params[0] ?? ""));
  if (!person) throw new HttpError(404, "not_found", "That person isn’t in Whose Eyes?.");
  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    throw new HttpError(400, "bad_request", "That wasn’t valid JSON.");
  }
  const parsed = difficultySchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "invalid_difficulty", "Pick a difficulty.");
  await env.DB.batch(savingDifficulty(env, user.id, person.id, parsed.data.difficulty));
  return Response.json({ difficulty: parsed.data.difficulty }, { headers: NO_STORE });
}

const savingPersonCountries = (env: Env, userId: string, id: string, countries: string[]) =>
  savingCountries(env.DB, { id, scope: WHOSE_EYES_SCOPE, countries }, userId);

/** `PATCH /api/admin/whose-eyes/:id/countries` with `{ countries }`: anyone's. None
 * is General; "general" beside some is both. */
export async function setWhoseEyesCountries(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:country");
  const { env } = context;
  const person = await personById(env, decodeURIComponent(context.params[0] ?? ""));
  if (!person) throw new HttpError(404, "not_found", "That person isn’t in Whose Eyes?.");
  const { countries } = await readJson(context.request, z.object({ countries: countriesSchema }));
  await env.DB.batch([
    savingPersonCountries(env, user.id, person.id, countries),
    logAdmin(env.DB, user.id, "whose-eyes:country", person.id),
  ]);
  return Response.json({ countries }, { headers: NO_STORE });
}

const moveSchema = z.object({ topic: z.string() });

/** `PATCH /api/admin/whose-eyes/:id/category` with `{ topic }`: moves anyone to another category. */
export async function moveWhoseEyes(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:move");
  const { env } = context;
  const person = await personById(env, decodeURIComponent(context.params[0] ?? ""));
  if (!person) throw new HttpError(404, "not_found", "That person isn’t in Whose Eyes?.");
  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    throw new HttpError(400, "bad_request", "That wasn’t valid JSON.");
  }
  const parsed = moveSchema.safeParse(body);
  const to = parsed.success
    ? (await allCategories(env)).find((c) => c.id === parsed.data.topic)
    : undefined;
  if (!to) throw new HttpError(400, "unknown_category", "That category isn’t there any more.");
  if (to.id === person.topic) return Response.json({ topic: to.id }, { headers: NO_STORE });

  // A name typed in full has to belong to one person in a category.
  const clash = clashOf(person.answers, await peopleIn(env, to.id));
  if (clash) {
    throw new HttpError(
      409,
      "name_clash",
      `“${clash.answer}” is already one of ${clash.person}’s names in ${to.name}.`,
    );
  }
  const db = env.DB;
  await db.batch([
    person.id.startsWith("whose-eyes-up-")
      ? db
          .prepare("UPDATE whose_eyes_people SET topic = ? WHERE id = ?")
          .bind(to.id, person.id.slice("whose-eyes-up-".length))
      : db
          .prepare(
            `INSERT INTO whose_eyes_starters (person_id, topic) VALUES (?, ?)
             ON CONFLICT (person_id) DO UPDATE SET topic = excluded.topic`,
          )
          .bind(person.id, to.id),
    // Their added photos are looked up by category too.
    db.prepare("UPDATE whose_eyes_photos SET topic = ? WHERE person_id = ?").bind(to.id, person.id),
    logAdmin(db, user.id, "whose-eyes:move", `${person.id}/${to.id}`),
  ]);
  return Response.json({ topic: to.id }, { headers: NO_STORE });
}

const namesSchema = z.object({
  /** The display name, when changing it too. */
  name: text(NAME_MAX, `Give their name, up to ${NAME_MAX} characters.`).optional(),
  /** Every other name that counts, besides the display name, replacing the ones before. */
  also: z
    .array(text(NAME_MAX, `Other names can be up to ${NAME_MAX} characters.`))
    .max(ANSWERS_MAX, `Up to ${ANSWERS_MAX} other names.`)
    .optional(),
});

/** `PATCH /api/admin/whose-eyes/:id`: an uploaded person's name and/or other names. */
export async function updateWhoseEyesNames(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:names");
  const { env } = context;
  const personId = decodeURIComponent(context.params[0] ?? "");
  const person = await personById(env, personId);
  if (!person) throw new HttpError(404, "not_found", "That person isn’t in Whose Eyes?.");
  if (!personId.startsWith("whose-eyes-up-")) {
    throw new HttpError(403, "starter", "The starter set’s names ship with the site.");
  }
  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    throw new HttpError(400, "bad_request", "That wasn’t valid JSON.");
  }
  const parsed = namesSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, "invalid_names", parsed.error.issues[0]?.message ?? "Check them.");
  }
  if (parsed.data.name === undefined && parsed.data.also === undefined) {
    throw new HttpError(400, "invalid_names", "Give a name or other names to save.");
  }
  const name = parsed.data.name ?? person.name;
  const also = [...new Set(parsed.data.also ?? person.answers.slice(1))].filter((a) => a !== name);
  const answers = [name, ...also];
  const others = (await peopleIn(env, person.topic)).filter((o) => o.id !== person.id);
  const clash = clashOf(answers, others);
  if (clash) {
    throw new HttpError(
      409,
      "name_clash",
      `“${clash.answer}” is already one of ${clash.person}’s names in this category.`,
    );
  }
  const saved = await saveAnswers(env, user.id, person, answers, name);
  return Response.json(saved, { headers: NO_STORE });
}

const photoSchema = z.object({
  /** Base64 of the cropped pictures, JPEG or WebP. */
  eyes: z.base64("The eyes picture didn’t come through."),
  photo: z.base64("The photo didn’t come through."),
});

/** The person a photo is being added to: in the starter set, or an upload. */
async function personById(env: Env, id: string): Promise<WhoseEyesPerson | null> {
  if (!id.startsWith("whose-eyes-up-")) {
    return (await starterPeople(env)).find((p) => p.id === id) ?? null;
  }
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM whose_eyes_people WHERE id = ?`)
    .bind(id.slice("whose-eyes-up-".length))
    .first<PersonRow>();
  return row ? personOf(row) : null;
}

/** `POST /api/admin/whose-eyes/:personId/photos`: another photo of someone already in. */
export async function addWhoseEyesPhoto(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:photos");
  const { env } = context;
  const person = await personById(env, decodeURIComponent(context.params[0] ?? ""));
  if (!person) throw new HttpError(404, "not_found", "That person isn’t in Whose Eyes?.");
  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    throw new HttpError(400, "bad_request", "That wasn’t valid JSON.");
  }
  const parsed = photoSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, "invalid_photo", parsed.error.issues[0]?.message ?? "Check it.");
  }
  const added = await insertPhoto(
    env,
    user.id,
    person,
    decodePicture(parsed.data.eyes, EYES_MAX_BYTES, "eyes picture"),
    decodePicture(parsed.data.photo, PHOTO_MAX_BYTES, "photo"),
  );
  return Response.json(added, { status: 201, headers: NO_STORE });
}

const cropPhotoSchema = z.object({
  /** Base64 of the newly cropped eyes strip, JPEG or WebP. */
  eyes: z.base64("The eyes picture didn’t come through."),
  /** Optional base64 of a newly cropped reveal photo, JPEG or WebP; left out, it stays as is. */
  photo: z.base64("The photo didn’t come through.").optional(),
});

async function parseCropPhoto(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "bad_request", "That wasn’t valid JSON.");
  }
  const parsed = cropPhotoSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, "invalid_photo", parsed.error.issues[0]?.message ?? "Check it.");
  }
  return {
    eyes: decodePicture(parsed.data.eyes, EYES_MAX_BYTES, "eyes picture"),
    photo: parsed.data.photo ? decodePicture(parsed.data.photo, PHOTO_MAX_BYTES, "photo") : null,
  };
}

/** `PATCH /api/admin/whose-eyes/:personId/photo`: replaces the crop of anyone's first photo. */
export async function updateWhoseEyesPrimaryPhoto(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:photos");
  const { env } = context;
  const personId = decodeURIComponent(context.params[0] ?? "");
  const person = await personById(env, personId);
  if (!person) throw new HttpError(404, "not_found", "That person isn’t in Whose Eyes?.");
  const {
    eyes: [eyes, eyesType],
    photo,
  } = await parseCropPhoto(context.request);
  const eyesKey = randomKey();
  const photoKey = photo && randomKey();
  const db = env.DB;
  const upload = personId.startsWith("whose-eyes-up-");
  // A starter's own files ship with the site, so their new pictures get a row that stands in.
  const table = upload ? "whose_eyes_people" : "whose_eyes_starters";
  const where = upload ? "id" : "person_id";
  const rowId = upload ? personId.slice("whose-eyes-up-".length) : personId;
  await db.batch([
    ...(upload
      ? []
      : [
          db
            .prepare("INSERT OR IGNORE INTO whose_eyes_starters (person_id) VALUES (?)")
            .bind(personId),
        ]),
    db
      .prepare(`UPDATE ${table} SET eyes_key = ?, eyes = ?, eyes_type = ? WHERE ${where} = ?`)
      .bind(eyesKey, eyes, eyesType, rowId),
    ...(photo
      ? [
          db
            .prepare(
              `UPDATE ${table} SET photo_key = ?, photo = ?, photo_type = ? WHERE ${where} = ?`,
            )
            .bind(photoKey, photo[0], photo[1], rowId),
        ]
      : []),
    logAdmin(db, user.id, "whose-eyes:photo-crop", `${person.id}/first`),
  ]);
  return Response.json(
    { eyes: PICTURE_PATH + eyesKey, photo: photoKey ? PICTURE_PATH + photoKey : person.photo },
    { headers: NO_STORE },
  );
}

/** `PATCH /api/admin/whose-eyes/photos/:id`: replaces the crop of an added extra photo. */
export async function updateWhoseEyesExtraPhoto(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:photos");
  const id = decodeURIComponent(context.params[0] ?? "");
  const db = context.env.DB;
  const row = await db
    .prepare("SELECT id, person_id, photo_key FROM whose_eyes_photos WHERE id = ?")
    .bind(id)
    .first<{ id: string; person_id: string; photo_key: string }>();
  if (!row) throw new HttpError(404, "not_found", "That photo isn’t there.");
  const {
    eyes: [eyes, eyesType],
    photo,
  } = await parseCropPhoto(context.request);
  const eyesKey = randomKey();
  if (photo) {
    const [photoBytes, photoType] = photo;
    const photoKey = randomKey();
    await db.batch([
      db
        .prepare(
          `UPDATE whose_eyes_photos
              SET eyes_key = ?, eyes = ?, eyes_type = ?, photo_key = ?, photo = ?, photo_type = ?
            WHERE id = ?`,
        )
        .bind(eyesKey, eyes, eyesType, photoKey, photoBytes, photoType, id),
      logAdmin(db, user.id, "whose-eyes:photo-crop", `${row.person_id}/${id}`),
    ]);
    return Response.json(
      { id, eyes: PICTURE_PATH + eyesKey, photo: PICTURE_PATH + photoKey },
      { headers: NO_STORE },
    );
  }
  await db.batch([
    db
      .prepare("UPDATE whose_eyes_photos SET eyes_key = ?, eyes = ?, eyes_type = ? WHERE id = ?")
      .bind(eyesKey, eyes, eyesType, id),
    logAdmin(db, user.id, "whose-eyes:photo-crop", `${row.person_id}/${id}`),
  ]);
  return Response.json(
    { id, eyes: PICTURE_PATH + eyesKey, photo: PICTURE_PATH + row.photo_key },
    { headers: NO_STORE },
  );
}

/** `DELETE /api/admin/whose-eyes/photos/:id`: takes out a photo added to someone. */
export async function deleteWhoseEyesPhoto(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:remove");
  const id = decodeURIComponent(context.params[0] ?? "");
  const db = context.env.DB;
  const result = await db.prepare("DELETE FROM whose_eyes_photos WHERE id = ?").bind(id).run();
  if (!result.meta.changes) throw new HttpError(404, "not_found", "That photo isn’t there.");
  await logAdmin(db, user.id, "whose-eyes:photo-delete", id).run();
  return new Response(null, { status: 204, headers: NO_STORE });
}

/** `DELETE /api/admin/whose-eyes/:id`: takes out a person an admin added. */
export async function deleteWhoseEyes(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "whose-eyes:remove");
  const raw = decodeURIComponent(context.params[0] ?? "");
  const id = raw.replace(/^whose-eyes-up-/, "");
  const db = context.env.DB;
  const result = await db.prepare("DELETE FROM whose_eyes_people WHERE id = ?").bind(id).run();
  if (!result.meta.changes) {
    throw new HttpError(404, "not_found", "That person isn’t in the uploads.");
  }
  // Their added photos, difficulty and countries go with them.
  await db.batch([
    forgettingCountries(db, `whose-eyes-up-${id}`),
    db.prepare("DELETE FROM whose_eyes_photos WHERE person_id = ?").bind(`whose-eyes-up-${id}`),
    db.prepare("DELETE FROM whose_eyes_difficulty WHERE person_id = ?").bind(`whose-eyes-up-${id}`),
    logAdmin(db, user.id, "whose-eyes:delete", id),
  ]);
  return new Response(null, { status: 204, headers: NO_STORE });
}
