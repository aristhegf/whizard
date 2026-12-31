import type { BluffView } from "./games/bluffMaster/bluffMaster";
import type { CategoryClashView } from "./games/categoryClash/categoryClash";
import { GROUP_POINTS, type ConnectionsView } from "./games/connections/connections";
import type { DrawAndGuessView } from "./games/drawAndGuess/drawAndGuess";
import type { EmojiDecoderView } from "./games/emojiDecoder/emojiDecoder";
import type { SayWhatView } from "./games/sayWhat/sayWhat";
import type { HigherLowerView } from "./games/higherLower/higherLower";
import type { HowWellView } from "./games/howWell/howWell";
import type { ImpostorView } from "./games/impostor/impostor";
import type { JigsawView } from "./games/jigsaw/jigsaw";
import type { LogicView } from "./games/logic/logic";
import type { MemoryView } from "./games/memory/memory";
import type { MindReaderView } from "./games/mindReader/mindReader";
import type { MostLikelyToView } from "./games/mostLikelyTo/mostLikelyTo";
import type { PatternsView } from "./games/patterns/patterns";
import type { PredictMeView } from "./games/predictMe/predictMe";
import type { EliminationView } from "./games/quiz/elimination";
import type { QuizView } from "./games/quiz/quiz";
import type { ReactionView } from "./games/reaction/reaction";
import type { GameId } from "./games/registry";
import type { SeekAndFindView } from "./games/seekAndFind/seekAndFind";
import type { SpotItView } from "./games/spotIt/spotIt";
import type { WhoseEyesView } from "./games/whoseEyes/whoseEyes";
import type { WordChainView } from "./games/wordChain/wordChain";
import type { WordRushView } from "./games/wordRush/wordRush";
import type { WouldYouRatherView } from "./games/wouldYouRather/wouldYouRather";
import type { RoomState } from "./room";
import { gameViewFor } from "./session";

/**
 * The shared screen: what a television in the room shows. The questions stay on the players' own
 * phones; the television is about the race. It belongs to nobody, so it may only hold what
 * everyone playing can already see. It is built field by field from a player's view, never by
 * passing one on, so a new private field in a game can't end up on the television.
 */

export interface ScreenStanding {
  playerId: string;
  nickname: string;
  rank: number;
  /** The number that matters in this game, ready to show: "1,240", "3/4". */
  value: string;
  /** What the value counts: "points", "groups". */
  unit: string;
  /** Something worth adding, such as "2 lives" or a finishing time. */
  note: string | null;
  status: "in" | "done" | "out" | "left" | "won";
}

export interface ScreenView {
  game: GameId;
  /** Where the game has got to, such as "Question 4 of 10" or "The final". */
  progress: string | null;
  /** When the round starts and ends, if everyone is playing it together. */
  startsAt: number | null;
  endsAt: number | null;
  /** Players who have answered this round, for the ticks beside them. Never what they picked. */
  answered: string[];
  standings: ScreenStanding[];
  final: boolean;
}

type AnyView =
  | QuizView
  | EliminationView
  | WordRushView
  | SpotItView
  | EmojiDecoderView
  | SayWhatView
  | JigsawView
  | ConnectionsView
  | LogicView
  | ReactionView
  | MemoryView
  | MostLikelyToView
  | ImpostorView
  | HowWellView
  | BluffView
  | HigherLowerView
  | WhoseEyesView
  | MindReaderView
  | WordChainView
  | CategoryClashView
  | WouldYouRatherView
  | DrawAndGuessView
  | PredictMeView
  | PatternsView
  | SeekAndFindView;

/** Nobody's ID, for the view of someone who isn't playing. */
const NOBODY = "";

const points = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function clock(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The shared view of the room's game, or null in the lobby. */
export function screenViewOf(state: RoomState): ScreenView | null {
  if (!state.session) return null;
  const onlooker = gameViewFor(state, NOBODY) as AnyView;
  const view = {
    game: state.session.gameId,
    standings: standingsOf(onlooker),
    final: onlooker.final,
  };
  if (onlooker.final) {
    return { ...view, progress: null, startsAt: null, endsAt: null, answered: [] };
  }
  const own = ownPace(state, onlooker);
  if (own) {
    return {
      ...view,
      // The furthest anyone has got; each player's own place is beside their name.
      progress: `${own.item} ${Math.max(1, ...own.at.values())} of ${own.total}`,
      startsAt: null,
      endsAt: null,
      answered: [],
      standings: view.standings.map((s) => {
        const at = own.at.get(s.playerId);
        return s.status === "in" && at ? { ...s, note: `${own.item} ${at}` } : s;
      }),
    };
  }
  const playing = inPlay(state, onlooker);
  return {
    ...view,
    progress: progressOf(playing),
    ...timesOf(playing),
    answered: answeredIn(playing),
  };
}

/**
 * Some games tell onlookers nothing about the round, so its shared parts are read from the view
 * of someone who is playing it.
 */
function inPlay(state: RoomState, view: AnyView): AnyView {
  if (!onlooking(view)) return view;
  for (const { playerId } of view.standings) {
    const theirs = gameViewFor(state, playerId) as AnyView;
    if (!onlooking(theirs)) return theirs;
  }
  return view;
}

function onlooking(view: AnyView): boolean {
  if (!("stage" in view)) return false;
  return view.stage.kind === "watching" || view.stage.kind === "queued";
}

/** In Classic and Speed, everyone is on their own question: which one, for each player. */
function ownPace(
  state: RoomState,
  view: AnyView,
): { item: string; total: number; at: Map<string, number> } | null {
  if (!("total" in view)) return null;
  const at = new Map<string, number>();
  for (const { playerId } of view.standings) {
    const theirs = gameViewFor(state, playerId) as AnyView;
    if ("stage" in theirs && "index" in theirs.stage) at.set(playerId, theirs.stage.index + 1);
  }
  return { item: itemName(view), total: view.total, at };
}

const itemName = (view: AnyView) => (view.game === "quiz" ? "Question" : "Puzzle");

function progressOf(view: AnyView): string | null {
  const label = (number: number, of: number | null) =>
    of === null ? `Round ${number}` : `Round ${number} of ${of}`;
  if ("aliveCount" in view) {
    const round = view.round === null ? "The final" : label(view.round, view.rounds);
    const item = view.roundItem;
    return item ? `${round} · ${itemName(view)} ${item.number} of ${item.of}` : round;
  }
  if (view.game === "impostor") return label(view.round + 1, view.rounds);
  if ("round" in view) {
    if (view.round === null) return null;
    // The last of these rounds is the final.
    const { index, total, final } = view.round;
    return final ? "The final" : label(index + 1, total - 1);
  }
  if (!("rounds" in view)) return null;
  if ("totalTurns" in view.stage) {
    return `Drawing ${view.stage.turn + 1} of ${view.stage.totalTurns}`;
  }
  return "round" in view.stage ? label(view.stage.round + 1, view.rounds) : null;
}

function timesOf(view: AnyView): { startsAt: number | null; endsAt: number | null } {
  if (!("stage" in view)) return { startsAt: view.startsAt, endsAt: view.deadline };
  const { stage } = view;
  const startsAt = "startsAt" in stage ? stage.startsAt : null;
  // Only a clock players are racing: not how long an answer stays up, nor Reaction's window,
  // which would tell everyone when the signal is coming.
  if (RESULTS.has(stage.kind) || view.game === "reaction") return { startsAt, endsAt: null };
  if ("deadline" in stage) return { startsAt, endsAt: stage.deadline };
  if ("turnEndsAt" in stage) return { startsAt, endsAt: stage.turnEndsAt };
  return { startsAt, endsAt: "endsAt" in stage ? stage.endsAt : null };
}

const RESULTS: ReadonlySet<string> = new Set(["reveal", "result", "void", "cut", "final"]);

/** Who has answered this round, in the games that let everyone see it. */
function answeredIn(view: AnyView): string[] {
  if (!("stage" in view)) return [];
  const { stage } = view;
  if ("voted" in stage) return stage.voted;
  if ("submitted" in stage) return stage.submitted;
  if ("answered" in stage) return stage.answered;
  if ("picked" in stage && Array.isArray(stage.picked)) return stage.picked;
  if ("solvedIds" in stage) return stage.solvedIds;
  if ("solvers" in stage) return stage.solvers.map((s) => s.playerId);
  if ("counts" in stage) return stage.counts.filter((c) => c.done).map((c) => c.playerId);
  if (view.game === "whose-eyes" && "solved" in stage) {
    return stage.solved.filter((s): s is string => typeof s === "string");
  }
  return [];
}

// Standings ---------------------------------------------------------------------------------

function standingsOf(view: AnyView): ScreenStanding[] {
  const rows = rowsOf(view);
  const winner = view.final ? winnerOf(view) : null;
  return winner === null
    ? rows
    : rows.map((row) => (row.playerId === winner ? { ...row, status: "won" } : row));
}

/** Who won, in the games that name a winner rather than leaving it to the scores. */
function winnerOf(view: AnyView): string | null {
  if ("winnerId" in view) return view.winnerId;
  if (view.game === "word-chain" && view.stage.kind === "done") return view.stage.winner;
  return null;
}

function rowsOf(view: AnyView): ScreenStanding[] {
  const row = (
    s: { playerId: string; nickname: string; rank: number },
    value: string,
    unit: string,
    status: ScreenStanding["status"],
    note: string | null = null,
  ): ScreenStanding => ({
    playerId: s.playerId,
    nickname: s.nickname,
    rank: s.rank,
    value,
    unit,
    note,
    status,
  });
  const here = (s: { left: boolean; out?: boolean; done?: boolean }) =>
    s.left ? "left" : s.out ? "out" : s.done ? "done" : "in";

  switch (view.game) {
    case "jigsaw":
      return view.standings.map((s) =>
        row(
          s,
          `${s.placed}/${s.total}`,
          "pieces",
          here({ ...s, done: s.finished }),
          s.timeMs === null ? null : clock(s.timeMs),
        ),
      );
    case "seek-and-find":
      return view.standings.map((s) =>
        row(
          s,
          `${s.found}/${s.total}`,
          "items",
          here({ ...s, done: s.finished, out: s.locked || s.trialExpired }),
          s.timeMs !== null
            ? clock(s.timeMs)
            : s.locked
              ? "Pro required"
              : s.trialExpired
                ? "Trial ended"
                : null,
        ),
      );
    case "connections":
      return view.standings.map((s) =>
        row(
          s,
          `${s.found}/${GROUP_POINTS.length}`,
          "groups",
          here(s),
          s.timeMs !== null ? clock(s.timeMs) : s.mistakes ? plural(s.mistakes, "mistake") : null,
        ),
      );
    case "logic":
      return view.standings.map((s) =>
        row(
          s,
          `${s.filled}/${s.total}`,
          "squares",
          here(s),
          s.timeMs !== null ? clock(s.timeMs) : s.mistakes ? plural(s.mistakes, "mistake") : null,
        ),
      );
    case "word-chain":
      return view.standings.map((s) =>
        row(s, points(s.score), "points", here(s), plural(s.lives, "life", "lives")),
      );
    case "category-clash":
      return view.standings.map((s) => row(s, points(s.score), "points", here(s)));
    case "higher-lower":
    case "patterns":
      return view.standings.map((s) =>
        row(
          s,
          points(s.points),
          "points",
          here(s),
          s.streak > 1 && !view.final ? `${s.streak} in a row` : null,
        ),
      );
    case "quiz":
    case "word-rush":
    case "spot-it":
    case "emoji-decoder":
    case "say-what":
      if ("mode" in view) {
        return view.standings.map((s) =>
          row(
            s,
            points(s.score),
            "points",
            s.status === "winner"
              ? "won"
              : s.status === "out" || s.status === "left"
                ? s.status
                : "in",
            s.status === "finalist" && !view.final ? "In the final" : null,
          ),
        );
      }
      return view.standings.map((s) =>
        row(s, points(s.score), "points", here({ ...s, done: s.finished })),
      );
    default:
      return view.standings.map((s) => row(s, points(s.points), "points", here(s)));
  }
}
