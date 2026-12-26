/**
 * How many people a plan is for, and what that costs. Free covers a small group. Pro covers 50,
 * and every further 50 (or part of 50) costs one more monthly price: 51 to 100 people is two,
 * 101 to 150 is three, and so on.
 */

/** People in one test (or room) without Pro. */
export const FREE_PEOPLE = 20;
/** People one monthly price covers. */
export const PEOPLE_STEP = 50;
/** The biggest size sold on the site; anything bigger starts with a conversation. */
export const MAX_PEOPLE = 500;

/** Pro's monthly price for up to `PEOPLE_STEP` people. */
export const PRO_MONTHLY_PRICE_NGN = 5000;
export const PRO_MONTHLY_PRICE_USD = 5;

export type PlanCurrency = "NGN" | "USD";

/** The sizes Pro is sold in: 50, 100, 150 … 500. */
export const PEOPLE_SIZES: readonly number[] = Array.from(
  { length: MAX_PEOPLE / PEOPLE_STEP },
  (_, i) => (i + 1) * PEOPLE_STEP,
);

/** How many monthly prices a size costs. */
export const peopleSteps = (people: number) => Math.max(1, Math.ceil(people / PEOPLE_STEP));

/** Pro's monthly price for up to `people` people. */
export function proPrice(people: number, currency: PlanCurrency): number {
  const one = currency === "USD" ? PRO_MONTHLY_PRICE_USD : PRO_MONTHLY_PRICE_NGN;
  return peopleSteps(people) * one;
}
