import {
  QUESTIONS,
  questionVersion,
  storedQuestionSchema,
  type StoredQuestion,
} from "@whizard/content";
import type { ItemResult } from "@whizard/game-core";
import { countriesSet, questionCountries, withCountries } from "./countries";
import type { Env } from "./env";

/** Where a question comes from: the bank that ships, an admin's edit of one, or an admin's own. */
export type QuestionOrigin = "bank" | "edited" | "added";

export interface Bank {
  questions: readonly StoredQuestion[];
  find(id: string): StoredQuestion | undefined;
  origin(id: string): QuestionOrigin;
}

const SHIPPED = new Map(QUESTIONS.map((q) => [q.id, q]));

export function shippedQuestion(id: string): StoredQuestion | undefined {
  return SHIPPED.get(id);
}

/** How long a Worker reuses the admin edits it loaded. Changes reach new games within this. */
const CACHE_MS = 15_000;
let cached: { at: number; rows: StoredQuestion[] } | null = null;
const categoryCache = new Map<string, { at: number; rows: StoredQuestion[] }>();
/** By category, or undefined for the lot. */
const countryCache = new Map<string | undefined, { at: number; set: Map<string, string[]> }>();

export function forgetBank() {
  cached = null;
  categoryCache.clear();
  countryCache.clear();
}

interface CustomRow {
  id: string;
  category: string;
  topic: string;
  difficulty: string;
  prompt: string;
  choices: string;
  explanation: string;
  reference: string | null;
}

export function fromRow(row: CustomRow): StoredQuestion | null {
  const parsed = storedQuestionSchema.safeParse({
    id: row.id,
    category: row.category,
    topic: row.topic,
    difficulty: row.difficulty,
    prompt: row.prompt,
    choices: JSON.parse(row.choices) as unknown,
    explanation: row.explanation,
    ...(row.reference ? { reference: row.reference } : {}),
  });
  return parsed.success ? parsed.data : null;
}

async function customQuestions(env: Env, now: number): Promise<StoredQuestion[]> {
  if (cached && now - cached.at < CACHE_MS) return cached.rows;
  const { results } = await env.DB.prepare("SELECT * FROM custom_questions").all<CustomRow>();
  const rows = results.flatMap((r) => fromRow(r) ?? []);
  cached = { at: now, rows };
  return rows;
}

async function customQuestionsForCategory(
  env: Env,
  category: string,
  now: number,
): Promise<StoredQuestion[]> {
  const hit = categoryCache.get(category);
  if (hit && now - hit.at < CACHE_MS) return hit.rows;
  const { results } = await env.DB.prepare("SELECT * FROM custom_questions WHERE category = ?")
    .bind(category)
    .all<CustomRow>();
  const rows = results.flatMap((r) => fromRow(r) ?? []);
  categoryCache.set(category, { at: now, rows });
  return rows;
}

async function countriesIn(
  env: Env,
  category: string | undefined,
  now: number,
): Promise<Map<string, string[]>> {
  const hit = countryCache.get(category);
  if (hit && now - hit.at < CACHE_MS) return hit.set;
  const set = await countriesSet(env, category);
  countryCache.set(category, { at: now, set });
  return set;
}

/** Gives every question the countries it's for as things stand. */
function placeAll(byId: Map<string, StoredQuestion>, set: ReadonlyMap<string, string[]>) {
  for (const [id, q] of byId) {
    const countries = questionCountries(q.category, set.get(id), SHIPPED.get(id)?.countries);
    if (countries.join() !== (q.countries ?? []).join()) byId.set(id, withCountries(q, countries));
  }
}

/**
 * Loads only one quiz category's questions (shipped + D1 additions/edits), so starting a game
 * stays fast and lightweight even when D1 holds 36,000+ questions across all categories.
 */
export async function loadCategoryBank(
  env: Env,
  category: string,
  now = Date.now(),
): Promise<Bank> {
  const shippedForCat = QUESTIONS.filter((q) => q.category === category);
  let custom: StoredQuestion[] = [];
  try {
    custom = await customQuestionsForCategory(env, category, now);
  } catch (error) {
    console.error("Couldn’t load category questions", error);
  }
  const byId = new Map(shippedForCat.map((q) => [q.id, q]));
  for (const q of custom) byId.set(q.id, q);
  placeAll(byId, await countriesIn(env, category, now));
  const customIds = new Set(custom.map((q) => q.id));
  return {
    questions: [...byId.values()],
    find: (id) => byId.get(id),
    origin: (id) => (!customIds.has(id) ? "bank" : SHIPPED.has(id) ? "edited" : "added"),
  };
}

/**
 * The questions games draw from: the shipped bank with admins' edits and additions applied. If
 * the database can't be reached, games still get the shipped bank.
 */
export async function loadBank(env: Env, now = Date.now()): Promise<Bank> {
  let custom: StoredQuestion[] = [];
  try {
    custom = await customQuestions(env, now);
  } catch (error) {
    console.error("Couldn’t load edited questions", error);
  }
  const countries = await countriesIn(env, undefined, now);
  if (custom.length === 0 && countries.size === 0) {
    return { questions: QUESTIONS, find: (id) => SHIPPED.get(id), origin: () => "bank" };
  }
  const byId = new Map(SHIPPED);
  for (const q of custom) byId.set(q.id, q);
  placeAll(byId, countries);
  const customIds = new Set(custom.map((q) => q.id));
  return {
    questions: [...byId.values()],
    find: (id) => byId.get(id),
    origin: (id) => (!customIds.has(id) ? "bank" : SHIPPED.has(id) ? "edited" : "added"),
  };
}

/**
 * Adds a finished game's answers to each question's numbers, for its current wording. A failure
 * is logged and never breaks the game.
 */
export async function recordQuestionStats(env: Env, items: readonly ItemResult[]) {
  if (items.length === 0) return;
  try {
    const bank = await loadBank(env);
    const db = env.DB;
    const statements = items.flatMap((item) => {
      const question = bank.find(item.id);
      if (!question || item.answered + item.timedOut === 0) return [];
      const version = questionVersion(question);
      return [
        db
          .prepare(
            `INSERT INTO question_stats (question_id, version, answered, correct, timed_out)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (question_id, version) DO UPDATE SET
               answered = answered + excluded.answered,
               correct = correct + excluded.correct,
               timed_out = timed_out + excluded.timed_out`,
          )
          .bind(item.id, version, item.answered, item.correct, item.timedOut),
        ...Object.entries(item.wrongPicks).map(([choice, picks]) =>
          db
            .prepare(
              `INSERT INTO question_wrong_picks (question_id, version, choice, picks)
               VALUES (?, ?, ?, ?)
               ON CONFLICT (question_id, version, choice) DO UPDATE SET
                 picks = picks + excluded.picks`,
            )
            .bind(item.id, version, choice.slice(0, 80), picks),
        ),
      ];
    });
    if (statements.length > 0) await db.batch(statements);
  } catch (error) {
    console.error("Couldn’t record question stats", error);
  }
}
