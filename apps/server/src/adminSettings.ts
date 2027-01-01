import {
  ANNOUNCEMENT_MAX,
  SEASON_MODES,
  type AdminLogEntry,
  type AdminSettings,
} from "@whizard/protocol";
import {
  DEFAULT_QUIZ_SETTINGS,
  GAME_IDS,
  quizSettingsSchema,
  topicIdSchema,
} from "@whizard/game-core";
import { z } from "zod";
import { logAdmin, requireAdmin, requireStaff } from "./admin";
import { TOPIC_UNAVAILABLE_MESSAGE } from "./gameRules";
import { HttpError, readJson, requireSameOrigin, type RequestContext } from "./http";
import { forgetSettings, siteSettings } from "./settings";
import { getTopics, isKnown, settingsTopicProblems } from "./topics";

const LOG_SIZE = 50;

/** `GET /api/admin/settings`: the site switches and what admins did lately. */
export async function getAdminSettings(context: RequestContext): Promise<Response> {
  await requireAdmin(context);
  const { env } = context;
  forgetSettings();
  const db = env.DB;
  const [log] = await db.batch<Record<string, unknown>>([
    // Photos staff added are on the Admins page; here they'd push everything else out.
    db.prepare(
      `SELECT l.at, l.action, l.target, a.username AS admin, t.username AS target_name
         FROM admin_log l
         LEFT JOIN users a ON a.id = l.user_id
         LEFT JOIN users t ON t.id = l.target
        WHERE a.is_admin = 1 OR l.action NOT IN ('whose-eyes:add', 'whose-eyes:photo-add', 'whose-eyes:photo-crop')
        ORDER BY l.id DESC LIMIT ${LOG_SIZE}`,
    ),
  ]);
  const body: AdminSettings = {
    settings: await siteSettings(env),
    log: (
      (log?.results ?? []) as {
        at: number;
        action: string;
        target: string;
        admin: string | null;
        target_name: string | null;
      }[]
    ).map((l): AdminLogEntry => ({
      at: l.at,
      admin: l.admin,
      action: l.action,
      target: l.target,
      targetName: l.target_name,
    })),
  };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

const settingsSchema = z.object({
  announcement: z
    .string()
    .trim()
    .max(ANNOUNCEMENT_MAX, `Announcements can be up to ${ANNOUNCEMENT_MAX} characters.`)
    .nullable()
    .optional(),
  seasonMode: z.enum(SEASON_MODES).optional(),
  roomsPaused: z.boolean().optional(),
  signupsPaused: z.boolean().optional(),
  quizDefaults: quizSettingsSchema.partial().optional(),
  // Shape only: membership of each id is checked against the live catalogue on save.
  topicsOff: z.array(topicIdSchema).optional(),
  gamesOff: z.array(z.enum(GAME_IDS as unknown as [string, ...string[]])).optional(),
});

/** The settings on the Games page. */
const GAMES_PAGE: ReadonlySet<string> = new Set(["quizDefaults", "topicsOff", "gamesOff"]);

/** `PATCH /api/admin/settings` with any of `{ announcement, seasonMode, roomsPaused, signupsPaused }`. */
export async function updateSettings(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireStaff(context, "games");
  const update = await readJson(context.request, settingsSchema);
  // The Games page saves here too; the rest of the switches are for full admins.
  if (user.is_admin !== 1 && Object.keys(update).some((key) => !GAMES_PAGE.has(key))) {
    throw new HttpError(403, "not_admin", "Only a full admin can change that.");
  }
  const current = await siteSettings(context.env);
  const topics = await getTopics(context.env);
  const topicsOff = update.topicsOff ?? current.topicsOff;
  const defaultTopic =
    (update.quizDefaults ?? current.quizDefaults).category ?? DEFAULT_QUIZ_SETTINGS.category;
  // Membership is a catalogue check: an id no live topic holds is refused on write, whether
  // it's a default topic or one an admin turned off.
  if (update.topicsOff !== undefined && update.topicsOff.some((id) => !isKnown(topics, id))) {
    throw new HttpError(400, "unknown_topic", TOPIC_UNAVAILABLE_MESSAGE);
  }
  if (update.quizDefaults !== undefined) {
    const problems = await settingsTopicProblems(context.env, update.quizDefaults);
    if (problems.length > 0) {
      throw new HttpError(400, "unknown_topic", TOPIC_UNAVAILABLE_MESSAGE);
    }
  }
  if (topicsOff.length >= topics.length) {
    throw new HttpError(400, "all_topics_off", "Keep at least one topic on.");
  }
  if (topicsOff.includes(defaultTopic)) {
    throw new HttpError(
      400,
      "default_topic_off",
      "New rooms start on that topic. Pick another default topic first.",
    );
  }
  const db = context.env.DB;
  const now = Date.now();
  const values: [string, string][] = [];
  if (update.announcement !== undefined) values.push(["announcement", update.announcement ?? ""]);
  if (update.seasonMode !== undefined) values.push(["season_mode", update.seasonMode]);
  if (update.roomsPaused !== undefined)
    values.push(["rooms_paused", update.roomsPaused ? "1" : "0"]);
  if (update.signupsPaused !== undefined) {
    values.push(["signups_paused", update.signupsPaused ? "1" : "0"]);
  }
  if (update.quizDefaults !== undefined) {
    values.push(["quiz_defaults", JSON.stringify(update.quizDefaults)]);
  }
  if (update.topicsOff !== undefined) values.push(["topics_off", JSON.stringify(update.topicsOff)]);
  if (update.gamesOff !== undefined) values.push(["games_off", JSON.stringify(update.gamesOff)]);
  if (values.length === 0) return Response.json({ ok: true });
  await db.batch(
    values.flatMap(([key, value]) => [
      db
        .prepare(
          `INSERT INTO site_settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = excluded.value,
             updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
        )
        .bind(key, value, now, user.id),
      logAdmin(db, user.id, `setting:${key}`, value.slice(0, 120)),
    ]),
  );
  forgetSettings();
  return Response.json({ ok: true });
}
