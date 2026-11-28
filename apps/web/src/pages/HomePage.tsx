import { useState, type CSSProperties } from "react";
import { CATALOG, GAME_GROUPS, isPlayable, type CatalogGame, type GameGroup } from "../catalog";
import { linkTo, useSearchParam } from "../router";
import { CardLandscape } from "../ui/CardLandscape";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { RoomGlow } from "../ui/RoomGlow";
import { Icon } from "../ui/Icon";
import { LiveCount } from "../ui/LiveCount";
import { useToast } from "../ui/toast";

/**
 * The Games page, after CrazyGames' game lists: a big title over one dense grid of game pictures,
 * about six across on a computer and two on a phone. A kind picked in the side strip (`?kind=`)
 * shows just its games, under its name.
 */
export function HomePage() {
  // The kind of game is picked in the side panel, as `?kind=` in the address.
  const kind = useSearchParam("kind");
  const picked = GAME_GROUPS.find((g) => g.id === kind && g.id !== "all");
  // The game the room glows for: the one under the mouse.
  const [hovered, setHovered] = useState<string | null>(null);

  // Playable games first, then the catalogue's own order.
  const games = CATALOG.filter((g) => !picked || g.groups.includes(picked.id as GameGroup)).sort(
    (a, b) => Number(isPlayable(b)) - Number(isPlayable(a)),
  );

  // The room lights up in the colours of the game under the mouse, or of the first game.
  const spotlight = hovered ?? games[0]?.id;
  const title = picked ? picked.name : "All games";

  return (
    <TopLayout active="home" className="play-page" reveal>
      <RoomGlow game={spotlight} />
      <section className="play" aria-labelledby="play-title">
        <header className="play-head" data-group={picked?.id}>
          <h1 id="play-title" className="poster play-title">
            {title}
          </h1>
          <LiveCount />
          {/* A kind of game picked in the side panel: a way back to all of them. */}
          {picked && (
            <a className="play-kind" data-group={picked.id} {...linkTo("/games")}>
              <Icon name="chevronLeft" size={14} stroke={2.6} />
              <span>All games</span>
            </a>
          )}
        </header>
        <ul className="game-grid" aria-label={picked ? picked.name : "Games"}>
          {games.map((game, i) => (
            <GameCard key={game.id} game={game} index={i} onSpotlight={setHovered} />
          ))}
        </ul>
      </section>
    </TopLayout>
  );
}

/** One game as a picture tile, in its own colours; the whole tile plays it. */
function GameCard({
  game,
  index = 0,
  onSpotlight,
}: {
  game: CatalogGame;
  index?: number;
  /** Lights the room in this game's colours, while the mouse or focus is on its card. */
  onSpotlight?: (game: string) => void;
}) {
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const style = {
    "--c1": game.colors[0],
    "--c2": game.colors[1],
    "--i": index,
  } as CSSProperties;
  const label = `Play ${game.name}`;

  // The whole card plays: a link or a button stretched over it, named for screen readers.
  const hit = game.href ? (
    <a className="wx-hit" aria-label={label} {...linkTo(game.href)} />
  ) : game.starts ? (
    // Games without a page of their own open a room straight away.
    <button
      className="wx-hit"
      aria-label={label}
      aria-busy={opening}
      disabled={opening}
      onClick={() => {
        setOpening(true);
        startRoom(undefined, game.starts).catch((error: unknown) => {
          setOpening(false);
          toast.show({ title: createFailed(error), status: "error" });
        });
      }}
    />
  ) : null;
  // From Uiverse.io by KSAplay - https://uiverse.io/KSAplay/strong-donkey-70
  // MIT License, Copyright (c) KSAplay (Kenny)
  // The game's picture: the "Minimalist Weather Card"'s landscape, with the game's art rising
  // from behind the hills. Its name slides up over it under the pointer, as on CrazyGames.
  return (
    <li
      className={`wx-card play-card${isPlayable(game) ? "" : " unavailable"}`}
      style={style}
      onPointerEnter={() => onSpotlight?.(game.id)}
      onFocus={() => onSpotlight?.(game.id)}
    >
      <CardLandscape art={game.art} />
      <span className="wx-tile-name" aria-hidden="true">
        {isPlayable(game) ? game.name : `${game.name} · Soon`}
      </span>
      {hit}
    </li>
  );
}
