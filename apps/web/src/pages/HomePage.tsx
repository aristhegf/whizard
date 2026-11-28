import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CATALOG, GAME_GROUPS, isPlayable, type CatalogGame, type GameGroup } from "../catalog";
import { linkTo, useSearchParam } from "../router";
import { CardLandscape } from "../ui/CardLandscape";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { useMediaQuery } from "../ui/common";
import { RoomGlow } from "../ui/RoomGlow";
import { Icon } from "../ui/Icon";
import { LiveCount } from "../ui/LiveCount";
import { ToyScene } from "../ui/toys/ToyScene";
import { useToast } from "../ui/toast";

/**
 * The Games page, after CrazyGames' home page: the title, then a row of games for each kind of
 * game, under its name in the kind's own colour, each row sliding sideways with arrows at either
 * end. A game of two kinds is in both rows. A kind picked in the side strip (`?kind=`) shows just
 * its games, all at once.
 */
export function HomePage() {
  // The kind of game is picked in the side panel, as `?kind=` in the address.
  const kind = useSearchParam("kind");
  const picked = GAME_GROUPS.find((g) => g.id === kind && g.id !== "all");
  // The game the room glows for: the one under the mouse.
  const [hovered, setHovered] = useState<string | null>(null);
  const paged = useMediaQuery("(min-width: 1100px)");

  // Playable games first, then the catalogue's own order.
  const gamesOf = (id: string) =>
    CATALOG.filter((g) => g.groups.includes(id as GameGroup)).sort(
      (a, b) => Number(isPlayable(b)) - Number(isPlayable(a)),
    );
  const rows = (picked ? [picked] : GAME_GROUPS.filter((g) => g.id !== "all"))
    .map((g) => ({ group: g, games: gamesOf(g.id) }))
    .filter((row) => row.games.length > 0);

  // The room lights up in the colours of the game under the mouse, or of the first game.
  const spotlight = hovered ?? rows[0]?.games[0]?.id;

  return (
    <TopLayout active="home" className="play-page" reveal>
      <RoomGlow game={spotlight} />
      <section className="play" aria-labelledby="play-title">
        <header className="play-head">
          <LiveCount />
          {/* Phones: three small toys drifting slowly behind the title, and no mascot. */}
          {!paged && <ToyScene className="play-drift" layout="drift" />}
          {paged && (
            <ToyScene
              className="play-hero-art"
              mascot="/art/mascot/hero.webp"
              layout="band"
              width={866}
              height={857}
            />
          )}
          <h1 id="play-title" className="poster play-title">
            What do you want to <span className="gold-text">play?</span>
          </h1>
          <p className="play-subtitle">Pick a game, invite your friends, and let the fun begin.</p>
          {/* The kind of game picked in the side panel, with a way back to all of them. */}
          {picked && (
            <a className="play-kind" data-group={picked.id} {...linkTo("/games")}>
              <span>{picked.name}</span>
              <Icon name="close" size={14} stroke={2.6} />
              <span className="sr-only">: show all games</span>
            </a>
          )}
        </header>
        <div className="game-rows">
          {rows.map((row) => (
            <GameRow
              key={row.group.id}
              group={row.group}
              games={row.games}
              all={!!picked}
              onSpotlight={setHovered}
            />
          ))}
        </div>
      </section>
    </TopLayout>
  );
}

/**
 * One kind of game's row: its name in its own colour (and, on the full page, a link to just its
 * games), then its cards sliding sideways, with arrows at either end. `all` shows every card at
 * once instead, in rows that wrap.
 */
function GameRow({
  group,
  games,
  all,
  onSpotlight,
}: {
  group: (typeof GAME_GROUPS)[number];
  games: CatalogGame[];
  all: boolean;
  onSpotlight: (game: string) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // Whether the row is at its start or its end, for the arrows.
  const [ends, setEnds] = useState({ start: true, end: true });
  const titleId = `row-${group.id}`;

  const measure = () => {
    const list = listRef.current;
    if (!list) return;
    setEnds({
      // A few pixels' grace: snapping can leave the row a little off its very start or end.
      start: list.scrollLeft <= 8,
      end: list.scrollLeft + list.clientWidth >= list.scrollWidth - 8,
    });
  };

  // A resized window changes how much of the row fits.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const resized = new ResizeObserver(measure);
    resized.observe(list);
    return () => resized.disconnect();
  }, []);

  /** Most of a screen along, either way, keeping a card from the last view in sight. */
  const step = (direction: 1 | -1) => {
    const list = listRef.current;
    if (!list) return;
    list.scrollBy({ left: direction * list.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <section
      className={`game-row${all ? " is-all" : ""}`}
      data-group={group.id}
      aria-labelledby={titleId}
    >
      <div className="game-row-head">
        <h2 id={titleId} className="game-row-title">
          {group.icon && <Icon name={group.icon} size={22} />}
          {group.name}
        </h2>
        {!all && (
          <a className="game-row-more" {...linkTo(`/games?kind=${group.id}`)}>
            See all <span className="sr-only">{group.name} games</span>
            <Icon name="chevronRight" size={16} stroke={2.6} />
          </a>
        )}
      </div>
      <div className="game-row-track">
        <ul
          ref={listRef}
          className="game-row-cards"
          aria-label={`${group.name} games`}
          onScroll={measure}
        >
          {games.map((game, i) => (
            <GameCard key={game.id} game={game} index={i} onSpotlight={onSpotlight} />
          ))}
        </ul>
        {!all && (
          <>
            <button
              className="play-arrow play-arrow-prev"
              aria-label={`Previous ${group.name} games`}
              hidden={ends.start}
              onClick={() => step(-1)}
            >
              <Icon name="chevronLeft" size={22} stroke={2.6} />
            </button>
            <button
              className="play-arrow play-arrow-next"
              aria-label={`More ${group.name} games`}
              hidden={ends.end}
              onClick={() => step(1)}
            >
              <Icon name="chevronRight" size={22} stroke={2.6} />
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** One game as a poster: its own colours, its art in a burst of light, its name big. */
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
  // "1-20 players" as just "1-20".
  const players = game.players.replace(/\s*players?$/i, "");

  // From Uiverse.io by KSAplay - https://uiverse.io/KSAplay/strong-donkey-70
  // MIT License, Copyright (c) KSAplay (Kenny)
  // The layout of the "Minimalist Weather Card": the landscape on top, then the game's name, what
  // it is and how many play in rows on white.
  return (
    <li
      className={`wx-card play-card${isPlayable(game) ? "" : " unavailable"}`}
      style={style}
      onPointerEnter={() => onSpotlight?.(game.id)}
      onFocus={() => onSpotlight?.(game.id)}
    >
      <CardLandscape art={game.art} />
      <section className="wx-content">
        <div className="wx-forecast">
          <div>
            <h3 className="wx-name">{game.name}</h3>
          </div>
          <div className="wx-separator" />
          <div>
            <p className="wx-desc">{game.description}</p>
            <p className="wx-players">
              {isPlayable(game) ? players : "Soon"}
              {isPlayable(game) && <span className="sr-only"> players</span>}
            </p>
          </div>
        </div>
      </section>
      {hit}
    </li>
  );
}
