import {
  WORD_CHAIN_EASY_ENDINGS,
  WORD_CHAIN_LIVES,
  chainKey,
  wordChainModeName,
  wordChainPackName,
  type WordChainEvent,
  type WordChainStage,
  type WordChainView,
} from "@whizard/game-core";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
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

// Word Chain: a ribbon of words, each starting with the last letter of the one before. With
// friends it's turns and lives; solo, one chain against one clock.

const GAME = "word-chain";
const ART = "/art/games/word-chain.webp";
/** Where a solo player's best chain is kept, per mode and category. */
const BEST_KEY = "whizard.wordChain.best";

interface Props {
  view: WordChainView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

type TurnStage = Extract<WordChainStage, { kind: "turn" }>;

export function WordChainScreen(props: Props) {
  const { stage } = props.view;
  if (stage.kind === "done") return <Results {...props} />;
  if (stage.kind === "countdown") return <Countdown {...props} at={stage.startsAt} />;
  return <Turn {...props} stage={stage} />;
}

const hearts = (lives: number) =>
  "♥".repeat(Math.max(0, lives)) + "♡".repeat(Math.max(0, WORD_CHAIN_LIVES - lives));

const rowsOf = ({ view, room }: Props): Face[] =>
  rowsFrom(view.standings, room, (s) =>
    view.solo ? formatPoints(s.score) : `${hearts(s.lives)} ${formatPoints(s.score)}`,
  ).map((row, i) => ({ ...row, gone: row.gone || view.standings[i]!.out }));

function Countdown(props: Props & { at: number }) {
  const now = useServerNow(props.client.serverNow);
  const count = Math.max(1, Math.ceil((props.at - now) / 1000));
  useEffect(() => play("tick"), [count]);
  return (
    <PlayFrame label="Word Chain" latency={props.latency} onQuit={props.onQuit} game={GAME}>
      <div className="countdown" aria-live="polite">
        <img className="countdown-game-art" src={ART} alt="" />
        <p className="countdown-label">{modeLine(props.view)}</p>
        <CountdownNumber value={count} />
        <span className="pill pill-glow">Word Chain</span>
      </div>
    </PlayFrame>
  );
}

const modeLine = (view: WordChainView) =>
  view.settings.mode === "category"
    ? `${wordChainModeName(view.settings.mode)} · ${wordChainPackName(view.settings.pack)}`
    : wordChainModeName(view.settings.mode);

/** The chain so far as a ribbon of tiles, scrolled to the newest word. */
function Ribbon({ view, names }: { view: WordChainView; names: Map<string, string> }) {
  const ref = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (list) list.scrollTo({ left: list.scrollWidth, behavior: "smooth" });
  }, [view.chain.length]);
  return (
    <ol ref={ref} className="chain-ribbon" aria-label={`The chain: ${view.chain.length} words`}>
      {view.chain.map((link, i) => {
        const word = link.word;
        const key = chainKey(word);
        return (
          <li
            key={`${i}-${key}`}
            className={`chain-word${i === view.chain.length - 1 ? " latest" : ""}${
              link.playerId === null ? " starter" : ""
            }`}
            title={link.playerId ? names.get(link.playerId) : "Starting word"}
          >
            <span className="chain-text">{word.slice(0, -1)}</span>
            <span className="chain-last">{word.slice(-1)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** What just happened, in a line: someone's word, a word that wasn't real, a turn that ran out. */
function eventText(event: WordChainEvent, names: Map<string, string>, me: string): string {
  const who = event.playerId === me ? "You" : (names.get(event.playerId) ?? "Someone");
  switch (event.kind) {
    case "word":
      return `${who}: ${event.word} +${event.points}`;
    case "invalid":
      return `“${event.word}” ${event.reason}: ${who === "You" ? "you lose" : `${who} loses`} a life`;
    case "timeout":
      return `${who === "You" ? "You" : who} ran out of time: a life lost`;
    case "left":
      return `${who} left`;
  }
}

/** Why a word can't be sent, checked on the screen first so a slip costs nothing. */
function problemWith(view: WordChainView, letter: string | null, typed: string): string | null {
  const key = chainKey(typed);
  if (!key) return null;
  if (letter && !key.startsWith(letter)) return `Start with ${letter.toUpperCase()}`;
  if (key.length < view.settings.minLength) return `At least ${view.settings.minLength} letters`;
  if (
    view.settings.hardLetters &&
    (WORD_CHAIN_EASY_ENDINGS as readonly string[]).includes(key.slice(-1))
  ) {
    return `Hard letters: not ending in ${WORD_CHAIN_EASY_ENDINGS.join(", ").toUpperCase()}`;
  }
  if (view.used.includes(key)) return "Already in the chain";
  return null;
}

function Turn(props: Props & { stage: TurnStage }) {
  const { view, client, stage, playerId, room } = props;
  const now = useServerNow(client.serverNow);
  const remaining = Math.max(0, stage.endsAt - now);
  const total = stage.endsAt - stage.startsAt;
  const mine = stage.playerId === playerId;
  const out = !!view.me?.out;
  const canType = !view.watching && !out;
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { ref: field, shake } = useErrorShake<HTMLDivElement>();
  // A turn that ends half-typed leaves nothing behind for the next one.
  const [wasMine, setWasMine] = useState(mine);
  if (wasMine !== mine) {
    setWasMine(mine);
    setTyped("");
    setNote(null);
  }

  // Your turn: a sound and the field, so you can type straight away.
  useEffect(() => {
    if (mine) {
      play("go");
      input.current?.focus();
    }
  }, [mine, stage.turn]);
  useEffect(() => {
    if (mine && remaining > 0 && remaining <= 3000) play("hurry");
  }, [mine, Math.ceil(remaining / 1000)]); // eslint-disable-line react-hooks/exhaustive-deps
  // A word that cost a life: the shake and the buzz.
  const event = view.event;
  useEffect(() => {
    if (!event) return;
    if (event.kind === "word") play(event.playerId === playerId ? "correct" : "place");
    else if (event.kind !== "left") {
      play("wrong");
      if (event.playerId === playerId) shake();
    }
  }, [view.chain.length, event, playerId, shake]);

  const problem = problemWith(view, stage.letter, typed);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = typed.trim();
    if (!text || !mine) return;
    if (problem) {
      setNote(problem);
      shake();
      return;
    }
    client.act({ type: "word", turn: stage.turn, text });
    setTyped("");
    setNote(null);
    input.current?.focus();
  };

  const whose = mine ? null : names.get(stage.playerId);
  return (
    <PlayScreen
      label={
        view.solo ? (
          <>
            Chain <b>{view.chain.length - 1}</b>
          </>
        ) : (
          modeLine(view)
        )
      }
      latency={props.latency}
      onQuit={props.onQuit}
      game={GAME}
      className="chain-main"
      side={view.solo ? undefined : <PlayBoard rows={rowsOf(props)} playerId={playerId} medals />}
    >
      <PlayTimer ms={timerMs(remaining)} low={remaining < 3000} totalMs={total} />
      <div className={`chain-turn${mine ? " mine" : ""}`} aria-live="assertive" aria-atomic="true">
        {mine ? (
          <span className="chain-who">Your turn!</span>
        ) : (
          <span className="chain-who">
            <Avatar id={avatars.get(stage.playerId) ?? null} name={whose ?? ""} size={30} />
            {whose}’s turn
          </span>
        )}
        <span
          className="chain-letter"
          aria-label={stage.letter ? `Starts with ${stage.letter}` : "Any letter"}
        >
          {stage.letter ? stage.letter.toUpperCase() : "★"}
        </span>
      </div>
      <Ribbon view={view} names={names} />
      <p className="chain-event" role="status">
        {event ? eventText(event, names, playerId) : `Starting word: ${view.chain[0]!.word}`}
      </p>
      {canType ? (
        // Out of turn the field is out of sight but stays focused: phones close the keyboard when a
        // field goes, and iPhones won't open it again without a tap, which a short turn can't spare.
        <form className={`chain-form${mine ? "" : " waiting"}`} onSubmit={submit}>
          <label className={mine ? "sr-only" : "chain-wait"} htmlFor="chain-word">
            {!mine
              ? `${whose ?? "Someone"} is thinking of a word…`
              : stage.letter
                ? `A word starting with ${stage.letter}`
                : "A word"}
          </label>
          <div ref={field} className="t-input chain-field">
            <input
              ref={input}
              id="chain-word"
              value={typed}
              maxLength={30}
              placeholder={
                stage.letter
                  ? `Word starting with ${stage.letter.toUpperCase()}…`
                  : "Type any word…"
              }
              autoFocus
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              onChange={(e) => {
                if (!mine) return;
                setTyped(e.target.value);
                setNote(null);
              }}
            />
            <button
              className="btn btn-primary chain-go"
              type="submit"
              disabled={!mine || !typed.trim()}
            >
              Go
            </button>
          </div>
          <p className="chain-note" aria-live="polite">
            {note ?? (typed && problem ? problem : "")}
          </p>
        </form>
      ) : (
        <p className="watching">
          {out ? "You’re out of lives. Watch the chain grow!" : "You’re watching this game."}
        </p>
      )}
      {!view.solo && <PlayFaces faces={rowsOf(props)} playerId={playerId} />}
    </PlayScreen>
  );
}

function readBest(key: string): number {
  try {
    return Number(JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}")[key] ?? 0) || 0;
  } catch {
    return 0;
  }
}

function saveBest(key: string, value: number) {
  try {
    const all = JSON.parse(localStorage.getItem(BEST_KEY) ?? "{}") as Record<string, number>;
    all[key] = value;
    localStorage.setItem(BEST_KEY, JSON.stringify(all));
  } catch {
    // A private window: the best just isn't kept.
  }
}

function Results({ view, client, isHost, room, playerId, onQuit }: Props) {
  const solo = view.solo;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const avatarOf = (id: string) => avatars.get(id) ?? null;
  const podium = solo ? [] : view.standings.filter((s) => !s.left).slice(0, 3);
  const usernames = room.players.flatMap((p) => (p.username ? [p.username] : []));
  const me = view.me;
  const words = view.chain.length - 1;
  const bestKey = `${view.settings.mode}:${view.settings.mode === "category" ? view.settings.pack : ""}:${view.settings.hardLetters ? "hard" : ""}`;
  const [best] = useState(() => readBest(bestKey));
  const newBest = solo && (me?.words ?? 0) > best;
  useEffect(() => {
    play("fanfare");
    if (newBest) saveBest(bestKey, me!.words);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const text = solo
    ? `I chained ${me?.words ?? 0} words on Word Chain on Whizard! Can you go longer?`
    : "Word Chain on Whizard: can you keep the chain going?";
  const { open: share, dialog: shareDialog } = useShareResults(
    buildCard({
      title: "Word Chain",
      subtitle: modeLine(view),
      art: ART,
      colors: CATALOG.find((g) => g.id === GAME)?.colors ?? ["#2ec4a0", "#0d2e3a"],
      rows: solo
        ? []
        : view.standings
            .filter((s) => !s.left)
            .map((s) => ({
              playerId: s.playerId,
              nickname: s.nickname,
              avatar: avatarOf(s.playerId),
              value: s.score,
              label: `${s.words} words`,
              timeMs: null,
            })),
      me: playerId,
      score: { value: me ? formatPoints(me.score) : "0", unit: "points" },
      correct: null,
      items: words,
      facts: [
        { icon: "🔗", value: String(me?.words ?? 0), label: "Words" },
        { icon: "📏", value: me?.longest ?? "–", label: "Longest" },
        { icon: "🏆", value: me ? formatPoints(me.score) : "0", label: "Score" },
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
            <h2 className="display results-title">Word Chain Results</h2>
            <span className="pill">
              <Icon name="link2" size={18} />
              {words} {words === 1 ? "word" : "words"} long
            </span>
          </div>

          {solo && me ? (
            <div className="panel solo-score">
              <p className="label">{newBest ? "New best chain!" : "Your chain"}</p>
              <p className="big-score">{me.words}</p>
              <p className="muted">
                {formatPoints(me.score)} points
                {me.longest && ` · longest word: ${me.longest}`}
                {!newBest && best > 0 && ` · best: ${best}`}
              </p>
            </div>
          ) : (
            <Podium
              entries={podium.map((s) => ({
                playerId: s.playerId,
                nickname: s.nickname,
                label: `${s.words}`,
                unit: s.words === 1 ? "word" : "words",
              }))}
              avatarOf={avatarOf}
            />
          )}

          <div className="panel chain-final">
            <h2 className="section-title">The whole chain</h2>
            <p className="chain-final-words">{view.chain.map((l) => l.word).join(" → ")}</p>
          </div>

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
