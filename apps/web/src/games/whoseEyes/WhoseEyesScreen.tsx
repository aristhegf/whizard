import {
  WHOSE_EYES_GUESS_MAX_LENGTH,
  type WhoseEyesStage,
  type WhoseEyesView,
} from "@whizard/game-core";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AddFromGame } from "../../FriendsScreen";
import { CATALOG } from "../../catalog";
import { formatMs, formatPoints } from "../../matchInfo";
import type { RoomClient, RoomSnapshot } from "../../roomClient";
import { roomPath } from "../../router";
import { buildCard } from "../../share/outcomes";
import { useShareResults } from "../../share/ShareResults";
import { play } from "../../sounds";
import { useServerNow } from "../../useServerNow";
import { Avatar } from "../../ui/Avatar";
import { Brand } from "../../ui/Chrome";
import { NextGameButton, WaitingForNextGame } from "../../ui/gameQueue";
import { Icon, type IconName } from "../../ui/Icon";
import { Podium } from "../../ui/Podium";
import { useToast } from "../../ui/toast";
import {
  bigClock,
  CountdownNumber,
  type Face,
  PlayBoard,
  PlayFrame,
  PlayScreen,
  PlayTimer,
  PlayVerdict,
  rowsFrom,
  Staged,
  timerMs,
  type VerdictTone,
} from "../play";
import {
  categoriesLabel,
  categoryName,
  useCategories,
  whoseEyesDifficultyName,
} from "./categories";
import { useRevealEachRound } from "./revealSetting";
import { whoseEyesModeName } from "./WhoseEyesSettingsRows";

interface Props {
  view: WhoseEyesView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  /** The connection indicator, shown in the top bar. */
  latency: ReactNode;
  /** Quits the game. Asks first while it's still running. */
  onQuit: () => void;
}

type GuessStage = Extract<WhoseEyesStage, { kind: "intro" | "answer" }>;
type RevealStage = Extract<WhoseEyesStage, { kind: "reveal" }>;

const GAME = "whose-eyes";
const GAME_NAME = "Whose Eyes?";
const ART = "/art/games/whose-eyes.webp";
/** With the answers kept for the end: how long your result shows before skipping on by itself. */
const RESULT_MS = 1500;

export function WhoseEyesScreen(props: Props) {
  const { view } = props;
  // Category names in here follow the live list.
  useCategories();
  switch (view.stage.kind) {
    case "done":
      return <Results {...props} />;
    case "reveal":
      return <Reveal key={`r${view.stage.round}`} {...props} stage={view.stage} />;
    case "intro":
    case "answer":
      return <Guess key={`r${view.stage.round}`} {...props} stage={view.stage} />;
  }
}

const rowsOf = ({ view, room }: Props): Face[] => {
  const top = Math.max(1, ...view.standings.map((s) => s.points));
  return rowsFrom(view.standings, room, (s) => formatPoints(s.points)).map((row, i) => ({
    ...row,
    bar: view.standings[i]!.points / top,
  }));
};

/** Quick invite link copy pill on the scoreboard header. */
function InviteRoomPill({ code }: { code: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    play("pop");
    const url = `${location.origin}${roomPath(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.show({ title: "Invite link copied!", status: "success" });
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.show({ title: "Could not copy invite link", status: "error" });
    }
  };

  return (
    <button
      type="button"
      className={`eyes-invite-btn${copied ? " copied" : ""}`}
      onClick={() => void copy()}
    >
      <Icon name={copied ? "check" : "link2"} size={15} stroke={2.4} />
      <span>{copied ? "Copied" : "Invite"}</span>
    </button>
  );
}

function LiveBoard(props: Props) {
  const rows = rowsOf(props);
  const count = rows.length;
  return (
    <PlayBoard
      rows={rows}
      playerId={props.playerId}
      medals
      title={
        <span className="eyes-board-count">
          <Icon name="users" size={18} stroke={2.2} />
          <span>
            {count} {count === 1 ? "Player" : "Players"}
          </span>
        </span>
      }
      headerAction={<InviteRoomPill code={props.room.code} />}
    />
  );
}

function categoryIcon(id: string): IconName {
  const key = id.toLowerCase();
  if (key.includes("music") || key.includes("song") || key.includes("afrobeat")) return "music";
  if (
    key.includes("nollywood") ||
    key.includes("movie") ||
    key.includes("film") ||
    key.includes("tv")
  )
    return "film";
  if (key.includes("football") || key.includes("sport") || key.includes("soccer")) return "trophy";
  if (key.includes("politic") || key.includes("leader") || key.includes("history"))
    return "landmark";
  return "sparkles";
}

/** Bold stage clock with flanking golden cartoon sparks and glowing golden progress bar. */
function EyesTimer({ ms, low, totalMs }: { ms: number; low: boolean; totalMs: number }) {
  const left = Math.max(0, Math.min(1, ms / Math.max(1, totalMs)));
  return (
    <div className="eyes-timer-wrap">
      <div className="eyes-clock-row">
        <svg className="eyes-clock-spark left" viewBox="0 0 28 24" aria-hidden="true">
          <path d="M9 4L20 12" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M5 17L19 18" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
        <p className={`play-timer eyes-clock${low ? " low" : ""}`} role="timer" aria-label="Time">
          {bigClock(ms)}
        </p>
        <svg className="eyes-clock-spark right" viewBox="0 0 28 24" aria-hidden="true">
          <path d="M19 4L8 12" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M23 17L9 18" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      </div>
      <div className={`play-timer-bar eyes-timer-bar${low ? " low" : ""}`} aria-hidden="true">
        <i style={{ transform: `scaleX(${left})` }} />
      </div>
    </div>
  );
}

const roundLabel = (round: number, rounds: number) => (
  <>
    Round <b>{round + 1}</b> of {rounds}
  </>
);

const avatarOf = (room: RoomSnapshot, id: string) =>
  room.players.find((p) => p.id === id)?.avatar ?? null;

/** The strip of eyes in its glowing gold frame with the crowned mascot peeking over the top-left rim. */
function Eyes({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="eyes-stage-box">
      <img
        className="eyes-peek-mascot"
        src="/art/props/whose-eyes-mascot.webp"
        alt=""
        width={640}
        height={435}
        draggable={false}
        aria-hidden="true"
      />
      <figure className="eyes-frame">
        <img
          className="eyes-strip"
          src={src}
          alt={alt}
          width={800}
          height={240}
          draggable={false}
        />
      </figure>
    </div>
  );
}

/** Who has named them so far, as faces: green once they have, faded while still trying. */
function Solvers({ props, stage }: { props: Props; stage: GuessStage }) {
  const { room, view, playerId } = props;
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  return (
    <ul
      className="eyes-solvers"
      aria-label={`${stage.solved.length} of ${stage.participants.length} have named them`}
    >
      {stage.participants.map((id) => {
        const solved = stage.solved.includes(id);
        const out = stage.out.includes(id);
        const name = id === playerId ? "You" : (names.get(id) ?? "");
        return (
          <li key={id} className={solved ? "in" : out ? "out" : "waiting"}>
            <Avatar
              id={avatarOf(room, id)}
              name={name}
              size={34}
              ring={solved ? "var(--ok)" : undefined}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** Tries left, as glowing purple dots inside a dark glass capsule. */
function Tries({ left, max }: { left: number; max: number }) {
  return (
    <div className="play-mistakes eyes-tries" aria-label={`${left} of ${max} tries left`}>
      <span className="eyes-tries-label">Tries left:</span>
      <span className="eyes-tries-dots" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className={`play-dot${i < left ? "" : " used"}`} />
        ))}
      </span>
    </div>
  );
}

/** Your guess: a name, sent with Guess or the keyboard's Enter. The field empties for the next. */
function GuessForm({ onGuess, shake }: { onGuess: (text: string) => void; shake: number }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const send = (event: FormEvent) => {
    event.preventDefault();
    const name = text.trim();
    if (!name) return;
    play("pop");
    onGuess(name);
    setText("");
    input.current?.focus();
  };
  return (
    <form key={shake} className={`eyes-send${shake > 0 ? " shake" : ""}`} onSubmit={send}>
      <label className="sr-only" htmlFor="eyes-guess">
        Who is it?
      </label>
      <div className="eyes-input-wrap">
        <Icon name="user" size={20} stroke={2} className="eyes-input-icon" />
        <input
          ref={input}
          id="eyes-guess"
          className="eyes-input"
          value={text}
          maxLength={WHOSE_EYES_GUESS_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="send"
          placeholder="Type their name..."
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <button type="submit" className="eyes-go" disabled={!text.trim()}>
        <span>Guess</span>
        <Icon name="arrowRight" size={19} stroke={2.8} />
      </button>
    </form>
  );
}

/**
 * The few seconds' get-ready, then the eyes: everyone types who they think it is, as fast as
 * they can. The eyes open on each player's own clock against its server offset, so every screen
 * shows them together. They're loaded during the countdown, so nobody waits on the picture.
 */
function Guess(props: Props & { stage: GuessStage }) {
  const { view, client, stage } = props;
  const now = useServerNow(client.serverNow);
  const open = stage.kind === "answer" || now >= stage.startsAt;
  const countdown = Math.max(1, Math.ceil((stage.startsAt - now) / 1000));
  const remaining = Math.max(0, stage.deadline - now);
  const mine = view.mine;
  const misses = mine?.misses.length ?? 0;
  const solved = mine?.solvedMs != null;
  const out = !solved && misses >= view.maxTries;
  const watching = stage.role === "spectator";

  useEffect(() => {
    const image = new Image();
    image.src = stage.eyes;
  }, [stage.eyes]);
  useEffect(() => {
    if (!open) play("tick");
  }, [open, countdown]);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) play("go");
    wasOpen.current = open;
  }, [open]);
  // A wrong name: a buzz and a shake. A right one: the chime.
  const seenMisses = useRef(misses);
  useEffect(() => {
    if (misses > seenMisses.current) play("wrong");
    seenMisses.current = misses;
  }, [misses]);
  useEffect(() => {
    if (solved) play("correct");
  }, [solved]);

  const label = roundLabel(stage.round, view.rounds);
  const topic = categoryName(stage.category);

  if (!open) {
    return (
      <PlayFrame
        label={label}
        latency={props.latency}
        onQuit={props.onQuit}
        game={GAME}
        className="eyes-stage"
      >
        <div className="countdown eyes-intro" aria-live="polite">
          <span className="eyes-intro-mark" aria-hidden="true">
            <Icon name="eye" size={56} />
          </span>
          <p className="countdown-label">Whose eyes?</p>
          <CountdownNumber value={countdown} />
          <span className="pill pill-glow">
            {categoriesLabel(view.categories)} · {whoseEyesDifficultyName(view.difficulty)} ·{" "}
            {whoseEyesModeName(view.mode)}
          </span>
        </div>
      </PlayFrame>
    );
  }

  const guess = (text: string) =>
    client.act({
      type: "guess",
      text,
      clientElapsedMs: Math.round(client.serverNow() - stage.startsAt),
    });

  let status: ReactNode = null;
  if (watching) {
    status = <p className="play-note">You’re in from the next round.</p>;
  } else if (solved) {
    status = (
      <PlayVerdict tone="good">
        {view.mode === "speed" ? "Got it first!" : "Got it! Waiting for the rest"}
      </PlayVerdict>
    );
  } else if (out) {
    status = <PlayVerdict tone="bad">Out of tries</PlayVerdict>;
  } else if (remaining === 0) {
    status = <PlayVerdict tone="late">Time’s up</PlayVerdict>;
  }

  return (
    <PlayScreen
      label={label}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      frameClassName="eyes-stage"
      className="eyes-main"
    >
      <EyesTimer
        ms={timerMs(remaining)}
        low={remaining / (stage.deadline - stage.startsAt) < 0.25}
        totalMs={stage.deadline - stage.startsAt}
      />
      <Staged wide aside={<LiveBoard {...props} />}>
        <div className="eyes-heading">
          <h2 className="prompt eyes-ask">
            <span className="eyes-ask-whose">Whose</span>{" "}
            <span className="eyes-ask-gold">
              Eyes
              <svg className="eyes-underline" viewBox="0 0 92 14" aria-hidden="true">
                <path
                  d="M6 6.5C30 3.5 62 3 86 5.5"
                  stroke="#f472b6"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M16 11.5C38 9 64 9 80 10.5"
                  stroke="#e879f9"
                  strokeWidth="2"
                  strokeLinecap="round"
                  fill="none"
                  opacity="0.82"
                />
              </svg>
            </span>{" "}
            <span className="eyes-ask-are">Are</span>{" "}
            <span className="eyes-ask-these">
              These
              <span className="eyes-ask-q">
                ?
                <svg className="eyes-q-sparks" viewBox="0 0 34 32" aria-hidden="true">
                  <path d="M7 9L11 2" stroke="#ffd84d" strokeWidth="2.6" strokeLinecap="round" />
                  <path d="M15 11L25 5" stroke="#f472b6" strokeWidth="2.6" strokeLinecap="round" />
                  <path d="M18 19L30 17" stroke="#c084fc" strokeWidth="2.6" strokeLinecap="round" />
                </svg>
              </span>
            </span>
          </h2>
          <span className="eyes-edition-pill">
            <Icon name={categoryIcon(stage.category)} size={16} stroke={2.3} />
            <span>{topic} Edition</span>
          </span>
        </div>
        <Eyes src={stage.eyes} alt="A famous person's eyes" />
        {status ?? (
          <>
            <GuessForm onGuess={guess} shake={misses} />
            <Tries left={view.maxTries - misses} max={view.maxTries} />
          </>
        )}
        {mine && mine.misses.length > 0 && (
          <ul className="eyes-misses" aria-label="Your wrong names">
            {mine.misses.map((miss, i) => (
              <li key={i}>{miss}</li>
            ))}
          </ul>
        )}
      </Staged>
      {stage.participants.length > 1 && <Solvers props={props} stage={stage} />}
    </PlayScreen>
  );
}

/** One short line on the reveal: how the round went for you. */
function verdict(
  view: WhoseEyesView,
  stage: RevealStage,
  playerId: string,
  nameOf: (id: string) => string,
): { text: string; points: number; tone: VerdictTone } {
  const mine = stage.results.find((r) => r.playerId === playerId);
  const first = stage.firstId;
  if (!mine) {
    return first
      ? { text: `${nameOf(first)} got it first`, points: 0, tone: "info" }
      : { text: "Nobody got it", points: 0, tone: "info" };
  }
  if (mine.correct && mine.points > 0) {
    const text = first === playerId && stage.results.length > 1 ? "First!" : "You got it";
    return { text, points: mine.points, tone: "good" };
  }
  if (mine.correct) {
    // Speed: right, but someone was quicker.
    return { text: `${nameOf(first!)} was quicker`, points: 0, tone: "late" };
  }
  if (view.mode === "speed" && first) {
    return { text: `${nameOf(first)} got it first`, points: 0, tone: "bad" };
  }
  return { text: "Not this time", points: 0, tone: "bad" };
}

/**
 * The countdown to the next round, riding in the button that skips it. With others still
 * looking, it waits for them, or for the countdown to run out.
 */
function SkipReveal({ client, stage, playerId }: Props & { stage: RevealStage }) {
  const now = useServerNow(client.serverNow);
  const eachRound = useRevealEachRound();
  const [sent, setSent] = useState(false);
  const skipped = sent || stage.skipped.includes(playerId);
  const skip = () => {
    setSent(true);
    client.act({ type: "skip", round: stage.round });
  };
  // Those who keep the answers for the end skip by themselves.
  useEffect(() => {
    if (eachRound || skipped) return;
    const timer = setTimeout(skip, RESULT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one timer for the round
  }, [eachRound, skipped]);

  const left = Math.max(0, Math.ceil((stage.endsAt - now) / 1000));
  const count = (
    <span className="skip-count" aria-label={`, next in ${left}`}>
      {left}
    </span>
  );
  return (
    <div className="play-actions eyes-skip">
      {skipped || !eachRound ? (
        <p className="play-note" role="status">
          {stage.results.length > 1 ? "Waiting for the others" : "Next round"}
          {count}
        </p>
      ) : (
        <button className="play-pill go" onClick={skip}>
          Skip
          {count}
        </button>
      )}
    </div>
  );
}

/** Every face from the game, with the name, and whether you got it. */
function Recap({ recap }: { recap: NonNullable<WhoseEyesView["recap"]> }) {
  return (
    <section className="eyes-recap" aria-labelledby="eyes-recap-title">
      <h2 className="eyes-recap-title" id="eyes-recap-title">
        <Icon name="eye" size={22} />
        The faces
      </h2>
      <ol className="eyes-recap-grid">
        {recap.map((face, i) => (
          <li key={i} className={face.mine?.correct ? "got" : face.mine ? "missed" : undefined}>
            <img src={face.photo} alt={face.name} width={640} height={800} loading="lazy" />
            <span className="eyes-recap-name">{face.name}</span>
            {face.mine && (
              <span className="eyes-recap-mark">
                <Icon name={face.mine.correct ? "check" : "close"} size={14} stroke={3} />
                {face.mine.correct ? `+${formatPoints(face.mine.points)}` : "Missed"}
              </span>
            )}
            {face.credit.author && (
              <span className="eyes-recap-credit">
                {face.credit.author}, {face.credit.license}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * The whole photo and the name, with the photo's credit, and how the round went for you. Players
 * who keep the answers for the end only see how it went.
 */
function Reveal(props: Props & { stage: RevealStage }) {
  const { view, stage, playerId } = props;
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  const nameOf = (id: string) => (id === playerId ? "You" : (names.get(id) ?? ""));
  const { text, points, tone } = verdict(view, stage, playerId, nameOf);
  const eachRound = useRevealEachRound();
  const got = stage.results.filter((r) => r.correct).sort((a, b) => a.usedMs! - b.usedMs!);

  useEffect(() => {
    if (stage.role === "spectator") return;
    play(points > 0 ? "correct" : "wrong");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the verdict is judged once, on entry
  }, []);

  const { credit } = stage;
  return (
    <PlayScreen
      label={roundLabel(stage.round, view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      frameClassName="eyes-stage"
      className="eyes-main eyes-reveal"
    >
      <div className="eyes-clock-space" aria-hidden="true">
        <PlayTimer ms={0} totalMs={1} />
      </div>
      <Staged wide aside={<LiveBoard {...props} />}>
        <div className="eyes-toast">
          <PlayVerdict tone={tone} points={points}>
            {text}
          </PlayVerdict>
        </div>
        {!eachRound ? (
          <p className="play-note eyes-later">
            <Icon name="eye" size={18} />
            Who it was comes at the end.
          </p>
        ) : (
          <figure className="eyes-photo-card">
            <img
              className="eyes-photo"
              src={stage.photo}
              alt={stage.name}
              width={640}
              height={800}
            />
            <figcaption>
              <span className="eyes-name display">{stage.name}</span>
              {credit.author && (
                <span className="eyes-credit">
                  Photo:{" "}
                  {credit.source ? (
                    <a href={credit.source} target="_blank" rel="noopener noreferrer">
                      {credit.author}
                    </a>
                  ) : (
                    credit.author
                  )}
                  ,{" "}
                  {credit.licenseUrl ? (
                    <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer license">
                      {credit.license}
                    </a>
                  ) : (
                    credit.license
                  )}
                </span>
              )}
            </figcaption>
          </figure>
        )}
        {view.me && <SkipReveal {...props} />}
        {got.length > 0 && (
          <ol className="eyes-got" aria-label="Who got it">
            {got.map((r) => (
              <li key={r.playerId}>
                <span className="eyes-got-name">{nameOf(r.playerId)}</span>
                <span className="eyes-got-time">{formatMs(r.usedMs!)}</span>
              </li>
            ))}
          </ol>
        )}
      </Staged>
    </PlayScreen>
  );
}

/** The final scores: the podium and everyone's total. */
function Results({ view, client, isHost, room, playerId, onQuit }: Props) {
  const avatarFor = (id: string) => avatarOf(room, id);
  const stayed = view.standings.filter((s) => !s.left);
  const podium = stayed.slice(0, 3);
  const usernames = room.players.flatMap((p) => (p.username ? [p.username] : []));
  const me = view.me;
  const topic = categoriesLabel(view.categories);
  const subtitle = `${topic} · ${whoseEyesDifficultyName(view.difficulty)} · ${whoseEyesModeName(view.mode)} · ${view.rounds} rounds`;
  useEffect(() => play("fanfare"), []);

  const text = me
    ? `I named ${me.correct} of ${view.rounds} famous faces from just their eyes on Whose Eyes?${view.categories.length > 0 ? ` (${topic})` : ""} on Whizard! Can you beat me?`
    : "Can you name famous people from just their eyes? Play Whose Eyes? on Whizard!";
  const { open: share, dialog: shareDialog } = useShareResults(
    buildCard({
      title: GAME_NAME,
      subtitle,
      art: ART,
      colors: CATALOG.find((g) => g.id === GAME)?.colors ?? ["#ffb52c", "#3d1a6e"],
      rows: stayed.map((s) => ({
        playerId: s.playerId,
        nickname: s.nickname,
        avatar: avatarFor(s.playerId),
        value: s.points,
        label: `${s.correct} named`,
        timeMs: null,
      })),
      me: playerId,
      score: { value: me ? formatPoints(me.points) : "0", unit: "points" },
      correct: me && me.played > 0 ? { got: me.correct, of: me.played } : null,
      items: view.rounds,
      facts: [
        { icon: "👀", value: me ? String(me.correct) : "0", label: "Named" },
        { icon: "⚡", value: me?.bestMs != null ? formatMs(me.bestMs) : "–", label: "Fastest" },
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

      <div className="results-layout">
        <section className="results-main">
          <div className="results-head">
            <h2 className="display results-title">Whose Eyes? Results</h2>
            <span className="pill">
              <Icon name="eye" size={18} />
              {subtitle}
            </span>
          </div>

          <Podium
            entries={podium.map((s) => ({
              playerId: s.playerId,
              nickname: s.nickname,
              label: formatPoints(s.points),
              unit: "points",
            }))}
            avatarOf={avatarFor}
          />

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
                <Avatar id={avatarFor(s.playerId)} name={s.nickname} size={40} />
                <span className="name">{s.nickname}</span>
                <span className="pts">{formatPoints(s.points)}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      {view.recap && view.recap.length > 0 && <Recap recap={view.recap} />}

      <AddFromGame usernames={usernames} />
      {shareDialog}
    </div>
  );
}
