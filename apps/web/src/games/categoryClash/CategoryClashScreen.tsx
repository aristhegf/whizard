import {
  CATEGORY_CLASH_MAX_ANSWERS,
  TYPED_ANSWER_MAX_LENGTH,
  answerKey,
  categoryClashPackName,
  firstLetter,
  type CategoryClashScored,
  type CategoryClashStage,
  type CategoryClashView,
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
  rowsFrom,
  timerMs,
} from "../play";

// Category Clash: a category and a letter. Type as many answers as you can; at the reveal,
// answers only you gave score, ones somebody else gave too don't, and rare ones score extra.

const GAME = "category-clash";
const ART = "/art/games/category-clash.webp";

interface Props {
  view: CategoryClashView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

type Stage<K extends CategoryClashStage["kind"]> = Extract<CategoryClashStage, { kind: K }>;

export function CategoryClashScreen(props: Props) {
  const { stage } = props.view;
  switch (stage.kind) {
    case "done":
      return <Results {...props} stage={stage} />;
    case "watching":
      return <Waiting {...props} message="A game is in progress. You’ll be in the next one." />;
    case "queued":
      return <Waiting {...props} message="You’re in from the next round." />;
    case "countdown":
      return <Countdown key={`c${stage.round}`} {...props} stage={stage} />;
    case "answer":
      return <Answering key={`a${stage.round}`} {...props} stage={stage} />;
    case "vote":
      return <Vote key={`v${stage.round}`} {...props} stage={stage} />;
    case "reveal":
      return <Reveal key={`r${stage.round}`} {...props} stage={stage} />;
  }
}

const rowsOf = ({ view, room }: Props): Face[] => {
  const top = Math.max(1, ...view.standings.map((s) => s.score));
  return rowsFrom(view.standings, room, (s) => formatPoints(s.score)).map((row, i) => ({
    ...row,
    bar: view.standings[i]!.score / top,
  }));
};

const roundLabel = (round: number, rounds: number) => (
  <>
    Round <b>{round + 1}</b> of {rounds}
  </>
);

/** The round's ask, big: "An animal beginning with" and the letter in a gold tile. */
function Ask({ prompt, letter }: { prompt: string; letter: string }) {
  return (
    <h2 className="clash-ask" aria-label={`${prompt} beginning with ${letter}`}>
      <span className="clash-prompt">
        {prompt} <span className="clash-beginning">beginning with</span>
      </span>
      <span className="clash-letter" aria-hidden="true">
        {letter}
      </span>
    </h2>
  );
}

function ClashPlay({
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
      className="clash-main"
      side={<PlayBoard rows={rowsOf(props)} playerId={props.playerId} medals />}
    >
      {timer}
      {children}
      {!props.view.solo && <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />}
    </PlayScreen>
  );
}

function Waiting(props: Props & { message: string }) {
  return (
    <PlayScreen
      label="Category Clash"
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

function Countdown(props: Props & { stage: Stage<"countdown"> }) {
  const { stage } = props;
  const now = useServerNow(props.client.serverNow);
  const count = Math.max(1, Math.ceil((stage.startsAt - now) / 1000));
  useEffect(() => play("tick"), [count]);
  return (
    <PlayFrame
      label={roundLabel(stage.round, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
    >
      <div className="countdown clash-countdown" aria-live="polite">
        <Ask prompt={stage.prompt} letter={stage.letter} />
        <CountdownNumber value={count} />
        <span className="pill pill-glow">Category Clash</span>
      </div>
    </PlayFrame>
  );
}

function Answering(props: Props & { stage: Stage<"answer"> }) {
  const { view, client, stage, playerId, room } = props;
  const now = useServerNow(client.serverNow);
  const remaining = Math.max(0, stage.endsAt - now);
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { ref: field, shake } = useErrorShake<HTMLDivElement>();
  const me = stage.counts.find((c) => c.playerId === playerId);
  const done = !!me?.done;
  const full = stage.mine.length >= CATEGORY_CLASH_MAX_ANSWERS;
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));

  useEffect(() => {
    if (remaining > 0 && remaining <= 5000) play("hurry");
  }, [Math.ceil(remaining / 1000)]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text) return;
    let problem: string | null = null;
    if (firstLetter(text) !== stage.letter.toLowerCase()) problem = `Start with ${stage.letter}`;
    else if (stage.mine.some((m) => answerKey(m) === answerKey(text))) problem = "Got that one";
    else if (full) problem = "That’s plenty for one round!";
    if (problem) {
      setNote(problem);
      shake();
      return;
    }
    client.act({ type: "answer", round: stage.round, text });
    play("place");
    setTyped("");
    setNote(null);
    input.current?.focus();
  };

  return (
    <ClashPlay
      props={props}
      round={stage.round}
      timer={
        <PlayTimer
          ms={timerMs(remaining)}
          low={remaining < 5000}
          totalMs={stage.endsAt - stage.startsAt}
        />
      }
    >
      <Ask prompt={stage.prompt} letter={stage.letter} />
      <form className="clash-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="clash-answer">
          {`An answer beginning with ${stage.letter}`}
        </label>
        <div ref={field} className="t-input clash-field">
          <input
            ref={input}
            id="clash-answer"
            value={typed}
            maxLength={TYPED_ANSWER_MAX_LENGTH}
            placeholder={`${stage.letter}…`}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="enter"
            onChange={(e) => {
              setTyped(e.target.value);
              setNote(null);
            }}
          />
          <button className="btn btn-primary clash-add" type="submit" disabled={!typed.trim()}>
            Add
          </button>
        </div>
        <p className="clash-note" aria-live="polite">
          {note ?? (view.solo ? "" : "Answers stay hidden until the reveal")}
        </p>
      </form>
      <ul className="clash-mine" aria-label="Your answers">
        {stage.mine.map((answer, index) => (
          <li key={`${answer}-${index}`}>
            <span>{answer}</span>
            <button
              type="button"
              className="clash-remove"
              aria-label={`Remove ${answer}`}
              onClick={() => client.act({ type: "remove", round: stage.round, index })}
            >
              <Icon name="close" size={14} stroke={3} />
            </button>
          </li>
        ))}
      </ul>
      {!view.solo && (
        <ul className="clash-counts" aria-label="How many each player has">
          {stage.counts
            .filter((c) => c.playerId !== playerId)
            .map((c) => (
              <li key={c.playerId} className={c.done ? "done" : ""}>
                <Avatar
                  id={avatars.get(c.playerId) ?? null}
                  name={names.get(c.playerId) ?? ""}
                  size={24}
                />
                <span>
                  {c.count}
                  {c.done && " ✓"}
                </span>
              </li>
            ))}
        </ul>
      )}
      <div className="play-actions">
        <button
          type="button"
          className="play-pill go"
          disabled={done}
          onClick={() => client.act({ type: "done", round: stage.round })}
        >
          <Icon name="check" size={20} />
          {done ? "Waiting for the others" : `Done (${stage.mine.length})`}
        </button>
      </div>
    </ClashPlay>
  );
}

function Vote(props: Props & { stage: Stage<"vote"> }) {
  const { client, stage } = props;
  const now = useServerNow(client.serverNow);
  const remaining = Math.max(0, stage.endsAt - now);
  // Votes show as they're tapped, rather than once they've been to the server and back.
  const [votes, setVotes] = useState<Record<string, boolean>>({});
  const voteOf = (c: { key: string; myVote: boolean | null }) => votes[c.key] ?? c.myVote;
  const vote = (key: string, accept: boolean) => {
    setVotes((all) => ({ ...all, [key]: accept }));
    client.act({ type: "vote", round: stage.round, key, accept });
  };
  return (
    <ClashPlay
      props={props}
      round={stage.round}
      timer={<PlayTimer ms={timerMs(remaining)} low={remaining < 4000} totalMs={15_000} />}
    >
      <Ask prompt={stage.prompt} letter={stage.letter} />
      <p className="play-task">Not on our list. Do these count?</p>
      <ul className="clash-votes">
        {stage.challenges.map((c) => (
          <li key={c.key}>
            <span className="clash-vote-text">{c.text}</span>
            {c.yours ? (
              <span className="pill">Yours</span>
            ) : (
              <span
                className="clash-vote-buttons"
                role="group"
                aria-label={`Does ${c.text} count?`}
              >
                <button
                  type="button"
                  className={`clash-vote yes${voteOf(c) === true ? " picked" : ""}`}
                  aria-pressed={voteOf(c) === true}
                  onClick={() => vote(c.key, true)}
                >
                  <Icon name="check" size={18} stroke={3} />
                  <span>Counts</span>
                </button>
                <button
                  type="button"
                  className={`clash-vote no${voteOf(c) === false ? " picked" : ""}`}
                  aria-pressed={voteOf(c) === false}
                  onClick={() => vote(c.key, false)}
                >
                  <Icon name="close" size={18} stroke={3} />
                  <span>Doesn’t</span>
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </ClashPlay>
  );
}

const STATUS_LABEL: Record<CategoryClashScored["status"], string> = {
  valid: "Scores",
  repeat: "Repeated",
  rejected: "Doesn’t count",
};

function Reveal(props: Props & { stage: Stage<"reveal"> }) {
  const { view, client, stage, playerId, room } = props;
  const now = useServerNow(client.serverNow);
  const seconds = Math.max(0, Math.ceil((stage.endsAt - now) / 1000));
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const results = [...stage.results].sort(
    (a, b) =>
      Number(b.playerId === playerId) - Number(a.playerId === playerId) || b.points - a.points,
  );
  const mine = stage.results.find((r) => r.playerId === playerId);
  const anyRepeat = stage.results.some((r) => r.answers.some((a) => a.status === "repeat"));
  useEffect(() => {
    play(mine && mine.points > 0 ? "correct" : "wrong");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on entry
  }, []);
  const last = stage.round + 1 >= view.rounds;

  return (
    <ClashPlay props={props} round={stage.round}>
      <Ask prompt={stage.prompt} letter={stage.letter} />
      {anyRepeat && <p className="play-task clash-rule">Repeated answers don’t score</p>}
      <div className="clash-results">
        {results.map((r) => (
          <section key={r.playerId} className={`clash-card${r.playerId === playerId ? " me" : ""}`}>
            <header>
              <Avatar
                id={avatars.get(r.playerId) ?? null}
                name={names.get(r.playerId) ?? ""}
                size={28}
              />
              <span className="name">
                {r.playerId === playerId ? "You" : names.get(r.playerId)}
              </span>
              <span className="pts">+{formatPoints(r.points)}</span>
            </header>
            {r.answers.length === 0 ? (
              <p className="muted small">No answers</p>
            ) : (
              <ul>
                {r.answers.map((a) => (
                  <li key={a.text} className={`clash-answer ${a.status}`}>
                    <span className="clash-answer-text">{a.answer ?? a.text}</span>
                    {a.rare && a.status === "valid" && <span title="Rare">⭐</span>}
                    {a.voted && <span title="Voted in">🗳️</span>}
                    <span className="clash-answer-status">
                      {a.status === "valid" ? `+${a.points}` : STATUS_LABEL[a.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      {stage.examples.length > 0 && (
        <p className="clash-examples">
          <Icon name="bulb" size={16} />
          <span>Also on our list: {stage.examples.join(", ")}</span>
        </p>
      )}
      <p className="play-note">
        {last ? "Results" : "Next round"} in {seconds}
      </p>
    </ClashPlay>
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
}: Props & { stage: Stage<"done"> }) {
  const solo = view.solo;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const avatarOf = (id: string) => avatars.get(id) ?? null;
  const podium = solo ? [] : view.standings.filter((s) => !s.left).slice(0, 3);
  const usernames = room.players.flatMap((p) => (p.username ? [p.username] : []));
  const me = view.me;
  useEffect(() => play("fanfare"), []);

  const { open: share, dialog: shareDialog } = useShareResults(
    buildCard({
      title: "Category Clash",
      subtitle: `${categoryClashPackName(view.pack)} · ${view.rounds} rounds`,
      art: ART,
      colors: CATALOG.find((g) => g.id === GAME)?.colors ?? ["#ff7a45", "#3b1250"],
      rows: solo
        ? []
        : view.standings
            .filter((s) => !s.left)
            .map((s) => ({
              playerId: s.playerId,
              nickname: s.nickname,
              avatar: avatarOf(s.playerId),
              value: s.score,
              label: `${s.valid} answers`,
              timeMs: null,
            })),
      me: playerId,
      score: { value: me ? formatPoints(me.score) : "0", unit: "points" },
      correct: null,
      items: view.rounds,
      facts: [
        { icon: "✅", value: String(me?.valid ?? 0), label: "Answers" },
        { icon: "🔤", value: String(view.rounds), label: "Rounds" },
        { icon: "🏆", value: me ? formatPoints(me.score) : "0", label: "Score" },
      ],
    }),
    me
      ? `I scored ${formatPoints(me.score)} on Category Clash on Whizard! Beat that.`
      : "Category Clash on Whizard!",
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
            <h2 className="display results-title">Category Clash Results</h2>
            <span className="pill">
              <Icon name="layers" size={18} />
              {categoryClashPackName(view.pack)}
            </span>
          </div>

          {solo && me ? (
            <div className="panel solo-score">
              <p className="label">Score</p>
              <p className="big-score">{formatPoints(me.score)}</p>
              <p className="muted">{me.valid} answers that counted</p>
            </div>
          ) : (
            <Podium
              entries={podium.map((s) => ({
                playerId: s.playerId,
                nickname: s.nickname,
                label: formatPoints(s.score),
                unit: "points",
              }))}
              avatarOf={avatarOf}
            />
          )}

          <ol className="panel clash-review" aria-label="Your rounds">
            {stage.review.map((r, i) => (
              <li key={i}>
                <span className="clash-review-letter">{r.letter}</span>
                <span className="clash-review-prompt">{r.prompt}</span>
                <span className="clash-review-how">
                  {r.valid} · +{formatPoints(r.points)}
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
                  <span className="pts">{formatPoints(s.score)}</span>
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
