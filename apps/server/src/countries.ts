import { isCountryList } from "@whizard/game-core";
import type { Env } from "./env";

/**
 * The countries admins have given quiz questions and Whose Eyes? people, by the id games know
 * them by, on top of what ships. Nothing here means as it ships; an empty list is General.
 */

/** What a Whose Eyes? person's row is filed under; a question's is its topic. */
export const WHOSE_EYES_SCOPE = "whose-eyes";

/** Topics that are all about one country: their questions are for it unless marked otherwise. */
const TOPIC_COUNTRIES: Readonly<Record<string, string[]>> = { "nigerian-culture": ["NG"] };

/** The countries set in one scope, or in all of them. */
export async function countriesSet(env: Env, scope?: string): Promise<Map<string, string[]>> {
  try {
    const sql = "SELECT item_id, countries FROM content_countries";
    const { results } = await (
      scope === undefined
        ? env.DB.prepare(sql)
        : env.DB.prepare(`${sql} WHERE scope = ?`).bind(scope)
    ).all<{ item_id: string; countries: string }>();
    const set = new Map<string, string[]>();
    for (const row of results) {
      const countries: unknown = JSON.parse(row.countries);
      if (isCountryList(countries)) set.set(row.item_id, countries);
    }
    return set;
  } catch (error) {
    // A game still starts, with everything for where it ships as being for.
    console.error("content countries", error);
    return new Map();
  }
}

/** A question's countries as things stand; `shipped` is what its file says, if it has one. */
export const questionCountries = (
  category: string,
  set: string[] | undefined,
  shipped: readonly string[] | undefined,
): string[] => set ?? [...(shipped ?? TOPIC_COUNTRIES[category] ?? [])];

/** The item with these countries, or without any when it's General. */
export function withCountries<T extends { countries?: string[] | undefined }>(
  item: T,
  countries: string[],
): T {
  const copy = { ...item };
  delete copy.countries;
  return countries.length > 0 ? { ...copy, countries } : copy;
}

/** The statement that saves something's countries. */
export const savingCountries = (
  db: D1Database,
  item: { id: string; scope: string; countries: readonly string[] },
  userId: string,
): D1PreparedStatement =>
  db
    .prepare(
      `INSERT INTO content_countries (item_id, scope, countries, set_at, set_by)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (item_id) DO UPDATE
         SET countries = excluded.countries, set_at = excluded.set_at, set_by = excluded.set_by`,
    )
    .bind(item.id, item.scope, JSON.stringify(item.countries), Date.now(), userId);

/** The statement that forgets them, so it's as it ships again, or gone. */
export const forgettingCountries = (db: D1Database, id: string): D1PreparedStatement =>
  db.prepare("DELETE FROM content_countries WHERE item_id = ?").bind(id);
