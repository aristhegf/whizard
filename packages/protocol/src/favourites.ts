// Favourite games: shapes shared by `/api/favourites` and the web app.

/** How many favourites one player can keep. */
export const FAVOURITES_MAX = 100;

/**
 * A favourite's id: a catalogue game id (`logic`, `word-rush`) or a quiz topic written as
 * `quiz:<topicId>` (`quiz:bible`). Topics are added by admins, so only the shape is checked.
 */
const FAVOURITE_ID_PATTERN = /^(quiz:)?[a-z0-9][a-z0-9_-]{0,39}$/;

export function isFavouriteId(value: string): boolean {
  return FAVOURITE_ID_PATTERN.test(value);
}

/** The favourite id of a quiz topic. */
export const topicFavouriteId = (topicId: string): string => `quiz:${topicId}`;

/** `GET /api/favourites`: the player's favourite game ids, newest first. */
export interface FavouritesList {
  games: string[];
}
