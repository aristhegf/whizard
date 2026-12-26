import { FREE_PEOPLE, PEOPLE_STEP, peopleSteps } from "@whizard/protocol";

/** What the database keeps about someone's Pro. */
export interface ProRow {
  /** Null: doesn't end. */
  until: number | null;
  /** How many people it's for. */
  people: number;
}

export const loadPro = (db: D1Database, userId: string) =>
  db
    .prepare("SELECT until, people FROM pro_memberships WHERE user_id = ?")
    .bind(userId)
    .first<ProRow>();

export const isActive = (pro: ProRow | null | undefined, now: number): pro is ProRow =>
  pro !== null && pro !== undefined && (pro.until === null || pro.until > now);

/** How many people one of this account's tests may have today. */
export const peopleFor = (pro: ProRow | null | undefined, now: number): number =>
  isActive(pro, now) ? pro.people : FREE_PEOPLE;

/** Check whether a given user has an active Pro membership. */
export async function isProUser(
  db: D1Database,
  userId: string,
  now = Date.now(),
): Promise<boolean> {
  return isActive(await loadPro(db, userId), now);
}

/** A month later, on the same day where it exists (31 January goes to 28 or 29 February). */
export function addMonths(at: number, months: number): number {
  const date = new Date(at);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.getTime();
}

/**
 * Someone's Pro after `months` more (0: without an end) for `people` people. Time left is added
 * on, and keeps its worth when the size changes: 20 days left at 50 people are 10 days at 100.
 */
export function extended(
  current: ProRow | null,
  months: number,
  people: number,
  now: number,
): ProRow {
  if (months === 0) return { until: null, people };
  if (!isActive(current, now)) return { until: addMonths(now, months), people };
  if (current.until === null) return { until: null, people: Math.max(current.people, people) };
  const left = current.until - now;
  const worth = Math.round((left * peopleSteps(current.people)) / peopleSteps(people));
  return { until: addMonths(now + worth, months), people };
}

/**
 * Saves someone's Pro. With `unlessPaid`, nothing changes if that payment is already recorded;
 * run it in one batch with, and before, recording the payment.
 */
export function savePro(
  db: D1Database,
  userId: string,
  pro: ProRow,
  source: "paid" | "free",
  now: number,
  unlessPaid = "",
) {
  return db
    .prepare(
      `INSERT INTO pro_memberships (user_id, since, until, source, updated_at, people)
       SELECT ?1, ?2, ?3, ?4, ?2, ?5
        WHERE NOT EXISTS (SELECT 1 FROM payments WHERE id = ?6)
       ON CONFLICT (user_id) DO UPDATE SET
         since = CASE WHEN pro_memberships.until IS NOT NULL AND pro_memberships.until <= ?2
                      THEN ?2 ELSE pro_memberships.since END,
         until = ?3, source = ?4, updated_at = ?2, people = ?5`,
    )
    .bind(userId, now, pro.until, source, pro.people || PEOPLE_STEP, unlessPaid);
}
