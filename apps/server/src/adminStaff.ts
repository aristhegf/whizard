import { WHOSE_EYES_PEOPLE } from "@whizard/content";
import {
  ADMIN_TYPES,
  normalizeUsername,
  type AdminStaff,
  type AdminType,
  type StaffAction,
  type StaffInvite,
  type StaffMember,
  type StaffPermission,
  type StaffPhoto,
} from "@whizard/protocol";
import { z } from "zod";
import { logAdmin, requireAdmin, requireStaff } from "./admin";
import { dayOf } from "./analytics";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";
import { asAvatar, type UserRow } from "./sessions";
import { PICTURE_PATH, allCategories } from "./whoseEyes";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days on the chart. */
const CHART_DAYS = 30;
/** The latest photos shown for each admin. */
const LATEST = 24;
/** The latest things listed for each admin, photos included. */
const ACTIONS = 20;
/** Adding a new person brings their first photo, so it counts as one too. */
const ADDED = "('whose-eyes:add', 'whose-eyes:photo-add')";
/** What lets someone see the team's activity: working on Whose Eyes? is enough. */
const TRACKER_PERMISSIONS = [
  "team",
  "whose-eyes:photos",
  "whose-eyes:categories",
  "whose-eyes:rename",
  "whose-eyes:difficulty",
  "whose-eyes:move",
  "whose-eyes:names",
  "whose-eyes:remove",
] as const satisfies StaffPermission[];

/** The log's actions that show as something an admin did. */
const WHAT: Record<string, StaffAction["what"]> = {
  "whose-eyes:add": "person",
  "whose-eyes:photo-add": "photo",
  "whose-eyes:photo-crop": "resize",
  "whose-eyes:category-add": "category",
  "whose-eyes:category-rename": "rename",
  "whose-eyes:category-delete": "remove-category",
  "whose-eyes:difficulty": "difficulty",
  "whose-eyes:move": "move",
  "whose-eyes:names": "names",
  "whose-eyes:photo-delete": "remove-photo",
  "whose-eyes:delete": "remove-person",
  "question:add": "question-add",
  "question:edit": "question-edit",
  "question:revert": "question-edit",
  "question:import": "question-import",
  "question:delete": "question-delete",
  "topic:create": "topic-add",
  "topic:edit": "topic-edit",
  "topic:art": "topic-edit",
  "topic:delete": "topic-delete",
  "report:keep": "report",
  "report:retire": "report",
  "report:reopen": "report",
  "setting:games_off": "games",
  "setting:topics_off": "games",
  "setting:quiz_defaults": "games",
  "admin:grant": "admin",
  "admin:revoke": "left",
  "staff:game-master": "game-master",
  "staff:grant": "joined",
  "staff:join": "joined",
  "staff:revoke": "left",
};

/** A `YYYY-MM-DD` day moved by a number of days. */
const shift = (day: string, by: number) => dayOf(Date.parse(day) + by * DAY_MS);

/** Tells which day a moment falls on somewhere, as `YYYY-MM-DD`; in UTC if the zone is unknown. */
function dayIn(timeZone: string | null): (at: number) => string {
  const options = { year: "numeric", month: "2-digit", day: "2-digit" } as const;
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: timeZone || "UTC" });
  } catch {
    format = new Intl.DateTimeFormat("en-CA", { ...options, timeZone: "UTC" });
  }
  return (at) => {
    const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
}

/**
 * How many items were added today, this week (from Sunday) and this month, each with the whole
 * one before, and on each of the last 30 days. `today` and `added` are days in one time zone.
 */
export function photoCounts(added: readonly string[], today: string) {
  const between = (from: string, to: string) =>
    added.filter((day) => day >= from && day <= to).length;
  const weekday = new Date(today).getUTCDay();
  const sunday = shift(today, -weekday);
  const first = `${today.slice(0, 7)}-01`;
  const lastMonth = shift(first, -1);
  return {
    today: { value: between(today, today), previous: between(shift(today, -1), shift(today, -1)) },
    week: {
      value: between(sunday, today),
      previous: between(shift(sunday, -7), shift(sunday, -1)),
    },
    month: {
      value: between(first, today),
      previous: between(`${lastMonth.slice(0, 7)}-01`, lastMonth),
    },
    perDay: Array.from({ length: CHART_DAYS }, (_, i) => {
      const day = shift(today, i + 1 - CHART_DAYS);
      return { day, count: between(day, day) };
    }),
  };
}

/**
 * `GET /api/admin/staff?tz=Africa/Lagos`: the admins of every type, how many Whose Eyes? people
 * and photos each added, and the latest ones. Counted from the admin log, so a photo taken out
 * later still counts. Someone who isn't an admin any more stays listed while they have photos to show
 * for it. Those who aren't full admins read it too, without the invites.
 */
export async function getAdminStaff(context: RequestContext): Promise<Response> {
  const { user } = await requireStaff(context, ...TRACKER_PERMISSIONS);
  const isAdmin = user.is_admin === 1;
  const { env, url } = context;
  const db = env.DB;
  const now = Date.now();
  const localDay = dayIn(url.searchParams.get("tz"));
  const statements = [
    db.prepare(
      `SELECT * FROM users
        WHERE is_admin = 1
           OR is_staff = 1
           OR id IN (SELECT user_id FROM admin_log WHERE action IN ${ADDED})
        ORDER BY is_admin DESC, is_staff DESC, username`,
    ),
    db.prepare(
      `SELECT user_id,
              COUNT(*) AS photos,
              SUM(CASE WHEN action = 'whose-eyes:add' THEN 1 ELSE 0 END) AS people
         FROM admin_log
        WHERE action IN ${ADDED}
        GROUP BY user_id`,
    ),
    // Two whole months, and a day over for the time zone.
    db
      .prepare(`SELECT user_id, at, action FROM admin_log WHERE action IN ${ADDED} AND at >= ?`)
      .bind(now - 64 * DAY_MS),
    db.prepare(
      `SELECT l.user_id, l.at, l.action, l.target,
              COALESCE(p.name, owner.name) AS name,
              COALESCE(p.eyes_key, ph.eyes_key) AS eyes_key,
              COALESCE(p.photo_key, ph.photo_key) AS photo_key
         FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY id DESC) AS place
                 FROM admin_log WHERE action IN ${ADDED}) l
         LEFT JOIN whose_eyes_people p ON l.action = 'whose-eyes:add' AND p.id = l.target
         LEFT JOIN whose_eyes_photos ph
                ON l.action = 'whose-eyes:photo-add'
               AND ph.id = substr(l.target, instr(l.target, '/') + 1)
         LEFT JOIN whose_eyes_people owner
                ON l.action = 'whose-eyes:photo-add'
               AND l.target LIKE 'whose-eyes-up-%'
               AND owner.id = substr(l.target, 15, instr(l.target, '/') - 15)
        WHERE l.place <= ${LATEST}
        ORDER BY l.id DESC`,
    ),
    // Being made an admin is logged by the admin who did it, with the member as its target.
    db.prepare(
      `SELECT l.member, l.at, l.action, l.target, p.name, owner.name AS owner
         FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY member ORDER BY id DESC) AS place
                 FROM (SELECT id, at, action, target,
                              CASE WHEN action LIKE 'staff:%' OR action LIKE 'admin:%' THEN target ELSE user_id END AS member
                         FROM admin_log
                        WHERE action IN (${Object.keys(WHAT)
                          .map((a) => `'${a}'`)
                          .join(", ")}))) l
         LEFT JOIN whose_eyes_people p
                ON l.action IN ('whose-eyes:add', 'whose-eyes:names') AND p.id = l.target
         LEFT JOIN whose_eyes_people owner
                ON l.action IN ('whose-eyes:photo-add', 'whose-eyes:difficulty', 'whose-eyes:move',
                             'whose-eyes:photo-crop')
               AND l.target LIKE 'whose-eyes-up-%'
               AND owner.id = substr(l.target, 15, instr(l.target, '/') - 15)
        WHERE l.place <= ${ACTIONS}
        ORDER BY l.id DESC`,
    ),
    ...(isAdmin
      ? [
          db
            .prepare(
              `SELECT id, email, expires_at FROM staff_invites
                WHERE expires_at > ? ORDER BY created_at DESC`,
            )
            .bind(now),
        ]
      : []),
  ];
  const [people, totals, recent, latest, actions, invites] =
    await db.batch<Record<string, unknown>>(statements);

  const categories = await allCategories(context.env);

  const photoTotals = new Map<string, number>();
  const personTotals = new Map<string, number>();
  for (const r of (totals?.results ?? []) as {
    user_id: string;
    photos: number;
    people: number;
  }[]) {
    photoTotals.set(r.user_id, Number(r.photos ?? 0));
    personTotals.set(r.user_id, Number(r.people ?? 0));
  }
  const photoDaysBy = new Map<string, string[]>();
  const personDaysBy = new Map<string, string[]>();
  for (const r of (recent?.results ?? []) as { user_id: string; at: number; action: string }[]) {
    const day = localDay(r.at);
    photoDaysBy.set(r.user_id, [...(photoDaysBy.get(r.user_id) ?? []), day]);
    if (r.action === "whose-eyes:add") {
      personDaysBy.set(r.user_id, [...(personDaysBy.get(r.user_id) ?? []), day]);
    }
  }
  const photosBy = new Map<string, StaffPhoto[]>();
  for (const r of (latest?.results ?? []) as {
    user_id: string;
    at: number;
    action: string;
    target: string;
    name: string | null;
    eyes_key: string | null;
    photo_key: string | null;
  }[]) {
    const starter = WHOSE_EYES_PEOPLE.find((p) => p.id === r.target.split("/")[0]);
    const photo: StaffPhoto = {
      at: r.at,
      person: r.name ?? starter?.name ?? null,
      newPerson: r.action === "whose-eyes:add",
      eyes: r.eyes_key && PICTURE_PATH + r.eyes_key,
      photo: r.photo_key && PICTURE_PATH + r.photo_key,
    };
    photosBy.set(r.user_id, [...(photosBy.get(r.user_id) ?? []), photo]);
  }

  const actionsBy = new Map<string, StaffAction[]>();
  for (const r of (actions?.results ?? []) as {
    member: string;
    at: number;
    action: string;
    target: string;
    name: string | null;
    owner: string | null;
  }[]) {
    const what = WHAT[r.action];
    if (!what) continue;
    const starter = WHOSE_EYES_PEOPLE.find((p) => p.id === r.target.split("/")[0]);
    const name =
      what === "category" || what === "rename" || what === "remove-category"
        ? r.target
        : what === "photo" ||
            what === "person" ||
            what === "resize" ||
            what === "names" ||
            what === "difficulty" ||
            what === "move"
          ? (r.name ?? r.owner ?? starter?.name ?? null)
          : null;
    const level = what === "difficulty" ? r.target.split("/")[1] : undefined;
    const to =
      what === "move" ? categories.find((c) => c.id === r.target.split("/")[1])?.name : undefined;
    actionsBy.set(r.member, [
      ...(actionsBy.get(r.member) ?? []),
      { at: r.at, what, name, ...(level && level !== "none" && { level }), ...(to && { to }) },
    ]);
  }

  const today = localDay(now);
  const staff = ((people?.results ?? []) as unknown as UserRow[]).map((u): StaffMember => ({
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    avatar: asAvatar(u.avatar),
    type:
      u.is_admin === 1
        ? "admin"
        : u.is_staff !== 1
          ? null
          : u.staff_type === "game-master"
            ? "game-master"
            : "limited",
    suspended: isAdmin && u.suspended_at !== null,
    people: {
      ...photoCounts(personDaysBy.get(u.id) ?? [], today),
      total: personTotals.get(u.id) ?? 0,
    },
    photos: {
      ...photoCounts(photoDaysBy.get(u.id) ?? [], today),
      total: photoTotals.get(u.id) ?? 0,
    },
    latest: photosBy.get(u.id) ?? [],
    activity: actionsBy.get(u.id) ?? [],
  }));
  const waiting = isAdmin
    ? ((invites?.results ?? []) as { id: string; email: string; expires_at: number }[]).map(
        (i): StaffInvite => ({ id: i.id, email: i.email, expiresAt: i.expires_at }),
      )
    : [];
  const body: AdminStaff = { staff, invites: waiting };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

const typeSchema = z.enum(ADMIN_TYPES);

/** Makes an account this type of admin, from its next request on. */
const giveType = (db: D1Database, by: string, id: string, type: AdminType) =>
  db.batch([
    db
      .prepare(
        "UPDATE users SET is_admin = ?, is_staff = ?, staff_type = ?, staff_can = NULL WHERE id = ?",
      )
      .bind(...(type === "admin" ? [1, 0, null] : [0, 1, type]), id),
    logAdmin(db, by, type === "admin" ? "admin:grant" : `staff:${type}`, id),
  ]);

interface Target {
  id: string;
  is_admin: number;
  is_staff: number;
  suspended_at: number | null;
}

const notSuspended = (target: Target) => {
  if (target.suspended_at !== null) {
    throw new HttpError(400, "suspended", "That account is suspended. Let it back in first.");
  }
};

/** `POST /api/admin/staff` with `{ username, type }`: makes an account an admin of that type. */
export async function addStaff(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { username, type } = await readJson(
    context.request,
    z.object({ username: z.string(), type: typeSchema }),
  );
  const db = context.env.DB;
  const target = await db
    .prepare("SELECT id, is_admin, is_staff, suspended_at FROM users WHERE username = ?")
    .bind(normalizeUsername(username))
    .first<Target>();
  if (!target) throw new HttpError(404, "user_not_found", "Nobody has that username.");
  notSuspended(target);
  if (target.is_admin === 1 || target.is_staff === 1) {
    throw new HttpError(400, "already_admin", "They’re already in the list above.");
  }
  await giveType(db, user.id, target.id, type);
  return Response.json({ ok: true });
}

/** `PATCH /api/admin/staff/:id` with `{ type }`. Not your own, so there's always a full admin. */
export async function setStaffType(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const { type } = await readJson(context.request, z.object({ type: typeSchema }));
  const id = decodeURIComponent(context.params[0] ?? "");
  if (id === user.id) throw new HttpError(400, "self", "You can’t change your own type.");
  const db = context.env.DB;
  const target = await db
    .prepare(
      `SELECT id, is_admin, is_staff, suspended_at FROM users
        WHERE id = ? AND (is_admin = 1 OR is_staff = 1)`,
    )
    .bind(id)
    .first<Target>();
  if (!target) throw new HttpError(404, "not_staff", "They’re not an admin any more.");
  notSuspended(target);
  await giveType(db, user.id, id, type);
  return Response.json({ ok: true });
}

/** `DELETE /api/admin/staff/:id`: closes the admin pages to them, from their next request on. */
export async function removeStaff(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireAdmin(context);
  const id = decodeURIComponent(context.params[0] ?? "");
  if (id === user.id) throw new HttpError(400, "self", "You can’t remove yourself.");
  const db = context.env.DB;
  await db.batch([
    db
      .prepare(
        "UPDATE users SET is_admin = 0, is_staff = 0, staff_type = NULL, staff_can = NULL WHERE id = ?",
      )
      .bind(id),
    logAdmin(db, user.id, "staff:revoke", id),
  ]);
  return Response.json({ ok: true });
}
