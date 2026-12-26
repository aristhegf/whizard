import { randomToken } from "@whizard/game-core";
import {
  normalizeUsername,
  PAYMENT_METHODS,
  PEOPLE_STEP,
  peopleSchema,
  PRO_DURATIONS,
  type AdminPayments,
  type PaymentMethod,
  type PaymentRecord,
  type ProMember,
} from "@whizard/protocol";
import { z } from "zod";
import { logAdmin, requireAdmin } from "./admin";
import type { Env } from "./env";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";
import { extended, isActive, loadPro, savePro } from "./pro";
import { asAvatar } from "./sessions";

const DAY_MS = 24 * 60 * 60 * 1000;
const SHOWN_PAYMENTS = 100;

/** `GET /api/admin/payments` */
export async function getAdminPayments(context: RequestContext): Promise<Response> {
  await requireAdmin(context);
  const db = context.env.DB;
  const now = Date.now();
  const [members, payments, sums] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT m.*, u.username, u.display_name, u.avatar FROM pro_memberships m
           JOIN users u ON u.id = m.user_id
          WHERE m.until IS NULL OR m.until > ?
          ORDER BY m.until IS NULL, m.until`,
      )
      .bind(now),
    db.prepare(
      `SELECT p.*, a.username AS recorder FROM payments p
           LEFT JOIN users a ON a.id = p.recorded_by
          ORDER BY p.paid_at DESC LIMIT ${SHOWN_PAYMENTS}`,
    ),
    db
      .prepare(
        "SELECT COALESCE(SUM(amount), 0) AS total, COALESCE(SUM(CASE WHEN paid_at >= ? THEN amount END), 0) AS recent FROM payments",
      )
      .bind(now - 30 * DAY_MS),
  ]);
  const memberList: ProMember[] = (
    (members?.results ?? []) as {
      user_id: string;
      username: string;
      display_name: string;
      avatar: string | null;
      since: number;
      until: number | null;
      source: string;
      people: number;
    }[]
  ).map((m) => ({
    userId: m.user_id,
    username: m.username,
    displayName: m.display_name,
    avatar: asAvatar(m.avatar),
    since: m.since,
    until: m.until,
    source: m.source === "paid" ? "paid" : "free",
    people: m.people,
  }));
  const sum = (sums?.results?.[0] ?? {}) as { total?: number; recent?: number };
  const body: AdminPayments = {
    totals: {
      members: memberList.length,
      endingSoon: memberList.filter((m) => m.until !== null && m.until < now + 7 * DAY_MS).length,
      last30: Number(sum.recent ?? 0),
      allTime: Number(sum.total ?? 0),
    },
    members: memberList,
    payments: (
      (payments?.results ?? []) as {
        id: string;
        username: string;
        amount: number;
        currency: string;
        months: number;
        method: string;
        note: string | null;
        paid_at: number;
        recorder: string | null;
      }[]
    ).map((p): PaymentRecord => ({
      id: p.id,
      username: p.username,
      amount: p.amount,
      currency: p.currency,
      months: p.months,
      method: (PAYMENT_METHODS as readonly string[]).includes(p.method)
        ? (p.method as PaymentMethod)
        : "other",
      note: p.note,
      paidAt: p.paid_at,
      recordedBy: p.recorder,
    })),
    provider: null,
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

async function findAccount(env: Env, username: string) {
  const user = await env.DB.prepare("SELECT id, username FROM users WHERE username = ?")
    .bind(normalizeUsername(username))
    .first<{ id: string; username: string }>();
  if (!user) throw new HttpError(404, "user_not_found", "Nobody has that username.");
  return user;
}

const duration = z
  .number()
  .int()
  .refine((m) => (PRO_DURATIONS as readonly number[]).includes(m), "Pick how long.");

const paymentSchema = z.object({
  username: z.string().min(1, "Whose payment is it?"),
  amount: z.number().int().min(1, "Enter the amount paid.").max(10_000_000),
  months: duration.refine((m) => m > 0, "A payment is for a number of months."),
  people: peopleSchema.default(PEOPLE_STEP),
  method: z.enum(PAYMENT_METHODS),
  note: z.string().trim().max(120).nullable().optional(),
});

/** `POST /api/admin/payments`: a payment made directly, which gives or extends Pro. */
export async function recordPayment(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user: admin } = await requireAdmin(context);
  const { env } = context;
  const input = await readJson(context.request, paymentSchema);
  const user = await findAccount(env, input.username);
  const db = env.DB;
  const now = Date.now();
  const pro = extended(await loadPro(db, user.id), input.months, input.people, now);
  const id = randomToken(9);
  await db.batch([
    db
      .prepare(
        `INSERT INTO payments (id, user_id, username, amount, currency, months, method, note,
                               paid_at, recorded_by)
         VALUES (?, ?, ?, ?, 'NGN', ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        user.id,
        user.username,
        input.amount,
        input.months,
        input.method,
        input.note || null,
        now,
        admin.id,
      ),
    savePro(db, user.id, pro, "paid", now),
    logAdmin(db, admin.id, "pro:payment", user.id),
  ]);
  return Response.json({ ok: true, id });
}

const grantSchema = z.object({
  username: z.string().min(1),
  months: duration,
  /** Left out, they keep the size they have. */
  people: peopleSchema.optional(),
});

/** `POST /api/admin/pro` with `{ username, months, people }`: Pro for free, e.g. for a tester. */
export async function giveProFree(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user: admin } = await requireAdmin(context);
  const { env } = context;
  const input = await readJson(context.request, grantSchema);
  const user = await findAccount(env, input.username);
  const db = env.DB;
  const now = Date.now();
  const current = await loadPro(db, user.id);
  const people = input.people ?? (isActive(current, now) ? current.people : PEOPLE_STEP);
  const pro = extended(current, input.months, people, now);
  await db.batch([
    savePro(db, user.id, pro, "free", now),
    logAdmin(db, admin.id, "pro:give", user.id),
  ]);
  return Response.json({ ok: true });
}

/** `DELETE /api/admin/pro/:userId`: ends someone's Pro now. Recorded payments stay. */
export async function endPro(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user: admin } = await requireAdmin(context);
  const id = decodeURIComponent(context.params[0] ?? "");
  const db = context.env.DB;
  await db.batch([
    db
      .prepare("UPDATE pro_memberships SET until = ?1, updated_at = ?1 WHERE user_id = ?2")
      .bind(Date.now(), id),
    logAdmin(db, admin.id, "pro:end", id),
  ]);
  return Response.json({ ok: true });
}
