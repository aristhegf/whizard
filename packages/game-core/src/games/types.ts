import type { z } from "zod";
import type { BluffContentRequest } from "./bluffMaster/settings";
import type { CategoryClashContentRequest } from "./categoryClash/settings";
import type { ConnectionsContentRequest } from "./connections/settings";
import type { HigherLowerContentRequest } from "./higherLower/settings";
import type { EmojiDecoderContentRequest } from "./emojiDecoder/settings";
import type { ImpostorContentRequest } from "./impostor/settings";
import type { HowWellContentRequest } from "./howWell/settings";
import type { JigsawContentRequest } from "./jigsaw/settings";
import type { MindReaderContentRequest } from "./mindReader/settings";
import type { MostLikelyToContentRequest } from "./mostLikelyTo/settings";
import type { QuizContentRequest } from "./quiz/settings";
import type { SayWhatContentRequest } from "./sayWhat/settings";
import type { WhoseEyesContentRequest } from "./whoseEyes/settings";
import type { WordChainContentRequest } from "./wordChain/settings";
import type { WouldYouRatherContentRequest } from "./wouldYouRather/settings";
import type { PredictMeContentRequest } from "./predictMe/settings";
import type { SeekAndFindAccessRequest } from "./seekAndFind/settings";
import type { WordsContentRequest } from "./wordRush/settings";

export interface GamePlayer {
  id: string;
  nickname: string;
}

/** What a game needs from the content bank before it can start. */
export type ContentRequest =
  | QuizContentRequest
  | JigsawContentRequest
  | WordsContentRequest
  | ConnectionsContentRequest
  | MostLikelyToContentRequest
  | ImpostorContentRequest
  | HowWellContentRequest
  | BluffContentRequest
  | HigherLowerContentRequest
  | WhoseEyesContentRequest
  | EmojiDecoderContentRequest
  | SayWhatContentRequest
  | MindReaderContentRequest
  | WordChainContentRequest
  | CategoryClashContentRequest
  | WouldYouRatherContentRequest
  | PredictMeContentRequest
  | SeekAndFindAccessRequest;

/** How a finished game went, for match history. The same shape for every game. */
export interface GameSummary {
  /** What stats are grouped by, e.g. the quiz category. */
  category: string | null;
  difficulty: string | null;
  mode: string | null;
  /** Questions or rounds played. */
  rounds: number;
  /** Players who stayed to the end, best first. */
  players: {
    playerId: string;
    placing: number;
    score: number;
    /** Correct answers, for games that have them. */
    correct: number | null;
    /** The player's fastest single round, for Reaction's \"Fastest reaction\" stat. */
    bestMs?: number | null;
  }[];
  /** How each piece of content (such as a question) went, for games that have them. */
  items?: ItemResult[];
}

export interface ItemResult {
  id: string;
  /** Players who picked an answer. */
  answered: number;
  correct: number;
  /** Players whose time ran out. */
  timedOut: number;
  /** Wrong answers picked, by their text. */
  wrongPicks: Record<string, number>;
}

export interface Rejection {
  rejected: string;
}

/**
 * The rules of one game, as pure functions. The room owns connections, players, persistence
 * and the clock; a module only turns (state, input, time) into new state and per-player views.
 *
 * Time is handled by `tick`: the room calls it whenever `nextWakeAt` is reached and before
 * every action, so a module never manages timers itself.
 */
export interface GameModule<Settings, Content, State, Action, View> {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  /**
   * For games where everyone plays at their own pace, so a hall full of people can play at once:
   * whether these settings are such a game. Others stop at `maxPlayers`.
   */
  crowd?(settings: Settings): boolean;
  /**
   * With `crowd`: whose own screen changed between two states, so a big room can tell them at
   * once and everyone else a moment later. Null when it's everybody.
   */
  movedOn?(before: State, after: State): string[] | null;
  /** A higher minimum for some settings, such as a mode that needs a crowd, and why. */
  playersNeeded?(settings: Settings): { min: number; message: string } | null;
  settingsSchema: z.ZodType<Settings>;
  defaultSettings: Settings;
  actionSchema: z.ZodType<Action>;
  /** null for games that make their own, such as Spot It's grids. */
  contentNeeded(settings: Settings, players: number): ContentRequest | null;
  setup(args: {
    settings: Settings;
    players: GamePlayer[];
    content: Content;
    seed: number;
    now: number;
  }): State;
  onAction(state: State, playerId: string, action: Action, now: number): State | Rejection;
  /**
   * Free text a player typed in this action (such as an Impostor clue), or null. The room checks
   * it against the blocked words before the action reaches `onAction`, and refuses it if one
   * matches, as it does nicknames.
   */
  typedText?(action: Action): string | null;
  onPlayerLeft(state: State, playerId: string, now: number): State;
  /** Someone joining a game that has already started, when the room allows it. */
  onPlayerJoined(state: State, player: GamePlayer, now: number): State;
  tick(state: State, now: number): State;
  /** The next time `tick` has something to do, or null. */
  nextWakeAt(state: State): number | null;
  isFinished(state: State): boolean;
  /** Only called once the game is finished. */
  summarize(state: State): GameSummary;
  /** Everything this player may see. Must never include hidden information. */
  viewFor(state: State, playerId: string): View;
}

/** `movedOn` for games whose state lists each player's own progress, replaced when it changes. */
export function playersMoved(
  before: { players: readonly { id: string }[]; finishedAt: number | null },
  after: { players: readonly { id: string }[]; finishedAt: number | null },
): string[] | null {
  if (before.finishedAt !== after.finishedAt) return null;
  const was = new Map(before.players.map((p) => [p.id, p]));
  return after.players.filter((p) => was.get(p.id) !== p).map((p) => p.id);
}

export function isRejection(value: unknown): value is Rejection {
  return typeof value === "object" && value !== null && "rejected" in value;
}
