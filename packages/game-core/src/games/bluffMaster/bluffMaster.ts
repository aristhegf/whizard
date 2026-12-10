import { z } from "zod";
import { seededRng, shuffled } from "../../random";
import { creditedElapsed } from "../quiz/scoring";
import type { GameModule, GamePlayer, Rejection } from "../types";
import {
  BLUFF_OWN_MIN_PLAYERS,
  BLUFF_STATEMENT_MAX,
  BLUFF_STATEMENT_MIN,
  DEFAULT_BLUFF_SETTINGS,
  bluffSettingsSchema,
  type BluffContentRequest,
  type BluffMode,
  type BluffSet,
  type BluffSettings,
} from "./settings";

/**
 * Bluff Master: two truths and a lie. Three statements come up and everyone picks the lie
 * against the same server-timed clock; the reveal shows the lie, what's really so, why the
 * truths are true, and who picked what.
 *
 * Classic takes its sets from the content bank (and works alone). In Your Own, players take
 * turns as the bluffer: they type two true things and one lie about themselves (checked against
 * the blocked words), the server shuffles them, and everyone else votes. The bluffer scores for
 * every player fooled; voters score for spotting the lie, more the faster.
 *
 * The lie never leaves the server before the reveal, except to the bluffer who wrote it.
 */

/** "Get ready" before the first round. */
export const BLUFF_COUNTDOWN_MS = 3000;
/** How long the answer, the notes and everyone's picks stay up. */
export const BLUFF_REVEAL_MS = 8000;
/** A round the bluffer didn't write in time, or left: a short note, then on. */
export const BLUFF_VOID_MS = 3000;
/** Spotting the lie: the whole window scores the floor, an instant pick the top. */
export const BLUFF_POINTS_MIN = 500;
export const BLUFF_POINTS_MAX = 1000;
/** What the bluffer scores for each player who picked a truth. */
export const BLUFF_FOOLED_POINTS = 500;

const statementText = z
  .string()
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(BLUFF_STATEMENT_MIN).max(BLUFF_STATEMENT_MAX));

export const bluffActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("pick"),
    round: z.number().int().min(0),
    /** The statement picked as the lie, by its place on screen (0 to 2). */
    choice: z.number().int().min(0).max(2),
    clientElapsedMs: z.number().min(0),
  }),
  z.object({
    type: z.literal("write"),
    round: z.number().int().min(0),
    truths: z.tuple([statementText, statementText]),
    lie: statementText,
  }),
]);

export type BluffAction = z.infer<typeof bluffActionSchema>;

/** One round's three statements in the order everyone sees them. */
export interface BluffRound {
  /** The bank set's id in Classic; null in Your Own. */
  setId: string | null;
  /** Your Own: whose turn it is to bluff. */
  blufferId: string | null;
  /** Null until the bluffer has written them (Your Own). */
  statements: string[] | null;
  /** Where the lie is among `statements`. */
  lie: number;
  /** Classic: a line on each statement, in the same order. */
  notes: string[] | null;
  source: string | null;
  /** The bluffer didn't write in time, or left: nobody scores. */
  void: boolean;
}

export interface BluffPickRecord {
  choice: number;
  correct: boolean;
  usedMs: number;
  points: number;
}

interface BluffPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** The first round this player plays in. */
  inFrom: number;
  /** Picks by round index. */
  picks: (BluffPickRecord | null)[];
}

export interface BluffState {
  settings: BluffSettings;
  mode: BluffMode;
  /** For shuffling a bluffer's statements. */
  seed: number;
  rounds: BluffRound[];
  round: number;
  /** Your Own's writing, the pick, or the reveal. */
  phase: "write" | "pick" | "reveal";
  /** When the current phase's clock started (the pick: when it opens). */
  startsAt: number;
  deadline: number;
  /** When the reveal moves on. Null outside the reveal. */
  revealEndsAt: number | null;
  players: BluffPlayer[];
  finishedAt: number | null;
}

export interface BluffStanding {
  playerId: string;
  nickname: string;
  /** Equal points share a rank. */
  rank: number;
  points: number;
  /** Lies spotted. */
  spotted: number;
  /** Players fooled as the bluffer. */
  fooled: number;
  left: boolean;
}

export interface BluffVote {
  playerId: string;
  choice: number;
  correct: boolean;
  points: number;
}

export type BluffStage =
  | {
      kind: "write";
      round: number;
      blufferId: string;
      /** Whether this player is the one writing. */
      mine: boolean;
      deadline: number;
    }
  | {
      kind: "pick";
      round: number;
      blufferId: string | null;
      statements: string[];
      /** Only for the bluffer, who wrote it: where their lie is. */
      myLie: number | null;
      startsAt: number;
      deadline: number;
      /** Who has picked so far: never what. */
      picked: string[];
      voters: number;
    }
  | {
      kind: "reveal";
      round: number;
      blufferId: string | null;
      statements: string[];
      lie: number;
      notes: string[] | null;
      source: string | null;
      votes: BluffVote[];
      /** What the bluffer scored this round. */
      blufferPoints: number;
      endsAt: number;
    }
  | { kind: "void"; round: number; blufferId: string | null; endsAt: number }
  | { kind: "queued" }
  | { kind: "watching" }
  | { kind: "done" };

export interface BluffView {
  game: "bluff-master";
  mode: BluffMode;
  rounds: number;
  pickMs: number;
  stage: BluffStage;
  myPick: BluffPickRecord | null;
  me: BluffStanding | null;
  standings: BluffStanding[];
  playerCount: number;
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });
const pickMs = (state: BluffState) => state.settings.pickSeconds * 1000;
const current = (state: BluffState) => state.rounds[state.round]!;

const pickOf = (p: BluffPlayer, round: number) => p.picks[round] ?? null;

/** Everyone in this round who votes: in the game, joined in time, and not the bluffer. */
function voters(state: BluffState): BluffPlayer[] {
  const round = current(state);
  return state.players.filter(
    (p) => !p.left && p.inFrom <= state.round && p.id !== round.blufferId,
  );
}

const allPicked = (state: BluffState) => voters(state).every((p) => !!pickOf(p, state.round));

function withPick(p: BluffPlayer, round: number, pick: BluffPickRecord): BluffPlayer {
  const picks = [...p.picks];
  picks[round] = pick;
  return { ...p, picks };
}

function openPick(state: BluffState, startsAt: number): BluffState {
  return {
    ...state,
    phase: "pick",
    startsAt,
    deadline: startsAt + pickMs(state),
    revealEndsAt: null,
  };
}

function beginRound(state: BluffState, round: number, at: number): BluffState {
  const next = { ...state, round };
  if (state.mode === "own") {
    return {
      ...next,
      phase: "write",
      startsAt: at,
      deadline: at + state.settings.writeSeconds * 1000,
      revealEndsAt: null,
    };
  }
  return openPick(next, at);
}

function voidRound(state: BluffState, at: number): BluffState {
  const rounds = state.rounds.map((r, i) => (i === state.round ? { ...r, void: true } : r));
  return { ...state, rounds, phase: "reveal", revealEndsAt: at + BLUFF_VOID_MS };
}

function startReveal(state: BluffState, at: number): BluffState {
  return { ...state, phase: "reveal", revealEndsAt: at + BLUFF_REVEAL_MS };
}

const activeCount = (state: BluffState) => state.players.filter((p) => !p.left).length;

/** Your Own stops once there's nobody left to fool. */
function tooFew(state: BluffState): boolean {
  return state.mode === "own" ? activeCount(state) < 2 : activeCount(state) === 0;
}

function fooledIn(state: BluffState, roundIndex: number): number {
  const round = state.rounds[roundIndex]!;
  if (round.void || !round.blufferId) return 0;
  return state.players.filter((p) => {
    const pick = pickOf(p, roundIndex);
    return p.id !== round.blufferId && pick !== null && !pick.correct;
  }).length;
}

export function standingsOf(state: BluffState): BluffStanding[] {
  const rows = state.players.map((p) => {
    let points = 0;
    let spotted = 0;
    let fooled = 0;
    state.rounds.forEach((round, i) => {
      if (i > state.round || (i === state.round && state.phase !== "reveal")) return;
      if (round.void) return;
      const pick = pickOf(p, i);
      if (pick) {
        points += pick.points;
        if (pick.correct) spotted++;
      }
      if (round.blufferId === p.id) {
        const n = fooledIn(state, i);
        fooled += n;
        points += n * BLUFF_FOOLED_POINTS;
      }
    });
    return { playerId: p.id, nickname: p.nickname, points, spotted, fooled, left: p.left };
  });
  rows.sort(
    (a, b) =>
      Number(a.left) - Number(b.left) ||
      b.points - a.points ||
      b.spotted - a.spotted ||
      a.nickname.localeCompare(b.nickname),
  );
  return rows.map((row, i) => {
    const tied = rows.findIndex((r) => r.left === row.left && r.points === row.points);
    return { ...row, rank: (tied >= 0 ? tied : i) + 1 };
  });
}

function viewFor(state: BluffState, playerId: string): BluffView {
  const player = state.players.find((p) => p.id === playerId);
  const standings = standingsOf(state);
  const round = current(state);
  let stage: BluffStage;
  if (state.finishedAt !== null) {
    stage = { kind: "done" };
  } else if (!player || player.left) {
    stage = { kind: "watching" };
  } else if (player.inFrom > state.round) {
    stage = { kind: "queued" };
  } else if (state.phase === "write") {
    stage = {
      kind: "write",
      round: state.round,
      blufferId: round.blufferId!,
      mine: round.blufferId === playerId,
      deadline: state.deadline,
    };
  } else if (state.phase === "reveal" && round.void) {
    stage = {
      kind: "void",
      round: state.round,
      blufferId: round.blufferId,
      endsAt: state.revealEndsAt ?? 0,
    };
  } else if (state.phase === "pick") {
    stage = {
      kind: "pick",
      round: state.round,
      blufferId: round.blufferId,
      statements: round.statements!,
      myLie: round.blufferId === playerId ? round.lie : null,
      startsAt: state.startsAt,
      deadline: state.deadline,
      picked: voters(state)
        .filter((p) => !!pickOf(p, state.round))
        .map((p) => p.id),
      voters: voters(state).length,
    };
  } else {
    stage = {
      kind: "reveal",
      round: state.round,
      blufferId: round.blufferId,
      statements: round.statements!,
      lie: round.lie,
      notes: round.notes,
      source: round.source,
      votes: state.players.flatMap((p) => {
        const pick = pickOf(p, state.round);
        return pick
          ? [{ playerId: p.id, choice: pick.choice, correct: pick.correct, points: pick.points }]
          : [];
      }),
      blufferPoints: fooledIn(state, state.round) * BLUFF_FOOLED_POINTS,
      endsAt: state.revealEndsAt ?? 0,
    };
  }
  return {
    game: "bluff-master",
    mode: state.mode,
    rounds: state.rounds.length,
    pickMs: pickMs(state),
    stage,
    myPick: player && !player.left ? pickOf(player, state.round) : null,
    me: standings.find((s) => s.playerId === playerId) ?? null,
    standings,
    playerCount: state.players.length,
    final: state.finishedAt !== null,
  };
}

/** Classic's rounds: each set's three statements in an order from the seed. */
function classicRounds(sets: BluffSet[], seed: number): BluffRound[] {
  const rng = seededRng(seed);
  return sets.map((set) => {
    const items = shuffled(
      [
        { ...set.truths[0], lie: false },
        { ...set.truths[1], lie: false },
        { ...set.lie, lie: true },
      ],
      rng,
    );
    return {
      setId: set.id,
      blufferId: null,
      statements: items.map((s) => s.text),
      lie: items.findIndex((s) => s.lie),
      notes: items.map((s) => s.note),
      source: set.source,
      void: false,
    };
  });
}

/** Your Own's turns: everyone in a seed-shuffled order, as many times round as set. */
function ownRounds(players: GamePlayer[], settings: BluffSettings, seed: number): BluffRound[] {
  const order = shuffled(
    players.map((p) => p.id),
    seededRng(seed),
  );
  return Array.from({ length: settings.turnsEach }, () => order)
    .flat()
    .map((blufferId) => ({
      setId: null,
      blufferId,
      statements: null,
      lie: 0,
      notes: null,
      source: null,
      void: false,
    }));
}

export const bluffMasterGame: GameModule<
  BluffSettings,
  BluffSet[],
  BluffState,
  BluffAction,
  BluffView
> = {
  id: "bluff-master",
  name: "Bluff Master",
  minPlayers: 1,
  maxPlayers: 20,
  settingsSchema: bluffSettingsSchema,
  defaultSettings: DEFAULT_BLUFF_SETTINGS,
  actionSchema: bluffActionSchema as unknown as z.ZodType<BluffAction>,

  playersNeeded(settings) {
    return settings.mode === "own"
      ? {
          min: BLUFF_OWN_MIN_PLAYERS,
          message: `Your Own needs ${BLUFF_OWN_MIN_PLAYERS} or more players.`,
        }
      : null;
  },

  contentNeeded(settings): BluffContentRequest | null {
    return settings.mode === "classic"
      ? { kind: "bluff-sets", topic: settings.topic, count: settings.rounds }
      : null;
  },

  typedText(action) {
    return action.type === "write" ? [...action.truths, action.lie].join(" \n ") : null;
  },

  setup({ settings, players, content, seed, now }) {
    const rounds =
      settings.mode === "own" ? ownRounds(players, settings, seed) : classicRounds(content, seed);
    const state: BluffState = {
      settings,
      mode: settings.mode,
      seed,
      rounds,
      round: 0,
      phase: "pick",
      startsAt: 0,
      deadline: 0,
      revealEndsAt: null,
      players: players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        left: false,
        inFrom: 0,
        picks: [],
      })),
      finishedAt: rounds.length === 0 ? now : null,
    };
    return beginRound(state, 0, now + BLUFF_COUNTDOWN_MS);
  },

  onAction(state, playerId, action, now) {
    if (state.finishedAt !== null) return reject("The game is over.");
    const player = state.players.find((p) => p.id === playerId);
    if (!player || player.left) return reject("You're watching this game.");
    if (player.inFrom > state.round) return reject("You're in from the next round.");
    if (action.round !== state.round) return reject("That round is over.");
    const round = current(state);

    if (action.type === "write") {
      if (state.phase !== "write") return reject("The writing is over.");
      if (round.blufferId !== playerId) return reject("It's not your turn to bluff.");
      const all = [...action.truths, action.lie];
      if (new Set(all.map((s) => s.toLowerCase())).size < 3) {
        return reject("Make all three different.");
      }
      // The server shuffles them, so the lie isn't always in the same place.
      const order = shuffled([0, 1, 2], seededRng(state.seed + state.round * 7919 + 1));
      const statements = order.map((i) => all[i]!);
      const rounds = state.rounds.map((r, i) =>
        i === state.round ? { ...r, statements, lie: order.indexOf(2) } : r,
      );
      return openPick({ ...state, rounds }, now);
    }

    if (state.phase !== "pick") return reject("The picking is over.");
    if (round.blufferId === playerId) return reject("You wrote these: the others are guessing.");
    if (now < state.startsAt - 500) return reject("That round hasn't started.");
    if (pickOf(player, state.round)) return reject("You've already picked.");
    const correct = action.choice === round.lie;
    const usedMs = creditedElapsed(action.clientElapsedMs, now - state.startsAt, pickMs(state));
    const speed = 1 - usedMs / pickMs(state);
    const pick: BluffPickRecord = {
      choice: action.choice,
      correct,
      usedMs,
      points: correct
        ? BLUFF_POINTS_MIN + Math.round((BLUFF_POINTS_MAX - BLUFF_POINTS_MIN) * speed)
        : 0,
    };
    const next: BluffState = {
      ...state,
      players: state.players.map((p) => (p.id === playerId ? withPick(p, state.round, pick) : p)),
    };
    return allPicked(next) ? startReveal(next, now) : next;
  },

  onPlayerJoined(state, player, now) {
    if (state.finishedAt !== null) return state;
    const known = state.players.find((p) => p.id === player.id);
    if (known) {
      return {
        ...state,
        players: state.players.map((p) => (p.id === player.id ? { ...p, left: false } : p)),
      };
    }
    // Straight in before the first picks open; otherwise from the next round, as a voter.
    const early = state.round === 0 && state.phase !== "reveal" && now < state.startsAt;
    return {
      ...state,
      players: [
        ...state.players,
        {
          id: player.id,
          nickname: player.nickname,
          left: false,
          inFrom: early ? 0 : state.round + 1,
          picks: [],
        },
      ],
    };
  },

  onPlayerLeft(state, playerId, now) {
    const next: BluffState = {
      ...state,
      players: state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p)),
    };
    if (tooFew(next)) return { ...next, finishedAt: now };
    // The bluffer leaving mid-turn voids it.
    if (current(next).blufferId === playerId && next.phase !== "reveal") {
      return voidRound(next, now);
    }
    if (next.phase === "pick" && allPicked(next)) return startReveal(next, now);
    return next;
  },

  tick(state, now) {
    if (state.finishedAt !== null) return state;
    if (state.phase === "write") {
      return now >= state.deadline ? voidRound(state, now) : state;
    }
    if (state.phase === "pick") {
      if (now < state.startsAt) return state;
      if (now < state.deadline && !allPicked(state)) return state;
      return startReveal(state, now);
    }
    if (state.revealEndsAt === null || now < state.revealEndsAt) return state;
    const next = state.round + 1;
    if (next >= state.rounds.length) return { ...state, finishedAt: now, revealEndsAt: null };
    // Your Own skips the turns of bluffers who've left.
    let round = next;
    while (
      round < state.rounds.length &&
      state.mode === "own" &&
      state.players.find((p) => p.id === state.rounds[round]!.blufferId)?.left !== false
    ) {
      round++;
    }
    if (round >= state.rounds.length) return { ...state, finishedAt: now, revealEndsAt: null };
    return beginRound(state, round, now);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    if (state.phase === "reveal") return state.revealEndsAt;
    return state.deadline;
  },

  isFinished: (state) => state.finishedAt !== null,

  summarize(state) {
    const stayed = standingsOf(state).filter((s) => !s.left);
    return {
      category: state.mode === "classic" ? state.settings.topic : null,
      difficulty: null,
      mode: state.mode,
      rounds: state.rounds.length,
      players: stayed.map((s) => ({
        playerId: s.playerId,
        placing: s.rank,
        score: s.points,
        correct: s.spotted,
      })),
    };
  },

  viewFor,
};
