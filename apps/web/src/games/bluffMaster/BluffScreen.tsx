import {
  BLUFF_IDEAS,
  BLUFF_STATEMENT_MAX,
  BLUFF_STATEMENT_MIN,
  type BluffStage,
  type BluffView,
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
import { NextGameButton, WaitingForNextGame } from "../../ui/gameQueue";
import { Icon } from "../../ui/Icon";
import { Podium } from "../../ui/Podium";
import { Voters } from "../mostLikelyTo/MostLikelyToScreen";
import {
  CountdownNumber,
  type Face,
  PlayBoard,
  PlayFaces,
  PlayFrame,
  PlayScreen,
  PlayTimer,
  PlayVerdict,
  rowsFrom,
  Staged,
  timerMs,
  PickVerdict,
  useVerdictSound,
} from "../play";

interface Props {
  view: BluffView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  /** The connection indicator, shown in the top bar. */
  latency: ReactNode;
  /** Quits the game. Asks first while it's still running. */
  onQuit: () => void;
}

type WriteStage = Extract<BluffStage, { kind: "write" }>;
type PickStage = Extract<BluffStage, { kind: "pick" }>;
type RevealStage = Extract<BluffStage, { kind: "reveal" }>;
type VoidStage = Extract<BluffStage, { kind: "void" }>;

const NAME = "Bluff Master";
const ART = "/art/games/bluff-master.webp";
const GAME = "bluff-master";
const LETTERS = ["A", "B", "C"];
/** Ideas on show at once; "Other ideas" brings the next few. */
const IDEAS_SHOWN = 6;

export function BluffScreen(props: Props) {
  const { view } = props;
  switch (view.stage.kind) {
    case "done":
      return <Results {...props} />;
    case "queued":
      return <Watching {...props} message="You’re in from the next round." />;
    case "watching":
      return <Watching {...props} message="A game is in progress. You’ll be in the next one." />;
    case "write":
      return <Write key={`w${view.stage.round}`} {...props} stage={view.stage} />;
    case "pick":
      return <Pick key={`p${view.stage.round}`} {...props} stage={view.stage} />;
    case "reveal":
      return <Reveal key={`r${view.stage.round}`} {...props} stage={view.stage} />;
    case "void":
      return <Void key={`v${view.stage.round}`} {...props} stage={view.stage} />;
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

function usePeople({ room, view, playerId }: Props) {
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  return {
    avatarOf: (id: string) => avatars.get(id) ?? null,
    nameOf: (id: string) => (id === playerId ? "You" : (names.get(id) ?? "")),
    /** The name as it reads mid-sentence: "Ada's" or "your". */
    whose: (id: string) => (id === playerId ? "your" : `${names.get(id) ?? ""}’s`),
  };
}

const roundLabel = (round: number, rounds: number) => (
  <>
    Round <b>{round + 1}</b> of {rounds}
  </>
);

function BluffPlay({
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
  const solo = props.view.playerCount === 1;
  return (
    <PlayScreen
      label={roundLabel(round, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      className="bluff-main"
    >
      {timer}
      <Staged wide aside={solo ? undefined : <LiveBoard {...props} />}>
        {children}
      </Staged>
      {!solo && <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />}
    </PlayScreen>
  );
}

function Watching(props: Props & { message: string }) {
  return (
    <PlayScreen
      label={NAME}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      side={<LiveBoard {...props} />}
    >
      <p className="watching">{props.message}</p>
      <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />
    </PlayScreen>
  );
}

/** "Get ready" before the first round, as in every game. */
function GetReady(props: Props & { startsAt: number }) {
  const now = useServerNow(props.client.serverNow);
  const count = Math.max(1, Math.ceil((props.startsAt - now) / 1000));
  useEffect(() => play("tick"), [count]);
  return (
    <PlayFrame
      label={roundLabel(0, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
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

/** Your Own: the bluffer writes; everyone else waits and watches the clock. */
function Write(props: Props & { stage: WriteStage }) {
  const { client, stage } = props;
  const now = useServerNow(client.serverNow);
  const people = usePeople(props);
  const remaining = Math.max(0, stage.deadline - now);

  return (
    <BluffPlay
      props={props}
      round={stage.round}
      timer={<PlayTimer ms={timerMs(remaining)} low={remaining < 15_000} />}
    >
      {stage.mine ? (
        <WriteForm client={client} round={stage.round} />
      ) : (
        <div className="bluff-waiting">
          <Avatar
            id={people.avatarOf(stage.blufferId)}
            name={people.nameOf(stage.blufferId)}
            size={88}
          />
          <h2 className="prompt">{people.nameOf(stage.blufferId)} is bluffing…</h2>
          <p className="muted">
            They’re writing two true things and one lie about themselves. Get ready to spot it.
          </p>
        </div>
      )}
    </BluffPlay>
  );
}

/** The bluffer's form: two truths and a lie, with ideas to tap when stuck. */
function WriteForm({ client, round }: { client: RoomClient; round: number }) {
  const [fields, setFields] = useState(["", "", ""]);
  const [focus, setFocus] = useState(0);
  const [sent, setSent] = useState(false);
  const refs = [
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
    useRef<HTMLInputElement>(null),
  ];
  useEffect(() => refs[0]!.current?.focus(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const [ideaPage, setIdeaPage] = useState(0);
  const start = (ideaPage * IDEAS_SHOWN) % BLUFF_IDEAS.length;
  const shownIdeas = [...BLUFF_IDEAS, ...BLUFF_IDEAS].slice(start, start + IDEAS_SHOWN);
  const valid = fields.every((f) => f.trim().length >= BLUFF_STATEMENT_MIN);
  const set = (i: number, value: string) =>
    setFields((all) => all.map((f, j) => (j === i ? value : f)));

  const applyIdea = (idea: string) => {
    // Into the field you were in, or the first empty one.
    const empty = fields.findIndex((f) => !f.trim());
    const target = fields[focus]!.trim() ? (empty >= 0 ? empty : focus) : focus;
    set(target, idea.replace(/…$/, " "));
    const input = refs[target]!.current;
    if (input) {
      input.focus();
      requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
    }
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setSent(true);
    client.act({
      type: "write",
      round,
      truths: [fields[0]!.trim(), fields[1]!.trim()],
      lie: fields[2]!.trim(),
    });
    // A refusal (such as a blocked word) shows as a notice; the form opens again.
    setTimeout(() => setSent(false), 2500);
  };

  const labels = ["True thing #1", "True thing #2", "Your lie"];
  return (
    <form className="bluff-write" onSubmit={send}>
      <h2 className="prompt">Your turn to bluff!</h2>
      <p className="muted bluff-write-hint">
        Write two true things about yourself and one lie. We’ll shuffle them.
      </p>
      {labels.map((label, i) => (
        <label key={label} className={`bluff-field${i === 2 ? " lie" : ""}`}>
          <span className="bluff-field-label">
            {i === 2 ? "🤥" : "✅"} {label}
          </span>
          <input
            ref={refs[i]}
            value={fields[i]}
            maxLength={BLUFF_STATEMENT_MAX}
            autoComplete="off"
            enterKeyHint={i === 2 ? "send" : "next"}
            placeholder={i === 2 ? "Something that sounds true…" : "Something true about you"}
            onFocus={() => setFocus(i)}
            onChange={(event) => set(i, event.target.value)}
          />
        </label>
      ))}
      <button className="btn btn-primary bluff-send" disabled={!valid || sent}>
        {sent ? "Sending…" : "Send my bluff"}
      </button>
      <div className="bluff-ideas" role="group" aria-label="Ideas">
        <span className="muted small">Stuck? Tap an idea:</span>
        {shownIdeas.map((idea) => (
          <button key={idea} type="button" className="bluff-idea" onClick={() => applyIdea(idea)}>
            {idea}
          </button>
        ))}
        <button type="button" className="bluff-idea more" onClick={() => setIdeaPage((n) => n + 1)}>
          ↻ Other ideas
        </button>
      </div>
    </form>
  );
}

/** The three statements: everyone picks the lie (the bluffer watches their own). */
function Pick(props: Props & { stage: PickStage }) {
  const { view, client, stage, playerId } = props;
  const now = useServerNow(client.serverNow);
  const people = usePeople(props);
  const [picked, setPicked] = useState<number | null>(view.myPick?.choice ?? null);
  const mine = stage.blufferId === playerId;
  const remaining = Math.max(0, stage.deadline - Math.max(now, stage.startsAt));
  const locked = mine || picked !== null || remaining === 0 || now < stage.startsAt;

  const judged = view.myPick?.choice != null ? view.myPick : null;
  useVerdictSound(`bluff:${stage.round}`, judged?.correct ?? null);

  if (stage.round === 0 && view.mode === "classic" && now < stage.startsAt) {
    return <GetReady {...props} startsAt={stage.startsAt} />;
  }

  const choose = (choice: number) => {
    if (locked) return;
    setPicked(choice);
    client.act({
      type: "pick",
      round: stage.round,
      choice,
      clientElapsedMs: Math.max(0, Math.round(client.serverNow() - stage.startsAt)),
    });
  };

  const heading = mine
    ? "Your bluff is up!"
    : stage.blufferId
      ? `Which of ${people.whose(stage.blufferId)} is the lie?`
      : "Which one is the lie?";

  return (
    <BluffPlay
      props={props}
      round={stage.round}
      timer={
        <PlayTimer
          ms={timerMs(remaining)}
          low={remaining / view.pickMs < 0.25}
          totalMs={view.pickMs}
        />
      }
    >
      {stage.blufferId && (
        <p className="bluff-by">
          <Avatar
            id={people.avatarOf(stage.blufferId)}
            name={people.nameOf(stage.blufferId)}
            size={32}
          />
          {mine ? "You’re the bluffer" : `${people.nameOf(stage.blufferId)} is the bluffer`}
        </p>
      )}
      <h2 className="prompt bluff-ask">{heading}</h2>
      <ol className="bluff-statements" aria-label="Statements">
        {stage.statements.map((text, i) => (
          <li key={i}>
            <button
              className={[
                "bluff-statement",
                picked === i ? "picked" : "",
                picked === i && judged ? (judged.correct ? "right" : "wrong") : "",
                picked !== null && picked !== i ? "dimmed" : "",
                mine && stage.myLie === i ? "my-lie" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              disabled={locked}
              aria-pressed={picked === i}
              onClick={() => choose(i)}
            >
              <span className="bluff-letter" aria-hidden="true">
                {LETTERS[i]}
              </span>
              <span className="bluff-text">{text}</span>
              {mine && stage.myLie === i && <span className="bluff-tag">Your lie</span>}
            </button>
          </li>
        ))}
      </ol>
      <p className="play-note" role="status">
        {mine ? (
          `${stage.picked.length} of ${stage.voters} have picked`
        ) : picked !== null ? (
          judged ? (
            <PickVerdict correct={judged.correct} points={judged.points}>
              {view.playerCount > 1 && `${stage.picked.length} of ${stage.voters} picked`}
            </PickVerdict>
          ) : (
            "Locked in…"
          )
        ) : remaining === 0 ? (
          "Time’s up"
        ) : (
          "Tap the lie"
        )}
      </p>
    </BluffPlay>
  );
}

/** The lie and why, and who picked what, as Most Likely To's reveal shows its votes. */
function Reveal(props: Props & { stage: RevealStage }) {
  const { view, client, stage, playerId } = props;
  const now = useServerNow(client.serverNow);
  const people = usePeople(props);
  const seconds = Math.max(0, Math.ceil((stage.endsAt - now) / 1000));
  const mine = stage.votes.find((v) => v.playerId === playerId) ?? null;
  const bluffer = stage.blufferId === playerId;
  const fooled = stage.votes.filter((v) => !v.correct).length;
  const tone = bluffer ? "info" : !mine ? "late" : mine.correct ? "good" : "bad";
  const verdict = bluffer
    ? fooled === 0
      ? "Nobody fooled"
      : `You fooled ${fooled}!`
    : !mine
      ? "Time’s up"
      : mine.correct
        ? "You spotted it!"
        : "Fooled!";
  const points = bluffer ? stage.blufferPoints : (mine?.points ?? 0);
  const last = stage.round + 1 >= view.rounds;

  useVerdictSound(`bluff:${stage.round}`, bluffer ? fooled > 0 : (mine?.correct ?? false));

  return (
    <BluffPlay props={props} round={stage.round}>
      <PlayVerdict tone={tone} points={points}>
        {verdict}
      </PlayVerdict>
      <ol className="bluff-statements revealed" aria-label="The answer">
        {stage.statements.map((text, i) => {
          const isLie = i === stage.lie;
          const pickers = stage.votes.filter((v) => v.choice === i).map((v) => v.playerId);
          return (
            <li
              key={i}
              className={`bluff-statement ${isLie ? "lie" : "truth"}${mine?.choice === i ? " mine" : ""}`}
            >
              <span className="bluff-letter" aria-hidden="true">
                {isLie ? "🤥" : "✅"}
              </span>
              <span className="bluff-body">
                <span className="bluff-kind">{isLie ? "The lie" : "True"}</span>
                <span className="bluff-text">{text}</span>
                {stage.notes && <span className="bluff-note">{stage.notes[i]}</span>}
              </span>
              {view.playerCount > 1 && (
                <Voters ids={pickers} size={26} people={people} label="Picked by" />
              )}
            </li>
          );
        })}
      </ol>
      {stage.source && <p className="bluff-source">Source: {stage.source}</p>}
      {stage.blufferId && !bluffer && (
        <p className="muted center">
          {people.nameOf(stage.blufferId)} fooled {fooled} {fooled === 1 ? "player" : "players"}
          {stage.blufferPoints > 0 && ` (+${formatPoints(stage.blufferPoints)})`}
        </p>
      )}
      <p className="play-note">
        {last ? "Results" : "Next round"} in {seconds}
      </p>
    </BluffPlay>
  );
}

function Void(props: Props & { stage: VoidStage }) {
  const people = usePeople(props);
  const who = props.stage.blufferId ? people.nameOf(props.stage.blufferId) : "The bluffer";
  return (
    <BluffPlay props={props} round={props.stage.round}>
      <div className="bluff-waiting">
        <p className="prompt">⏭️</p>
        <h2 className="prompt">
          {who === "You" ? "You ran out of time" : `${who} didn’t finish in time`}
        </h2>
        <p className="muted">On to the next round.</p>
      </div>
    </BluffPlay>
  );
}

function Results({ view, client, isHost, room, playerId, onQuit }: Props) {
  const solo = view.playerCount === 1;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const avatarOf = (id: string) => avatars.get(id) ?? null;
  const standings = view.standings.filter((s) => !s.left);
  const usernames = room.players.flatMap((p) => (p.username ? [p.username] : []));
  const me = view.me;
  const own = view.mode === "own";
  useEffect(() => play("fanfare"), []);

  const text = me
    ? own
      ? `I fooled ${me.fooled} and spotted ${me.spotted} lies at Bluff Master on Whizard!`
      : `I spotted ${me.spotted} of ${view.rounds} lies at Bluff Master on Whizard! Can you?`
    : "Play Bluff Master with me on Whizard!";
  const { open: share, dialog: shareDialog } = useShareResults(
    buildCard({
      title: NAME,
      subtitle: own ? "Your Own" : `${view.rounds} rounds`,
      art: ART,
      colors: CATALOG.find((g) => g.id === GAME)?.colors ?? ["#ff5fa2", "#3b0f5c"],
      rows: solo
        ? []
        : standings.map((s) => ({
            playerId: s.playerId,
            nickname: s.nickname,
            avatar: avatarOf(s.playerId),
            value: s.points,
            label: own ? `fooled ${s.fooled}` : `${s.spotted}/${view.rounds} spotted`,
            timeMs: null,
          })),
      me: playerId,
      score: { value: me ? formatPoints(me.points) : "0", unit: "points" },
      correct: own || !me ? null : { got: me.spotted, of: view.rounds },
      items: view.rounds,
      facts: [
        { icon: "🕵️", value: me ? String(me.spotted) : "0", label: "Lies spotted" },
        { icon: "🤥", value: me ? String(me.fooled) : "0", label: "Fooled" },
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
            <h2 className="display results-title">Bluff Master Results</h2>
            <span className="pill">
              <Icon name="eye" size={18} />
              {own ? "Your Own" : `${view.rounds} rounds`}
            </span>
          </div>

          {solo && me ? (
            <div className="panel solo-score">
              <p className="label">Lies spotted</p>
              <p className="big-score">
                {me.spotted}/{view.rounds}
              </p>
              <p className="muted">{formatPoints(me.points)} points</p>
            </div>
          ) : (
            <Podium
              entries={standings.slice(0, 3).map((s) => ({
                playerId: s.playerId,
                nickname: s.nickname,
                label: formatPoints(s.points),
                unit: "points",
              }))}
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
                    s.rank === 1 && !s.left ? "first" : "",
                    s.playerId === playerId ? "me" : "",
                    s.left ? "gone" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span className={`rank rank-${s.rank}`}>{s.rank}</span>
                  <Avatar id={avatarOf(s.playerId)} name={s.nickname} size={40} />
                  <span className="name">
                    {s.nickname}
                    <span className="muted bluff-board-note">
                      {" "}
                      · 🕵️ {s.spotted}
                      {own && ` · 🤥 ${s.fooled}`}
                    </span>
                  </span>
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
