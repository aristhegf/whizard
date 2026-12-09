import { FAVOURITES_MAX, isFavouriteId, type FavouritesList } from "@whizard/protocol";
import { requireUser } from "./account";
import type { Env } from "./env";
import { HttpError, requireSameOrigin, type RequestContext } from "./http";

const NO_STORE = { "Cache-Control": "no-store" };

/** The game id from the route, checked for shape (topics come and go, so not against a list). */
function gameIdOf(context: RequestContext): string {
  let id: string;
  try {
    id = decodeURIComponent(context.params[0] ?? "");
  } catch {
    id = "";
  }
  if (!isFavouriteId(id)) throw new HttpError(400, "bad_game_id", "That isn’t a game.");
  return id;
}

/** A player's favourites, newest first. */
async function listFavourites(env: Env, userId: string): Promise<FavouritesList> {
  const { results } = await env.DB.prepare(
    `SELECT game_id FROM favourite_games WHERE user_id = ?
      ORDER BY created_at DESC, rowid DESC LIMIT ?`,
  )
    .bind(userId, FAVOURITES_MAX)
    .all<{ game_id: string }>();
  return { games: results.map((row) => row.game_id) };
}

/** `GET /api/favourites`: `{ games }`, newest first. */
export async function getFavourites(context: RequestContext): Promise<Response> {
  const { user } = await requireUser(context);
  return Response.json(await listFavourites(context.env, user.id), { headers: NO_STORE });
}

/** `PUT /api/favourites/:gameId`: adds a favourite. Adding one already there changes nothing. */
export async function addFavourite(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireUser(context);
  const gameId = gameIdOf(context);
  const db = context.env.DB;
  // Inserted only while under the cap, so the cap holds even when requests race.
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO favourite_games (user_id, game_id, created_at)
       SELECT ?1, ?2, ?3
        WHERE (SELECT COUNT(*) FROM favourite_games WHERE user_id = ?1) < ?4`,
    )
    .bind(user.id, gameId, Date.now(), FAVOURITES_MAX)
    .run();
  if (result.meta.changes === 0) {
    const there = await db
      .prepare("SELECT 1 AS there FROM favourite_games WHERE user_id = ? AND game_id = ?")
      .bind(user.id, gameId)
      .first<{ there: number }>();
    if (!there) {
      throw new HttpError(
        409,
        "too_many_favourites",
        `You can keep up to ${FAVOURITES_MAX} favourites. Remove one to add another.`,
      );
    }
  }
  return Response.json(await listFavourites(context.env, user.id), { headers: NO_STORE });
}

/** `DELETE /api/favourites/:gameId`: removes a favourite (removing one not there is fine). */
export async function removeFavourite(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireUser(context);
  const gameId = gameIdOf(context);
  await context.env.DB.prepare("DELETE FROM favourite_games WHERE user_id = ? AND game_id = ?")
    .bind(user.id, gameId)
    .run();
  return Response.json(await listFavourites(context.env, user.id), { headers: NO_STORE });
}
