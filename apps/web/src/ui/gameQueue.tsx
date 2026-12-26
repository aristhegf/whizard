import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CATALOG, coverSmall, isPlayable } from "../catalog";
import type { RoomClient, RoomSnapshot } from "../roomClient";
import { cssZoom } from "./common";
import { Icon, type IconName } from "./Icon";

/** The most games that can wait in the queue, as the server has it. */
const QUEUE_MAX = 8;
/** How long after the last change the room's own copy of the queue is trusted over this one. */
const SETTLE_MS = 1500;

const PRESETS: { label: string; icon: IconName; games: string[] }[] = [
  {
    label: "Friday Squad",
    icon: "users",
    games: ["most-likely-to", "impostor", "bluff-master", "category-clash"],
  },
  { label: "Couples Night", icon: "heart", games: ["how-well", "predict-me", "would-you-rather"] },
  { label: "Brainiac", icon: "bulb", games: ["quiz", "higher-lower", "connections", "patterns"] },
];

const gameOf = (id: string) => CATALOG.find((g) => g.id === id);
export const gameName = (id: string) => gameOf(id)?.name ?? id;

/** A queued game's picture, small. */
export function QueueThumb({ id }: { id: string }) {
  const game = gameOf(id);
  return (
    <span className={game?.cover ? "queue-thumb" : "queue-thumb art"}>
      <img src={game?.cover ? coverSmall(game.cover) : (game?.art ?? "")} alt="" />
    </span>
  );
}

/** What's next in the queue, for a finished game's results: null when nothing is queued. */
export interface NextGame {
  name: string;
  go: () => void;
}

export const NextGameContext = createContext<NextGame | null>(null);

/** On a finished game's results, beside Play Again: the host's way on to the next queued game. */
export function NextGameButton() {
  const next = useContext(NextGameContext);
  if (!next) return null;
  return (
    <button className="btn btn-gold" onClick={next.go}>
      <Icon name="skip" size={20} />
      Next: {next.name}
    </button>
  );
}

/** What everyone but the host sees there. */
export function WaitingForNextGame() {
  const next = useContext(NextGameContext);
  return (
    <p className="muted center">
      Waiting for the host to start the next game.{next && ` Up next: ${next.name}.`}
    </p>
  );
}

/**
 * The queue in a sheet: the games in the order they'll be played, and for the host every game to
 * add with a tap. Everyone else can look.
 */
export function GameQueue({
  room,
  client,
  isHost,
  onPlayNext,
}: {
  room: RoomSnapshot;
  client: RoomClient;
  isHost: boolean;
  /** Goes on to the first queued game now, where that can be done. */
  onPlayNext: (() => void) | null;
}) {
  // The host's own copy, so quick taps add up instead of each starting from what the room last
  // sent. It gives way to the room's once they've stopped.
  const [draft, setDraft] = useState(room.playlist);
  useEffect(() => {
    const timer = setTimeout(() => setDraft(room.playlist), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [room.playlist, draft]);
  const queue = isHost ? draft : room.playlist;
  const full = queue.length >= QUEUE_MAX;

  // Adding a game makes the list above the grid longer. The sheet scrolls by as much, so the game
  // under the finger stays there for the next tap.
  const grid = useRef<HTMLUListElement>(null);
  const gridTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const before = gridTop.current;
    gridTop.current = null;
    if (before === null || !grid.current) return;
    const moved = grid.current.getBoundingClientRect().top - before;
    let scroller = grid.current.parentElement;
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    if (scroller) scroller.scrollTop += moved / cssZoom(scroller);
  }, [draft]);
  const add = (id: string) => {
    gridTop.current = grid.current?.getBoundingClientRect().top ?? null;
    change([...queue, id]);
  };

  const change = (games: string[]) => {
    setDraft(games);
    client.setPlaylist(games);
  };
  const moveUp = (at: number) => {
    const games = [...queue];
    games.splice(at - 1, 0, ...games.splice(at, 1));
    change(games);
  };

  return (
    <div className="queue">
      {queue.length > 0 ? (
        <ol className="queue-list" aria-label="Up next">
          {queue.map((id, at) => (
            <li key={`${id}-${at}`} className="queue-row">
              <QueueThumb id={id} />
              <strong>{gameName(id)}</strong>
              {isHost && at > 0 && (
                <button
                  className="queue-btn up"
                  aria-label={`Move ${gameName(id)} up`}
                  onClick={() => moveUp(at)}
                >
                  <Icon name="chevronDown" size={22} stroke={2.4} />
                </button>
              )}
              {isHost && (
                <button
                  className="queue-btn"
                  aria-label={`Remove ${gameName(id)} from the queue`}
                  onClick={() => change(queue.filter((_, i) => i !== at))}
                >
                  <Icon name="close" size={20} stroke={2.4} />
                </button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="queue-empty">
          {isHost
            ? `Tap games in the order you want to play them. They come after ${gameName(room.game.id)}.`
            : "The host hasn’t queued any games."}
        </p>
      )}
      {isHost && queue.length === 0 && (
        <div className="queue-presets" role="group" aria-label="Ready-made queues">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              className="queue-preset"
              onClick={() => change(preset.games)}
            >
              <Icon name={preset.icon} size={18} />
              {preset.label}
            </button>
          ))}
        </div>
      )}
      {isHost && queue.length > 0 && onPlayNext && (
        <button className="btn queue-now" onClick={onPlayNext}>
          <Icon name="skip" size={18} />
          Skip to {gameName(queue[0]!)} now
        </button>
      )}
      {isHost && (
        <>
          <h3 className="queue-title">
            {full ? `That’s the most: ${QUEUE_MAX} games` : "Add a game"}
          </h3>
          <ul ref={grid} className="queue-games" aria-label="Games to add">
            {CATALOG.filter(isPlayable).map((game) => (
              <li key={game.id}>
                <button
                  className="queue-game"
                  aria-label={`Add ${game.name}`}
                  disabled={full}
                  onClick={() => add(game.id)}
                >
                  <QueueThumb id={game.id} />
                  {queue.includes(game.id) && (
                    <span className="queue-place" aria-hidden="true">
                      {queue.flatMap((id, at) => (id === game.id ? [at + 1] : [])).join(", ")}
                    </span>
                  )}
                  <span className="queue-game-name">{game.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
