import type { PatternsStage, PatternsView } from "@whizard/game-core";
import { useEffect, useState, type ReactNode } from "react";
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
  PickVerdict,
  useVerdictSound,
} from "../play";
import { patternsLevelName } from "./PatternsSettingsRows";

interface Props {
  view: PatternsView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

type Stage<K extends PatternsStage["kind"]> = Extract<PatternsStage, { kind: K }>;

const NAME = "Pattern / Sequences";
const ART = "/art/games/logic.webp";

export function PatternsScreen(props: Props) {
  const { stage } = props.view;
  switch (stage.kind) {
    case "done":
      return <Results {...props} />;
    case "countdown":
      return <Countdown {...props} stage={stage} />;
    case "play":
      return <PlayRound key={`p${stage.round}`} {...props} stage={stage} />;
    case "reveal":
      return <RevealRound key={`r${stage.round}`} {...props} stage={stage} />;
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
      game="patterns"
      label={roundLabel(stage.round, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
    >
      <div className="countdown" aria-live="polite">
        <img className="countdown-game-art" src={ART} alt="" />
        <p className="countdown-label">Spot the pattern</p>
        <CountdownNumber value={count} />
        <span className="pill pill-glow">{NAME}</span>
      </div>
    </PlayFrame>
  );
}

function PlayRound(props: Props & { stage: Stage<"play"> }) {
  const { view, client, stage } = props;
  const now = useServerNow(client.serverNow);
  const remaining = Math.max(0, stage.deadline - now);
  // The tile you press lights up at once; the server says a moment later whether it's right.
  const [pressed, setPressed] = useState<number | null>(null);
  const mine = view.myPick?.index ?? pressed;
  const locked = mine !== null || remaining === 0;
  useVerdictSound(`patterns:${stage.round}`, view.myPick?.correct ?? null);

  useEffect(() => play("go"), []);

  return (
    <PlayScreen
      game="patterns"
      label={roundLabel(stage.round, view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="pat-main"
    >
      <PlayTimer
        ms={timerMs(remaining)}
        totalMs={stage.deadline - stage.startsAt}
        low={remaining < 4_000}
      />
      <Staged aside={view.standings.length > 1 ? <LiveBoard {...props} /> : undefined}>
        <p className="pat-kicker">What comes next?</p>
        <ol className="pat-seq" aria-label="Sequence">
          {stage.sequence.map((item, idx) => (
            <li key={idx} className="pat-tile">
              {item}
            </li>
          ))}
          <li className="pat-tile pat-missing" aria-label="Missing next item">
            ?
          </li>
        </ol>

        <div className="pat-choices">
          {stage.choices.map((choice, idx) => {
            const picked = mine === idx;
            const judged = picked && view.myPick ? (view.myPick.correct ? " right" : " wrong") : "";
            return (
              <button
                key={choice}
                type="button"
                className={`play-tile pat-choice${picked ? ` picked${judged}` : ""}`}
                disabled={locked && !picked}
                aria-pressed={picked}
                onClick={() => {
                  if (locked) return;
                  setPressed(idx);
                  play("place");
                  client.act({ type: "pick", index: idx });
                }}
              >
                {choice}
              </button>
            );
          })}
        </div>

        <p className="pat-status dim small" role="status">
          {view.myPick && <PickVerdict correct={view.myPick.correct} points={view.myPick.points} />}
          {view.myPick && view.standings.length > 1 && " · "}
          {view.standings.length > 1 && `${stage.answered.length} of ${stage.total} answered`}
        </p>
      </Staged>
    </PlayScreen>
  );
}

function RevealRound(props: Props & { stage: Stage<"reveal"> }) {
  const { view, stage } = props;
  const answer = stage.choices[stage.answerIndex]!;

  useVerdictSound(`patterns:${stage.round}`, view.myPick?.correct ?? false);

  return (
    <PlayScreen
      game="patterns"
      label={roundLabel(stage.round, view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="pat-main"
    >
      <Staged aside={view.standings.length > 1 ? <LiveBoard {...props} /> : undefined}>
        <p className={`pat-verdict${view.myPick?.correct ? " good" : " bad"}`} role="status">
          {view.myPick?.correct
            ? `Correct! +${view.myPick.points} pts`
            : view.myPick
              ? "Not quite!"
              : "Time’s up!"}
        </p>

        <ol className="pat-seq" aria-label="Completed sequence">
          {stage.sequence.map((item, idx) => (
            <li key={idx} className="pat-tile">
              {item}
            </li>
          ))}
          <li className="pat-tile pat-answer">{answer}</li>
        </ol>

        <p className="pat-rule">{stage.rule}</p>

        <div className="pat-choices">
          {stage.choices.map((choice, idx) => {
            const isAnswer = idx === stage.answerIndex;
            const isWrongPick = view.myPick?.index === idx && !isAnswer;
            return (
              <div
                key={choice}
                className={`play-tile pat-choice${isAnswer ? " right" : ""}${isWrongPick ? " wrong" : ""}`}
              >
                {choice}
              </div>
            );
          })}
        </div>
      </Staged>
    </PlayScreen>
  );
}

function Results(props: Props) {
  const { view, client, room, playerId, isHost, onQuit } = props;
  const entry = CATALOG.find((g) => g.id === "patterns");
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
    subtitle: patternsLevelName(view.level),
    art: entry?.art ?? ART,
    colors: entry?.colors ?? ["#06b6d4", "#1e1b4b"],
    rows,
    me: playerId,
    score: { value: String(me?.points ?? 0), unit: "points" },
    correct: me ? { got: me.correct, of: view.rounds } : null,
    items: view.rounds,
    facts: [
      { icon: "bolt", value: patternsLevelName(view.level), label: "Level" },
      { icon: "star", value: String(me?.bestStreak ?? 0), label: "Best streak" },
    ],
  });
  const share = useShareResults(
    card,
    `I scored ${me?.points ?? 0} pts (${me?.correct ?? 0}/${view.rounds}) on Pattern / Sequences on Whizard!`,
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
              <Icon name="bolt" size={18} />
              {patternsLevelName(view.level)}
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
