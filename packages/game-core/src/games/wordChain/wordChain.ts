import { z } from "zod";
import { seededRng, shuffled } from "../../random";
import { answerKey, matchesAnswer, TYPED_ANSWER_MAX_LENGTH } from "../answers";
import type { GameModule, GamePlayer, GameSummary, Rejection } from "../types";
import { wordChainDictionary } from "./dictionary";
import {
  DEFAULT_WORD_CHAIN_SETTINGS,
  wordChainSettingsSchema,
  type WordChainAnswer,
  type WordChainContent,
  type WordChainSettings,
} from "./settings";

/**
 * Word Chain: each word must start with the last letter of the one before (cat → tiger →
 * rabbit), and in Category Chain fit the category too. With friends, players take turns on a
 * server-timed clock that gets shorter as the chain grows; a word that isn't real (or isn't in
 * the category) or a turn that runs out costs one of three lives, and the last player standing
 * wins. Solo, it's one chain against one clock. Words are checked on the server against a real
 * English word list (see `./dictionary`) or the category's list.
 */

export const WORD_CHAIN_COUNTDOWN_MS = 3000;
export const WORD_CHAIN_LIVES = 3;
/** Each word in the chain makes the next turn this much shorter, down to the floor. */
export const WORD_CHAIN_TURN_SHRINK = 0.94;
export const WORD_CHAIN_TURN_MIN_MS = 5000;
/** Points for a word: a base, and more for longer words. */
export const WORD_CHAIN_WORD_POINTS = 50;
export const WORD_CHAIN_LETTER_POINTS = 10;
/** The last one standing, with friends. */
export const WORD_CHAIN_WIN_POINTS = 500;
/** Hard letters: no word may end in one of these, so the next player gets a harder start. */
export const WORD_CHAIN_EASY_ENDINGS = ["e", "s", "t", "d", "y", "r", "n"] as const;
/** The longest single word anyone needs. */
export const WORD_CHAIN_WORD_MAX = 30;

export const wordChainActionSchema = z.object({
  type: z.literal("word"),
  /** The turn the word is for, so a late word can't land on someone else's turn. */
  turn: z.number().int().min(0),
  text: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH),
});
export type WordChainAction = z.infer<typeof wordChainActionSchema>;

export interface WordChainLink {
  word: string;
  /** Who played it; null for the starting word. */
  playerId: string | null;
}

/** What just happened, for the screen to show: a word added, one refused, a turn that ran out. */
export type WordChainEvent =
  | { kind: "word"; playerId: string; word: string; points: number }
  | { kind: "invalid"; playerId: string; word: string; reason: string }
  | { kind: "timeout"; playerId: string }
  | { kind: "left"; playerId: string };

interface WordChainPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** Joined after the start: watches this game. */
  watching: boolean;
  lives: number;
  score: number;
  words: number;
  /** The longest word they played. */
  longest: string | null;
  /** When they ran out of lives, in order: 1 for the first one out. */
  outOrder: number | null;
}

export interface WordChainState {
  settings: WordChainSettings;
  solo: boolean;
  /** Category Chain's answers. Server only. */
  answers: WordChainAnswer[];
  chain: WordChainLink[];
  /** The answer keys used so far, to refuse repeats. */
  used: string[];
  players: WordChainPlayer[];
  /** Turn order, by player id, from the seed. */
  order: string[];
  turn: number;
  current: string | null;
  phase: "countdown" | "turn" | "done";
  startsAt: number;
  turnStartsAt: number;
  turnEndsAt: number;
  outCount: number;
  event: WordChainEvent | null;
  finishedAt: number | null;
}

export interface WordChainStanding {
  playerId: string;
  nickname: string;
  rank: number;
  score: number;
  words: number;
  lives: number;
  out: boolean;
  left: boolean;
  longest: string | null;
}

export type WordChainStage =
  | { kind: "countdown"; startsAt: number }
  | {
      kind: "turn";
      turn: number;
      playerId: string;
      startsAt: number;
      endsAt: number;
      /** The letter the next word must start with; null when any letter will do. */
      letter: string | null;
    }
  | { kind: "done"; winner: string | null };

export interface WordChainView {
  game: "word-chain";
  settings: WordChainSettings;
  solo: boolean;
  stage: WordChainStage;
  chain: WordChainLink[];
  event: WordChainEvent | null;
  /** Each word in this chain so far, as answer keys, so a screen can warn about a repeat. */
  used: string[];
  me: WordChainStanding | null;
  watching: boolean;
  standings: WordChainStanding[];
  playerCount: number;
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

/** Lower-case letters only: the form words are compared, chained and stored in. */
export const chainKey = (text: string) => answerKey(text).replace(/[^a-z]/g, "");

/** The letter a word hands on: its last letter. */
export const lastLetter = (word: string) => chainKey(word).slice(-1) || null;

const inPlay = (p: WordChainPlayer) => !p.left && !p.watching && p.outOrder === null;

/** The turn's length: shorter as the chain grows, never under the floor. Solo has one clock. */
export function wordChainTurnMs(settings: WordChainSettings, words: number): number {
  const start = settings.turnSeconds * 1000;
  return Math.max(WORD_CHAIN_TURN_MIN_MS, Math.round(start * WORD_CHAIN_TURN_SHRINK ** words));
}

/** The letter the next word needs, or null when the category has nothing left starting with it. */
function requiredLetter(state: WordChainState): string | null {
  const last = state.chain[state.chain.length - 1];
  const letter = last ? lastLetter(last.word) : null;
  if (!letter || state.settings.mode !== "category") return letter;
  const left = state.answers.some((a) => {
    const key = chainKey(a.answer);
    return key.startsWith(letter) && !state.used.includes(key) && fitsRules(state, key);
  });
  return left ? letter : null;
}

/** The length and hard-letters rules, which the screen checks too before anything is sent. */
function fitsRules(state: WordChainState, key: string): boolean {
  if (key.length < state.settings.minLength) return false;
  if (state.settings.hardLetters) {
    return !(WORD_CHAIN_EASY_ENDINGS as readonly string[]).includes(key.slice(-1));
  }
  return true;
}

function nextPlayer(state: WordChainState, after: string | null): string | null {
  const live = state.order.filter((id) => {
    const p = state.players.find((q) => q.id === id);
    return !!p && inPlay(p);
  });
  if (live.length === 0) return null;
  if (after === null) return live[0]!;
  const at = state.order.indexOf(after);
  for (let i = 1; i <= state.order.length; i++) {
    const id = state.order[(at + i) % state.order.length]!;
    if (live.includes(id)) return id;
  }
  return live[0]!;
}

function finish(state: WordChainState, now: number): WordChainState {
  const live = state.players.filter(inPlay);
  const winner = !state.solo && live.length === 1 ? live[0]!.id : null;
  return {
    ...state,
    phase: "done",
    current: null,
    finishedAt: now,
    players: state.players.map((p) =>
      p.id === winner ? { ...p, score: p.score + WORD_CHAIN_WIN_POINTS } : p,
    ),
  };
}

/** The game is over when the solo player is out, or only one player is left with friends. */
function overNow(state: WordChainState): boolean {
  const live = state.players.filter(inPlay).length;
  return state.solo ? live === 0 : live <= 1;
}

/** Hands the turn on to the next player, or ends the game. */
function passTurn(state: WordChainState, now: number): WordChainState {
  if (overNow(state)) return finish(state, now);
  const current = nextPlayer(state, state.current);
  if (current === null) return finish(state, now);
  const words = state.chain.length - 1;
  return {
    ...state,
    turn: state.turn + 1,
    current,
    turnStartsAt: now,
    // Solo keeps the one clock it started with.
    turnEndsAt: state.solo ? state.turnEndsAt : now + wordChainTurnMs(state.settings, words),
  };
}

function loseLife(state: WordChainState, playerId: string, event: WordChainEvent, now: number) {
  let outCount = state.outCount;
  const players = state.players.map((p) => {
    if (p.id !== playerId) return p;
    const lives = Math.max(0, p.lives - 1);
    return { ...p, lives, outOrder: lives === 0 ? ++outCount : p.outOrder };
  });
  return passTurn({ ...state, players, outCount, event }, now);
}

export function standingsOf(state: WordChainState): WordChainStanding[] {
  const players = state.players.filter((p) => !p.watching);
  const rows = [...players].sort(
    (a, b) =>
      Number(a.left) - Number(b.left) ||
      // Still in beats out; the later out, the better.
      (b.outOrder ?? Infinity) - (a.outOrder ?? Infinity) ||
      b.score - a.score ||
      b.words - a.words ||
      a.nickname.localeCompare(b.nickname),
  );
  return rows.map((p, i) => ({
    playerId: p.id,
    nickname: p.nickname,
    rank: i + 1,
    score: p.score,
    words: p.words,
    lives: p.lives,
    out: p.outOrder !== null,
    left: p.left,
    longest: p.longest,
  }));
}

function stageOf(state: WordChainState): WordChainStage {
  if (state.phase === "done") {
    const live = state.players.filter(inPlay);
    return { kind: "done", winner: !state.solo && live.length === 1 ? live[0]!.id : null };
  }
  if (state.phase === "countdown") return { kind: "countdown", startsAt: state.startsAt };
  return {
    kind: "turn",
    turn: state.turn,
    playerId: state.current!,
    startsAt: state.turnStartsAt,
    endsAt: state.turnEndsAt,
    letter: requiredLetter(state),
  };
}

function viewFor(state: WordChainState, playerId: string): WordChainView {
  const standings = standingsOf(state);
  const player = state.players.find((p) => p.id === playerId);
  return {
    game: "word-chain",
    settings: state.settings,
    solo: state.solo,
    stage: stageOf(state),
    chain: state.chain,
    event: state.event,
    used: state.used,
    me: standings.find((s) => s.playerId === playerId) ?? null,
    watching: !player || player.watching,
    standings,
    playerCount: state.players.filter((p) => !p.watching).length,
    final: state.finishedAt !== null,
  };
}

const newPlayer = (p: GamePlayer, watching: boolean): WordChainPlayer => ({
  id: p.id,
  nickname: p.nickname,
  left: false,
  watching,
  lives: WORD_CHAIN_LIVES,
  score: 0,
  words: 0,
  longest: null,
  outOrder: null,
});

export const wordChainGame: GameModule<
  WordChainSettings,
  WordChainContent[],
  WordChainState,
  WordChainAction,
  WordChainView
> = {
  id: "word-chain",
  name: "Word Chain",
  minPlayers: 1,
  maxPlayers: 12,
  settingsSchema: wordChainSettingsSchema,
  defaultSettings: DEFAULT_WORD_CHAIN_SETTINGS,
  actionSchema: wordChainActionSchema,

  contentNeeded: (settings) => ({ kind: "word-chain", mode: settings.mode, pack: settings.pack }),

  setup({ settings, players, content, seed, now }) {
    const item = content[0];
    const starter = item?.starter ?? "cat";
    const solo = players.length === 1;
    const startsAt = now + WORD_CHAIN_COUNTDOWN_MS;
    return {
      settings,
      solo,
      answers: settings.mode === "category" ? (item?.answers ?? []) : [],
      chain: [{ word: starter, playerId: null }],
      used: [chainKey(starter)],
      players: players.map((p) => newPlayer(p, false)),
      order: shuffled(
        players.map((p) => p.id),
        seededRng(seed),
      ),
      turn: 0,
      current: null,
      phase: "countdown",
      startsAt,
      turnStartsAt: startsAt,
      turnEndsAt: startsAt,
      outCount: 0,
      event: null,
      finishedAt: null,
    };
  },

  typedText: (action) => action.text.trim(),

  onAction(state, playerId, action, now) {
    if (state.finishedAt !== null) return reject("The game is over.");
    const player = state.players.find((p) => p.id === playerId);
    if (!player || player.left || player.watching) return reject("You're watching this game.");
    if (player.outOrder !== null) return reject("You're out of lives.");
    if (state.phase !== "turn" || action.turn !== state.turn) return reject("That turn is over.");
    if (state.current !== playerId) return reject("It's not your turn.");

    const typed = action.text.trim().replace(/\s+/g, " ");
    const category = state.settings.mode === "category";
    if (!category && /[^A-Za-z'’-]/.test(typed)) return reject("One word, letters only.");
    const key = chainKey(typed);
    if (key.length === 0) return reject("Type a word.");
    if (key.length > WORD_CHAIN_WORD_MAX) return reject("That's too long.");
    const letter = requiredLetter(state);
    if (letter && !key.startsWith(letter)) {
      return reject(`Start with ${letter.toUpperCase()}.`);
    }
    if (key.length < state.settings.minLength) {
      return reject(`At least ${state.settings.minLength} letters.`);
    }
    if (!fitsRules(state, key)) return reject("Hard letters: no easy endings.");

    // Is it real? Category Chain: on the category's list (generously matched). Last Letter: in
    // the English word list.
    let word: string | null;
    if (category) {
      const hit = state.answers.find((a) => {
        const k = chainKey(a.answer);
        return k.startsWith(letter ?? "") && matchesAnswer(typed, [a.answer, ...a.aliases]);
      });
      word = hit ? hit.answer : null;
    } else {
      const dictionary = wordChainDictionary();
      if (!dictionary) return reject("Still loading the word list. Try again in a moment.");
      word = dictionary.has(key) ? key : null;
    }
    if (word !== null && state.used.includes(chainKey(word))) {
      return reject("That word's already in the chain.");
    }
    if (word === null) {
      const reason = category ? "isn't on the list" : "isn't a word we know";
      return loseLife(state, playerId, { kind: "invalid", playerId, word: typed, reason }, now);
    }

    const points = WORD_CHAIN_WORD_POINTS + WORD_CHAIN_LETTER_POINTS * chainKey(word).length;
    const next: WordChainState = {
      ...state,
      chain: [...state.chain, { word, playerId }],
      used: [...state.used, chainKey(word)],
      players: state.players.map((p) =>
        p.id === playerId
          ? {
              ...p,
              score: p.score + points,
              words: p.words + 1,
              longest:
                !p.longest || chainKey(word).length > chainKey(p.longest).length ? word : p.longest,
            }
          : p,
      ),
      event: { kind: "word", playerId, word, points },
    };
    return passTurn(next, now);
  },

  onPlayerJoined(state, player) {
    if (state.finishedAt !== null) return state;
    const known = state.players.find((p) => p.id === player.id);
    if (known) {
      // Back after leaving: they're in the turn order again, with the lives they had.
      if (!known.left) return state;
      return {
        ...state,
        players: state.players.map((p) => (p.id === player.id ? { ...p, left: false } : p)),
      };
    }
    // Someone new watches this game and plays the next.
    return { ...state, players: [...state.players, newPlayer(player, true)] };
  },

  onPlayerLeft(state, playerId, now) {
    if (state.finishedAt !== null) {
      return {
        ...state,
        players: state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p)),
      };
    }
    const next: WordChainState = {
      ...state,
      players: state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p)),
      event: { kind: "left", playerId },
    };
    if (overNow(next)) return finish(next, now);
    // Their turn goes to the next player, with no life lost.
    return next.phase === "turn" && next.current === playerId ? passTurn(next, now) : next;
  },

  tick(state, now) {
    if (state.finishedAt !== null) return state;
    if (state.phase === "countdown") {
      if (now < state.startsAt) return state;
      const current = nextPlayer(state, null);
      if (current === null) return finish(state, now);
      return {
        ...state,
        phase: "turn",
        current,
        turnStartsAt: state.startsAt,
        turnEndsAt: state.solo
          ? state.startsAt + state.settings.soloSeconds * 1000
          : state.startsAt + wordChainTurnMs(state.settings, 0),
      };
    }
    if (now < state.turnEndsAt) return state;
    // Solo: the clock ran out, and that's the game.
    if (state.solo) return finish(state, now);
    const playerId = state.current!;
    return loseLife(state, playerId, { kind: "timeout", playerId }, state.turnEndsAt);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    return state.phase === "countdown" ? state.startsAt : state.turnEndsAt;
  },

  isFinished: (state) => state.finishedAt !== null,

  summarize(state): GameSummary {
    const stayed = standingsOf(state).filter((s) => !s.left);
    return {
      category: state.settings.mode === "category" ? state.settings.pack : state.settings.mode,
      difficulty: state.settings.hardLetters ? "hard-letters" : null,
      mode: state.solo ? "solo" : null,
      rounds: state.chain.length - 1,
      players: stayed.map((s, i) => ({
        playerId: s.playerId,
        placing: i + 1,
        score: s.score,
        correct: s.words,
      })),
    };
  },

  viewFor,
};
