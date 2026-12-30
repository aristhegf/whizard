import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { topicFavouriteId } from "@whizard/protocol";
import {
  CATALOG,
  GAME_GROUPS,
  fewestPlayers,
  isPlayable,
  type CatalogGame,
  type GameGroup,
} from "../catalog";
import { useAccount } from "../account";
import { useFavourites } from "../favourites";
import { prefersStill } from "../display";
import { linkTo, navigate, useSearchParam } from "../router";
import { isComingSoon } from "../topicTiles";
import { artSrc, topicCover, useTopics, type TopicInfo } from "../topics";
import { CardCover, CardLandscape } from "../ui/CardLandscape";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { RoomGlow } from "../ui/RoomGlow";
import { Icon } from "../ui/Icon";
import { LiveCount } from "../ui/LiveCount";
import { errorText } from "../ui/common";
import { useToast } from "../ui/toast";

/**
 * The Games page, after CrazyGames: a big title, then a section for each kind of game, each one
 * row of game pictures that slides sideways. A game of two kinds is in both. A kind picked in the
 * side strip (`?kind=`) shows just its games, under its name, in a grid.
 */
export function HomePage() {
  // The kind of game is picked in the side panel, as `?kind=` in the address.
  const kind = useSearchParam("kind");
  const picked = GAME_GROUPS.find((g) => g.id === kind && g.id !== "all");
  // The game the room glows for: the one under the mouse.
  const [hovered, setHovered] = useState<string | null>(null);

  // Playable games first, then the catalogue's own order.
  const gamesOf = (id: string) =>
    CATALOG.filter((g) => g.groups.includes(id as GameGroup)).sort(
      (a, b) => Number(isPlayable(b)) - Number(isPlayable(a)),
    );
  // The quiz's topics are games of their own in the Quiz section: Bible, Quran, History and the
  // rest, each starting a quiz on it. Topics with no questions yet stay out.
  const { topics, loading } = useTopics("public");
  const quizTopics = topics.filter((topic) => !isComingSoon(topic, loading));
  const tilesOf = (id: string): ReactNode[] =>
    id === "quiz"
      ? quizTopics.map((topic, i) => (
          <TopicCard key={topic.id} topic={topic} index={i} onSpotlight={setHovered} />
        ))
      : gamesOf(id).map((game, i) => (
          <GameCard key={game.id} game={game} index={i} onSpotlight={setHovered} />
        ));
  // What the player hearted, newest first, as a row of their own above the kinds.
  const { ids } = useFavourites();
  const favourites = ids.flatMap((id, i) => {
    const topic = quizTopics.find((t) => topicFavouriteId(t.id) === id);
    if (topic) return <TopicCard key={id} topic={topic} index={i} onSpotlight={setHovered} />;
    const game = CATALOG.find((g) => g.id === id && isPlayable(g));
    return game ? <GameCard key={id} game={game} index={i} onSpotlight={setHovered} /> : [];
  });
  const sections = GAME_GROUPS.filter((g) => g.id !== "all")
    .map((group) => ({ group, tiles: tilesOf(group.id) }))
    .filter((section) => section.tiles.length > 0);

  // The room lights up in the colours of the game under the mouse, or of the first game.
  const spotlight = hovered ?? (picked ? gamesOf(picked.id)[0]?.id : sections[0]?.group.id);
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
        {picked ? (
          <ul className="game-grid" aria-label={picked.name}>
            {tilesOf(picked.id)}
          </ul>
        ) : (
          <div className="game-rows">
            {favourites.length > 0 && (
              <GameRow group={{ id: "favourites", name: "Favourite" }} title="Your favourites">
                {favourites}
              </GameRow>
            )}
            {sections.map(({ group, tiles }) => (
              <GameRow key={group.id} group={group} href={group.path}>
                {tiles}
              </GameRow>
            ))}
            <section className="seo-below-panel" aria-labelledby="game-guides-title">
              <h2 id="game-guides-title">Game guides & categories</h2>
              <ul className="seo-chips">
                <li>
                  <a className="seo-chip-link" {...linkTo("/play-with-friends")}>
                    Play with friends
                  </a>
                </li>
                <li>
                  <a className="seo-chip-link" {...linkTo("/study-and-exams")}>
                    Study & exams
                  </a>
                </li>
                {GAME_GROUPS.filter((g) => g.id !== "all").map((g) => (
                  <li key={g.id}>
                    <a className="seo-chip-link" {...linkTo(g.path)}>
                      {g.name}
                    </a>
                  </li>
                ))}
                {CATALOG.filter((g) =>
                  [
                    "logic",
                    "impostor",
                    "connections",
                    "draw-and-guess",
                    "how-well",
                    "most-likely-to",
                    "whose-eyes",
                    "word-rush",
                  ].includes(g.id),
                ).map((g) => (
                  <li key={g.id}>
                    <a className="seo-chip-link" {...linkTo(g.landingPath)}>
                      {g.name}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </section>
    </TopLayout>
  );
}

/**
 * One kind of game: its name in its own colour, over one row of its game pictures that slides
 * sideways when there are more than fit. As on CrazyGames, arrows show at either end while the
 * pointer or a finger is on the row and there's more that way; and the first time the row comes
 * into sight, it slides along by itself and back, to show that it moves.
 */
function GameRow({
  group,
  title = group.name,
  href,
  children,
}: {
  group: { id: string; name: string };
  /** The row's heading, when it isn't just the group's name. */
  title?: string;
  /** Canonical category hub URL when this row represents a fixed game category. */
  href?: string;
  /** Its tiles. */
  children: ReactNode;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // Whether the row is at its start or its end, for the arrows.
  const [ends, setEnds] = useState({ start: true, end: true });
  // A finger on the row shows its arrows until it touches somewhere else (a pointer shows them by
  // hovering, in CSS).
  const [touched, setTouched] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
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

  // The first time the row is in sight, if it has more than fits, it slides along and back.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const still =
      prefersStill() ||
      // Automated tests click the pictures; a row moving under them only gets in the way.
      navigator.webdriver;
    if (still) return;
    let timer: number | undefined;
    // Anyone reaching for the row stops the show at once.
    const stop = () => {
      window.clearTimeout(timer);
      seen.disconnect();
    };
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        const more = list.scrollWidth - list.clientWidth;
        if (more < 8 || list.scrollLeft > 8) return;
        timer = window.setTimeout(() => {
          list.scrollBy({ left: Math.min(more, list.clientWidth * 0.8), behavior: "smooth" });
          timer = window.setTimeout(() => list.scrollTo({ left: 0, behavior: "smooth" }), 1100);
        }, 500);
      },
      { threshold: 0.75 },
    );
    seen.observe(list);
    const reach = ["pointerdown", "wheel", "touchstart", "keydown"] as const;
    for (const type of reach) list.addEventListener(type, stop, { passive: true });
    return () => {
      stop();
      for (const type of reach) list.removeEventListener(type, stop);
    };
  }, []);

  // A touch anywhere outside the row puts its arrows away.
  useEffect(() => {
    if (!touched) return;
    const away = (event: TouchEvent) => {
      if (!sectionRef.current?.contains(event.target as Node)) setTouched(false);
    };
    document.addEventListener("touchstart", away, { capture: true, passive: true });
    return () => document.removeEventListener("touchstart", away, { capture: true });
  }, [touched]);

  /** Most of a screen along, either way, keeping a picture from the last view in sight. */
  const step = (direction: 1 | -1) => {
    const list = listRef.current;
    if (!list) return;
    list.scrollBy({ left: direction * list.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <section
      className="game-row"
      data-group={group.id}
      ref={sectionRef}
      data-touched={touched || undefined}
      aria-labelledby={titleId}
      onTouchStart={() => setTouched(true)}
    >
      <h2 id={titleId} className="game-row-title">
        {href ? (
          <a className="row-title-link" {...linkTo(href)}>
            {title}
          </a>
        ) : (
          title
        )}
      </h2>
      <div className="game-row-track">
        <ul
          ref={listRef}
          className="game-row-cards"
          aria-label={`${group.name} games`}
          onScroll={measure}
        >
          {children}
        </ul>
        <button
          className="game-row-arrow is-prev"
          aria-label={`Previous ${group.name} games`}
          hidden={ends.start}
          onClick={() => step(-1)}
        >
          <Icon name="chevronLeft" size={24} stroke={2.6} />
        </button>
        <button
          className="game-row-arrow is-next"
          aria-label={`More ${group.name} games`}
          hidden={ends.end}
          onClick={() => step(1)}
        >
          <Icon name="chevronRight" size={24} stroke={2.6} />
        </button>
      </div>
    </section>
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
      onPointerDown={() => void import("../RoomScreen")}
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
      {game.cover ? <CardCover cover={game.cover} /> : <CardLandscape art={game.art} />}
      <PlayersBadge fewest={fewestPlayers(game)} />
      <span className="wx-tile-name" aria-hidden="true">
        {opening ? "Opening…" : isPlayable(game) ? game.name : `${game.name} · Soon`}
      </span>
      {hit}
      <FavouriteButton id={game.id} name={game.name} />
    </li>
  );
}

/** Every topic is a quiz, so they all take as many people as the quiz does. */
const QUIZ_FEWEST = fewestPlayers(CATALOG.find((game) => game.id === "quiz")!);

/**
 * One of the quiz's topics as a game of its own, in the Quiz section: its picture in its own
 * colours, and the whole tile starts a quiz on it.
 */
function TopicCard({
  topic,
  index = 0,
  onSpotlight,
}: {
  topic: TopicInfo;
  index?: number;
  onSpotlight?: (game: string) => void;
}) {
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const style = {
    "--c1": topic.colors[0],
    "--c2": topic.colors[1],
    "--i": index,
  } as CSSProperties;
  const cover = topicCover(topic);
  // From Uiverse.io by KSAplay - https://uiverse.io/KSAplay/strong-donkey-70
  // MIT License, Copyright (c) KSAplay (Kenny)
  return (
    <li
      className="wx-card play-card"
      style={style}
      onPointerEnter={() => onSpotlight?.("quiz")}
      onFocus={() => onSpotlight?.("quiz")}
    >
      {cover ? <CardCover cover={cover} /> : <CardLandscape art={artSrc(topic)} />}
      <PlayersBadge fewest={QUIZ_FEWEST} />
      <span className="wx-tile-name" aria-hidden="true">
        {opening ? "Opening…" : topic.name}
      </span>
      <button
        className="wx-hit"
        aria-label={`Play ${topic.name} quiz`}
        aria-busy={opening}
        disabled={opening}
        onPointerDown={() => void import("../RoomScreen")}
        onClick={() => {
          setOpening(true);
          startRoom({ category: topic.id }).catch((error: unknown) => {
            setOpening(false);
            toast.show({ title: createFailed(error), status: "error" });
          });
        }}
      />
      <FavouriteButton id={topicFavouriteId(topic.id)} name={topic.name} />
    </li>
  );
}

/** In a tile's top-left corner, how many people the game takes: "2+" is two or more. */
function PlayersBadge({ fewest }: { fewest: number }) {
  return (
    <span className="wx-players" role="img" aria-label={`${fewest} or more players`}>
      <Icon name="users" size={14} stroke={2.4} />
      {fewest}+
    </span>
  );
}

/**
 * The heart in a tile's top-right corner: marks the game as a favourite. Its own button, above the
 * tile's play button, so pressing it never starts the game. A guest is asked to sign in.
 */
function FavouriteButton({ id, name }: { id: string; name: string }) {
  const toast = useToast();
  const account = useAccount();
  const { isFavourite, toggle } = useFavourites();
  const on = isFavourite(id);
  return (
    <button
      type="button"
      className="wx-fav"
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      onClick={() => {
        if (account.status !== "ready" || !account.user) {
          toast.show({
            title: "Sign in to save favourites",
            description: "Your favourite games are kept with your account.",
            status: "info",
            action: { label: "Sign in", onClick: () => navigate("/account") },
          });
          return;
        }
        toggle(id).catch((error: unknown) => {
          toast.show({ title: errorText(error), status: "error" });
        });
      }}
    >
      <Icon name="heart" size={16} stroke={2.4} fill={on} />
    </button>
  );
}
