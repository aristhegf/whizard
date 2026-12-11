import { z } from "zod";
import { creditedElapsed } from "../quiz/scoring";
import type { GameModule, Rejection } from "../types";
import {
  DEFAULT_HIGHER_LOWER_SETTINGS,
  higherLowerSettingsSchema,
  type HigherLowerCard,
  type HigherLowerContentRequest,
  type HigherLowerMetric,
  type HigherLowerMode,
  type HigherLowerRound,
  type HigherLowerSettings,
} from "./settings";

/**
 * Higher or Lower: one card shows a thing and its value — Nigeria's population is 233 million —
 * and the next card's value is hidden. Does Ghana have more people, or fewer? Everyone picks
 * against the same server-timed clock, then the hidden value is revealed and that card becomes
 * the one everyone can see.
 *
 * Classic with friends plays a set number of rounds: a right pick scores more the faster it came,
 * and picks right in a row build a streak that pays a bonus; a wrong pick breaks the streak but
 * you stay in. Alone, Classic is one life: the game goes on until the first wrong pick, for the
 * longest streak. Elimination puts out everyone who picks wrong (unless nobody picked right, when
 * everyone stays), until one is left.
 *
 * The rounds come from the content bank as a chain, drawn from the room's seed; the hidden value
 * never leaves the server before the reveal.
 */

/** "Get ready" before the first round, the same moment for everyone. */
export const HIGHER_LOWER_COUNTDOWN_MS = 3000;
/** Between rounds: the revealed card slides across to become the one everyone can see. */
export const HIGHER_LOWER_NEXT_MS = 1200;
/** How long the hidden value's count-up and everyone's picks stay up. */
export const HIGHER_LOWER_REVEAL_MS = 4000;
/** A right pick: the whole window scores the floor, an instant pick the top. */
export const HIGHER_LOWER_POINTS_MIN = 500;
export const HIGHER_LOWER_POINTS_MAX = 1000;
/** Picks right in a row: every one past the second adds this much, up to the cap. */
export const HIGHER_LOWER_STREAK_STEP = 100;
export const HIGHER_LOWER_STREAK_CAP = 500;
/** How many rounds a game with no set length can run to: a solo streak, or Elimination. */
export const HIGHER_LOWER_MAX_ROUNDS = 50;
/** Picks this early are accepted, to allow for small clock differences. */
const EARLY_TOLERANCE_MS = 500;

export const higherLowerActionSchema = z.object({
  type: z.literal("pick"),
  round: z.number().int().min(0),
  pick: z.enum(["higher", "lower"]),
  /** Milliseconds from the pick opening to the tap, measured on the player's screen. */
  clientElapsedMs: z.number().min(0),
});

export type HigherLowerAction = z.infer<typeof higherLowerActionSchema>;
export type HigherLowerPick = HigherLowerAction["pick"];

/** One round for one player. A round that passed without a pick has `pick: null`. */
export interface HigherLowerRecord {
  pick: HigherLowerPick | null;
  correct: boolean;
  /** How long the pick took on their screen, as credited; null without one. */
  usedMs: number | null;
  /** Speed points plus any streak bonus. */
  points: number;
  /** The streak bonus inside `points`. */
  bonus: number;
  /** Right picks in a row after this round. */
  streak: number;
}

interface HigherLowerPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** The first round this player takes part in. Late joiners start on the next round. */
  inFrom: number;
  /** One life: the round they went out on, or null while they're still in. */
  outAt: number | null;
  /** By round index. */
  records: (HigherLowerRecord | null)[];
}

export interface HigherLowerState {
  settings: HigherLowerSettings;
  /** Started with one player: Classic becomes one life, for the longest streak. */
  solo: boolean;
  rounds: HigherLowerRound[];
  round: number;
  /** Picking (once `startsAt` has passed), or the hidden value's reveal. */
  phase: "pick" | "reveal";
  /** When the round's picks open. Before then, the countdown or the cards sliding across. */
  startsAt: number;
  /** When the picks close without everyone having picked. */
  deadline: number;
  /** When the reveal moves on. Null outside the reveal. */
  revealEndsAt: number | null;
  players: HigherLowerPlayer[];
  finishedAt: number | null;
}

export interface HigherLowerStanding {
  playerId: string;
  nickname: string;
  rank: number;
  points: number;
  /** Right picks. */
  correct: number;
  /** Right picks in a row right now, and the longest run this game. */
  streak: number;
  bestStreak: number;
  /** Total pick time, for drawing level scores apart. */
  totalMs: number;
  /** One life: whether they're out, and on which round. */
  out: boolean;
  outAt: number | null;
  left: boolean;
}

/** The card whose value is hidden, as everyone sees it before the reveal. */
export type HigherLowerHiddenCard = Omit<HigherLowerCard, "value" | "source" | "year"> & {
  /** The card's year, or null in a deck of years, where the year is the hidden value itself. */
  year: number | null;
};

/** One player's pick as the reveal shows it. */
export interface HigherLowerPickResult {
  playerId: string;
  pick: HigherLowerPick | null;
  correct: boolean;
  points: number;
  streak: number;
  /** Went out on this pick (one life). */
  out: boolean;
}

export type HigherLowerStage =
  | {
      kind: "pick";
      round: number;
      metric: HigherLowerMetric;
      a: HigherLowerCard;
      b: HigherLowerHiddenCard;
      /** The first card is new, not the last round's revealed one: a new chain begins. */
      fresh: boolean;
      startsAt: number;
      deadline: number;
      /** How many of the players in this round have picked. */
      picked: number;
      of: number;
    }
  | {
      kind: "reveal";
      round: number;
      metric: HigherLowerMetric;
      a: HigherLowerCard;
      b: HigherLowerCard;
      answer: HigherLowerPick;
      endsAt: number;
      picks: HigherLowerPickResult[];
    }
  /** Joined mid-round: they're in from the next one. */
  | { kind: "queued" }
  /** Out of lives, or watching from the room. */
  | { kind: "watching"; out: boolean }
  | { kind: "done" };

export interface HigherLowerView {
  game: "higher-lower";
  mode: HigherLowerMode;
  solo: boolean;
  /** A wrong pick puts you out. */
  oneLife: boolean;
  /** How many rounds the game lasts, or null if it goes on until the players are out. */
  rounds: number | null;
  pickMs: number;
  stage: HigherLowerStage;
  /** This player's pick for the current round, once they have one. */
  myPick: HigherLowerRecord | null;
  me: HigherLowerStanding | null;
  standings: HigherLowerStanding[];
  playerCount: number;
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

/** `outAt` for someone who joined Elimination after it began: they wait for the next game. */
const WAITING = -1;

const oneLife = (state: HigherLowerState) => state.solo || state.settings.mode === "elimination";
const pickMs = (state: HigherLowerState) => state.settings.pickSeconds * 1000;
const answerOf = (round: HigherLowerRound): HigherLowerPick =>
  round.b.value > round.a.value ? "higher" : "lower";

const recordOf = (p: HigherLowerPlayer, round: number) => p.records[round] ?? null;

/** Still playing: in the game, joined in time for this round, and not out. */
const inRound = (p: HigherLowerPlayer, round: number) =>
  !p.left && p.inFrom <= round && (p.outAt === null || p.outAt >= round);

const playing = (state: HigherLowerState) =>
  state.players.filter((p) => inRound(p, state.round) && p.outAt === null);

function withRecord(
  p: HigherLowerPlayer,
  round: number,
  record: HigherLowerRecord,
): HigherLowerPlayer {
  const records = [...p.records];
  records[round] = record;
  return { ...p, records };
}

/** Right picks in a row going into `round`. A round missed while away breaks it. */
const streakBefore = (p: HigherLowerPlayer, round: number) =>
  round > 0 ? (recordOf(p, round - 1)?.streak ?? 0) : 0;

const allPicked = (state: HigherLowerState) =>
  playing(state).every((p) => !!recordOf(p, state.round));

/** The picks close: anyone without one has missed it, and one life puts the wrong ones out. */
function startReveal(state: HigherLowerState, at: number): HigherLowerState {
  const round = state.round;
  let players = state.players.map((p) =>
    inRound(p, round) && p.outAt === null && !recordOf(p, round)
      ? withRecord(p, round, {
          pick: null,
          correct: false,
          usedMs: null,
          points: 0,
          bonus: 0,
          streak: 0,
        })
      : p,
  );
  if (oneLife(state)) {
    const inThisRound = players.filter((p) => inRound(p, round) && p.outAt === null);
    const anyRight = inThisRound.some((p) => recordOf(p, round)?.correct);
    // With friends, a round nobody gets right puts nobody out: someone has to win.
    if (state.solo || anyRight) {
      players = players.map((p) =>
        inThisRound.includes(p) && !recordOf(p, round)?.correct ? { ...p, outAt: round } : p,
      );
    }
  }
  return { ...state, players, phase: "reveal", revealEndsAt: at + HIGHER_LOWER_REVEAL_MS };
}

/** Whether the game is over once this round's reveal ends. */
function overAfterReveal(state: HigherLowerState): boolean {
  if (state.round + 1 >= state.rounds.length) return true;
  const left = state.players.filter((p) => !p.left && p.outAt === null);
  if (state.solo) return left.length === 0;
  if (state.settings.mode === "elimination") return left.length <= 1;
  return left.length === 0;
}

function beginRound(state: HigherLowerState, round: number, startsAt: number): HigherLowerState {
  return {
    ...state,
    round,
    phase: "pick",
    startsAt,
    deadline: startsAt + pickMs(state),
    revealEndsAt: null,
  };
}

export function standingsOf(state: HigherLowerState): HigherLowerStanding[] {
  const totals = new Map<string, Omit<HigherLowerStanding, "playerId" | "nickname" | "rank">>();
  for (const p of state.players) {
    const total = {
      points: 0,
      correct: 0,
      streak: 0,
      bestStreak: 0,
      totalMs: 0,
      out: p.outAt !== null,
      outAt: p.outAt,
      left: p.left,
    };
    for (const record of p.records) {
      if (!record) continue;
      total.points += record.points;
      if (record.correct) total.correct++;
      total.streak = record.streak;
      total.bestStreak = Math.max(total.bestStreak, record.streak);
      total.totalMs += record.usedMs ?? pickMs(state);
    }
    totals.set(p.id, total);
  }
  const survived = (t: { outAt: number | null }) => t.outAt ?? Number.MAX_SAFE_INTEGER;
  const rows = state.players
    .filter((p) => p.outAt !== WAITING)
    .sort((a, b) => {
      const ta = totals.get(a.id)!;
      const tb = totals.get(b.id)!;
      return (
        Number(a.left) - Number(b.left) ||
        // One life: whoever lasted longest is ahead, whatever the points.
        (oneLife(state) ? survived(tb) - survived(ta) : 0) ||
        tb.points - ta.points ||
        tb.bestStreak - ta.bestStreak ||
        ta.totalMs - tb.totalMs ||
        a.nickname.localeCompare(b.nickname)
      );
    });
  return rows.map((p, i) => ({
    playerId: p.id,
    nickname: p.nickname,
    rank: i + 1,
    ...totals.get(p.id)!,
  }));
}

function hidden(card: HigherLowerCard, metric: HigherLowerMetric): HigherLowerHiddenCard {
  return {
    id: card.id,
    name: card.name,
    detail: card.detail,
    emoji: card.emoji,
    year: metric.years ? null : card.year,
  };
}

function viewFor(state: HigherLowerState, playerId: string): HigherLowerView {
  const player = state.players.find((p) => p.id === playerId);
  const standings = standingsOf(state);
  const me = standings.find((s) => s.playerId === playerId) ?? null;
  const round = state.rounds[state.round]!;
  const previous = state.round > 0 ? state.rounds[state.round - 1] : undefined;

  let stage: HigherLowerStage;
  if (state.finishedAt !== null) {
    stage = { kind: "done" };
  } else if (!player || player.left) {
    stage = { kind: "watching", out: false };
  } else if (player.inFrom > state.round) {
    stage = { kind: "queued" };
  } else if (player.outAt !== null && player.outAt < state.round) {
    stage = { kind: "watching", out: player.outAt !== WAITING };
  } else if (state.phase === "pick") {
    const inIt = playing(state);
    stage = {
      kind: "pick",
      round: state.round,
      metric: round.metric,
      a: round.a,
      // Never the value, nor the source that might give it away.
      b: hidden(round.b, round.metric),
      fresh: previous?.b.id !== round.a.id,
      startsAt: state.startsAt,
      deadline: state.deadline,
      picked: inIt.filter((p) => !!recordOf(p, state.round)).length,
      of: inIt.length,
    };
  } else {
    stage = {
      kind: "reveal",
      round: state.round,
      metric: round.metric,
      a: round.a,
      b: round.b,
      answer: answerOf(round),
      endsAt: state.revealEndsAt ?? 0,
      picks: state.players
        .filter((p) => inRound(p, state.round) && !!recordOf(p, state.round))
        .map((p) => {
          const record = recordOf(p, state.round)!;
          return {
            playerId: p.id,
            pick: record.pick,
            correct: record.correct,
            points: record.points,
            streak: record.streak,
            out: p.outAt === state.round,
          };
        }),
    };
  }

  return {
    game: "higher-lower",
    mode: state.settings.mode,
    solo: state.solo,
    oneLife: oneLife(state),
    rounds: oneLife(state) ? null : state.rounds.length,
    pickMs: pickMs(state),
    stage,
    myPick: player && !player.left ? recordOf(player, state.round) : null,
    me,
    standings,
    playerCount: state.players.length,
    final: state.finishedAt !== null,
  };
}

/** How many rounds to ask the bank for: a set length, or as many as a long run could need. */
function roundsWanted(settings: HigherLowerSettings, players: number): number {
  const endless = settings.mode === "elimination" || players <= 1;
  return endless ? HIGHER_LOWER_MAX_ROUNDS : settings.rounds;
}

export const higherLowerGame: GameModule<
  HigherLowerSettings,
  HigherLowerRound[],
  HigherLowerState,
  HigherLowerAction,
  HigherLowerView
> = {
  id: "higher-lower",
  name: "Higher or Lower",
  minPlayers: 1,
  maxPlayers: 20,
  settingsSchema: higherLowerSettingsSchema,
  defaultSettings: DEFAULT_HIGHER_LOWER_SETTINGS,
  actionSchema: higherLowerActionSchema,

  playersNeeded(settings) {
    return settings.mode === "elimination"
      ? { min: 2, message: "Elimination needs 2 or more players." }
      : null;
  },

  contentNeeded(settings, players): HigherLowerContentRequest {
    return {
      kind: "higher-lower-rounds",
      category: settings.deck,
      count: roundsWanted(settings, players),
    };
  },

  setup({ settings, players, content, now }) {
    const rounds = content.filter((r) => r.a.value !== r.b.value);
    const state: HigherLowerState = {
      settings,
      solo: players.length <= 1,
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
        outAt: null,
        records: [],
      })),
      finishedAt: rounds.length === 0 ? now : null,
    };
    return beginRound(state, 0, now + HIGHER_LOWER_COUNTDOWN_MS);
  },

  onAction(state, playerId, action, now) {
    if (state.finishedAt !== null) return reject("The game is over.");
    const player = state.players.find((p) => p.id === playerId);
    if (!player || player.left) return reject("You're watching this game.");
    if (player.inFrom > state.round) return reject("You're in from the next round.");
    if (player.outAt !== null) return reject("You're out of this game.");
    if (state.phase !== "pick" || action.round !== state.round) {
      return reject("That round is over.");
    }
    if (now < state.startsAt - EARLY_TOLERANCE_MS) return reject("That round hasn't started.");
    if (recordOf(player, state.round)) return reject("You've already picked.");

    const round = state.rounds[state.round]!;
    const correct = action.pick === answerOf(round);
    const usedMs = creditedElapsed(action.clientElapsedMs, now - state.startsAt, pickMs(state));
    const speed = 1 - usedMs / pickMs(state);
    const streak = correct ? streakBefore(player, state.round) + 1 : 0;
    // Streak bonuses are for playing with friends; alone, the streak is the score.
    const bonus =
      correct && !state.solo
        ? Math.min(Math.max(0, streak - 2) * HIGHER_LOWER_STREAK_STEP, HIGHER_LOWER_STREAK_CAP)
        : 0;
    const record: HigherLowerRecord = {
      pick: action.pick,
      correct,
      usedMs,
      points: correct
        ? HIGHER_LOWER_POINTS_MIN +
          Math.round((HIGHER_LOWER_POINTS_MAX - HIGHER_LOWER_POINTS_MIN) * speed) +
          bonus
        : 0,
      bonus,
      streak,
    };
    const next: HigherLowerState = {
      ...state,
      players: state.players.map((p) =>
        p.id === playerId ? withRecord(p, state.round, record) : p,
      ),
    };
    return allPicked(next) ? startReveal(next, now) : next;
  },

  onPlayerJoined(state, player, now) {
    if (state.finishedAt !== null) return state;
    const known = state.players.find((p) => p.id === player.id);
    if (known) {
      // Back after leaving, as they were: a round that closed while they were away is missed.
      return replace(state, { ...known, left: false });
    }
    // One life against people who've survived from the start: a newcomer waits for the next game.
    if (state.settings.mode === "elimination") {
      return {
        ...state,
        players: [
          ...state.players,
          {
            id: player.id,
            nickname: player.nickname,
            left: false,
            inFrom: 0,
            outAt: WAITING,
            records: [],
          },
        ],
      };
    }
    // Before a round's picks open they're straight in; otherwise from the next round.
    const joined: HigherLowerPlayer = {
      id: player.id,
      nickname: player.nickname,
      left: false,
      inFrom: state.phase === "pick" && now < state.startsAt ? state.round : state.round + 1,
      outAt: null,
      records: [],
    };
    return { ...state, players: [...state.players, joined] };
  },

  onPlayerLeft(state, playerId, now) {
    const players = state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p));
    const next: HigherLowerState = { ...state, players };
    const stillIn = players.filter((p) => !p.left && p.outAt === null);
    if (players.every((p) => p.left) || stillIn.length === 0) return { ...next, finishedAt: now };
    // The last rival leaving Elimination wins it for whoever is left.
    if (!state.solo && state.settings.mode === "elimination" && stillIn.length <= 1) {
      return { ...next, finishedAt: now };
    }
    // The round can still close on everyone else's picks.
    if (next.phase === "pick" && allPicked(next)) return startReveal(next, now);
    return next;
  },

  tick(state, now) {
    if (state.finishedAt !== null) return state;
    if (state.phase === "pick") {
      if (now < state.deadline && !allPicked(state)) return state;
      // Nobody picks before the picks open; an empty round waits for its clock.
      if (now < state.startsAt) return state;
      return startReveal(state, now);
    }
    if (state.revealEndsAt === null || now < state.revealEndsAt) return state;
    if (overAfterReveal(state)) return { ...state, finishedAt: now, revealEndsAt: null };
    return beginRound(state, state.round + 1, now + HIGHER_LOWER_NEXT_MS);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    return state.phase === "pick" ? state.deadline : state.revealEndsAt;
  },

  isFinished: (state) => state.finishedAt !== null,

  summarize(state) {
    const stayed = standingsOf(state).filter((s) => !s.left);
    return {
      category: state.settings.deck,
      difficulty: null,
      mode: state.solo ? "solo" : state.settings.mode,
      rounds: Math.min(state.round + 1, state.rounds.length),
      players: stayed.map((s, i) => ({
        playerId: s.playerId,
        placing: i + 1,
        score: s.points,
        // Alone, every right pick is part of the one streak.
        correct: s.correct,
      })),
    };
  },

  viewFor,
};

function replace(state: HigherLowerState, player: HigherLowerPlayer): HigherLowerState {
  return { ...state, players: state.players.map((p) => (p.id === player.id ? player : p)) };
}
