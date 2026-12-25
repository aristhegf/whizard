import {
  MIND_READER_CLUE_POINTS,
  MIND_READER_CLUES,
  LEVEL_NAMES,
  TYPED_ANSWER_MAX_LENGTH,
  answerKey,
  mindReaderTopicName,
  type MindReaderStage,
  type MindReaderView,
} from "@whizard/game-core";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
import { useErrorShake } from "../../ui/errorShake";
import { NextGameButton, WaitingForNextGame } from "../../ui/gameQueue";
import { Icon } from "../../ui/Icon";
import { Podium } from "../../ui/Podium";
import {
  type Face,
  CountdownNumber,
  PlayBoard,
  PlayFaces,
  PlayFrame,
  PlayScreen,
  PlayTimer,
  PlayVerdict,
  rowsFrom,
  Staged,
  timerMs,
} from "../play";

// Mind Reader: one secret a round, five clues from vague to obvious, revealed by the server's
// clock on every screen at once. Type a guess whenever you like; an earlier clue scores more.

const GAME = "mind-reader";
const ART = "/art/games/mind-reader.webp";

interface Props {
  view: MindReaderView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

type CluesStage = Extract<MindReaderStage, { kind: "clues" }>;
type ResultStage = Extract<MindReaderStage, { kind: "result" }>;
type DoneStage = Extract<MindReaderStage, { kind: "done" }>;

export function MindReaderScreen(props: Props) {
  const { stage } = props.view;
  switch (stage.kind) {
    case "done":
      return <Results {...props} stage={stage} />;
    case "watching":
      return <Waiting {...props} message="A game is in progress. You’ll be in the next one." />;
    case "queued":
      return <Waiting {...props} message="You’re in from the next secret." />;
    case "countdown":
      return (
        <Countdown key={`c${stage.round}`} {...props} round={stage.round} at={stage.startsAt} />
      );
    case "clues":
      return <Clues key={`r${stage.round}`} {...props} stage={stage} />;
    case "result":
      return <RoundResult key={`r${stage.round}`} {...props} stage={stage} />;
  }
}

const rowsOf = ({ view, room }: Props): Face[] => {
  const top = Math.max(1, ...view.standings.map((s) => s.points));
  return rowsFrom(view.standings, room, (s) => formatPoints(s.points)).map((row, i) => ({
    ...row,
    bar: view.standings[i]!.points / top,
  }));
};

const roundLabel = (round: number, rounds: number) => (
  <>
    Secret <b>{round + 1}</b> of {rounds}
  </>
);

function MindPlay({
  props,
  round,
  timer,
  children,
}: {
  props: Props;
  round: number;
  timer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <PlayScreen
      label={roundLabel(round, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      className="mind-main"
    >
      {timer}
      <Staged aside={<PlayBoard rows={rowsOf(props)} playerId={props.playerId} medals />}>
        {children}
      </Staged>
      <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />
    </PlayScreen>
  );
}

function Waiting(props: Props & { message: string }) {
  return (
    <PlayScreen
      label="Mind Reader"
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      side={<PlayBoard rows={rowsOf(props)} playerId={props.playerId} medals />}
    >
      <p className="watching">{props.message}</p>
      <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />
    </PlayScreen>
  );
}

function Countdown(props: Props & { round: number; at: number }) {
  const now = useServerNow(props.client.serverNow);
  const count = Math.max(1, Math.ceil((props.at - now) / 1000));
  useEffect(() => play("tick"), [count]);
  return (
    <PlayFrame
      label={roundLabel(props.round, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
    >
      <div className="countdown" aria-live="polite">
        <img className="countdown-game-art" src={ART} alt="" />
        <p className="countdown-label">
          {props.round === 0 ? "Read my mind" : "Next secret"}
          {props.view.topic !== "mixed" && ` · ${mindReaderTopicName(props.view.topic)}`}
        </p>
        <CountdownNumber value={count} />
        <span className="pill pill-glow">Mind Reader</span>
      </div>
    </PlayFrame>
  );
}

/** Five steps along the top: the clues shown so far lit, with what a right answer is worth now. */
function ClueTrack({ shown }: { shown: number }) {
  return (
    <div className="mind-track">
      <ol className="mind-steps" aria-label={`Clue ${shown} of ${MIND_READER_CLUES}`}>
        {Array.from({ length: MIND_READER_CLUES }, (_, i) => (
          <li key={i} className={i < shown ? (i === shown - 1 ? "now" : "on") : ""} />
        ))}
      </ol>
      <span className="mind-worth">
        Worth <b>{MIND_READER_CLUE_POINTS[Math.max(0, shown - 1)]!.toLocaleString()}</b>
      </span>
    </div>
  );
}

function ClueList({ clues, fresh = true }: { clues: string[]; fresh?: boolean }) {
  return (
    <ol className="mind-clues" aria-live="polite" aria-label="Clues">
      {clues.map((clue, i) => (
        <li key={i} className={`mind-clue${fresh && i === clues.length - 1 ? " latest" : ""}`}>
          <span className="mind-clue-n" aria-hidden="true">
            {i + 1}
          </span>
          <span className="sr-only">Clue {i + 1}: </span>
          {clue}
        </li>
      ))}
    </ol>
  );
}

function Clues(props: Props & { stage: CluesStage }) {
  const { view, client, stage, room, playerId } = props;
  const now = useServerNow(client.serverNow);
  const mine = view.mine;
  const wrong = mine?.wrong ?? [];
  const solved = mine?.clue != null;
  const out = !solved && wrong.length >= view.maxWrong;
  const [typed, setTyped] = useState("");
  const { ref: field, shake } = useErrorShake<HTMLDivElement>();
  const input = useRef<HTMLInputElement>(null);

  const nextAt = stage.nextClueAt ?? stage.endsAt;
  const windowMs = stage.nextClueAt === null ? 2 * view.clueMs : view.clueMs;
  const remaining = Math.max(0, nextAt - now);

  // A new clue chimes; a wrong guess shakes; the right one cheers.
  const shown = stage.clues.length;
  const firstClue = useRef(true);
  useEffect(() => {
    if (!firstClue.current) play("go");
    firstClue.current = false;
  }, [shown]);
  useEffect(() => {
    if (wrong.length > 0) {
      play("wrong");
      shake();
    }
  }, [wrong.length, shake]);
  useEffect(() => {
    if (solved) play("correct");
  }, [solved]);

  // Others getting it, as a line the screen reader reads out.
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const others = stage.solvers.filter((s) => s.playerId !== playerId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = typed.trim();
    if (!text || solved || out) return;
    if (wrong.some((w) => answerKey(w) === answerKey(text))) {
      shake();
      return;
    }
    client.act({
      type: "guess",
      round: stage.round,
      text,
      clientElapsedMs: Math.max(0, Math.round(client.serverNow() - stage.startsAt)),
    });
    setTyped("");
    input.current?.focus();
  };

  return (
    <MindPlay
      props={props}
      round={stage.round}
      timer={<PlayTimer ms={timerMs(remaining)} low={remaining < 2000} totalMs={windowMs} />}
    >
      <div className="mind-board">
        <p className="play-task mind-task">
          {stage.nextClueAt === null ? "Last clue!" : "What am I thinking of?"}
          <span className="mind-level"> · {LEVEL_NAMES[stage.level]}</span>
        </p>
        <ClueTrack shown={shown} />
        <ClueList clues={stage.clues} />

        {solved ? (
          <PlayVerdict tone="good" points={mine!.points}>
            {mine!.first ? "First! " : ""}Got it on clue {mine!.clue}
          </PlayVerdict>
        ) : out ? (
          <PlayVerdict tone="bad">Out of guesses</PlayVerdict>
        ) : (
          <form className="mind-guess" onSubmit={submit}>
            <label className="sr-only" htmlFor="mind-guess">
              Your guess
            </label>
            <div ref={field} className="t-input mind-field">
              <input
                ref={input}
                id="mind-guess"
                value={typed}
                maxLength={TYPED_ANSWER_MAX_LENGTH}
                placeholder="Type your guess…"
                autoFocus
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                onChange={(event) => setTyped(event.target.value)}
              />
              <button className="btn btn-primary mind-go" type="submit" disabled={!typed.trim()}>
                Guess
              </button>
            </div>
            <div className="mind-tries">
              <span className="muted small">
                {view.maxWrong - wrong.length} wrong{" "}
                {view.maxWrong - wrong.length === 1 ? "guess" : "guesses"} left
              </span>
              {wrong.length > 0 && (
                <ul className="mind-wrong" aria-label="Wrong guesses">
                  {wrong.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </form>
        )}

        {others.length > 0 && (
          <ul className="mind-solvers" aria-live="polite" aria-label="Who has it">
            {others.map((s) => (
              <li key={s.playerId}>
                <Avatar
                  id={avatars.get(s.playerId) ?? null}
                  name={names.get(s.playerId) ?? ""}
                  size={24}
                />
                <span>
                  {names.get(s.playerId)} got it on clue {s.clue}
                  {s.first && " ⚡"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </MindPlay>
  );
}

function RoundResult(props: Props & { stage: ResultStage }) {
  const { view, client, stage, playerId, room } = props;
  const now = useServerNow(client.serverNow);
  const seconds = Math.max(0, Math.ceil((stage.endsAt - now) / 1000));
  const me = stage.results.find((r) => r.playerId === playerId) ?? null;
  const last = stage.round + 1 >= view.rounds;
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const ranked = [...stage.results].sort(
    (a, b) => (a.clue ?? 9) - (b.clue ?? 9) || b.points - a.points,
  );

  useEffect(() => {
    if (me?.clue == null) play("wrong");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on entry
  }, []);

  return (
    <MindPlay props={props} round={stage.round}>
      <div className="mind-board">
        <div className="mind-reveal">
          <p className="mind-reveal-label">I was thinking of…</p>
          <h2 className="mind-answer">{stage.answer}</h2>
          <p className="mind-fact">
            <Icon name="bulb" size={18} />
            <span>{stage.fact}</span>
          </p>
        </div>
        {me &&
          (me.clue !== null ? (
            <PlayVerdict tone="good" points={me.points}>
              Clue {me.clue}
              {me.first ? " · First!" : ""}
            </PlayVerdict>
          ) : (
            <PlayVerdict tone="late">Not this time</PlayVerdict>
          ))}
        {view.playerCount > 1 && (
          <ul className="mind-results" aria-label="How everyone did">
            {ranked.map((r) => (
              <li key={r.playerId} className={r.playerId === playerId ? "me" : ""}>
                <Avatar
                  id={avatars.get(r.playerId) ?? null}
                  name={names.get(r.playerId) ?? ""}
                  size={28}
                />
                <span className="name">
                  {r.playerId === playerId ? "You" : names.get(r.playerId)}
                </span>
                <span className="how">
                  {r.clue !== null ? `Clue ${r.clue}${r.first ? " ⚡" : ""}` : "—"}
                </span>
                <span className="pts">+{formatPoints(r.points)}</span>
              </li>
            ))}
          </ul>
        )}
        <details className="mind-all-clues">
          <summary>All five clues</summary>
          <ClueList clues={stage.clues} fresh={false} />
        </details>
        <p className="play-note">
          {last ? "Results" : "Next secret"} in {seconds}
        </p>
      </div>
    </MindPlay>
  );
}

function Results({
  view,
  client,
  isHost,
  room,
  playerId,
  onQuit,
  stage,
}: Props & { stage: DoneStage }) {
  const solo = view.playerCount === 1;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const avatarOf = (id: string) => avatars.get(id) ?? null;
  const podium = solo ? [] : view.standings.filter((s) => !s.left).slice(0, 3);
  const usernames = room.players.flatMap((p) => (p.username ? [p.username] : []));
  const me = view.me;
  const average = me && me.solved > 0 ? (me.clues / me.solved).toFixed(1) : null;
  useEffect(() => play("fanfare"), []);

  const text = me
    ? `I read ${me.solved} of ${view.rounds} minds on Mind Reader on Whizard! Can you beat ${formatPoints(me.points)}?`
    : "Read my mind on Whizard!";
  const { open: share, dialog: shareDialog } = useShareResults(
    buildCard({
      title: "Mind Reader",
      subtitle: `${mindReaderTopicName(view.topic)} · ${view.rounds} secrets`,
      art: ART,
      colors: CATALOG.find((g) => g.id === GAME)?.colors ?? ["#8a4dff", "#1b0f4a"],
      rows: solo
        ? []
        : view.standings
            .filter((s) => !s.left)
            .map((s) => ({
              playerId: s.playerId,
              nickname: s.nickname,
              avatar: avatarOf(s.playerId),
              value: s.points,
              label: `${s.solved}/${view.rounds} guessed`,
              timeMs: null,
            })),
      me: playerId,
      score: { value: me ? formatPoints(me.points) : "0", unit: "points" },
      correct: me ? { got: me.solved, of: view.rounds } : null,
      items: view.rounds,
      facts: [
        { icon: "🔮", value: me ? String(me.solved) : "0", label: "Guessed" },
        { icon: "🔎", value: average ?? "–", label: "Avg clue" },
        { icon: "🏆", value: me ? formatPoints(me.points) : "0", label: "Score" },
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
            <h2 className="display results-title">Mind Reader Results</h2>
            <span className="pill">
              <Icon name="bulb" size={18} />
              {mindReaderTopicName(view.topic)}
            </span>
          </div>

          {solo && me ? (
            <div className="panel solo-score">
              <p className="label">Score</p>
              <p className="big-score">{formatPoints(me.points)}</p>
              <p className="muted">
                {me.solved} of {view.rounds} guessed
                {average && ` · on clue ${average} on average`}
              </p>
            </div>
          ) : (
            <Podium
              entries={podium.map((s) => ({
                playerId: s.playerId,
                nickname: s.nickname,
                label: `${s.solved}/${view.rounds}`,
                unit: "guessed",
              }))}
              avatarOf={avatarOf}
            />
          )}

          <ol className="panel mind-review" aria-label="The secrets">
            {stage.review.map((r, i) => (
              <li key={i} className={r.clue !== null ? "got" : ""}>
                <span className="mind-review-mark" aria-hidden="true">
                  <Icon name={r.clue !== null ? "check" : "close"} size={16} stroke={3} />
                </span>
                <span className="mind-review-answer">{r.answer}</span>
                <span className="mind-review-how">
                  {r.clue !== null ? `Clue ${r.clue} · +${formatPoints(r.points)}` : "Missed"}
                </span>
              </li>
            ))}
          </ol>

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
        )}
      </div>

      {!solo && <AddFromGame usernames={usernames} />}
      {shareDialog}
    </div>
  );
}
