import { LOGIC_MAX_MISTAKES, type LogicStanding, type LogicView } from "@whizard/game-core";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AddFromGame } from "../../FriendsScreen";
import type { RoomClient, RoomSnapshot } from "../../roomClient";
import { play } from "../../sounds";
import { useServerNow } from "../../useServerNow";
import { Avatar } from "../../ui/Avatar";
import {
  PlayBoard,
  PlayFaces,
  PlayFit,
  PlayFrame,
  PlayMistakes,
  PlayScreen,
  PlayTimer,
  PlayVerdict,
  rowsFrom,
  Staged,
  timerMs,
  CountdownNumber,
} from "../play";
import { Brand } from "../../ui/Chrome";
import { NextGameButton, WaitingForNextGame } from "../../ui/gameQueue";
import { Icon } from "../../ui/Icon";
import { Podium } from "../../ui/Podium";
import { CATALOG } from "../../catalog";
import { buildCard } from "../../share/outcomes";
import { useShareResults } from "../../share/ShareResults";
import { clock } from "../jigsaw/JigsawScreen";
import { CutPanel, puzzleRoundName } from "../elimination/parts";
import { gridName, logicModeName } from "./LogicSettingsRows";

interface Props {
  view: LogicView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  /** The connection indicator, shown in the top bar. */
  latency: ReactNode;
  /** Quits the game. Asks first while it's still running. */
  onQuit: () => void;
}

/** How long a wrong number shows in its cell. */
const WRONG_FLASH_MS = 1200;

/** "Round 2 of 3" or "The Final", for Elimination; null in the race. */
const roundLabel = (view: LogicView) => (view.round ? puzzleRoundName(view.round) : null);

export function LogicScreen(props: Props) {
  const { view } = props;
  if (view.final) return <Results {...props} />;
  if (view.cut) return <Cut {...props} cut={view.cut} />;
  if (view.grid === null || view.startsAt === null) return <Watching {...props} />;
  // Each Elimination round is a new grid, so it starts afresh.
  return (
    <Playing
      key={`${view.round?.index ?? 0}:${view.startsAt}`}
      {...props}
      grid={view.grid}
      startsAt={view.startsAt}
    />
  );
}

/** Joined too late, or knocked out of an Elimination game: the others' progress. */
function Watching(props: Props) {
  const { view } = props;
  return (
    <PlayScreen
      label={roundLabel(view) ?? "Sudoku"}
      latency={props.latency}
      onQuit={props.onQuit}
      game="logic"
      side={<LiveBoard {...props} />}
    >
      <p className="watching">
        {view.me?.out
          ? `You’re out, in round ${(view.me.outRound ?? 0) + 1}. Watch who makes it to the end.`
          : view.round
            ? "An Elimination game is in progress. You’ll be in the next one."
            : "A game is in progress. You’ll be in the next one."}
      </p>
      <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />
    </PlayScreen>
  );
}

/** Between Elimination rounds: who went out, then the next round starts on its own. */
function Cut(props: Props & { cut: NonNullable<LogicView["cut"]> }) {
  const { view, cut, room } = props;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const stillIn = view.standings.filter((s) => !s.out && !s.left).length;
  const nextIsFinal = !!view.round && (view.round.index + 2 >= view.round.total || stillIn <= 2);
  return (
    <PlayFrame label={roundLabel(view)} latency={props.latency} onQuit={props.onQuit} game="logic">
      <CutPanel
        client={props.client}
        playerId={props.playerId}
        avatarOf={(id) => avatars.get(id) ?? null}
        round={cut.round + 1}
        out={cut.out}
        nextIsFinal={nextIsFinal}
        until={cut.nextAt}
        rank={view.me?.rank ?? null}
        through={view.grid !== null && !view.me?.out}
      />
    </PlayFrame>
  );
}

function Playing(props: Props & { grid: number[]; startsAt: number }) {
  const { view, client, startsAt, grid } = props;
  const now = useServerNow(client.serverNow);
  const { size } = view;
  const [selected, setSelected] = useState<number | null>(null);
  // A number shows in its cell as soon as it's placed, until the server says whether it's right.
  const [placing, setPlacing] = useState<{ cell: number; value: number; wrongAt: number } | null>(
    null,
  );
  const waiting =
    placing && grid[placing.cell] === 0 && (view.lastWrong?.at ?? 0) === placing.wrongAt
      ? placing
      : null;
  const started = now >= startsAt;
  const countdown = Math.max(1, Math.ceil((startsAt - now) / 1000));
  const over = view.solution !== null;
  const filled = view.me?.filled ?? 0;
  const total = view.me?.total ?? 1;

  useEffect(() => {
    if (!started) play("tick");
  }, [started, countdown]);
  const wasStarted = useRef(started);
  useEffect(() => {
    if (started && !wasStarted.current) play("go");
    wasStarted.current = started;
  }, [started]);
  const lastFilled = useRef(filled);
  useEffect(() => {
    if (filled > lastFilled.current) play("place");
    lastFilled.current = filled;
  }, [filled]);
  const lastWrongAt = useRef(view.lastWrong?.at ?? null);
  useEffect(() => {
    const at = view.lastWrong?.at ?? null;
    if (at !== null && at !== lastWrongAt.current) play("wrong");
    lastWrongAt.current = at;
  }, [view.lastWrong?.at]);

  const place = (value: number) => {
    if (!started || over || selected === null || grid[selected] !== 0) return;
    if (waiting?.cell === selected) return;
    setPlacing({ cell: selected, value, wrongAt: view.lastWrong?.at ?? 0 });
    client.act({ type: "place", cell: selected, value });
  };

  // Numbers from the keyboard, and arrow keys to move around the grid.
  const keys = useRef({ place, size, selected });
  useEffect(() => {
    keys.current = { place, size, selected };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { place, size, selected } = keys.current;
      const n = Number(event.key);
      if (n >= 1 && n <= size) {
        place(n);
        return;
      }
      const moves: Record<string, number> = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -size,
        ArrowDown: size,
      };
      const move = moves[event.key];
      if (move === undefined) return;
      event.preventDefault();
      const from = selected ?? 0;
      const next = from + move;
      if (next < 0 || next >= size * size) return;
      if (Math.abs(move) === 1 && Math.floor(next / size) !== Math.floor(from / size)) return;
      setSelected(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const round = roundLabel(view);
  if (!started) {
    return (
      <PlayFrame
        label={round ?? "Sudoku"}
        latency={props.latency}
        onQuit={props.onQuit}
        game="logic"
      >
        <div className="countdown" aria-live="polite">
          <img src="/art/games/logic.webp" alt="" />
          <p className="countdown-label">
            Get ready ·{" "}
            {view.round ? gridName(size) : `${logicModeName(view.mode)} · ${gridName(size)}`}
          </p>
          <CountdownNumber value={countdown} />
        </div>
      </PlayFrame>
    );
  }

  // Classic has no clock; Speed and Elimination count down.
  const left = view.deadline === null ? null : view.deadline - now;
  const me = view.me;
  const doneText = !view.round
    ? "Waiting for everyone to finish…"
    : me?.solved
      ? "You’re through to the next round."
      : "Waiting for the round to end…";
  const outOfMistakes = !!me && me.mistakes >= LOGIC_MAX_MISTAKES;
  const wrong =
    view.lastWrong && now - view.lastWrong.at < WRONG_FLASH_MS && !over ? view.lastWrong : null;
  const shown = over ? view.solution! : grid;
  const count = (n: number) => grid.filter((v) => v === n).length;
  const selectedValue = selected !== null ? grid[selected] : 0;
  const rowOf = (cell: number) => Math.floor(cell / size);
  const colOf = (cell: number) => cell % size;
  const boxOf = (cell: number) =>
    Math.floor(rowOf(cell) / view.boxRows) * (size / view.boxCols) +
    Math.floor(colOf(cell) / view.boxCols);
  const related = (cell: number) =>
    selected !== null &&
    (rowOf(cell) === rowOf(selected) ||
      colOf(cell) === colOf(selected) ||
      boxOf(cell) === boxOf(selected));

  return (
    <PlayScreen
      label={
        <>
          {round && `${round} · `}
          <b>{filled}</b> / {total} filled
        </>
      }
      latency={props.latency}
      onQuit={props.onQuit}
      game="logic"
      fill
      className="logic-main"
    >
      {/* Once it's over, the clock stays only to show how long a solve took. */}
      {left !== null && (!over || me?.solved) && (
        <PlayTimer
          ms={over ? (me?.timeMs ?? 0) : timerMs(left)}
          low={left < 60_000 && !over}
          totalMs={over ? undefined : view.deadline! - startsAt}
        />
      )}
      {over ? (
        <PlayVerdict tone={me?.solved ? "good" : outOfMistakes ? "bad" : "late"}>
          {me?.solved ? "Cracked it" : outOfMistakes ? "Out of mistakes" : "Time’s up"}
        </PlayVerdict>
      ) : (
        <p className="play-task logic-rules">
          Every row, column and box has 1 to {size} once.
          <span className="logic-how"> Pick a cell, then a number.</span>
        </p>
      )}
      <Staged aside={<LiveBoard {...props} />}>
        <PlayFit>
          <div
            className={`logic-grid size-${size}`}
            style={
              {
                "--size": size,
                gridTemplateColumns: tracks(size, view.boxCols),
                gridTemplateRows: tracks(size, view.boxRows),
              } as CSSProperties
            }
            role="grid"
            aria-label={`Grid, ${size} by ${size}`}
          >
            {shown.map((value, cell) => {
              const given = view.givens[cell] !== 0;
              const mine = !given && grid[cell] !== 0;
              const missed = over && grid[cell] === 0;
              const flash = wrong?.cell === cell;
              const classes = [
                "logic-cell",
                given ? "given" : mine ? "mine" : "",
                missed ? "missed" : "",
                waiting?.cell === cell && !over ? "placing" : "",
                selected === cell ? "selected" : related(cell) ? "related" : "",
                selectedValue && value === selectedValue && !missed ? "same" : "",
                flash ? "wrong" : "",
              ].filter(Boolean);
              return (
                <button
                  key={cell}
                  type="button"
                  role="gridcell"
                  data-cell={cell}
                  className={classes.join(" ")}
                  style={{
                    gridColumn: track(colOf(cell), view.boxCols),
                    gridRow: track(rowOf(cell), view.boxRows),
                  }}
                  aria-label={`Row ${rowOf(cell) + 1}, column ${colOf(cell) + 1}${value ? `, ${value}` : ", empty"}`}
                  aria-selected={selected === cell}
                  disabled={over}
                  onClick={() => setSelected(cell)}
                >
                  {flash ? wrong.value : value || (waiting?.cell === cell ? waiting.value : "")}
                </button>
              );
            })}
          </div>
        </PlayFit>
        {over ? (
          <p className="play-note logic-wait" role="status">
            {me?.solved
              ? `Solved in ${clock(me.timeMs ?? 0)}. ${doneText}`
              : `${filled} of ${total} filled. Here’s the full grid. ${doneText}`}
          </p>
        ) : (
          <PlayMistakes left={view.mistakesLeft} max={LOGIC_MAX_MISTAKES} />
        )}
      </Staged>
      <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />
      {!over && (
        <div
          className="logic-pad"
          style={{ "--size": size } as CSSProperties}
          role="group"
          aria-label="Numbers"
        >
          {Array.from({ length: size }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              className="play-tile logic-key"
              disabled={count(n) >= size || selected === null || grid[selected] !== 0}
              onClick={() => place(n)}
            >
              {n}
            </button>
          ))}
        </div>
      )}
    </PlayScreen>
  );
}

/**
 * The grid's rows or columns, with an empty track between boxes. With the grid's 3px gap on
 * each side of it, boxes stand 9px apart and cells 3px.
 */
const tracks = (size: number, box: number) =>
  Array.from({ length: size / box }, () => `repeat(${box}, minmax(0, 1fr))`).join(" 3px ");

/** Where a row or column sits among those tracks, counting the box gaps. */
const track = (index: number, box: number) => index + Math.floor(index / box) + 1;

const progressLabel = (s: LogicStanding) =>
  s.left ? "Left" : s.out ? "Out" : s.solved ? clock(s.timeMs ?? 0) : `${s.filled}/${s.total}`;

/** Everyone's progress: faces on a phone, the board on a computer. */
const rowsOf = ({ view, room }: Props) =>
  rowsFrom(view.standings, room, progressLabel).map((row, i) => ({
    ...row,
    // Knocked out of Elimination: dimmed, like someone who left.
    gone: row.gone || view.standings[i]!.out,
  }));

function LiveBoard(props: Props) {
  return <PlayBoard rows={rowsOf(props)} playerId={props.playerId} label="Live progress" />;
}

function Results({ view, client, isHost, room, playerId, onQuit }: Props) {
  const solo = view.playerCount === 1;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const avatarOf = (id: string) => avatars.get(id) ?? null;
  const podium = solo ? [] : view.standings.filter((s) => !s.left).slice(0, 3);
  const usernames = room.players.flatMap((p) => (p.username ? [p.username] : []));
  const me = view.me;
  useEffect(() => play("fanfare"), []);

  const text = me?.solved
    ? `I cracked a ${view.size}×${view.size} Sudoku grid in ${clock(me.timeMs ?? 0)} on Whizard!`
    : "Race me at a Sudoku grid on Whizard!";
  const { open: share, dialog: shareDialog } = useShareResults(
    buildCard({
      title: "Sudoku",
      subtitle: `${logicModeName(view.mode)} · ${gridName(view.size)}`,
      art: "/art/games/logic.webp",
      colors: CATALOG.find((g) => g.id === "logic")?.colors ?? ["#8b4dff", "#23145a"],
      rows: solo
        ? []
        : view.standings
            .filter((s) => !s.left)
            .map((s) => ({
              playerId: s.playerId,
              nickname: s.nickname,
              avatar: avatarOf(s.playerId),
              value: s.filled,
              label: progressLabel(s),
              timeMs: s.timeMs,
            })),
      me: playerId,
      score: me?.solved
        ? { value: clock(me.timeMs ?? 0), unit: "to solve" }
        : { value: `${me?.filled ?? 0}/${me?.total ?? 0}`, unit: "cells filled" },
      // Solved without a mistake is a perfect game.
      correct: me?.solved && me.mistakes === 0 ? { got: me.total, of: me.total } : null,
      items: 1,
      finished: me?.solved ?? false,
      facts: [
        { icon: "🔢", value: gridName(view.size), label: "Grid" },
        { icon: "❌", value: String(me?.mistakes ?? 0), label: "Mistakes" },
        { icon: "⏱️", value: me?.solved ? clock(me.timeMs ?? 0) : "–", label: "Time" },
      ],
    }),
    text,
  );

  return (
    <div className="results">
      <header className="results-bar">
        <Brand />
        <span className="bar-end">
          <button className="btn bar-pill" onClick={share}>
            <Icon name="share" size={20} />
            <span>Share</span>
          </button>
          <button className="btn bar-pill" onClick={onQuit}>
            <Icon name="home" size={20} />
            <span>Home</span>
          </button>
        </span>
      </header>

      <div className={`results-layout${solo ? " solo" : ""}`}>
        <section className="results-main">
          <div className="results-head">
            <h2 className="display results-title">Sudoku Results</h2>
            <span className="pill">
              <Icon name="trophy" size={18} />
              {view.round ? "Elimination · " : ""}
              {gridName(view.size)}
            </span>
          </div>

          {solo && me ? (
            <div className="panel solo-score">
              <p className="label">{me.solved ? "Solved in" : "Cells filled"}</p>
              <p className="big-score">
                {me.solved ? clock(me.timeMs ?? 0) : `${me.filled}/${me.total}`}
              </p>
              <p className="muted">
                {me.mistakes} {me.mistakes === 1 ? "mistake" : "mistakes"}
              </p>
            </div>
          ) : (
            <Podium
              entries={podium.map((s) => ({ ...s, label: progressLabel(s) }))}
              avatarOf={avatarOf}
            />
          )}

          {isHost ? (
            <div className="results-actions">
              <button className="btn btn-primary" onClick={() => client.startGame()}>
                <Icon name="play" size={20} fill />
                Play Again
              </button>
              <NextGameButton />
              <button className="btn" onClick={() => client.backToLobby()}>
                <Icon name="games" size={22} />
                Change Settings
              </button>
            </div>
          ) : (
            <WaitingForNextGame />
          )}
        </section>

        {!solo && (
          <aside className="panel rankings" aria-labelledby="rankings-title">
            <h2 className="rankings-title" id="rankings-title">
              <Icon name="trophy" size={24} />
              Final Rankings
            </h2>
            <ol className="board">
              {view.standings.map((s) => (
                <li
                  key={s.playerId}
                  className={[
                    s.playerId === view.winnerId || (s.rank === 1 && s.solved) ? "first" : "",
                    s.playerId === playerId ? "me" : "",
                    s.left ? "gone" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className={`rank rank-${s.rank}`}>{s.rank}</span>
                  <Avatar id={avatarOf(s.playerId)} name={s.nickname} size={40} />
                  <span className="name">{s.nickname}</span>
                  <span className="pts">{progressLabel(s)}</span>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </div>

      {!solo && <AddFromGame usernames={usernames} />}
      {shareDialog}
    </div>
  );
}
