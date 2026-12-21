import { z } from "zod";
import { matchesAnswer, answerKey, TYPED_ANSWER_MAX_LENGTH } from "../answers";
import type { Level } from "../levels";
import type { GameModule, GameSummary, Rejection } from "../types";
import {
  DEFAULT_MIND_READER_SETTINGS,
  MIND_READER_CLUES,
  mindReaderLevels,
  mindReaderSettingsSchema,
  type MindReaderSecret,
  type MindReaderSettings,
} from "./settings";

/**
 * Mind Reader: everyone guesses the same secret (an animal, a place, a food, a thing) from five
 * clues, vague to obvious. The server reveals the next clue every few seconds, by its own clock
 * through `tick`, so a clue reaches every screen at the same moment and no screen ever holds a
 * clue before it's shown, let alone the answer. Guesses are typed and checked on the server,
 * generously (see `../answers`). An earlier clue scores more; with others in the round, the
 * first right answer gets a bonus.
 */

/** "Get ready" before each round, the same moment for everyone. */
export const MIND_READER_COUNTDOWN_MS = 3000;
/** How long the answer, its fun fact and everyone's clue count stay up. */
export const MIND_READER_RESULT_MS = 7000;
/** Wrong guesses allowed in a round; after that, you wait for the reveal. */
export const MIND_READER_MAX_WRONG = 3;
/** Points for a right answer on clue 1 to 5. */
export const MIND_READER_CLUE_POINTS = [1000, 800, 600, 450, 300] as const;
/** On top: up to this much for answering early in the clue's window. */
export const MIND_READER_SPEED_BONUS = 100;
/** Each wrong guess before the right one costs this much. */
export const MIND_READER_WRONG_PENALTY = 50;
/** A right answer never scores less than this. */
export const MIND_READER_POINTS_FLOOR = 100;
/** The first right answer in a round with others in it. */
export const MIND_READER_FIRST_BONUS = 200;
/**
 * A guess may be credited this much earlier than the server got it: the network delay, so a
 * guess typed just before a clue appeared isn't counted against the next clue. Small, so a
 * clue can't be read and the guess claimed before it.
 */
export const MIND_READER_ALLOWANCE_MS = 800;

export const mindReaderActionSchema = z.object({
  type: z.literal("guess"),
  /** The round the guess is for, so a late guess can't land on the next secret. */
  round: z.number().int().min(0),
  text: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH),
  /** Milliseconds from the first clue to the guess, measured on the player's screen. */
  clientElapsedMs: z.number().min(0),
});

export type MindReaderAction = z.infer<typeof mindReaderActionSchema>;

/** One round for one player. */
export interface MindReaderRecord {
  /** Wrong guesses, as typed, oldest first. */
  wrong: string[];
  /** The clue they got it on, 1 to 5, or null. */
  clue: number | null;
  /** When they got it, from the first clue. */
  usedMs: number | null;
  points: number;
  /** First right answer in the round, with others playing. */
  first: boolean;
}

interface MindReaderPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** The first round they take part in. Someone joining mid-round starts on the next. */
  inFrom: number;
  /** By round index. */
  records: (MindReaderRecord | null)[];
}

export interface MindReaderState {
  settings: MindReaderSettings;
  /** One per round. Server only: they hold the answers. */
  secrets: MindReaderSecret[];
  players: MindReaderPlayer[];
  round: number;
  phase: "countdown" | "clues" | "result";
  /** When the first clue shows. The next ones follow every `clueSeconds`. */
  startsAt: number;
  /** Clues showing: 0 in the countdown, then 1 to 5. */
  shown: number;
  /** When guessing closes: the last clue stays up twice as long as the others. */
  endsAt: number;
  /** When the answer gives way to the next round. Null outside the result. */
  resultEndsAt: number | null;
  /** Who answered right first this round. */
  firstSolver: string | null;
  finishedAt: number | null;
}

export interface MindReaderStanding {
  playerId: string;
  nickname: string;
  rank: number;
  points: number;
  /** Secrets guessed. */
  solved: number;
  /** Clues used on the secrets they guessed: fewer is better. */
  clues: number;
  /** Time taken on the secrets they guessed, for breaking a tie. */
  totalMs: number;
  left: boolean;
}

/** One player's round as everyone sees it: never their guesses, only how it went. */
export interface MindReaderRoundResult {
  playerId: string;
  clue: number | null;
  points: number;
  first: boolean;
  /** Wrong guesses made. */
  misses: number;
}

/** A guessed secret during the round: who, and on which clue. Never what they typed. */
export interface MindReaderSolver {
  playerId: string;
  clue: number;
  first: boolean;
}

export interface MindReaderReview {
  answer: string;
  fact: string;
  /** The clue you got it on, or null. */
  clue: number | null;
  points: number;
}

export type MindReaderStage =
  | { kind: "countdown"; round: number; startsAt: number }
  | {
      kind: "clues";
      round: number;
      level: Level;
      /** The clues shown so far. Later ones are never sent before their time. */
      clues: string[];
      startsAt: number;
      /** When the next clue shows, or null once all five are up. */
      nextClueAt: number | null;
      endsAt: number;
      /** Who has it already. */
      solvers: MindReaderSolver[];
    }
  | {
      kind: "result";
      round: number;
      level: Level;
      answer: string;
      fact: string;
      clues: string[];
      endsAt: number;
      results: MindReaderRoundResult[];
    }
  | { kind: "queued" }
  | { kind: "watching" }
  | { kind: "done"; review: MindReaderReview[] };

export interface MindReaderView {
  game: "mind-reader";
  rounds: number;
  topic: MindReaderSettings["topic"];
  clueMs: number;
  maxWrong: number;
  stage: MindReaderStage;
  /** Your round so far: your wrong guesses, and your clue and points once you've got it. */
  mine: MindReaderRecord | null;
  me: MindReaderStanding | null;
  standings: MindReaderStanding[];
  playerCount: number;
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

const clueMsOf = (state: MindReaderState) => state.settings.clueSeconds * 1000;
const active = (state: MindReaderState) => state.players.filter((p) => !p.left);
const inRound = (p: MindReaderPlayer, round: number) => !p.left && p.inFrom <= round;
const recordOf = (p: MindReaderPlayer, round: number) => p.records[round] ?? null;
const emptyRecord = (): MindReaderRecord => ({
  wrong: [],
  clue: null,
  usedMs: null,
  points: 0,
  first: false,
});

/** Whether a player is finished with the round: they got it, or used all their guesses. */
const doneWith = (record: MindReaderRecord | null) =>
  !!record && (record.clue !== null || record.wrong.length >= MIND_READER_MAX_WRONG);

/** Everyone still in has got it or run out of guesses, so the round can end early. */
const allDone = (state: MindReaderState) =>
  active(state).every((p) => p.inFrom > state.round || doneWith(recordOf(p, state.round)));

/** How many clues are up at `now`. */
function cluesAt(state: MindReaderState, now: number): number {
  if (now < state.startsAt) return 0;
  return Math.min(MIND_READER_CLUES, Math.floor((now - state.startsAt) / clueMsOf(state)) + 1);
}

function beginRound(state: MindReaderState, round: number, startsAt: number): MindReaderState {
  const clueMs = clueMsOf(state);
  const first = round === 0;
  return {
    ...state,
    round,
    phase: first ? "countdown" : "clues",
    startsAt,
    shown: first ? 0 : 1,
    // Clues 1 to 4 a window each, the last one two.
    endsAt: startsAt + (MIND_READER_CLUES + 1) * clueMs,
    resultEndsAt: null,
    firstSolver: null,
  };
}

function startResult(state: MindReaderState, at: number): MindReaderState {
  return {
    ...state,
    phase: "result",
    shown: MIND_READER_CLUES,
    resultEndsAt: at + MIND_READER_RESULT_MS,
  };
}

/** Points for a right answer on `clue` (1 to 5), `intoClueMs` after that clue showed. */
export function mindReaderPoints(
  clue: number,
  intoClueMs: number,
  clueWindowMs: number,
  wrong: number,
): number {
  const base = MIND_READER_CLUE_POINTS[Math.min(Math.max(clue, 1), MIND_READER_CLUES) - 1]!;
  const speed = 1 - Math.min(Math.max(intoClueMs / clueWindowMs, 0), 1);
  const points =
    base + Math.round(MIND_READER_SPEED_BONUS * speed) - MIND_READER_WRONG_PENALTY * wrong;
  return Math.max(points, MIND_READER_POINTS_FLOOR);
}

export function standingsOf(state: MindReaderState): MindReaderStanding[] {
  const totals = new Map(
    state.players.map((p) => {
      const total = { points: 0, solved: 0, clues: 0, totalMs: 0 };
      for (const record of p.records) {
        if (!record) continue;
        total.points += record.points;
        if (record.clue !== null) {
          total.solved++;
          total.clues += record.clue;
          total.totalMs += record.usedMs ?? 0;
        }
      }
      return [p.id, total] as const;
    }),
  );
  const rows = [...state.players].sort((a, b) => {
    const ta = totals.get(a.id)!;
    const tb = totals.get(b.id)!;
    return (
      Number(a.left) - Number(b.left) ||
      tb.points - ta.points ||
      tb.solved - ta.solved ||
      ta.clues - tb.clues ||
      ta.totalMs - tb.totalMs ||
      a.nickname.localeCompare(b.nickname)
    );
  });
  return rows.map((p, i) => ({
    playerId: p.id,
    nickname: p.nickname,
    rank: i + 1,
    ...totals.get(p.id)!,
    left: p.left,
  }));
}

function stageFor(state: MindReaderState, player: MindReaderPlayer | undefined): MindReaderStage {
  if (state.finishedAt !== null) {
    return {
      kind: "done",
      review: state.secrets.map((secret, i) => {
        const record = player ? recordOf(player, i) : null;
        return {
          answer: secret.answer,
          fact: secret.fact,
          clue: record?.clue ?? null,
          points: record?.points ?? 0,
        };
      }),
    };
  }
  if (!player || player.left) return { kind: "watching" };
  if (player.inFrom > state.round) return { kind: "queued" };
  const secret = state.secrets[state.round]!;
  if (state.phase === "countdown") {
    return { kind: "countdown", round: state.round, startsAt: state.startsAt };
  }
  if (state.phase === "clues") {
    const shown = Math.max(1, state.shown);
    return {
      kind: "clues",
      round: state.round,
      level: secret.level,
      clues: secret.clues.slice(0, shown),
      startsAt: state.startsAt,
      nextClueAt: shown < MIND_READER_CLUES ? state.startsAt + shown * clueMsOf(state) : null,
      endsAt: state.endsAt,
      solvers: state.players.flatMap((p) => {
        const record = recordOf(p, state.round);
        return record?.clue != null
          ? [{ playerId: p.id, clue: record.clue, first: record.first }]
          : [];
      }),
    };
  }
  return {
    kind: "result",
    round: state.round,
    level: secret.level,
    answer: secret.answer,
    fact: secret.fact,
    clues: secret.clues,
    endsAt: state.resultEndsAt ?? 0,
    results: state.players
      .filter((p) => inRound(p, state.round))
      .map((p) => {
        const record = recordOf(p, state.round);
        return {
          playerId: p.id,
          clue: record?.clue ?? null,
          points: record?.points ?? 0,
          first: record?.first ?? false,
          misses: record?.wrong.length ?? 0,
        };
      }),
  };
}

function viewFor(state: MindReaderState, playerId: string): MindReaderView {
  const player = state.players.find((p) => p.id === playerId);
  const standings = standingsOf(state);
  return {
    game: "mind-reader",
    rounds: state.secrets.length,
    topic: state.settings.topic,
    clueMs: clueMsOf(state),
    maxWrong: MIND_READER_MAX_WRONG,
    stage: stageFor(state, player),
    mine:
      player && !player.left && state.finishedAt === null ? recordOf(player, state.round) : null,
    me: standings.find((s) => s.playerId === playerId) ?? null,
    standings,
    playerCount: state.players.length,
    final: state.finishedAt !== null,
  };
}

function withRecord(state: MindReaderState, playerId: string, record: MindReaderRecord) {
  return {
    ...state,
    players: state.players.map((p) => {
      if (p.id !== playerId) return p;
      const records = [...p.records];
      records[state.round] = record;
      return { ...p, records };
    }),
  };
}

export const mindReaderGame: GameModule<
  MindReaderSettings,
  MindReaderSecret[],
  MindReaderState,
  MindReaderAction,
  MindReaderView
> = {
  id: "mind-reader",
  name: "Mind Reader",
  minPlayers: 1,
  maxPlayers: 20,
  settingsSchema: mindReaderSettingsSchema,
  defaultSettings: DEFAULT_MIND_READER_SETTINGS,
  actionSchema: mindReaderActionSchema,

  contentNeeded: (settings) => ({
    kind: "mind-reader-secrets",
    topic: settings.topic,
    levels: mindReaderLevels(settings),
  }),

  setup({ settings, players, content, now }) {
    const secrets = content.filter((s) => s.clues.length === MIND_READER_CLUES);
    const state: MindReaderState = {
      settings,
      secrets,
      players: players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        left: false,
        inFrom: 0,
        records: secrets.map(() => null),
      })),
      round: 0,
      phase: "countdown",
      startsAt: 0,
      shown: 0,
      endsAt: 0,
      resultEndsAt: null,
      firstSolver: null,
      finishedAt: secrets.length === 0 ? now : null,
    };
    return beginRound(state, 0, now + MIND_READER_COUNTDOWN_MS);
  },

  typedText: (action) => action.text.trim(),

  onAction(state, playerId, action, now) {
    if (state.finishedAt !== null) return reject("The game is over.");
    const player = state.players.find((p) => p.id === playerId);
    if (!player || player.left) return reject("You're watching this game.");
    if (player.inFrom > state.round) return reject("You're in from the next round.");
    if (action.round !== state.round || state.phase !== "clues") {
      return reject("That round is over.");
    }
    const record = recordOf(player, state.round) ?? emptyRecord();
    if (record.clue !== null) return reject("You've got it already.");
    if (record.wrong.length >= MIND_READER_MAX_WRONG) return reject("You're out of guesses.");
    const text = action.text.trim().replace(/\s+/g, " ");
    const key = answerKey(text);
    if (key.length === 0) return reject("Type a guess.");
    if (record.wrong.some((w) => answerKey(w) === key)) return reject("You've tried that.");

    // Credited when the player's screen says, within what the server's clock allows.
    const serverMs = Math.max(0, now - state.startsAt);
    const usedMs = Math.min(
      Math.max(action.clientElapsedMs, serverMs - MIND_READER_ALLOWANCE_MS),
      serverMs,
    );
    const secret = state.secrets[state.round]!;
    let next: MindReaderState;
    if (matchesAnswer(text, [secret.answer, ...secret.aliases])) {
      const clueMs = clueMsOf(state);
      const clue = Math.min(MIND_READER_CLUES, Math.floor(usedMs / clueMs) + 1);
      const window = clue === MIND_READER_CLUES ? 2 * clueMs : clueMs;
      const others = state.players.some((p) => p.id !== playerId && inRound(p, state.round));
      const first = others && state.firstSolver === null;
      const points =
        mindReaderPoints(clue, usedMs - (clue - 1) * clueMs, window, record.wrong.length) +
        (first ? MIND_READER_FIRST_BONUS : 0);
      next = {
        ...withRecord(state, playerId, { ...record, clue, usedMs, points, first }),
        firstSolver: first ? playerId : state.firstSolver,
      };
    } else {
      next = withRecord(state, playerId, { ...record, wrong: [...record.wrong, text] });
    }
    return allDone(next) ? startResult(next, now) : next;
  },

  onPlayerJoined(state, player) {
    if (state.finishedAt !== null) return state;
    const known = state.players.find((p) => p.id === player.id);
    if (known) {
      // Back after leaving: their rounds are kept, and they carry on with this one if it's open.
      if (!known.left) return state;
      return {
        ...state,
        players: state.players.map((p) => (p.id === player.id ? { ...p, left: false } : p)),
      };
    }
    // In the countdown a newcomer is straight in; mid-round, they wait for the next one.
    const joined: MindReaderPlayer = {
      id: player.id,
      nickname: player.nickname,
      left: false,
      inFrom: state.phase === "countdown" ? state.round : state.round + 1,
      records: state.secrets.map(() => null),
    };
    return { ...state, players: [...state.players, joined] };
  },

  onPlayerLeft(state, playerId, now) {
    const players = state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p));
    const next: MindReaderState = { ...state, players };
    if (next.finishedAt !== null) return next;
    if (active(next).length === 0) return { ...next, finishedAt: now };
    // The round can still end on everyone else.
    if (next.phase === "clues" && allDone(next)) return startResult(next, now);
    return next;
  },

  tick(state, now) {
    if (state.finishedAt !== null) return state;
    if (state.phase === "countdown") {
      if (now < state.startsAt) return state;
      return { ...state, phase: "clues", shown: cluesAt(state, now) };
    }
    if (state.phase === "clues") {
      if (now >= state.endsAt || allDone(state)) return startResult(state, now);
      const shown = cluesAt(state, now);
      return shown === state.shown ? state : { ...state, shown };
    }
    if (state.resultEndsAt === null || now < state.resultEndsAt) return state;
    const next = state.round + 1;
    if (next >= state.secrets.length) return { ...state, finishedAt: now, resultEndsAt: null };
    return beginRound(state, next, now);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    if (state.phase === "countdown") return state.startsAt;
    if (state.phase === "clues") {
      return state.shown < MIND_READER_CLUES
        ? Math.min(state.startsAt + state.shown * clueMsOf(state), state.endsAt)
        : state.endsAt;
    }
    return state.resultEndsAt;
  },

  isFinished: (state) => state.finishedAt !== null,

  summarize(state): GameSummary {
    const stayed = standingsOf(state).filter((s) => !s.left);
    return {
      category: state.settings.topic,
      difficulty: state.settings.level,
      mode: null,
      rounds: state.secrets.length,
      players: stayed.map((s, i) => ({
        playerId: s.playerId,
        placing: i + 1,
        score: s.points,
        correct: s.solved,
      })),
    };
  },

  viewFor,
};
