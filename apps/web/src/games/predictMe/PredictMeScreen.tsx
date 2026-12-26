import {
  TYPED_ANSWER_MAX_LENGTH,
  type PredictMeStage,
  type PredictMeView,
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
import { predictPackName } from "./PredictMeSettingsRows";

interface Props {
  view: PredictMeView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

type Stage<K extends PredictMeStage["kind"]> = Extract<PredictMeStage, { kind: K }>;

const NAME = "Predict Me";
const ART = "/art/games/how-well.webp";

export function PredictMeScreen(props: Props) {
  const { stage } = props.view;
  switch (stage.kind) {
    case "done":
      return <Results {...props} />;
    case "countdown":
      return <Countdown {...props} stage={stage} />;
    case "answer":
      return <Answer key={`a${stage.round}`} {...props} stage={stage} />;
    case "reveal":
      return <Reveal key={`r${stage.round}`} {...props} stage={stage} />;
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

const roundLabel = (round: number, rounds: number) => (
  <>
    Round <b>{round + 1}</b> of {rounds}
  </>
);

function Countdown(props: Props & { stage: Stage<"countdown"> }) {
  const { client, stage } = props;
  const now = useServerNow(client.serverNow);
  const count = Math.max(1, Math.ceil((stage.startsAt - now) / 1000));
  useEffect(() => play("tick"), [count]);
  return (
    <PlayFrame
      game="predict-me"
      label={roundLabel(stage.round, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
    >
      <div className="countdown" aria-live="polite">
        <img className="countdown-game-art" src={ART} alt="" />
        <p className="countdown-label">Get ready</p>
        <CountdownNumber value={count} />
        <span className="pill pill-glow">{NAME}</span>
      </div>
    </PlayFrame>
  );
}

function Answer(props: Props & { stage: Stage<"answer"> }) {
  const { view, client, room, stage } = props;
  const now = useServerNow(client.serverNow);
  const remaining = Math.max(0, stage.deadline - now);
  const [text, setText] = useState("");
  const avatarOf = (id: string) => room.players.find((p) => p.id === id)?.avatar ?? null;

  useEffect(() => play("go"), []);

  const promptText = view.isSubject
    ? stage.prompt.self
    : stage.prompt.others.replaceAll("{name}", stage.subjectName);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !view.canSubmit) return;
    play("place");
    client.act({ type: "submit", text: trimmed });
  };

  return (
    <PlayScreen
      game="predict-me"
      label={roundLabel(stage.round, view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="pm-main"
    >
      <PlayTimer
        ms={timerMs(remaining)}
        totalMs={stage.deadline - stage.startsAt}
        low={remaining < 6_000}
      />
      <Staged aside={<LiveBoard {...props} />}>
        <div className="panel pm-card">
          <div className="pm-subject-row">
            <Avatar id={avatarOf(stage.subjectId)} name={stage.subjectName} size={46} />
            <div>
              <p className="pm-kicker">
                {view.isSubject ? "You're in the Hot Seat!" : `Predict ${stage.subjectName}`}
              </p>
              <h2 className="pm-prompt">{promptText}</h2>
            </div>
          </div>

          {view.mySubmission ? (
            <div className="pm-locked" role="status">
              <span className="pm-locked-label">
                {view.isSubject ? "Your answer is locked in:" : "Your prediction:"}
              </span>
              <strong className="pm-locked-text">{view.mySubmission}</strong>
              <p className="dim small">
                Waiting for {Math.max(0, stage.total - stage.submitted.length)} more…
              </p>
            </div>
          ) : view.canSubmit ? (
            <form className="pm-form" onSubmit={onSubmit}>
              <input
                className="pm-input"
                type="text"
                maxLength={TYPED_ANSWER_MAX_LENGTH}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  view.isSubject
                    ? "Type your honest answer…"
                    : `What will ${stage.subjectName} say?`
                }
                autoComplete="off"
                autoFocus
              />
              <button type="submit" className="btn btn-gold" disabled={!text.trim()}>
                Lock In
              </button>
            </form>
          ) : (
            <p className="muted center">You’re in from the next round.</p>
          )}
        </div>
      </Staged>
    </PlayScreen>
  );
}

function Reveal(props: Props & { stage: Stage<"reveal"> }) {
  const { view, client, room, stage } = props;
  const { result } = stage;
  const avatarOf = (id: string) => room.players.find((p) => p.id === id)?.avatar ?? null;

  useEffect(() => {
    const mine = result.predictions.find((p) => p.playerId === props.playerId);
    if (mine && mine.status !== "miss") play("correct");
    else play("tick");
  }, [result.predictions, props.playerId]);

  return (
    <PlayScreen
      game="predict-me"
      label={roundLabel(stage.round, view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="pm-main"
    >
      <Staged aside={<LiveBoard {...props} />}>
        <div className="panel pm-reveal-card">
          <div className="pm-subject-answer">
            <Avatar id={avatarOf(result.subjectId)} name={result.subjectName} size={52} />
            <span className="pm-kicker">{result.subjectName} said</span>
            <h2 className="pm-real-answer">{result.subjectAnswer ?? "(No answer in time)"}</h2>
          </div>

          {view.isSubject && result.predictions.some((p) => p.status === "miss") && (
            <p className="pm-judge-hint">Tap “Close enough ✓” on anyone who basically nailed it!</p>
          )}

          <ul className="pm-predictions" aria-label="Predictions">
            {result.predictions.map((pred) => (
              <li key={pred.playerId} className={`pm-pred ${pred.status}`}>
                <Avatar id={avatarOf(pred.playerId)} name={pred.nickname} size={34} />
                <div className="pm-pred-body">
                  <span className="pm-pred-who">{pred.nickname}</span>
                  <strong className="pm-pred-text">{pred.text}</strong>
                </div>
                {pred.status !== "miss" ? (
                  <span className="pm-badge good">+{pred.points}</span>
                ) : view.isSubject ? (
                  <button
                    type="button"
                    className="btn pm-accept-btn"
                    onClick={() => {
                      play("correct");
                      client.act({ type: "accept", targetId: pred.playerId });
                    }}
                  >
                    Close enough ✓
                  </button>
                ) : (
                  <span className="pm-badge miss">Miss</span>
                )}
              </li>
            ))}
          </ul>

          {view.isSubject && (
            <button
              type="button"
              className="btn btn-gold pm-next-btn"
              onClick={() => client.act({ type: "next" })}
            >
              Next Round →
            </button>
          )}
        </div>
      </Staged>
    </PlayScreen>
  );
}

function Results(props: Props) {
  const { view, client, room, playerId, isHost, onQuit } = props;
  const entry = CATALOG.find((g) => g.id === "predict-me");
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
    subtitle: predictPackName(view.pack),
    art: entry?.art ?? ART,
    colors: entry?.colors ?? ["#ec4899", "#3b0764"],
    rows,
    me: playerId,
    score: { value: String(me?.points ?? 0), unit: "points" },
    correct: null,
    items: view.history.length,
    facts: [
      { icon: "heart", value: predictPackName(view.pack), label: "Pack" },
      { icon: "users", value: String(view.standings.length), label: "Players" },
    ],
  });
  const share = useShareResults(
    card,
    `We just played Predict Me on Whizard! I scored ${me?.points ?? 0} pts.`,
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
              <Icon name="heart" size={18} />
              {predictPackName(view.pack)}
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
