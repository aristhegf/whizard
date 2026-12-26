import {
  TYPED_ANSWER_MAX_LENGTH,
  type DrawAndGuessStage,
  type DrawAndGuessView,
} from "@whizard/game-core";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AddFromGame } from "../../FriendsScreen";
import { CATALOG } from "../../catalog";
import { formatPoints } from "../../matchInfo";
import type { RoomClient, RoomSnapshot } from "../../roomClient";
import { buildCard } from "../../share/outcomes";
import { useShareResults } from "../../share/ShareResults";
import { play } from "../../sounds";
import { useServerNow } from "../../useServerNow";
import { Avatar } from "../../ui/Avatar";
import { Brand } from "../../ui/Chrome";
import { NextGameButton, WaitingForNextGame } from "../../ui/gameQueue";
import { Icon } from "../../ui/Icon";
import { Podium } from "../../ui/Podium";
import {
  CountdownNumber,
  PlayBoard,
  PlayFrame,
  PlayScreen,
  PlayTimer,
  rowsFrom,
  Staged,
  timerMs,
  type Face,
} from "../play";
import { DrawCanvas } from "./DrawCanvas";
import { drawPackName } from "./DrawAndGuessSettingsRows";

interface Props {
  view: DrawAndGuessView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

type Stage<K extends DrawAndGuessStage["kind"]> = Extract<DrawAndGuessStage, { kind: K }>;

const NAME = "Draw & Guess";
const ART = "/art/games/jigsaw.webp";

export function DrawAndGuessScreen(props: Props) {
  const { stage } = props.view;
  switch (stage.kind) {
    case "done":
      return <Results {...props} />;
    case "countdown":
      return <Countdown {...props} stage={stage} />;
    case "pick":
      return <PickWord key={`p${stage.turn}`} {...props} stage={stage} />;
    case "draw":
      return <DrawTurn key={`d${stage.turn}`} {...props} stage={stage} />;
    case "reveal":
      return <RevealTurn key={`r${stage.turn}`} {...props} stage={stage} />;
  }
}

const rowsOf = ({ view, room }: Props): Face[] => {
  const top = Math.max(1, ...view.standings.map((s) => s.points));
  return rowsFrom(view.standings, room, (s) => formatPoints(s.points)).map((row, i) => ({
    ...row,
    bar: view.standings[i]!.points / top,
  }));
};

function LiveBoard(props: Props) {
  const scored = props.view.standings.some((s) => s.points > 0);
  return <PlayBoard rows={rowsOf(props)} playerId={props.playerId} medals={scored} />;
}

const turnLabel = (turn: number, total: number) => (
  <>
    Turn <b>{turn + 1}</b> of {total}
  </>
);

function Countdown(props: Props & { stage: Stage<"countdown"> }) {
  const { client, stage } = props;
  const now = useServerNow(client.serverNow);
  const count = Math.max(1, Math.ceil((stage.startsAt - now) / 1000));
  useEffect(() => play("tick"), [count]);
  return (
    <PlayFrame
      game="draw-and-guess"
      label={turnLabel(stage.turn, stage.totalTurns)}
      latency={props.latency}
      onQuit={props.onQuit}
    >
      <div className="countdown" aria-live="polite">
        <img className="countdown-game-art" src={ART} alt="" />
        <p className="countdown-label">Grab your brush</p>
        <CountdownNumber value={count} />
        <span className="pill pill-glow">{NAME}</span>
      </div>
    </PlayFrame>
  );
}

function PickWord(props: Props & { stage: Stage<"pick"> }) {
  const { client, stage } = props;
  const [picked, setPicked] = useState<number | null>(null);
  const now = useServerNow(client.serverNow);
  const remaining = Math.max(0, stage.deadline - now);

  return (
    <PlayScreen
      game="draw-and-guess"
      label={turnLabel(stage.turn, stage.totalTurns)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="draw-main"
    >
      <PlayTimer ms={timerMs(remaining)} />
      <Staged aside={<LiveBoard {...props} />}>
        <div className="panel draw-pick-card">
          {stage.choices ? (
            <>
              <p className="draw-pick-kicker">Your turn to draw!</p>
              <h2 className="draw-pick-title">Pick a secret word</h2>
              <div className="draw-word-picks">
                {stage.choices.map((word, idx) => (
                  <button
                    key={word}
                    type="button"
                    className="btn btn-gold draw-word-btn"
                    aria-pressed={picked === idx}
                    disabled={picked !== null && picked !== idx}
                    onClick={() => {
                      if (picked !== null) return;
                      setPicked(idx);
                      play("go");
                      client.act({ type: "pickWord", index: idx });
                    }}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="draw-pick-kicker">Get ready to guess</p>
              <h2 className="draw-pick-title">{stage.drawerName} is picking a word…</h2>
            </>
          )}
        </div>
      </Staged>
    </PlayScreen>
  );
}

function DrawTurn(props: Props & { stage: Stage<"draw"> }) {
  const { view, client, stage } = props;
  const now = useServerNow(client.serverNow);
  const remaining = Math.max(0, stage.deadline - now);
  const [guess, setGuess] = useState("");

  useEffect(() => {
    if (view.haveGuessed) play("correct");
  }, [view.haveGuessed]);

  const submitGuess = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = guess.trim();
    if (!trimmed) return;
    client.act({ type: "guess", text: trimmed });
    setGuess("");
  };

  return (
    <PlayScreen
      game="draw-and-guess"
      label={turnLabel(stage.turn, stage.totalTurns)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="draw-main"
    >
      <PlayTimer
        ms={timerMs(remaining)}
        totalMs={stage.deadline - stage.startsAt}
        low={remaining < 10_000}
      />
      <Staged aside={<LiveBoard {...props} />}>
        <div className="draw-header-bar">
          {view.isDrawer ? (
            <p className="draw-secret">
              Draw: <strong>{stage.word}</strong>
            </p>
          ) : view.haveGuessed ? (
            <p className="draw-secret solved">
              You guessed it: <strong>{stage.word}</strong>
            </p>
          ) : (
            <p className="draw-hint" aria-label="Word hint">
              <span className="draw-who">{stage.drawerName} is drawing</span>
              <code>{stage.hint}</code>
            </p>
          )}
          <span className="draw-solved-pill">
            {stage.solvedIds.length}/{stage.totalGuessers} guessed
          </span>
        </div>

        <DrawCanvas
          strokes={stage.strokes}
          editable={view.isDrawer}
          onStroke={(stroke) => client.act({ type: "stroke", ...stroke })}
          onUndo={() => client.act({ type: "undo" })}
          onClear={() => client.act({ type: "clear" })}
        />

        {!view.isDrawer && !view.haveGuessed && (
          <form className="draw-guess-form" onSubmit={submitGuess}>
            <input
              className="draw-guess-input"
              type="text"
              maxLength={TYPED_ANSWER_MAX_LENGTH}
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              placeholder="Type your guess…"
              autoComplete="off"
              autoFocus
            />
            <button type="submit" className="btn btn-gold" disabled={!guess.trim()}>
              Guess
            </button>
          </form>
        )}

        {stage.guesses.length > 0 && (
          <ul className="draw-feed" aria-label="Guesses">
            {stage.guesses.slice(-6).map((g) => (
              <li key={g.id} className={`draw-feed-item ${g.kind}`}>
                <strong>{g.nickname}:</strong> {g.text}
                {g.kind === "close" && <span className="draw-close-tag">Close!</span>}
              </li>
            ))}
          </ul>
        )}
      </Staged>
    </PlayScreen>
  );
}

function RevealTurn(props: Props & { stage: Stage<"reveal"> }) {
  const { stage } = props;
  useEffect(() => play("tick"), []);
  return (
    <PlayScreen
      game="draw-and-guess"
      label={turnLabel(stage.turn, stage.totalTurns)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="draw-main"
    >
      <Staged aside={<LiveBoard {...props} />}>
        <div className="draw-reveal-head">
          <p className="draw-pick-kicker">The word was</p>
          <h2 className="draw-reveal-word">{stage.word}</h2>
          <p className="muted small">
            {stage.solved.length === 0
              ? "Nobody guessed it this time!"
              : `${stage.solved.length} ${stage.solved.length === 1 ? "player" : "players"} guessed it · ${stage.drawerName} +${stage.drawerPoints} pts`}
          </p>
        </div>
        <DrawCanvas strokes={stage.strokes} editable={false} />
      </Staged>
    </PlayScreen>
  );
}

function Results(props: Props) {
  const { view, client, room, playerId, isHost, onQuit } = props;
  const entry = CATALOG.find((g) => g.id === "draw-and-guess");
  const avatarOf = (id: string) => room.players.find((p) => p.id === id)?.avatar ?? null;

  useEffect(() => play("fanfare"), []);

  const rows = view.standings
    .filter((s) => !s.left)
    .map((s) => ({
      playerId: s.playerId,
      nickname: s.nickname,
      avatar: avatarOf(s.playerId),
      value: s.points,
      label: formatPoints(s.points),
    }));

  const me = view.me;
  const card = buildCard({
    title: NAME,
    subtitle: drawPackName(view.wordPack),
    art: entry?.art ?? ART,
    colors: entry?.colors ?? ["#ff9e2c", "#2d1266"],
    rows,
    me: playerId,
    score: { value: String(me?.points ?? 0), unit: "points" },
    correct: null,
    items: view.rounds,
    facts: [
      { icon: "layers", value: drawPackName(view.wordPack), label: "Pack" },
      { icon: "users", value: String(view.standings.length), label: "Players" },
    ],
  });
  const share = useShareResults(
    card,
    `We just played Draw & Guess on Whizard! I scored ${me?.points ?? 0} pts.`,
  );

  const podiumRows = view.standings.slice(0, 3).map((s) => ({
    playerId: s.playerId,
    nickname: s.nickname,
    avatar: avatarOf(s.playerId),
    rank: s.rank,
    label: formatPoints(s.points),
  }));
  const usernames = room.players
    .filter((p) => p.id !== playerId && p.username)
    .map((p) => p.username!);

  return (
    <div className="results">
      <header className="results-bar">
        <Brand />
        <span className="bar-end">
          <button className="btn bar-pill" onClick={share.open}>
            <Icon name="share" size={20} />
            <span>Share</span>
          </button>
          <button className="btn bar-pill" onClick={onQuit}>
            <Icon name="home" size={20} />
            <span>Home</span>
          </button>
        </span>
      </header>

      <div className="results-layout">
        <section className="results-main">
          <div className="results-head">
            <h2 className="display results-title">{NAME} Results</h2>
            <span className="pill">
              <Icon name="pencil" size={18} />
              {drawPackName(view.wordPack)}
            </span>
          </div>

          <Podium entries={podiumRows} avatarOf={avatarOf} />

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
                  s.rank === 1 && !s.left ? "first" : "",
                  s.playerId === playerId ? "me" : "",
                  s.left ? "gone" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={`rank rank-${s.rank}`}>{s.rank}</span>
                <Avatar id={avatarOf(s.playerId)} name={s.nickname} size={40} />
                <span className="name">{s.nickname}</span>
                <span className="pts">{formatPoints(s.points)}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <AddFromGame usernames={usernames} />
      {share.dialog}
    </div>
  );
}
