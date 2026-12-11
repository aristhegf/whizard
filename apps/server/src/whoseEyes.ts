import { WHOSE_EYES_PEOPLE } from "@whizard/content";
import {
  WHOSE_EYES_TOPIC_IDS,
  WHOSE_EYES_TOPICS,
  matchesAnswer,
  type WhoseEyesPerson,
  type WhoseEyesTopic,
} from "@whizard/game-core";
import { z } from "zod";
import { logAdmin, requireAdmin } from "./admin";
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
  const row = await env.DB.prepare(
    `SELECT CASE WHEN eyes_key = ?1 THEN eyes ELSE photo END AS data,
            CASE WHEN eyes_key = ?1 THEN eyes_type ELSE photo_type END AS type
       FROM whose_eyes_people WHERE eyes_key = ?1 OR photo_key = ?1`,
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

/** One row of the admin list: the starter set's people can't be changed, uploads can. */
export interface AdminWhoseEyesPerson extends WhoseEyesPerson {
  starter: boolean;
}

/** `GET /api/admin/whose-eyes`: every person in every topic, starter set and uploads. */
export async function listWhoseEyes(context: RequestContext): Promise<Response> {
  await requireAdmin(context);
  const { results } = await context.env.DB.prepare(
    `SELECT ${COLUMNS} FROM whose_eyes_people ORDER BY created_at`,
  ).all<PersonRow>();
  const people: AdminWhoseEyesPerson[] = [
    ...WHOSE_EYES_PEOPLE.map((p) => ({ ...p, starter: true })),
    ...results.map((row) => ({ ...personOf(row), starter: false })),
  ];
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

/** `POST /api/admin/whose-eyes`: adds a person with their two cropped pictures. */
export async function addWhoseEyes(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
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
  const clash = nameClash(answers, others);
  if (clash) {
    throw new HttpError(
      409,
      "name_clash",
      `Those names are too close to ${clash}, who is already in this topic.`,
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
  return Response.json({ ...personOf(row!), starter: false }, { status: 201, headers: NO_STORE });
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
  await logAdmin(db, user.id, "whose-eyes:delete", id).run();
  return new Response(null, { status: 204, headers: NO_STORE });
}
