import { WHOSE_EYES_PEOPLE } from "@whizard/content";
import {
  WHOSE_EYES_TOPIC_IDS,
  WHOSE_EYES_TOPICS,
  matchesAnswer,
  seededRng,
  type WhoseEyesPerson,
  type WhoseEyesTopic,
} from "@whizard/game-core";
import { z } from "zod";
import { logAdmin, requireAdmin, requireStaff } from "./admin";
import type { Env } from "./env";
import { HttpError, requireSameOrigin, type RequestContext } from "./http";

/**
 * Whose Eyes? people added by admins: each with a strip of their eyes and their whole photo,
 * cropped in the admin's browser and kept in D1. A game draws from these and the starter set
 * that ships with the code. The pictures are served under random keys of their own, unrelated
 * to each other and to the person, so a player's eyes URL says nothing about who it is.
 */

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

/** The people admins added to a topic, for a game to draw from with the starter set. */
export async function uploadedPeople(env: Env, topic: string): Promise<WhoseEyesPerson[]> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT ${COLUMNS} FROM whose_eyes_people WHERE topic = ?`,
    )
      .bind(topic)
      .all<PersonRow>();
    return results.map(personOf);
  } catch (error) {
    // A game still starts with the starter set if D1 can't be read.
    console.error("whose eyes people", error);
    return [];
  }
}

/** `GET /api/whose-eyes/pictures/:key`: an uploaded strip of eyes or whole photo. */
export async function getWhoseEyesPicture({ env, params }: RequestContext): Promise<Response> {
  const key = params[0] ?? "";
  if (!KEY.test(key)) throw new HttpError(404, "not_found", "No such picture.");
  // A person's own pictures, or one of the photos added to them later.
  const row = await env.DB.prepare(
    `SELECT CASE WHEN eyes_key = ?1 THEN eyes ELSE photo END AS data,
            CASE WHEN eyes_key = ?1 THEN eyes_type ELSE photo_type END AS type
       FROM whose_eyes_people WHERE eyes_key = ?1 OR photo_key = ?1
     UNION ALL
     SELECT CASE WHEN eyes_key = ?1 THEN eyes ELSE photo END AS data,
            CASE WHEN eyes_key = ?1 THEN eyes_type ELSE photo_type END AS type
       FROM whose_eyes_photos WHERE eyes_key = ?1 OR photo_key = ?1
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

/** The photos added to people, by person id: every person in a topic, or just one person. */
export async function extraPhotos(
  env: Env,
  where: { topic: string } | { personId: string } | "all",
): Promise<Map<string, WhoseEyesExtraPhoto[]>> {
  const byPerson = new Map<string, WhoseEyesExtraPhoto[]>();
  try {
    const sql = "SELECT id, person_id, eyes_key, photo_key FROM whose_eyes_photos";
    const statement =
      where === "all"
        ? env.DB.prepare(`${sql} ORDER BY created_at`)
        : "topic" in where
          ? env.DB.prepare(`${sql} WHERE topic = ? ORDER BY created_at`).bind(where.topic)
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

/** One row of the admin list: the starter set's people can't be changed, uploads can. */
export interface AdminWhoseEyesPerson extends WhoseEyesPerson {
  starter: boolean;
  /** Photos added to them since: a game picks from these and their own. */
  photos: WhoseEyesExtraPhoto[];
}

/** `GET /api/admin/whose-eyes`: every person in every topic, starter set and uploads. */
export async function listWhoseEyes(context: RequestContext): Promise<Response> {
  await requireStaff(context);
  const { results } = await context.env.DB.prepare(
    `SELECT ${COLUMNS} FROM whose_eyes_people ORDER BY created_at`,
  ).all<PersonRow>();
  const extras = await extraPhotos(context.env, "all");
  const people: AdminWhoseEyesPerson[] = [
    ...WHOSE_EYES_PEOPLE.map((p) => ({ ...p, starter: true })),
    ...results.map((row) => ({ ...personOf(row), starter: false })),
  ].map((p) => ({ ...p, photos: extras.get(p.id) ?? [] }));
  return Response.json({ topics: WHOSE_EYES_TOPICS, people }, { headers: NO_STORE });
}

const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, message);

const uploadSchema = z.object({
  topic: z.enum(WHOSE_EYES_TOPIC_IDS, "Pick a topic."),
  name: text(NAME_MAX, `Give their name, up to ${NAME_MAX} characters.`),
  /** Other names that count, besides `name`. */
  also: z
    .array(text(NAME_MAX, `Other names can be up to ${NAME_MAX} characters.`))
    .max(ANSWERS_MAX),
  // A photo's credit is optional: the admin page doesn't ask for one. Left out, the reveal
  // shows none.
  author: z.string().trim().max(200, "The credit can be up to 200 characters.").default(""),
  license: z.string().trim().max(60, "The licence can be up to 60 characters.").default(""),
  licenseUrl: z.union([z.literal(""), z.url("The licence link isn’t a web address.")]).default(""),
  source: z.union([z.literal(""), z.url("The source link isn’t a web address.")]).default(""),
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
 * Whether a new person's names would be taken for someone already in the topic, or theirs for
 * the new one's: a typed name must only ever match one person.
 */
export function nameClash(
  answers: readonly string[],
  others: readonly WhoseEyesPerson[],
): string | null {
  for (const other of others) {
    if (answers.some((a) => matchesAnswer(a, other.answers))) return other.name;
    if (other.answers.some((a) => matchesAnswer(a, answers))) return other.name;
  }
  return null;
}

/**
 * Who a new person's name already belongs to in the topic, if anyone: their name typed as the
 * new one would pass for it, or the other way round. A photo for them goes to that person.
 */
export function samePerson(
  name: string,
  others: readonly WhoseEyesPerson[],
): WhoseEyesPerson | null {
  return (
    others.find(
      (other) => matchesAnswer(name, other.answers) || matchesAnswer(other.name, [name]),
    ) ?? null
  );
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
  const { user } = await requireStaff(context);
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
  const others = [
    ...WHOSE_EYES_PEOPLE.filter((p) => p.topic === input.topic),
    ...(await uploadedPeople(env, input.topic)),
  ];
  const pictures: [[Uint8Array, string], [Uint8Array, string]] = [
    [eyes, eyesType],
    [photo, photoType],
  ];

  // Someone already in: the photo goes to them, and from an admin any new names with it.
  const same = samePerson(input.name, others);
  if (same) {
    const added = await insertPhoto(env, user.id, same, ...pictures);
    let person: WhoseEyesPerson = same;
    // Staff only add: the names someone already has are an admin's to change.
    if (user.is_admin === 1 && same.id.startsWith("whose-eyes-up-")) {
      const rest = others.filter((o) => o.id !== same.id);
      const fresh = answers.filter((a) => !matchesAnswer(a, same.answers) && !nameClash([a], rest));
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
      `“${clash.answer}” is too close to ${clash.person}, who is already in this topic. Leave it out.`,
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
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.topic,
        input.name,
        JSON.stringify(answers),
        input.author,
        input.license,
        input.licenseUrl,
        input.source,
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
  ]);
  const row = await db
    .prepare(`SELECT ${COLUMNS} FROM whose_eyes_people WHERE id = ?`)
    .bind(id)
    .first<PersonRow>();
  return Response.json(
    { added: "person", person: { ...personOf(row!), starter: false, photos: [] } },
    { status: 201, headers: NO_STORE },
  );
}

/** Which of these names passes for someone else in the topic, and whose it is, if any. */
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

/** Saves an uploaded person's names, the display name first, and gives them back as games see them. */
async function saveAnswers(
  env: Env,
  userId: string,
  person: WhoseEyesPerson,
  answers: string[],
): Promise<WhoseEyesPerson> {
  const id = person.id.slice("whose-eyes-up-".length);
  const db = env.DB;
  await db.batch([
    db
      .prepare("UPDATE whose_eyes_people SET answers = ? WHERE id = ?")
      .bind(JSON.stringify(answers), id),
    logAdmin(db, userId, "whose-eyes:names", id),
  ]);
  return { ...person, answers };
}

const namesSchema = z.object({
  /** Every other name that counts, besides the display name, replacing the ones before. */
  also: z
    .array(text(NAME_MAX, `Other names can be up to ${NAME_MAX} characters.`))
    .max(ANSWERS_MAX, `Up to ${ANSWERS_MAX} other names.`),
});

/** `PATCH /api/admin/whose-eyes/:id`: an uploaded person's other names. */
export async function updateWhoseEyesNames(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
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
  const also = [...new Set(parsed.data.also)].filter((a) => a !== person.name);
  const others = [
    ...WHOSE_EYES_PEOPLE.filter((p) => p.topic === person.topic),
    ...(await uploadedPeople(env, person.topic)),
  ].filter((o) => o.id !== person.id);
  const clash = clashOf(also, others);
  if (clash) {
    throw new HttpError(
      409,
      "name_clash",
      `“${clash.answer}” is too close to ${clash.person}, who is already in this topic.`,
    );
  }
  const saved = await saveAnswers(env, user.id, person, [person.name, ...also]);
  return Response.json(saved, { headers: NO_STORE });
}

const photoSchema = z.object({
  /** Base64 of the cropped pictures, JPEG or WebP. */
  eyes: z.base64("The eyes picture didn’t come through."),
  photo: z.base64("The photo didn’t come through."),
});

/** The person a photo is being added to: in the starter set, or an upload. */
async function personById(env: Env, id: string): Promise<WhoseEyesPerson | null> {
  const starter = WHOSE_EYES_PEOPLE.find((p) => p.id === id);
  if (starter) return starter;
  if (!id.startsWith("whose-eyes-up-")) return null;
  const row = await env.DB.prepare(`SELECT ${COLUMNS} FROM whose_eyes_people WHERE id = ?`)
    .bind(id.slice("whose-eyes-up-".length))
    .first<PersonRow>();
  return row ? personOf(row) : null;
}

/** `POST /api/admin/whose-eyes/:personId/photos`: another photo of someone already in. */
export async function addWhoseEyesPhoto(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context);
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

/** `DELETE /api/admin/whose-eyes/photos/:id`: takes out a photo added to someone. */
export async function deleteWhoseEyesPhoto(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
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
  const { user } = await requireAdmin(context);
  const raw = decodeURIComponent(context.params[0] ?? "");
  const id = raw.replace(/^whose-eyes-up-/, "");
  const db = context.env.DB;
  const result = await db.prepare("DELETE FROM whose_eyes_people WHERE id = ?").bind(id).run();
  if (!result.meta.changes) {
    throw new HttpError(404, "not_found", "That person isn’t in the uploads.");
  }
  // Their added photos go with them.
  await db.batch([
    db.prepare("DELETE FROM whose_eyes_photos WHERE person_id = ?").bind(`whose-eyes-up-${id}`),
    logAdmin(db, user.id, "whose-eyes:delete", id),
  ]);
  return new Response(null, { status: 204, headers: NO_STORE });
}
