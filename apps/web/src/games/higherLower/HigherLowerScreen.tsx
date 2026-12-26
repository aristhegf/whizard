import {
  formatHigherLowerValue,
  type HigherLowerCard,
  type HigherLowerHiddenCard,
  type HigherLowerMetric,
  type HigherLowerPick,
  type HigherLowerStage,
  type HigherLowerView,
} from "@whizard/game-core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AddFromGame } from "../../FriendsScreen";
import { CATALOG } from "../../catalog";
import { usePrefersStill } from "../../display";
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
  view: HigherLowerView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  /** The connection indicator, shown in the top bar. */
  latency: ReactNode;
  /** Quits the game. Asks first while it's still running. */
  onQuit: () => void;
}

type PickStage = Extract<HigherLowerStage, { kind: "pick" }>;
type RevealStage = Extract<HigherLowerStage, { kind: "reveal" }>;

const ART = "/art/games/higher-lower.webp";
const GAME = "higher-lower";

export function HigherLowerScreen(props: Props) {
  const { view } = props;
  switch (view.stage.kind) {
    case "done":
      return <Results {...props} />;
    case "queued":
      return <Watching {...props} message="You’re in from the next round." />;
    case "watching":
      return (
        <Watching
          {...props}
          message={
            view.stage.out
              ? "You’re out! Watch the others go on."
              : "A game is in progress. You’ll be in the next one."
          }
        />
      );
    case "reveal":
      return <Reveal key={`r${view.stage.round}`} {...props} stage={view.stage} />;
    case "pick":
      return <Pick key={`p${view.stage.round}`} {...props} stage={view.stage} />;
  }
}

/** The value as it reads on a card: "$1.45 billion", "8,849 m", "1992". */
export function valueText(value: number, metric: HigherLowerMetric): string {
  const number = `${metric.prefix}${formatHigherLowerValue(value, metric)}`;
  return metric.suffix ? `${number} ${metric.suffix}` : number;
}

const rowsOf = ({ view, room }: Props): Face[] => {
  const top = Math.max(1, ...view.standings.map((s) => s.points));
  return rowsFrom(view.standings, room, (s) =>
    view.oneLife && s.out ? "Out" : formatPoints(s.points),
  ).map((row, i) => {
    const s = view.standings[i]!;
    return {
      ...row,
      gone: row.gone || s.out,
      bar: s.points / top,
      tag:
        s.streak >= 2 ? (
          <span className="hl-streak-tag" aria-label={`${s.streak} in a row`}>
            🔥{s.streak}
          </span>
        ) : undefined,
    };
  });
};

function LiveBoard(props: Props) {
  return <PlayBoard rows={rowsOf(props)} playerId={props.playerId} medals />;
}

/** "Round 3 of 10", or alone "Streak 4", or in Elimination "Round 3 · 4 still in". */
function topLabel(view: HigherLowerView, round: number): ReactNode {
  if (view.solo) {
    return (
      <>
        Streak <b>{view.me?.streak ?? 0}</b>
      </>
    );
  }
  if (view.rounds === null) {
    const stillIn = view.standings.filter((s) => !s.out && !s.left).length;
    return (
      <>
        Round <b>{round + 1}</b> · {stillIn} still in
      </>
    );
  }
  return (
    <>
      Round <b>{round + 1}</b> of {view.rounds}
    </>
  );
}

function HigherLowerPlay({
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
      label={topLabel(props.view, round)}
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      className="hl-main"
    >
      {timer}
      <Staged wide aside={props.view.solo ? undefined : <LiveBoard {...props} />}>
        {children}
      </Staged>
      {!props.view.solo && <PlayFaces faces={rowsOf(props)} playerId={props.playerId} />}
    </PlayScreen>
  );
}

function Watching(props: Props & { message: string }) {
  return (
    <PlayScreen
      label="Higher or Lower"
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

/** Counts a revealed value up from zero, with its decimals, or shows it at once when still. */
function useValueCountUp(value: number, ms = 1100): number {
  const still = usePrefersStill();
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (still) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      // Quick at first, then slowing as it nears the number: the suspense is at the end.
      setShown(t >= 1 ? value : value * (1 - Math.pow(1 - t, 4)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, ms, still]);
  return still ? value : shown;
}

/** A number on its way up, rounded as the final one will read. */
function countingText(shown: number, final: number, metric: HigherLowerMetric): string {
  if (shown >= final) return valueText(final, metric);
  if (metric.years) return String(Math.round(shown));
  // Big numbers keep their unit ("1.2 billion"); small ones keep the final's decimals.
  const decimals = Number.isInteger(final) ? 0 : 1;
  const rounded = final >= 1e6 ? shown : Number(shown.toFixed(decimals));
  return valueText(rounded, metric);
}

function Card({
  card,
  metric,
  side,
  value,
  state = "open",
  source,
}: {
  card: HigherLowerCard | HigherLowerHiddenCard;
  metric: HigherLowerMetric;
  side: "a" | "b";
  /** What the value line reads, or null for the hidden "?". */
  value: string | null;
  state?: "open" | "hidden" | "revealed";
  source?: string;
}) {
  return (
    <article
      className={`hl-card hl-card-${side} ${state}`}
      aria-label={`${card.name}${value ? `: ${value}` : ", value hidden"}`}
    >
      <span className="hl-emoji" aria-hidden="true">
        {card.emoji}
      </span>
      <h3 className="hl-name">{card.name}</h3>
      {card.detail && <p className="hl-detail">{card.detail}</p>}
      <p className="hl-metric">{metric.label}</p>
      <p className={`hl-value${value === null ? " hidden" : ""}`} aria-live="off">
        {value ?? "?"}
      </p>
      {card.year !== null && (
        <p className="hl-year">
          <span className="pill">{card.year}</span>
        </p>
      )}
      {source && <p className="hl-source">Source: {source}</p>}
    </article>
  );
}

function Versus() {
  return (
    <span className="hl-vs" aria-hidden="true">
      VS
    </span>
  );
}

/** The cards and the question, then the two buttons where the thumb is. */
function Pick(props: Props & { stage: PickStage }) {
  const { view, client, stage } = props;
  const now = useServerNow(client.serverNow);
  const [picked, setPicked] = useState<HigherLowerPick | null>(view.myPick?.pick ?? null);
  const open = now >= stage.startsAt;
  const remaining = Math.max(0, stage.deadline - Math.max(now, stage.startsAt));
  const locked = !open || picked !== null || remaining === 0;
  const first = stage.round === 0;
  const countdown = Math.max(1, Math.ceil((stage.startsAt - now) / 1000));

  const pick = (choice: HigherLowerPick) => {
    if (locked) return;
    setPicked(choice);
    client.act({
      type: "pick",
      round: stage.round,
      pick: choice,
      clientElapsedMs: Math.max(0, Math.round(client.serverNow() - stage.startsAt)),
    });
  };

  // The arrow keys pick too: up for higher, down for lower.
  const pickRef = useRef(pick);
  useEffect(() => {
    pickRef.current = pick;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
        return;
      }
      if (event.key === "ArrowUp") pickRef.current("higher");
      else if (event.key === "ArrowDown") pickRef.current("lower");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const judged = view.myPick?.pick != null ? view.myPick : null;
  const outcome = judged && (judged.correct ? "right" : "wrong");
  useVerdictSound(`higher-lower:${stage.round}`, judged?.correct ?? null);

  useEffect(() => {
    if (first && !open) play("tick");
  }, [first, open, countdown]);

  if (first && !open) {
    return (
      <PlayFrame
        label={topLabel(view, 0)}
        latency={props.latency}
        onQuit={props.onQuit}
        game={GAME}
      >
        <div className="countdown" aria-live="polite">
          <img className="countdown-game-art" src={ART} alt="" />
          <p className="countdown-label">Get ready</p>
          <CountdownNumber value={countdown} />
          <span className="pill pill-glow">Higher or Lower</span>
        </div>
      </PlayFrame>
    );
  }

  const count = view.solo ? null : `${stage.picked} of ${stage.of} picked`;
  const status = judged ? (
    <PickVerdict correct={judged.correct} points={judged.points}>
      {count}
    </PickVerdict>
  ) : picked !== null ? (
    "Locked in…"
  ) : remaining === 0 ? (
    "Time’s up"
  ) : (
    ""
  );

  return (
    <HigherLowerPlay
      props={props}
      round={stage.round}
      timer={
        <PlayTimer
          ms={timerMs(remaining)}
          low={remaining / view.pickMs < 0.3}
          totalMs={view.pickMs}
        />
      }
    >
      <div className={`hl-board${stage.fresh ? " fresh" : " chained"}`}>
        <Card
          card={stage.a}
          metric={stage.metric}
          side="a"
          value={valueText(stage.a.value, stage.metric)}
        />
        <Versus />
        <Card card={stage.b} metric={stage.metric} side="b" value={null} state="hidden" />
      </div>
      <h2 className="prompt hl-question">
        {stage.b.name}: {stage.metric.higher.toLowerCase()} or {stage.metric.lower.toLowerCase()}?
      </h2>
      <div className="hl-buttons" role="group" aria-label="Your pick">
        <PickButton
          dir="higher"
          sub={stage.metric.higher}
          picked={picked}
          outcome={picked === "higher" ? outcome : null}
          disabled={locked}
          onPick={pick}
        />
        <PickButton
          dir="lower"
          sub={stage.metric.lower}
          picked={picked}
          outcome={picked === "lower" ? outcome : null}
          disabled={locked}
          onPick={pick}
        />
      </div>
      <p className="play-note" role="status">
        {status}
      </p>
    </HigherLowerPlay>
  );
}

function PickButton({
  dir,
  sub,
  picked,
  disabled,
  onPick,
  outcome,
}: {
  dir: HigherLowerPick;
  sub: string;
  picked: HigherLowerPick | null;
  disabled: boolean;
  onPick?: (dir: HigherLowerPick) => void;
  /** The right answer, or your wrong pick. */
  outcome?: "right" | "wrong" | null;
}) {
  const label = dir === "higher" ? "Higher" : "Lower";
  const classes = [
    "hl-pick",
    dir,
    picked === dir ? "picked" : "",
    picked !== null && picked !== dir ? "dimmed" : "",
    outcome ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      className={classes}
      disabled={disabled}
      aria-pressed={picked === dir}
      aria-keyshortcuts={dir === "higher" ? "ArrowUp" : "ArrowDown"}
      onClick={() => onPick?.(dir)}
    >
      <span className="hl-arrow" aria-hidden="true">
        {dir === "higher" ? "▲" : "▼"}
      </span>
      <span className="hl-pick-word">{label}</span>
      <span className="hl-pick-sub">{sub}</span>
    </button>
  );
}

/** Who picked which way, as faces under each answer. */
function Pickers({
  props,
  stage,
  dir,
}: {
  props: Props;
  stage: RevealStage;
  dir: HigherLowerPick;
}) {
  const names = new Map(props.view.standings.map((s) => [s.playerId, s.nickname]));
  const avatars = new Map(props.room.players.map((p) => [p.id, p.avatar]));
  const pickers = stage.picks.filter((p) => p.pick === dir);
  return (
    <div className="hl-pickers">
      <p className="hl-pickers-head">
        <span aria-hidden="true">{dir === "higher" ? "▲" : "▼"}</span>{" "}
        {dir === "higher" ? "Higher" : "Lower"} · {pickers.length}
      </p>
      <ul aria-label={`Picked ${dir}`}>
        {pickers.map((p) => {
          const name = p.playerId === props.playerId ? "You" : (names.get(p.playerId) ?? "");
          return (
            <li key={p.playerId} className={p.correct ? "right" : "wrong"}>
              <Avatar id={avatars.get(p.playerId) ?? null} name={name} size={28} />
              <span className="hl-picker-name">{name}</span>
              {p.out && <span className="hl-out">Out</span>}
              {p.correct && p.streak >= 3 && <span className="hl-streak-tag">🔥{p.streak}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The hidden value counts up, then everyone sees how they did. */
function Reveal(props: Props & { stage: RevealStage }) {
  const { view, client, stage, playerId } = props;
  const now = useServerNow(client.serverNow);
  const shown = useValueCountUp(stage.b.value);
  const landed = shown >= stage.b.value;
  const mine = stage.picks.find((p) => p.playerId === playerId) ?? null;
  const myPick = mine?.pick ?? null;
  const points = view.myPick?.points ?? 0;
  const bonus = view.myPick?.bonus ?? 0;
  const late = !mine || myPick === null;
  const tone = late ? "late" : mine.correct ? "good" : "bad";
  const verdict = late ? "Time’s up" : mine.correct ? "Correct" : "Wrong";
  const seconds = Math.max(0, Math.ceil((stage.endsAt - now) / 1000));
  const out = mine?.out ?? false;
  const nobodyOut = view.oneLife && !view.solo && stage.picks.every((p) => !p.correct);

  useVerdictSound(`higher-lower:${stage.round}`, landed ? (mine?.correct ?? false) : null);

  const outcome = (dir: HigherLowerPick) =>
    !landed ? null : dir === stage.answer ? "right" : dir === myPick ? "wrong" : null;

  return (
    <HigherLowerPlay props={props} round={stage.round}>
      <div className="hl-board revealing">
        <Card
          card={stage.a}
          metric={stage.metric}
          side="a"
          value={valueText(stage.a.value, stage.metric)}
        />
        <Versus />
        <Card
          card={stage.b}
          metric={stage.metric}
          side="b"
          value={countingText(shown, stage.b.value, stage.metric)}
          state={landed ? "revealed" : "hidden"}
          source={landed ? stage.b.source : undefined}
        />
      </div>
      {landed ? (
        <PlayVerdict tone={tone} points={points}>
          {verdict}
          {bonus > 0 && <span className="hl-bonus"> · 🔥 +{bonus} streak</span>}
        </PlayVerdict>
      ) : (
        <p className="play-verdict info hl-suspense" aria-hidden="true">
          …
        </p>
      )}
      <div className="hl-buttons" role="group" aria-label="The answer">
        <PickButton
          dir="higher"
          sub={stage.metric.higher}
          picked={myPick}
          disabled
          outcome={outcome("higher")}
        />
        <PickButton
          dir="lower"
          sub={stage.metric.lower}
          picked={myPick}
          disabled
          outcome={outcome("lower")}
        />
      </div>
      {landed && !view.solo && (
        <div className="hl-picks">
          <Pickers props={props} stage={stage} dir="higher" />
          <Pickers props={props} stage={stage} dir="lower" />
        </div>
      )}
      <p className="play-note">
        {!landed
          ? ""
          : out
            ? view.solo
              ? "That’s the end of your streak."
              : "You’re out!"
            : nobodyOut
              ? "Nobody got it — everyone stays in."
              : `Next in ${seconds}`}
      </p>
    </HigherLowerPlay>
  );
}

/** Your best solo streak, kept on this device. */
const BEST_KEY = "whizard.higherLower.bestStreak";

function useBestStreak(streak: number | null): { best: number; isNew: boolean } {
  const [result] = useState(() => {
    let best = 0;
    try {
      best = Number(localStorage.getItem(BEST_KEY)) || 0;
    } catch {
      // Storage can be blocked; the best streak just isn't remembered then.
    }
    if (streak === null) return { best, isNew: false };
    const isNew = streak > best;
    if (isNew) {
      try {
        localStorage.setItem(BEST_KEY, String(streak));
      } catch {
        // As above.
      }
    }
    return { best: Math.max(best, streak), isNew };
  });
  return result;
}

function Results({ view, client, isHost, room, playerId, onQuit }: Props) {
  const solo = view.solo && view.playerCount === 1;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const avatarOf = (id: string) => avatars.get(id) ?? null;
  const standings = view.standings.filter((s) => !s.left);
  const podium = solo ? [] : standings.slice(0, 3);
  const usernames = room.players.flatMap((p) => (p.username ? [p.username] : []));
  const me = view.me;
  const streak = me?.bestStreak ?? 0;
  const best = useBestStreak(solo && me ? streak : null);
  useEffect(() => play("fanfare"), []);

  const text = solo
    ? `I got a streak of ${streak} on Higher or Lower on Whizard! Can you beat it?`
    : me
      ? `I scored ${formatPoints(me.points)} on Higher or Lower on Whizard! Think you can beat it?`
      : "Play Higher or Lower with me on Whizard!";
  const { open: share, dialog: shareDialog } = useShareResults(
    buildCard({
      title: "Higher or Lower",
      subtitle: solo ? "Solo streak" : view.mode === "elimination" ? "Elimination" : "Classic",
      art: ART,
      colors: CATALOG.find((g) => g.id === GAME)?.colors ?? ["#ffb020", "#3a1160"],
      rows: solo
        ? []
        : standings.map((s) => ({
            playerId: s.playerId,
            nickname: s.nickname,
            avatar: avatarOf(s.playerId),
            value: s.points,
            label: `best streak ${s.bestStreak}`,
            timeMs: null,
          })),
      me: playerId,
      score: solo
        ? { value: String(streak), unit: "in a row" }
        : { value: me ? formatPoints(me.points) : "0", unit: "points" },
      correct: null,
      items: me?.correct ?? 0,
      facts: [
        { icon: "🔥", value: String(streak), label: "Best streak" },
        { icon: "✅", value: me ? String(me.correct) : "0", label: "Right" },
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
            <h2 className="display results-title">Higher or Lower Results</h2>
            <span className="pill">
              <Icon name="flame" size={18} />
              {solo ? "Solo" : view.mode === "elimination" ? "Elimination" : "Classic"}
            </span>
          </div>

          {solo && me ? (
            <div className="panel solo-score hl-solo-score">
              <p className="label">Your streak</p>
              <p className="big-score">🔥 {streak}</p>
              <p className="muted">
                {best.isNew && streak > 0 ? (
                  <b className="hl-new-best">New best streak!</b>
                ) : best.best > 0 ? (
                  <>Your best on this device: {best.best} in a row</>
                ) : (
                  <>Get one right to start a streak.</>
                )}
              </p>
            </div>
          ) : (
            <Podium
              entries={podium.map((s) => ({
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
                    <span className="hl-board-streak muted"> · best 🔥{s.bestStreak}</span>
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
