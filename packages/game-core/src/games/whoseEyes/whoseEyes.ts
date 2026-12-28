import { z } from "zod";
import { creditedElapsed } from "../quiz/scoring";
import type { GameModule, Rejection } from "../types";
import { editDistance, matchesAnswer, typoAllowance } from "../answers";
import {
  DEFAULT_WHOSE_EYES_SETTINGS,
  WHOSE_EYES_UNSET_DIFFICULTY,
  whoseEyesCategories,
  whoseEyesSettingsSchema,
  type WhoseEyesContentRequest,
  type WhoseEyesCredit,
  type WhoseEyesDifficulty,
  type WhoseEyesDifficultyChoice,
  type WhoseEyesMode,
  type WhoseEyesPerson,
  type WhoseEyesSettings,
  type WhoseEyesTopic,
} from "./settings";

/**
 * Whose Eyes?: everyone sees the same strip of a famous person's eyes, cut from a photo, and
 * races to type who it is. Classic scores everyone who names them, more the faster they typed
 * it; Speed gives the round to the first right answer, as on the talk show, and ends it there.
 * Then the reveal: the whole photo, the name, and who got it, for a few seconds or until everyone
 * has skipped it.
 *
 * Before the reveal no one is sent the name or the whole photo, only the eyes, and only who has
 * got it, never what anyone typed.
 */

/** "Get ready" before each pair of eyes, the same moment for everyone. */
export const WHOSE_EYES_INTRO_MS = 3000;
/** How long the whole photo and the name stay up, unless everyone skips on sooner. */
export const WHOSE_EYES_REVEAL_MS = 6000;
/** A right answer: the whole window scores the floor, an instant one the top. */
export const WHOSE_EYES_POINTS_MIN = 500;
export const WHOSE_EYES_POINTS_MAX = 1000;
/** Wrong names a player may type in one round before they're out of it. */
export const WHOSE_EYES_MAX_TRIES = 3;
export const WHOSE_EYES_GUESS_MAX_LENGTH = 60;

export const whoseEyesActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("guess"),
    text: z.string().trim().min(1).max(WHOSE_EYES_GUESS_MAX_LENGTH),
    /** Milliseconds from the eyes appearing to the guess, measured on the player's screen. */
    clientElapsedMs: z.number(),
  }),
  /** Skips the rest of this round's reveal; the next round starts once everyone has. */
  z.object({ type: z.literal("skip"), round: z.number().int().min(0) }),
]);

export type WhoseEyesAction = z.infer<typeof whoseEyesActionSchema>;

/** One player's go at a round. */
export interface WhoseEyesAttempt {
  /** Wrong names typed, oldest first. */
  misses: string[];
  /** How long the right answer took on their screen, as credited; null until they get it. */
  solvedMs: number | null;
}

export interface WhoseEyesRound {
  person: WhoseEyesPerson;
  /** Everyone's go so far, by player id. Never sent to anyone else. */
  attempts: Record<string, WhoseEyesAttempt>;
  /** Who got it, in the order the server heard them. */
  solvedOrder: string[];
  /** Set once the round is over. */
  over: boolean;
  /** Who was taking part when the round ended. */
  players: string[];
  /** What the round scored, by player id, once it is over. */
  points: Record<string, number>;
  /** Who has skipped the reveal. Not there until someone does. */
  skipped?: string[];
}

interface WhoseEyesPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** The first round this player takes part in. Late joiners start on the next round. */
  inFrom: number;
}

export interface WhoseEyesState {
  settings: WhoseEyesSettings;
  players: WhoseEyesPlayer[];
  people: WhoseEyesPerson[];
  /** Rounds started so far; the last one is the current round. */
  history: WhoseEyesRound[];
  phase: "intro" | "answer" | "reveal";
  /** When the eyes appear. */
  answerStartsAt: number;
  /** When time runs out. */
  answerEndsAt: number;
  /** When the reveal moves on. Null outside the reveal. */
  revealEndsAt: number | null;
  finishedAt: number | null;
}

export interface WhoseEyesStanding {
  playerId: string;
  nickname: string;
  rank: number;
  points: number;
  /** Famous people named. */
  correct: number;
  /** Rounds won outright: first to name them. */
  firsts: number;
  /** Rounds played, of those that are over. */
  played: number;
  /** Time spent on rounds (the whole window for one not named), for drawing ties apart. */
  totalMs: number;
  /** The fastest right answer, in ms, or null. */
  bestMs: number | null;
  left: boolean;
}

/** One player's round as the reveal shows it. */
export interface WhoseEyesResult {
  playerId: string;
  correct: boolean;
  usedMs: number | null;
  points: number;
}

export type WhoseEyesRole = "player" | "spectator";

export type WhoseEyesStage =
  /** Get ready. The eyes ride along so every screen has them loaded by `startsAt`. */
  | {
      kind: "intro" | "answer";
      round: number;
      /** The category of whoever it is, as a hint. */
      category: WhoseEyesTopic;
      /** How hard this round's person is to name. */
      difficulty?: WhoseEyesDifficulty;
      role: WhoseEyesRole;
      eyes: string;
      startsAt: number;
      deadline: number;
      participants: string[];
      /** Who has named them so far. Never what anyone typed. */
      solved: string[];
      /** Who has used up their tries without naming them. */
      out: string[];
    }
  | {
      kind: "reveal";
      round: number;
      role: WhoseEyesRole;
      name: string;
      eyes: string;
      photo: string;
      credit: WhoseEyesCredit;
      results: WhoseEyesResult[];
      /** The first to name them, or null if nobody did. */
      firstId: string | null;
      /** Who has skipped on to the next round, which starts once everyone has. */
      skipped: string[];
      endsAt: number;
    }
  | { kind: "done" };

/** One round's face, for the results: everyone sees them all once the game is over. */
export interface WhoseEyesRecap {
  name: string;
  eyes: string;
  photo: string;
  credit: WhoseEyesCredit;
  firstId: string | null;
  /** How it went for this player; null if they weren't in that round. */
  mine: { correct: boolean; points: number } | null;
}

export interface WhoseEyesView {
  game: "whose-eyes";
  mode: WhoseEyesMode;
  /** The categories being played; none is a mixture of them all. */
  categories: string[];
  difficulty: WhoseEyesDifficultyChoice;
  rounds: number;
  answerMs: number;
  maxTries: number;
  stage: WhoseEyesStage;
  /** This player's own go at the current round. */
  mine: (WhoseEyesAttempt & { points: number | null }) | null;
  me: WhoseEyesStanding | null;
  standings: WhoseEyesStanding[];
  playerCount: number;
  final: boolean;
  /** Every round's face, once the game is over; null until then. */
  recap: WhoseEyesRecap[] | null;
}

/** Words that never identify someone on their own when guessing part of a name. */
const PARTIAL_SKIP_WORDS = new Set([
  "the",
  "and",
  "for",
  "mrs",
  "miss",
  "sir",
  "iii",
  "sen",
  "hon",
  "rev",
  "prof",
  "gen",
  "capt",
  "gov",
  "pres",
  "boy",
  "man",
  "guy",
  "girl",
  "lady",
  "lord",
  "king",
  "queen",
  "chief",
  "mayor",
  "saint",
  "little",
  "lil",
  "big",
  "young",
  "baby",
  "real",
  "official",
]);

function nameWords(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function isSubstantiveWord(word: string): boolean {
  return word.length >= 3 && !PARTIAL_SKIP_WORDS.has(word);
}

function matchesWord(guess: string, target: string): boolean {
  if (guess === target) return true;
  const allowed = typoAllowance(target.length);
  return allowed > 0 && editDistance(guess, target, allowed) <= allowed;
}

/**
 * Whether a typed guess names a Whose Eyes? person: either a full match against any of their
 * listed names (via `matchesAnswer`), or any name/words included in one of their listed names or
 * nicknames (e.g. "Combs" or "Sean Combs" for "Sean Combs III", or "Diddy" for "P Diddy"), while
 * refusing bare initials, titles and filler words on their own.
 */
export function matchesWhoseEyesAnswer(guess: string, accepted: readonly string[]): boolean {
  if (matchesAnswer(guess, accepted)) return true;
  const guessWords = nameWords(guess);
  if (guessWords.length === 0) return false;
  const guessKey = guessWords.join("");
  return accepted.some((answer) => {
    const targetWords = nameWords(answer);
    if (targetWords.length === 0) return false;
    // Every guessed word matches a distinct word in this name, with at least one substantive name.
    if (guessWords.length <= targetWords.length) {
      const used = new Set<number>();
      let hasSubstantive = false;
      const allMatch = guessWords.every((gw) => {
        let idx = targetWords.findIndex((tw, i) => !used.has(i) && gw === tw);
        if (idx === -1) idx = targetWords.findIndex((tw, i) => !used.has(i) && matchesWord(gw, tw));
        if (idx === -1) return false;
        used.add(idx);
        if (isSubstantiveWord(targetWords[idx]!)) hasSubstantive = true;
        return true;
      });
      if (allMatch && hasSubstantive) return true;
    }
    // Single-word guess running two or more consecutive words together (e.g. "seancombs").
    if (guessWords.length === 1 && targetWords.length >= 2) {
      for (let start = 0; start < targetWords.length; start++) {
        let joined = targetWords[start]!;
        let hasSubstantive = isSubstantiveWord(targetWords[start]!);
        for (let end = start + 1; end < targetWords.length; end++) {
          joined += targetWords[end]!;
          if (isSubstantiveWord(targetWords[end]!)) hasSubstantive = true;
          if (hasSubstantive && matchesWord(guessKey, joined)) return true;
        }
      }
    }
    return false;
  });
}

const reject = (message: string): Rejection => ({ rejected: message });

// Players and rounds -----------------------------------------------------------------------

const active = (state: WhoseEyesState) => state.players.filter((p) => !p.left);

const inRound = (p: WhoseEyesPlayer, round: number) => !p.left && p.inFrom <= round;

const currentRound = (state: WhoseEyesState): WhoseEyesRound => state.history.at(-1)!;

const roundCount = (state: WhoseEyesState) => Math.min(state.settings.rounds, state.people.length);

const answerMsOf = (state: WhoseEyesState) => state.settings.answerSeconds * 1000;

function participants(state: WhoseEyesState): string[] {
  const round = state.history.length - 1;
  return state.players.filter((p) => inRound(p, round)).map((p) => p.id);
}

const isOut = (attempt: WhoseEyesAttempt | undefined) =>
  !!attempt && attempt.solvedMs === null && attempt.misses.length >= WHOSE_EYES_MAX_TRIES;

/**
 * Whether the round can end before time runs out: in Speed once someone has named them, and
 * in either mode once everyone taking part has named them or run out of tries.
 */
function settled(state: WhoseEyesState): boolean {
  const round = currentRound(state);
  if (state.settings.mode === "speed" && round.solvedOrder.length > 0) return true;
  const taking = participants(state);
  return (
    taking.length > 0 &&
    taking.every((id) => round.attempts[id]?.solvedMs != null || isOut(round.attempts[id]))
  );
}

function beginRound(state: WhoseEyesState, round: number, now: number): WhoseEyesState {
  // Only show the 3-second countdown before the first round; later rounds open straight away.
  const first = round === 0;
  const answerStartsAt = first ? now + WHOSE_EYES_INTRO_MS : now;
  return {
    ...state,
    history: [
      ...state.history,
      {
        person: state.people[round]!,
        attempts: {},
        solvedOrder: [],
        over: false,
        players: [],
        points: {},
      },
    ],
    phase: first ? "intro" : "answer",
    answerStartsAt,
    answerEndsAt: answerStartsAt + answerMsOf(state),
    revealEndsAt: null,
  };
}

/** A right answer scores more the faster it came. */
export function whoseEyesPoints(usedMs: number, answerMs: number): number {
  const speed = 1 - Math.min(Math.max(usedMs / answerMs, 0), 1);
  return Math.round(
    WHOSE_EYES_POINTS_MIN + (WHOSE_EYES_POINTS_MAX - WHOSE_EYES_POINTS_MIN) * speed,
  );
}

/** Ends the round: scores it and opens the reveal. */
function resolve(state: WhoseEyesState, now: number): WhoseEyesState {
  const round = currentRound(state);
  const index = state.history.length - 1;
  // Everyone who was taking part: those still in the round, and anyone who had a go and left.
  const players = state.players
    .filter((p) => inRound(p, index) || p.id in round.attempts)
    .map((p) => p.id);
  // Speed: only the first scores. Classic: everyone who named them.
  const scorers =
    state.settings.mode === "speed" ? round.solvedOrder.slice(0, 1) : round.solvedOrder;
  const points: Record<string, number> = {};
  for (const id of scorers) {
    points[id] = whoseEyesPoints(round.attempts[id]!.solvedMs!, answerMsOf(state));
  }
  return {
    ...state,
    history: [...state.history.slice(0, -1), { ...round, over: true, players, points }],
    phase: "reveal",
    revealEndsAt: now + WHOSE_EYES_REVEAL_MS,
  };
}

/** Leaves the reveal, for the next round or the results. */
function moveOn(state: WhoseEyesState, now: number): WhoseEyesState {
  const next = state.history.length;
  if (next >= roundCount(state)) return { ...state, finishedAt: now, revealEndsAt: null };
  return beginRound(state, next, now);
}

/** Whether everyone still here has skipped the reveal. */
const allSkipped = (state: WhoseEyesState) =>
  state.phase === "reveal" &&
  active(state).every((p) => currentRound(state).skipped?.includes(p.id));

const nobodyLeft = (state: WhoseEyesState) => active(state).length === 0;

// Standings ----------------------------------------------------------------------------------

export function standingsOf(state: WhoseEyesState): WhoseEyesStanding[] {
  const answerMs = answerMsOf(state);
  const totals = new Map(
    state.players.map((p) => [
      p.id,
      {
        points: 0,
        correct: 0,
        firsts: 0,
        played: 0,
        totalMs: 0,
        bestMs: null as number | null,
      },
    ]),
  );
  for (const round of state.history) {
    if (!round.over) continue;
    for (const id of round.players) {
      const total = totals.get(id)!;
      const solvedMs = round.attempts[id]?.solvedMs ?? null;
      total.played++;
      total.points += round.points[id] ?? 0;
      total.totalMs += solvedMs ?? answerMs;
      if (solvedMs !== null) {
        total.correct++;
        total.bestMs = total.bestMs === null ? solvedMs : Math.min(total.bestMs, solvedMs);
      }
      if (round.solvedOrder[0] === id) total.firsts++;
    }
  }
  const rows = [...state.players].sort((a, b) => {
    const ta = totals.get(a.id)!;
    const tb = totals.get(b.id)!;
    return (
      Number(a.left) - Number(b.left) ||
      tb.points - ta.points ||
      tb.correct - ta.correct ||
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

// Views --------------------------------------------------------------------------------------

/** Everyone's go at a round that's over: whether they got it, how fast, and what it scored. */
const resultsOf = (round: WhoseEyesRound): WhoseEyesResult[] =>
  round.players.map((id) => {
    const solvedMs = round.attempts[id]?.solvedMs ?? null;
    return {
      playerId: id,
      correct: solvedMs !== null,
      usedMs: solvedMs,
      points: round.points[id] ?? 0,
    };
  });

/** Every round's face and how it went for this player, for the results. */
function recapFor(state: WhoseEyesState, playerId: string): WhoseEyesRecap[] {
  return state.history
    .filter((round) => round.over)
    .map((round) => ({
      name: round.person.name,
      eyes: round.person.eyes,
      photo: round.person.photo,
      credit: round.person.credit,
      firstId: round.solvedOrder[0] ?? null,
      mine: round.players.includes(playerId)
        ? {
            correct: round.attempts[playerId]?.solvedMs != null,
            points: round.points[playerId] ?? 0,
          }
        : null,
    }));
}

function stageFor(state: WhoseEyesState, playerId: string): WhoseEyesStage {
  const round = state.history.at(-1);
  if (state.finishedAt !== null || !round) return { kind: "done" };
  const index = state.history.length - 1;
  const player = state.players.find((p) => p.id === playerId);

  if (state.phase === "reveal") {
    const results = resultsOf(round);
    const role = round.players.includes(playerId) ? "player" : "spectator";
    const firstId = round.solvedOrder[0] ?? null;
    return {
      kind: "reveal",
      round: index,
      role,
      name: round.person.name,
      eyes: round.person.eyes,
      photo: round.person.photo,
      credit: round.person.credit,
      results,
      firstId,
      skipped: round.skipped ?? [],
      endsAt: state.revealEndsAt ?? 0,
    };
  }

  // Before the reveal: the eyes and who has got them. Never the name, the photo or a guess.
  const taking = participants(state);
  return {
    kind: state.phase,
    round: index,
    role: player && inRound(player, index) ? "player" : "spectator",
    eyes: round.person.eyes,
    category: round.person.topic,
    difficulty: round.person.difficulty ?? WHOSE_EYES_UNSET_DIFFICULTY,
    startsAt: state.answerStartsAt,
    deadline: state.answerEndsAt,
    participants: taking,
    solved: round.solvedOrder.filter((id) => taking.includes(id)),
    out: taking.filter((id) => isOut(round.attempts[id])),
  };
}

function viewFor(state: WhoseEyesState, playerId: string): WhoseEyesView {
  const standings = standingsOf(state);
  const round = state.history.at(-1);
  const attempt = state.finishedAt === null ? round?.attempts[playerId] : undefined;
  return {
    game: "whose-eyes",
    mode: state.settings.mode,
    categories: whoseEyesCategories(state.settings),
    // A game from before there were difficulties has none.
    difficulty: state.settings.difficulty ?? "auto",
    rounds: roundCount(state),
    answerMs: answerMsOf(state),
    maxTries: WHOSE_EYES_MAX_TRIES,
    stage: stageFor(state, playerId),
    mine: attempt
      ? {
          ...attempt,
          // What it scored, once the round is over and has been scored.
          points: round!.over ? (round!.points[playerId] ?? 0) : null,
        }
      : null,
    me: standings.find((s) => s.playerId === playerId) ?? null,
    standings,
    playerCount: state.players.length,
    final: state.finishedAt !== null,
    recap: state.finishedAt !== null ? recapFor(state, playerId) : null,
  };
}

// Module -------------------------------------------------------------------------------------

export const whoseEyesGame: GameModule<
  WhoseEyesSettings,
  unknown,
  WhoseEyesState,
  WhoseEyesAction,
  WhoseEyesView
> = {
  id: "whose-eyes",
  name: "Whose Eyes?",
  minPlayers: 1,
  maxPlayers: 20,
  settingsSchema: whoseEyesSettingsSchema,
  defaultSettings: DEFAULT_WHOSE_EYES_SETTINGS,
  actionSchema: whoseEyesActionSchema,

  contentNeeded: (settings): WhoseEyesContentRequest => ({
    kind: "whose-eyes-people",
    categories: whoseEyesCategories(settings),
    difficulty: settings.difficulty ?? "auto",
    count: settings.rounds,
  }),

  setup({ settings, players, content, now }) {
    const people = (content as WhoseEyesPerson[]).slice(0, settings.rounds);
    const state: WhoseEyesState = {
      settings,
      players: players.map((p) => ({ id: p.id, nickname: p.nickname, left: false, inFrom: 0 })),
      people,
      history: [],
      phase: "intro",
      answerStartsAt: 0,
      answerEndsAt: 0,
      revealEndsAt: null,
      finishedAt: null,
    };
    if (people.length === 0 || nobodyLeft(state)) return { ...state, finishedAt: now };
    return beginRound(state, 0, now);
  },

  onAction(state, playerId, action, now) {
    if (state.finishedAt !== null) return reject("The game is over.");
    const player = state.players.find((p) => p.id === playerId);
    if (!player || player.left) return reject("You're watching this game.");
    const index = state.history.length - 1;
    if (action.type === "skip") {
      const round = currentRound(state);
      // One that arrives after the round has moved on has nothing left to do.
      if (state.phase !== "reveal" || action.round !== index || round.skipped?.includes(playerId)) {
        return state;
      }
      const skipped = [...(round.skipped ?? []), playerId];
      const updated: WhoseEyesState = {
        ...state,
        history: [...state.history.slice(0, -1), { ...round, skipped }],
      };
      return allSkipped(updated) ? moveOn(updated, now) : updated;
    }
    if (player.inFrom > index) return reject("You're in from the next round.");
    if (state.phase !== "answer") return reject("Answers aren't open.");
    const round = currentRound(state);
    const attempt = round.attempts[playerId] ?? { misses: [], solvedMs: null };
    if (attempt.solvedMs !== null) return reject("You've already got this one.");
    if (isOut(attempt)) return reject("You're out of tries for this one.");

    const text = action.text.trim();
    let next: WhoseEyesRound;
    if (matchesWhoseEyesAnswer(text, round.person.answers)) {
      const solvedMs = creditedElapsed(
        action.clientElapsedMs,
        now - state.answerStartsAt,
        answerMsOf(state),
      );
      next = {
        ...round,
        attempts: { ...round.attempts, [playerId]: { ...attempt, solvedMs } },
        solvedOrder: [...round.solvedOrder, playerId],
      };
    } else {
      next = {
        ...round,
        attempts: {
          ...round.attempts,
          [playerId]: { ...attempt, misses: [...attempt.misses, text] },
        },
      };
    }
    const updated: WhoseEyesState = { ...state, history: [...state.history.slice(0, -1), next] };
    return settled(updated) ? resolve(updated, now) : updated;
  },

  onPlayerJoined(state, player) {
    if (state.finishedAt !== null) return state;
    const known = state.players.find((p) => p.id === player.id);
    if (known) {
      if (!known.left) return state;
      return {
        ...state,
        players: state.players.map((p) => (p.id === player.id ? { ...p, left: false } : p)),
      };
    }
    // In the intro a newcomer is straight in; once the eyes are up they wait for the next round.
    const round = state.history.length - 1;
    const joined: WhoseEyesPlayer = {
      id: player.id,
      nickname: player.nickname,
      left: false,
      inFrom: state.phase === "intro" ? round : round + 1,
    };
    return { ...state, players: [...state.players, joined] };
  },

  onPlayerLeft(state, playerId, now) {
    if (state.finishedAt !== null) return state;
    if (!state.players.some((p) => p.id === playerId && !p.left)) return state;
    const players = state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p));
    const next: WhoseEyesState = { ...state, players };
    if (nobodyLeft(next)) return { ...next, finishedAt: now, revealEndsAt: null };
    if (next.phase === "answer" && settled(next)) return resolve(next, now);
    if (allSkipped(next)) return moveOn(next, now);
    return next;
  },

  tick(state, now) {
    if (state.finishedAt !== null) return state;
    if (state.phase === "intro") {
      if (now < state.answerStartsAt) return state;
      const open: WhoseEyesState = { ...state, phase: "answer" };
      return now >= state.answerEndsAt ? resolve(open, now) : open;
    }
    if (state.phase === "answer") {
      if (now < state.answerEndsAt && !settled(state)) return state;
      return resolve(state, now);
    }
    if (state.revealEndsAt === null || now < state.revealEndsAt) return state;
    return moveOn(state, now);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    if (state.phase === "intro") return state.answerStartsAt;
    if (state.phase === "answer") return state.answerEndsAt;
    return state.revealEndsAt;
  },

  isFinished: (state) => state.finishedAt !== null,

  summarize(state) {
    const stayed = standingsOf(state).filter((s) => !s.left);
    const categories = whoseEyesCategories(state.settings);
    return {
      category: categories.length === 1 ? categories[0]! : "mixed",
      difficulty: null,
      mode: state.settings.mode,
      rounds: state.history.filter((r) => r.over).length,
      players: stayed.map((s, i) => ({
        playerId: s.playerId,
        placing: i + 1,
        score: s.points,
        correct: s.correct,
        bestMs: s.bestMs,
      })),
    };
  },

  viewFor,
};
