import { randomToken } from "@whizard/game-core";
import type { StaffInviteSent } from "@whizard/protocol";
import { z } from "zod";
import { requireUser } from "./account";
import { logAdmin, requireAdmin } from "./admin";
import { sendEmail, type Email } from "./email";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";
import { hashToken } from "./sessions";

const INVITE_DAYS = 7;
const INVITE_TTL_MS = INVITE_DAYS * 24 * 60 * 60 * 1000;

const inviteSchema = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) });
const codeSchema = z.object({ code: z.string().min(1).max(100) });

const gone = () =>
  new HttpError(
    404,
    "invite_gone",
    "This invite has been used, cancelled or replaced, or is too old. Ask for a new one.",
  );

function inviteEmail(to: string, link: string): Email {
  const intro =
    "You’ve been invited to be a game master on Whizard. You’ll look after the games, their questions and the people in Whose Eyes?, and see how Whizard is doing.";
  const how = "Open the link, sign in or create your account, and activate your access:";
  const small = `The link works once, for ${INVITE_DAYS} days. If you weren’t expecting this, you can ignore it.`;
  return {
    to,
    subject: "Become a Whizard game master",
    text: `${intro}\n\n${how}\n${link}\n\n${small}\n`,
    html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1d1530;max-width:480px">
<p>${intro}</p>
<p>Sign in or create your account, then activate your access.</p>
<p><a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#5b2fc9;color:#ffffff;font-weight:bold;text-decoration:none">Activate my access</a></p>
<p style="font-size:14px;color:#625a75">${small}</p>
</div>`,
  };
}

/**
 * `POST /api/admin/staff/invites` with `{ email }`: makes a link that turns whoever opens it into
 * a game master, and emails it. The answer has the link too, the only time it can be seen. Inviting
 * the same address again replaces the link sent before.
 */
export async function inviteStaff(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { email } = await readJson(context.request, inviteSchema);
  const { env, url } = context;
  const code = randomToken(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO staff_invites (id, email, created_by, created_at, expires_at, type)
       VALUES (?, ?, ?, ?, ?, 'game-master')
       ON CONFLICT (email) DO UPDATE
         SET id = excluded.id, created_by = excluded.created_by,
             created_at = excluded.created_at, expires_at = excluded.expires_at,
             type = excluded.type`,
    ).bind(await hashToken(code), email, user.id, now, now + INVITE_TTL_MS),
    // Without the address, which isn't kept once the invite is done with.
    logAdmin(env.DB, user.id, "staff:invite", ""),
  ]);
  const link = `${url.origin}/staff-invite?code=${code}`;
  const body: StaffInviteSent = { link, emailed: await sendEmail(env, inviteEmail(email, link)) };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** `DELETE /api/admin/staff/invites/:id`: the link stops working. */
export async function cancelStaffInvite(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  await requireAdmin(context);
  await context.env.DB.prepare("DELETE FROM staff_invites WHERE id = ?")
    .bind(decodeURIComponent(context.params[0] ?? ""))
    .run();
  return Response.json({ ok: true });
}

/** `POST /api/staff-invite/check` with `{ code }`: whether the link still works. */
export async function checkStaffInvite(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { code } = await readJson(context.request, codeSchema);
  const invite = await context.env.DB.prepare(
    "SELECT 1 FROM staff_invites WHERE id = ? AND expires_at > ?",
  )
    .bind(await hashToken(code), Date.now())
    .first();
  if (!invite) throw gone();
  return Response.json({ ok: true });
}

/** `POST /api/staff-invite` with `{ code }`: gives the signed-in account the invite's type. */
export async function acceptStaffInvite(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireUser(context);
  const { code } = await readJson(context.request, codeSchema);
  if (user.is_admin === 1) {
    throw new HttpError(
      400,
      "already_admin",
      "You’re an admin, who can already do everything. Send this link to the person it’s for.",
    );
  }
  const db = context.env.DB;
  const id = await hashToken(code);
  const now = Date.now();
  const valid = "EXISTS (SELECT 1 FROM staff_invites WHERE id = ? AND expires_at > ?)";
  // One transaction, so a link opened twice at once still lets only one account in.
  const [joined] = await db.batch([
    db
      .prepare(
        // An invite from before there were types changes nothing for someone already let in.
        `UPDATE users
            SET staff_can = CASE is_staff WHEN 1 THEN staff_can END,
                staff_type = COALESCE((SELECT type FROM staff_invites WHERE id = ?),
                                      CASE is_staff WHEN 1 THEN staff_type END),
                is_staff = 1
          WHERE id = ? AND ${valid} RETURNING id`,
      )
      .bind(id, user.id, id, now),
    db
      .prepare(
        `INSERT INTO admin_log (at, user_id, action, target) SELECT ?, ?, 'staff:join', ? WHERE ${valid}`,
      )
      .bind(now, user.id, user.id, id, now),
    db.prepare("DELETE FROM staff_invites WHERE id = ?").bind(id),
  ]);
  if (!joined?.results.length) throw gone();
  return Response.json({ ok: true });
}
