import {
  normalizeRoomCode,
  ROOM_CODE_LENGTH,
  type ScreenStanding,
  type ScreenView,
} from "@whizard/game-core";
import { motion } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { fetchRoomStatus } from "./api";
import { CATALOG, coverSmall } from "./catalog";
import { usePrefersStill } from "./display";
import { SPRING_LAYOUT } from "./lib/ease";
import type { RoomClientState, RoomSnapshot } from "./roomClient";
import { navigate, roomPath, tvPath } from "./router";
import { play } from "./sounds";
import { loadTvLook, saveTvLook, type TvLook } from "./storage";
import { Avatar } from "./ui/Avatar";
import { useShakeOnError } from "./ui/errorShake";
import { Icon } from "./ui/Icon";
import { LiveReactions } from "./ui/LiveReactions";
import { LogoMark } from "./ui/Logo";
import { MuteButton } from "./ui/MuteButton";
import { Podium } from "./ui/Podium";
import { QrCode } from "./ui/QrCode";
import { Segmented } from "./ui/SettingControls";
import { useRoom } from "./useRoom";
import { useServerNow } from "./useServerNow";

/**
 * A room on a television, for a game night: everyone playing and their places as they change, then
 * the night's overall standings and what the host has lined up next. It only watches. It has no
 * player, so it takes nobody's place in the room, and the questions stay on the phones.
 */
export function TvScreen({ code }: { code: string | null }) {
  // Everything on the page is sized in rems, which here follow the size of the screen: a
  // television is read from across the room, whatever resolution it says it has.
  useLayoutEffect(() => {
    document.documentElement.classList.add("tv-mode");
    return () => document.documentElement.classList.remove("tv-mode");
  }, []);

  const room = code === null ? null : normalizeRoomCode(code);
  if (!room) {
    return <PickRoom problem={code === null ? null : "That isn’t a valid room code"} />;
  }
  return <TvRoom key={room} code={room} />;
}

/** Asks which room to show. The last one's reason for closing shows here too. */
function PickRoom({ problem }: { problem: string | null }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState(problem);
  const [attempt, setAttempt] = useState(0);
  const { ref, isError, message } = useShakeOnError<HTMLDivElement>(error, attempt);
  const latest = useRef("");

  const show = async (typed: string) => {
    latest.current = typed;
    const fail = (why: string) => {
      if (latest.current !== typed) return;
      setError(why);
      setAttempt((n) => n + 1);
    };
    const room = normalizeRoomCode(typed);
    if (!room) return fail(`Codes are ${ROOM_CODE_LENGTH} letters and numbers`);
    try {
      const status = await fetchRoomStatus(room);
      if (latest.current !== typed) return;
      if (status) navigate(tvPath(room));
      else fail("No room with that code");
    } catch {
      fail("Couldn’t check. Try again");
    }
  };

  return (
    <div className="tv tv-pick">
      <form
        className="tv-pick-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void show(code);
        }}
      >
        <LogoMark />
        <h1>Show a room on this screen</h1>
        <p>Type the code from the host’s phone.</p>
        <div ref={ref} className={`tv-code-field t-input${isError ? " is-error" : ""}`}>
          <input
            name="code"
            aria-label="Room code"
            aria-invalid={isError}
            aria-describedby="tv-code-error"
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            placeholder={"•".repeat(ROOM_CODE_LENGTH)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            onChange={(event) => {
              const typed = event.target.value;
              latest.current = typed;
              setCode(typed);
              setError(null);
              // The last letter is enough: buttons are slow to reach with a remote.
              if (normalizeRoomCode(typed)) void show(typed);
            }}
          />
        </div>
        <p id="tv-code-error" className="tv-code-error" role="alert">
          {isError && message}
        </p>
        <button className="btn btn-gold" type="submit">
          Show room
        </button>
      </form>
    </div>
  );
}

function TvRoom({ code }: { code: string }) {
  const { client, state } = useRoom(code, true);
  const { room, screen: view } = state;
  useKeepAwake();
  useTvSounds(state);
  const [look, setLook] = useState(loadTvLook);

  if (state.fatal) return <PickRoom problem={state.fatal} />;
  if (!room) {
    return (
      <div className="tv tv-pick" role="status">
        <p>Finding room {code}…</p>
      </div>
    );
  }

  const inLobby = room.phase === "lobby" || !view;
  return (
    <div className="tv">
      <TvBar room={room} view={inLobby ? null : view} />
      {inLobby ? (
        <TvLobby room={room} />
      ) : view.final ? (
        <TvResults room={room} view={view} />
      ) : (
        <TvGame room={room} view={view} look={look} serverNow={client.serverNow} />
      )}
      <TvFoot
        room={room}
        live={state.connection === "open"}
        look={look}
        onLook={(next) => {
          setLook(next);
          saveTvLook(next);
        }}
      />
      <LiveReactions client={client} playerId={null} watching />
    </div>
  );
}

const gameOf = (id: string) => CATALOG.find((g) => g.id === id);
const gameName = (id: string) => gameOf(id)?.name ?? id;

const avatarIn = (room: RoomSnapshot) => {
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  return (id: string) => avatars.get(id) ?? null;
};

function TvBar({ room, view }: { room: RoomSnapshot; view: ScreenView | null }) {
  return (
    <header className="tv-bar">
      <div className="tv-brand">
        <LogoMark />
        <h1>Whizard</h1>
      </div>
      {view && (
        <>
          <p className="tv-now">
            <strong>{gameName(view.game)}</strong>
            {view.progress && <span>{view.progress}</span>}
          </p>
          <p className="tv-join">
            Join at <strong translate="no">{room.code}</strong>
          </p>
        </>
      )}
    </header>
  );
}

function TvLobby({ room }: { room: RoomSnapshot }) {
  const url = `${location.origin}${roomPath(room.code)}`;
  return (
    <div className="tv-lobby">
      <section className="tv-invite" aria-label="How to join">
        <div className="tv-qr">
          <QrCode value={url} label="QR code that opens this room" />
        </div>
        <div>
          <p>
            Scan, or go to <b translate="no">{location.host}</b> and type
          </p>
          <strong className="tv-code" translate="no">
            {room.code}
          </strong>
        </div>
      </section>
      {room.nightScores.length > 0 ? (
        <section className="tv-crowd" aria-label="Overall standings">
          <h2>Overall tonight</h2>
          <TvOverall room={room} />
        </section>
      ) : (
        <section className="tv-crowd" aria-label="Players">
          <h2>
            {room.players.length === 0
              ? "Waiting for players"
              : `${room.players.length} ${room.players.length === 1 ? "player" : "players"} in`}
          </h2>
          <ul className={room.players.length > 12 ? "is-packed" : undefined}>
            {room.players.slice(0, TV_FACES).map((p) => (
              <li key={p.id} className={p.connected ? undefined : "is-away"}>
                <Avatar id={p.avatar} name={p.nickname} size={160} />
                <span>{p.nickname}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <TvNext room={room} current />
    </div>
  );
}

/** What the host has picked and queued. In the lobby the picked game leads the list. */
function TvNext({ room, current = false }: { room: RoomSnapshot; current?: boolean }) {
  const [first, ...later] = [...(current ? [room.game.id] : []), ...room.playlist];
  if (!first) return null;
  const cover = gameOf(first)?.cover;
  return (
    <section className="tv-next" aria-label="Next game">
      {cover && <img src={coverSmall(cover)} alt="" />}
      <p>
        <span>Next game</span>
        <strong>{gameName(first)}</strong>
      </p>
      {later.length > 0 && (
        <p>
          <span>Then</span>
          {later.map(gameName).join(", ")}
        </p>
      )}
    </section>
  );
}

/**
 * The night so far: wins across every game this room has played. People level on wins are
 * separated by how many players they've finished ahead of.
 */
function overall(room: RoomSnapshot): ScreenStanding[] {
  const { nightScores } = room;
  return nightScores.map((s) => ({
    playerId: s.playerId,
    nickname: s.nickname,
    rank: nightScores.findIndex((o) => o.wins === s.wins && o.beaten === s.beaten) + 1,
    value: String(s.wins),
    unit: s.wins === 1 ? "win" : "wins",
    note: `${s.games} ${s.games === 1 ? "game" : "games"}`,
    status: "in",
  }));
}

const ORDINALS = ["1st", "2nd", "3rd"];

/** The overall standings: the top three on a stage, then everyone else in a list. */
function TvOverall({ room }: { room: RoomSnapshot }) {
  const standings = overall(room);
  return (
    <>
      <TvStage room={room} standings={standings.slice(0, 3)} raced />
      {standings.length > 3 && <TvBoard room={room} standings={standings.slice(3)} short />}
    </>
  );
}

/** Three players on a stage: first in the middle and highest, second and third either side. */
function TvStage({
  room,
  standings,
  raced,
  moves = NO_MOVES,
  answered = [],
}: {
  room: RoomSnapshot;
  standings: ScreenStanding[];
  /** Whether anyone is ahead yet. Until then the stage has no places and no winner. */
  raced: boolean;
  moves?: Moves;
  answered?: string[];
}) {
  const still = usePrefersStill();
  const avatarOf = avatarIn(room);
  return (
    <ol className="tv-stars" aria-label="Top three">
      {standings.map((s, i) => {
        const gone = isGone(s);
        const crowned = i === 0 && raced && !gone;
        return (
          <motion.li
            key={s.playerId}
            layout={still ? false : "position"}
            transition={SPRING_LAYOUT}
            className={`tv-star is-${i + 1}${gone ? " is-gone" : ""}`}
          >
            <div className="tv-star-face">
              {crowned && <Laurel />}
              <Avatar id={avatarOf(s.playerId)} name={s.nickname} size={240} />
              {crowned && <Laurel mirrored />}
              {/* Two people level share a place. */}
              {raced && <span className="tv-star-place">{ORDINALS[s.rank - 1]}</span>}
              {crowned && (
                <span className="tv-star-cup">
                  <Icon name="trophy" size={40} stroke={2.2} />
                </span>
              )}
            </div>
            <b>{s.nickname}</b>
            <span className="tv-star-score">
              {s.value} {s.unit}
              {STATUS[s.status] && <small>{STATUS[s.status]}</small>}
              <Moved by={moves.get(s.playerId) ?? 0} />
              {answered.includes(s.playerId) && <Answered />}
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}

/** Each leaf of a branch, from its foot to its tip: where it grows, and which way it points. */
const LEAVES = Array.from({ length: 7 }, (_, i) => {
  const t = i / 6;
  return { x: 50 - 34 * Math.sin(t * Math.PI * 0.62), y: 150 - 132 * t, lean: -38 + 62 * t };
});

/** One side of the winner's laurel. */
function Laurel({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg
      className={mirrored ? "tv-laurel is-mirrored" : "tv-laurel"}
      viewBox="-12 -8 84 176"
      aria-hidden="true"
    >
      <path
        d={`M56 162 ${LEAVES.map((l) => `L${l.x.toFixed(1)} ${l.y.toFixed(1)}`).join(" ")}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {LEAVES.flatMap(({ x, y, lean }) =>
        [lean - 36, lean + 44].map((angle) => (
          <path
            key={`${y}:${angle}`}
            d="M0 0C-9 -8 -8 -20 0 -30C8 -20 9 -8 0 0Z"
            fill="currentColor"
            transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)})`}
          />
        )),
      )}
    </svg>
  );
}

function TvGame({
  room,
  view,
  look,
  serverNow,
}: {
  room: RoomSnapshot;
  view: ScreenView;
  look: TvLook;
  serverNow: () => number;
}) {
  const now = useServerNow(serverNow, view.startsAt !== null || view.endsAt !== null);
  const wait = view.startsAt === null ? 0 : view.startsAt - now;
  const { standings, answered } = view;
  const moves = useMoves(standings);
  return (
    <section className="tv-game" aria-label="Leaderboard">
      <div className="tv-game-head">
        <h2>Live leaderboard</h2>
        {wait > 0 ? (
          <p className="tv-clock">Starts in {Math.ceil(wait / 1000)}</p>
        ) : (
          view.endsAt !== null && <TvClock ms={view.endsAt - now} />
        )}
      </div>
      {look === "podium" ? (
        <>
          <TvStage
            room={room}
            standings={standings.slice(0, 3)}
            raced={isRaced(standings)}
            moves={moves}
            answered={answered}
          />
          {standings.length > 3 && (
            <TvBoard
              room={room}
              standings={standings.slice(3)}
              answered={answered}
              moves={moves}
              short
            />
          )}
        </>
      ) : (
        <TvBoard
          room={room}
          standings={standings}
          answered={answered}
          moves={moves}
          cards={look === "cards"}
        />
      )}
    </section>
  );
}

function TvClock({ ms }: { ms: number }) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const text =
    seconds < 60
      ? String(seconds)
      : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <p className={seconds <= 5 ? "tv-clock is-low" : "tv-clock"} role="timer">
      <Icon name="clock" size={24} />
      {text}
    </p>
  );
}

const MOVE_SHOWN_MS = 4000;

type Moves = ReadonlyMap<string, number>;
const NO_MOVES: Moves = new Map();

/** Places each player has just gained (or lost, below zero), shown for a moment after it happens. */
function useMoves(standings: ScreenStanding[]): Moves {
  const [moves, setMoves] = useState(NO_MOVES);
  const before = useRef<Map<string, number> | null>(null);
  // As text, so it only changes when somebody’s place does.
  const ranks = JSON.stringify(standings.map((s) => [s.playerId, s.rank]));
  useEffect(() => {
    const last = before.current;
    const places = JSON.parse(ranks) as [string, number][];
    before.current = new Map(places);
    if (!last) return;
    setMoves(
      new Map(
        places.flatMap(([id, rank]) => {
          const moved = (last.get(id) ?? rank) - rank;
          return moved === 0 ? [] : [[id, moved] as const];
        }),
      ),
    );
    const timer = setTimeout(() => setMoves(NO_MOVES), MOVE_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [ranks]);
  return moves;
}

const STATUS: Partial<Record<ScreenStanding["status"], string>> = {
  done: "Finished",
  out: "Out",
  left: "Left",
  won: "Winner",
};

const isGone = (s: ScreenStanding) => s.status === "out" || s.status === "left";

/** Before anyone scores, everyone is level: nobody is in front. */
const isRaced = (standings: ScreenStanding[]) => standings.some((s) => s.rank > 1);

function Moved({ by }: { by: number }) {
  if (by === 0) return null;
  return (
    <span className={by > 0 ? "tv-move is-up" : "tv-move is-down"}>
      <span aria-hidden="true">{by > 0 ? "▲" : "▼"}</span>
      <span className="sr-only">{by > 0 ? "Up" : "Down"}</span> {Math.abs(by)}
    </span>
  );
}

function Answered() {
  return (
    <span className="tv-locked" role="img" aria-label="Answered">
      <Icon name="check" size={20} stroke={3} />
    </span>
  );
}

/** Cards across, so that a full room still fits: at most three rows of them. */
const cardColumns = (count: number) =>
  count <= 4 ? count : count <= 10 ? Math.ceil(count / 2) : Math.ceil(count / 3);

function TvBoard({
  room,
  standings,
  answered = [],
  moves = NO_MOVES,
  short = false,
  cards = false,
}: {
  room: RoomSnapshot;
  standings: ScreenStanding[];
  answered?: string[];
  moves?: Moves;
  /** Under the top three, with less height to use: more columns sooner. */
  short?: boolean;
  /** A card for each player, side by side, rather than a row. */
  cards?: boolean;
}) {
  const still = usePrefersStill();
  const avatarOf = avatarIn(room);
  const away = new Set(room.players.filter((p) => !p.connected).map((p) => p.id));
  const locked = new Set(answered);
  const raced = isRaced(standings);
  const shown = standings.slice(0, short ? TV_ROWS_SHORT : TV_ROWS);
  const hidden = standings.length - shown.length;
  const count = shown.length;
  const columns = cards
    ? cardColumns(count)
    : short
      ? count > 10
        ? 3
        : count > 3
          ? 2
          : 1
      : count > 8
        ? 2
        : 1;
  return (
    <>
      <ol
        className={
          cards
            ? `tv-board is-cards${count > 10 ? " is-packed" : count > 4 ? " is-double" : ""}`
            : `tv-board${columns > 1 ? " is-split" : ""}${columns > 2 ? " is-tight" : ""}`
        }
        style={{ "--rows": Math.ceil(count / columns), "--columns": columns } as CSSProperties}
      >
        {shown.map((s) => {
          const gone = isGone(s);
          const note = [STATUS[s.status] ?? (away.has(s.playerId) ? "Reconnecting" : null), s.note]
            .filter(Boolean)
            .join(" · ");
          return (
            <motion.li
              key={s.playerId}
              layout={still ? false : "position"}
              transition={SPRING_LAYOUT}
              className={`tv-row${s.rank === 1 && raced && !gone ? " is-first" : ""}${gone ? " is-gone" : ""}`}
            >
              <span className="tv-rank">{s.rank}</span>
              <Avatar id={avatarOf(s.playerId)} name={s.nickname} size={96} />
              <span className="tv-who">
                <b>{s.nickname}</b>
                {note && <small>{note}</small>}
              </span>
              <Moved by={moves.get(s.playerId) ?? 0} />
              {locked.has(s.playerId) && <Answered />}
              <span className="tv-value">
                <b>{s.value}</b>
                <small>{s.unit}</small>
              </span>
            </motion.li>
          );
        })}
      </ol>
      {hidden > 0 && <p className="tv-more">and {hidden} more</p>}
    </>
  );
}

/** What fits on a television and can be read from the back of the hall. */
const TV_FACES = 18;
const TV_ROWS = 20;
const TV_ROWS_SHORT = 17;

const PODIUM_SHOWN_MS = 12_000;

/** How the game ended, then the night overall and what's next, until the host moves on. */
function TvResults({ room, view }: { room: RoomSnapshot; view: ScreenView }) {
  const [podiumOver, setPodiumOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setPodiumOver(true), PODIUM_SHOWN_MS);
    return () => clearTimeout(timer);
  }, []);

  // A game played alone doesn't count towards the night, so there may be nothing to move on to.
  if (podiumOver && room.nightScores.length > 0) {
    return (
      <div className="tv-overall">
        <section className="tv-crowd" aria-label="Overall standings">
          <h2>Overall tonight</h2>
          <TvOverall room={room} />
        </section>
        <TvNext room={room} />
      </div>
    );
  }

  const top = view.standings.filter((s) => s.status !== "left").slice(0, 3);
  const rest = view.standings.filter((s) => !top.includes(s));
  return (
    <div className="tv-results">
      <Podium
        entries={top.map((s) => ({
          playerId: s.playerId,
          nickname: s.nickname,
          label: s.value,
          unit: s.unit,
        }))}
        avatarOf={avatarIn(room)}
      />
      {rest.length > 0 && <TvBoard room={room} standings={rest} />}
    </div>
  );
}

const LOOKS = [
  ["List", "list"],
  ["Podium", "podium"],
  ["Cards", "cards"],
] as const;

/** The connection, if it's in trouble, what's queued, and the few controls a television needs. */
function TvFoot({
  room,
  live,
  look,
  onLook,
}: {
  room: RoomSnapshot;
  live: boolean;
  look: TvLook;
  onLook: (look: TvLook) => void;
}) {
  return (
    <footer className="tv-foot">
      {!live ? (
        <p role="status">Connection lost. Reconnecting…</p>
      ) : (
        room.phase === "playing" &&
        room.playlist.length > 0 && (
          <p>
            <span>Up next</span> {room.playlist.slice(0, 3).map(gameName).join(", ")}
          </p>
        )
      )}
      <div className="tv-controls">
        {/* Only the live leaderboard has a choice of looks, so it's offered where it shows. */}
        {room.phase === "playing" && (
          <div className="tv-looks">
            <span id="tv-looks">Leaderboard view</span>
            <Segmented labelledBy="tv-looks" options={LOOKS} value={look} onPick={onLook} />
          </div>
        )}
        <MuteButton />
        {document.fullscreenEnabled && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const change = document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen();
              change.catch(() => undefined);
            }}
          >
            Full screen
          </button>
        )}
        <button type="button" className="btn" onClick={() => navigate(tvPath())}>
          Switch room code
        </button>
      </div>
    </footer>
  );
}

/** Players arriving, a game starting and its winner: heard once for the whole room. */
function useTvSounds({ room }: RoomClientState) {
  const before = useRef<{ players: number; phase: string } | null>(null);
  const players = room?.players.length;
  const phase = room?.phase;
  useEffect(() => {
    if (players === undefined || phase === undefined) return;
    const last = before.current;
    before.current = { players, phase };
    if (!last) return;
    if (phase === "finished" && last.phase === "playing") play("fanfare");
    else if (phase === "playing" && last.phase !== "playing") play("go");
    else if (players > last.players) play("join");
  }, [players, phase]);
}

/** Stops the screen from sleeping through the game, where the browser can. */
function useKeepAwake() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock
        .request("screen")
        .then((held) => {
          if (stopped) void held.release();
          else lock = held;
        })
        // Turned down, such as on low battery: the screen just keeps its own timer.
        .catch(() => undefined);
    };
    hold();
    // The browser lets go whenever the page is hidden.
    document.addEventListener("visibilitychange", hold);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
}
