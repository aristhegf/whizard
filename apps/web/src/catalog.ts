import {
  CATALOG_GAMES,
  GAME_GROUPS as CORE_GAME_GROUPS,
  GUIDE_PAGES,
  TOPIC_SEO,
  cardWash,
  coverSmall,
  coverSrcSet,
  fewestPlayers,
  gameByAliasSlug,
  gameById,
  gameBySlug,
  groupById,
  groupBySlug,
  guideBySlug,
  isPlayable,
  topicSeoById,
  topicSeoFor,
  type CatalogGameDef,
  type CatalogIconName,
  type GameCategoryId,
  type GameGroupDef,
  type GameGroupId,
  type GameId,
  type GuidePageDef,
  type QuizTopicSeoDef,
  type SeoFaq,
} from "@whizard/game-core";
import type { IconName } from "./ui/Icon";

export type GameGroup = GameCategoryId;

export type WebGameGroup = Omit<GameGroupDef, "icon"> & { icon: IconName | null };

/**
 * The kinds of game on the Play screen, each with its chip's icon.
 * Assigning `CatalogIconName` directly to `IconName` enforces subset compatibility at compile time.
 */
export const GAME_GROUPS: WebGameGroup[] = CORE_GAME_GROUPS.map((group) => ({
  ...group,
  icon: group.icon,
}));

export interface CatalogGame extends Omit<CatalogGameDef, "groups" | "colors" | "icon" | "starts"> {
  /** The game's one category: a game is in exactly one, never two. */
  groups: [GameGroup];
  /** The glyph on the card's badge. */
  icon: IconName;
  /** Top and bottom of the card's colour wash. */
  colors: [string, string];
  /** The game a room opens with, for games without a page of their own. */
  starts?: GameId;
}

export const CATALOG: CatalogGame[] = CATALOG_GAMES.map((game) => {
  const { starts, ...rest } = game;
  const icon: IconName = rest.icon;
  return {
    ...rest,
    groups: [rest.groups[0]],
    colors: [rest.colors[0], rest.colors[1]],
    icon,
    ...(starts ? { starts } : {}),
  };
});

export {
  CATALOG_GAMES,
  GUIDE_PAGES,
  TOPIC_SEO,
  cardWash,
  coverSmall,
  coverSrcSet,
  fewestPlayers,
  gameByAliasSlug,
  gameById,
  gameBySlug,
  groupById,
  groupBySlug,
  guideBySlug,
  isPlayable,
  topicSeoById,
  topicSeoFor,
  type CatalogGameDef,
  type CatalogIconName,
  type GameCategoryId,
  type GameGroupDef,
  type GameGroupId,
  type GuidePageDef,
  type QuizTopicSeoDef,
  type SeoFaq,
};
