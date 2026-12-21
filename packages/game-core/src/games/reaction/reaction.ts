import { z } from "zod";
import { seededRng, shuffled, type Rng } from "../../random";
import type { GameModule, Rejection } from "../types";
import {
  DEFAULT_REACTION_SETTINGS,
  reactionLevelName,
  reactionSettingsSchema,
  type ReactionLevel,
  type ReactionSettings,
} from "./settings";

/**
 * Reaction: see the target, find it, tap it. Every round the announcement says what to tap
 * ("Tap the 🍌 Banana"); after the countdown a hidden wait holds the options back, then they
 * appear on every screen at the same server-timed moment (the client reveals them against its
 * clock offset, as the quiz's first question does). The fastest correct tap wins the round: a
 * wrong tile is turned down without locking anyone out, and only the target records a time.
 * The level sets how much is on screen to find the target among: Easy one tile (pure reaction),
 * Medium two, Hard four, Insane a grid of 25, 36 or 49. Everyone plays every round together,
 * so the room's tick drives the countdown, the window and the pause between rounds.
 */

/** "Get ready" before each round, the same moment for everyone. */
export const REACTION_COUNTDOWN_MS = 3000;
/** How long a round's times stay up before the next round gets ready. */
export const REACTION_PAUSE_MS = 3000;
/** The wait after the countdown, in milliseconds: never instant, never guessable. */
const WAIT_MIN_MS = 1500;
const WAIT_MAX_MS = 4000;
/**
 * A tap this long before the options are up means the client's clock is off (or the tap is
 * made up): nothing was on screen yet, so there was nothing to tap.
 */
export const EARLY_TOLERANCE_MS = 100;
/**
 * How much slower than the server's own measurement a client may claim to have reacted: the
 * network delay on a slow connection, without allowing impossible times.
 */
export const NETWORK_ALLOWANCE_MS = 250;
/**
 * The server keeps the window open this long past its end, so a tap made in time still lands
 * after the network's round trip. The client locks the board at the window itself.
 */
const ARRIVAL_GRACE_MS = 400;
/**
 * Points for finding the target first try, round after round: every round past the first two
 * in a streak pays this, so a clean run through the game is worth a whole extra round.
 */
export const REACTION_STREAK_BONUS = 1000;

export const reactionActionSchema = z.object({
  type: z.literal("tap"),
  /** Which tile was tapped, by its index in the round's options. */
  choice: z.number().int(),
  /** Milliseconds from the options appearing to the tap, measured on the player's own screen. */
  clientElapsedMs: z.number(),
  /**
   * Wrong tiles tapped along the way, counted on the player's screen and reported with the
   * tap (the wrong tiles flash red there and never reach the server). A first-try find —
   * none of these — keeps the streak going.
   */
  misses: z.number().int().min(0).max(99).default(0),
});

export type ReactionAction = z.infer<typeof reactionActionSchema>;

/** One tile: what the announcement asks for, and how it shows on the board. */
export interface ReactionItem {
  id: string;
  emoji: string;
  name: string;
}

/** What's on screen each round by level: one tile to react to, then more to choose from. */
const CHOICES: Record<Exclude<ReactionLevel, "insane">, number> = {
  easy: 1,
  medium: 2,
  hard: 4,
};

/** How many tiles this game's rounds show. Insane is the host's grid: 25, 36 or 49. */
export function reactionChoiceCount(settings: ReactionSettings): number {
  return settings.level === "insane"
    ? settings.insaneSize * settings.insaneSize
    : CHOICES[settings.level];
}

/**
 * The categories a round can be about, one per round in a shuffled deck. The announcement
 * names the target, and the board holds the rest of that category around it.
 */
const KINDS: readonly ReactionItem[][] = [
  [
    { id: "apple", emoji: "🍎", name: "Apple" },
    { id: "banana", emoji: "🍌", name: "Banana" },
    { id: "orange", emoji: "🍊", name: "Orange" },
    { id: "grapes", emoji: "🍇", name: "Grapes" },
    { id: "watermelon", emoji: "🍉", name: "Watermelon" },
    { id: "strawberry", emoji: "🍓", name: "Strawberry" },
    { id: "pear", emoji: "🍐", name: "Pear" },
    { id: "peach", emoji: "🍑", name: "Peach" },
  ],
  [
    { id: "dog", emoji: "🐶", name: "Dog" },
    { id: "cat", emoji: "🐱", name: "Cat" },
    { id: "mouse", emoji: "🐭", name: "Mouse" },
    { id: "rabbit", emoji: "🐰", name: "Rabbit" },
    { id: "panda", emoji: "🐼", name: "Panda" },
    { id: "frog", emoji: "🐸", name: "Frog" },
    { id: "fox", emoji: "🦊", name: "Fox" },
    { id: "monkey", emoji: "🐵", name: "Monkey" },
  ],
  [
    { id: "car", emoji: "🚗", name: "Car" },
    { id: "bus", emoji: "🚌", name: "Bus" },
    { id: "taxi", emoji: "🚕", name: "Taxi" },
    { id: "bike", emoji: "🚲", name: "Bike" },
    { id: "plane", emoji: "✈️", name: "Plane" },
    { id: "ship", emoji: "🚢", name: "Ship" },
    { id: "train", emoji: "🚂", name: "Train" },
    { id: "scooter", emoji: "🛵", name: "Scooter" },
  ],
  [
    { id: "guitar", emoji: "🎸", name: "Guitar" },
    { id: "drum", emoji: "🥁", name: "Drum" },
    { id: "trumpet", emoji: "🎺", name: "Trumpet" },
    { id: "piano", emoji: "🎹", name: "Piano" },
    { id: "violin", emoji: "🎻", name: "Violin" },
    { id: "saxophone", emoji: "🎷", name: "Saxophone" },
    { id: "accordion", emoji: "🪗", name: "Accordion" },
    { id: "microphone", emoji: "🎤", name: "Microphone" },
  ],
];

/** One round: the target the announcement asks for, the tiles it sits among, and where it is. */
export interface ReactionRound {
  target: ReactionItem;
  options: ReactionItem[];
  correct: number;
}

/** One round for one player: their time, or nothing if they never found the target. */
export interface ReactionRecord {
  /** The reaction time credited for the round, or null if they never tapped the target. */
  ms: number | null;
  /** Wrong tiles tapped before the target. Zero is a first-try find, which keeps a streak. */
  misses: number;
}

interface ReactionPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** The first round this player takes part in. Late joiners start on the next round. */
  inFrom: number;
  /** By round index. */
  records: (ReactionRecord | null)[];
}

export interface ReactionState {
  settings: ReactionSettings;
  players: ReactionPlayer[];
  round: number;
  /** Countdown to the round, the wait for the options, or the times after it. */
  phase: "countdown" | "wait" | "result";
  /** When the countdown ends and the wait begins. */
  roundStartsAt: number;
  /** When the options appear on every screen. */
  signalAt: number;
  /** When the server closes the round's window (grace included). */
  roundEndsAt: number;
  /** When the times move on. Null outside the result phase. */
  resultEndsAt: number | null;
  /** The wait after the countdown for each round, from the room's seed. */
  delays: number[];
  /** Every round's target and board, from the room's seed. */
  rounds: ReactionRound[];
  /** Everyone's ranks as each round's result went up, for the movement arrows between rounds. */
  rankHistory: { playerId: string; rank: number }[][];
  finishedAt: number | null;
}

export interface ReactionStanding {
  playerId: string;
  nickname: string;
  /** Shared on equal averages: two players on the same time are level. */
  rank: number;
  /** Their total time across the rounds they played, misses as the full window. */
  totalMs: number;
  /** Where they rank: their average round, so a late joiner isn't judged on rounds they never
   * played. Null until they have a record. */
  avgMs: number | null;
  /** Points for the history: the window off every round's time, bottomed at zero. */
  points: number;
  /** The fastest tap they got away with, or null if they never had one. */
  bestMs: number | null;
  /** Rounds they have a record for. */
  played: number;
  /** Rounds found first try in a row at the end of their game so far. */
  streak: number;
  /** Their longest run of first-try finds. */
  bestStreak: number;
  /** Points paid for their streaks: 1,000 for each round past the first two in a run. */
  streakBonus: number;
  left: boolean;
}

/** One round's times, fastest first, for the result screen. */
export interface ReactionRoundTime {
  playerId: string;
  ms: number | null;
}

/** Where everyone stood at the last round's result, for this round's movement arrows. */
export interface ReactionRankMark {
  playerId: string;
  rank: number;
}

export type ReactionStage =
  | {
      kind: "countdown";
      round: number;
      startsAt: number;
      signalAt: number;
      target: ReactionItem;
      options: ReactionItem[];
    }
  | {
      kind: "wait";
      round: number;
      signalAt: number;
      endsAt: number;
      target: ReactionItem;
      options: ReactionItem[];
    }
  | {
      kind: "result";
      round: number;
      endsAt: number;
      times: ReactionRoundTime[];
      previous: ReactionRankMark[];
    }
  /** Joined mid-round: they're in from the next one. */
  | { kind: "queued" }
  | { kind: "watching" }
  | { kind: "done" };

export interface ReactionView {
  game: "reaction";
  rounds: number;
  /** The level as the lobby says it: "Hard", or "Insane 6×6". */
  levelName: string;
  windowMs: number;
  stage: ReactionStage;
  /** This player's record for the current round, once they have one. */
  myTap: ReactionRecord | null;
  me: ReactionStanding | null;
  standings: ReactionStanding[];
  playerCount: number;
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

const windowMsOf = (state: ReactionState) => state.settings.tapSeconds * 1000;

const active = (state: ReactionState) => state.players.filter((p) => !p.left);

/** Taking part in this round: in the game, and joined before it started. */
const inRound = (p: ReactionPlayer, round: number) => !p.left && p.inFrom <= round;

function withRecord(p: ReactionPlayer, round: number, record: ReactionRecord): ReactionPlayer {
  const records = [...p.records];
  records[round] = record;
  return { ...p, records };
}

const recordOf = (p: ReactionPlayer, round: number): ReactionRecord | null =>
  p.records[round] ?? null;

/** Every player still in has found the target this round. */
const allTapped = (state: ReactionState) =>
  active(state).every((p) => p.inFrom > state.round || !!recordOf(p, state.round));

/** The round is over: give anyone still without a record the window they never used. */
function startResult(state: ReactionState, at: number): ReactionState {
  const players = state.players.map((p) =>
    inRound(p, state.round) && !recordOf(p, state.round)
      ? withRecord(p, state.round, { ms: null, misses: 0 })
      : p,
  );
  const filled = { ...state, players };
  // The ranks as they stand now: the next round's result shows them beside these.
  const ranks = standingsOf(filled).map((s) => ({ playerId: s.playerId, rank: s.rank }));
  return {
    ...filled,
    phase: "result",
    resultEndsAt: at + REACTION_PAUSE_MS,
    rankHistory: [...state.rankHistory, ranks],
  };
}

/** The round's countdown starts at `startsAt`, with its wait and window worked out. */
function beginRound(state: ReactionState, round: number, startsAt: number): ReactionState {
  const delay = state.delays[round] ?? WAIT_MIN_MS;
  const first = round === 0;
  return {
    ...state,
    round,
    phase: first ? "countdown" : "wait",
    roundStartsAt: startsAt,
    signalAt: startsAt + delay,
    roundEndsAt: startsAt + delay + windowMsOf(state) + ARRIVAL_GRACE_MS,
    resultEndsAt: null,
  };
}

/** Points for a round: the window less their time, so a miss scores nothing. */
const pointsOf = (record: ReactionRecord | null, windowMs: number) =>
  Math.max(0, windowMs - (record?.ms ?? windowMs));

/** A closed-out streak's pay: each round past the first two in a row. */
const streakBonusOf = (run: number) => Math.max(0, run - 2) * REACTION_STREAK_BONUS;

// Rounds ----------------------------------------------------------------------------------

/**
 * One round's board from the room's seed: the target, and `count` tiles around it. Small
 * boards are all different things; a big grid repeats the others so the target stands alone
 * as the one of its kind, exactly once.
 */
function makeRound(rng: Rng, count: number, pool: readonly ReactionItem[]): ReactionRound {
  const items = shuffled(pool, rng);
  const target = items[0]!;
  const others = items.slice(1);
  const cells =
    count <= others.length + 1
      ? others.slice(0, count - 1)
      : Array.from({ length: count - 1 }, () => others[Math.floor(rng() * others.length)]!);
  const options = shuffled([target, ...cells], rng);
  return { target, options, correct: options.findIndex((o) => o.id === target.id) };
}

/** Every round's board, categories turning round by round, from the room's seed. */
function makeRounds(rng: Rng, settings: ReactionSettings): ReactionRound[] {
  const count = reactionChoiceCount(settings);
  let deck: (readonly ReactionItem[])[] = [];
  let last: readonly ReactionItem[] | null = null;
  return Array.from({ length: settings.rounds }, () => {
    if (deck.length === 0) {
      deck = shuffled(KINDS, rng);
      // The deck refills mid-game; don't serve the same category twice across the refill.
      if (deck.length > 1 && deck[deck.length - 1] === last) {
        [deck[0], deck[deck.length - 1]] = [deck[deck.length - 1]!, deck[0]!];
      }
    }
    last = deck.pop()!;
    return makeRound(rng, count, last);
  });
}

// Views ------------------------------------------------------------------------------------

/** Everyone, best first: the lowest average round, misses counting as the full window. */
export function standingsOf(state: ReactionState): ReactionStanding[] {
  const windowMs = windowMsOf(state);
  const totals = new Map<
    string,
    Omit<ReactionStanding, "playerId" | "nickname" | "rank" | "left">
  >();
  for (const p of state.players) {
    const total: Omit<ReactionStanding, "playerId" | "nickname" | "rank" | "left"> = {
      totalMs: 0,
      avgMs: null,
      points: 0,
      bestMs: null,
      played: 0,
      streak: 0,
      bestStreak: 0,
      streakBonus: 0,
    };
    let run = 0;
    for (let round = 0; round < state.settings.rounds; round++) {
      const record = recordOf(p, round);
      if (!record) continue;
      total.played++;
      total.totalMs += record.ms ?? windowMs;
      total.points += pointsOf(record, windowMs);
      if (record.ms !== null)
        total.bestMs = total.bestMs === null ? record.ms : Math.min(total.bestMs, record.ms);
      // First try — no wrong tile on the way — extends the streak; anything else closes it.
      if (record.ms !== null && (record.misses ?? 0) === 0) {
        run++;
        total.bestStreak = Math.max(total.bestStreak, run);
      } else {
        total.streakBonus += streakBonusOf(run);
        run = 0;
      }
    }
    // A run still going at the end of their game pays too.
    total.streakBonus += streakBonusOf(run);
    total.streak = run;
    if (total.played > 0) total.avgMs = total.totalMs / total.played;
    totals.set(p.id, total);
  }
  const rows = [...state.players].sort((a, b) => {
    const ta = totals.get(a.id)!;
    const tb = totals.get(b.id)!;
    return (
      Number(a.left) - Number(b.left) ||
      Number(ta.avgMs === null) - Number(tb.avgMs === null) ||
      (ta.avgMs ?? Number.MAX_SAFE_INTEGER) - (tb.avgMs ?? Number.MAX_SAFE_INTEGER) ||
      (ta.bestMs ?? Number.MAX_SAFE_INTEGER) - (tb.bestMs ?? Number.MAX_SAFE_INTEGER) ||
      a.nickname.localeCompare(b.nickname)
    );
  });
  let rank = 0;
  return rows.map((p, i) => {
    const total = totals.get(p.id)!;
    // Equal averages share the rank, and the next distinct one takes the next number.
    const prev = i > 0 ? totals.get(rows[i - 1]!.id)! : null;
    if (prev === null || prev.avgMs !== total.avgMs) rank = i + 1;
    return {
      playerId: p.id,
      nickname: p.nickname,
      rank,
      ...total,
      left: p.left,
    };
  });
}

function viewFor(state: ReactionState, playerId: string): ReactionView {
  const player = state.players.find((p) => p.id === playerId);
  const standings = standingsOf(state);
  const me = standings.find((s) => s.playerId === playerId) ?? null;
  const windowMs = windowMsOf(state);
  const round = state.rounds[state.round]!;

  let stage: ReactionStage;
  if (state.finishedAt !== null) {
    stage = { kind: "done" };
  } else if (!player || player.left) {
    stage = { kind: "watching" };
  } else if (player.inFrom > state.round) {
    stage = { kind: "queued" };
  } else if (state.phase === "countdown") {
    // The board rides along with the countdown, so each screen shows it at `signalAt` on its
    // own clock, exactly together (as the quiz reveals its first question).
    stage = {
      kind: "countdown",
      round: state.round,
      startsAt: state.roundStartsAt,
      signalAt: state.signalAt,
      target: round.target,
      options: round.options,
    };
  } else if (state.phase === "wait") {
    stage = {
      kind: "wait",
      round: state.round,
      signalAt: state.signalAt,
      endsAt: state.signalAt + windowMs,
      target: round.target,
      options: round.options,
    };
  } else {
    const times = state.players
      .filter((p) => inRound(p, state.round) && recordOf(p, state.round))
      .map((p) => {
        const record = recordOf(p, state.round)!;
        return { playerId: p.id, ms: record.ms };
      })
      .sort((a, b) => (a.ms ?? Number.MAX_SAFE_INTEGER) - (b.ms ?? Number.MAX_SAFE_INTEGER));
    stage = {
      kind: "result",
      round: state.round,
      endsAt: state.resultEndsAt ?? 0,
      times,
      // Where everyone stood last round, for this round's arrows up and down.
      previous: state.round > 0 ? (state.rankHistory[state.round - 1] ?? []) : [],
    };
  }

  return {
    game: "reaction",
    rounds: state.settings.rounds,
    levelName: reactionLevelName(state.settings),
    windowMs,
    stage,
    myTap: player && !player.left ? recordOf(player, state.round) : null,
    me,
    standings,
    playerCount: state.players.length,
    final: state.finishedAt !== null,
  };
}

// Module ----------------------------------------------------------------------------------

export const reactionGame: GameModule<
  ReactionSettings,
  unknown,
  ReactionState,
  ReactionAction,
  ReactionView
> = {
  id: "reaction",
  name: "Reaction",
  minPlayers: 1,
  maxPlayers: 20,
  settingsSchema: reactionSettingsSchema,
  defaultSettings: DEFAULT_REACTION_SETTINGS,
  actionSchema: reactionActionSchema,

  // Every wait and every board comes from the room's seed; nothing comes from the content bank.
  contentNeeded: () => null,

  setup({ settings, players, seed, now }) {
    const rng = seededRng(seed);
    const delays = Array.from({ length: settings.rounds }, () =>
      Math.round(WAIT_MIN_MS + rng() * (WAIT_MAX_MS - WAIT_MIN_MS)),
    );
    const state: ReactionState = {
      settings,
      players: players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        left: false,
        inFrom: 0,
        records: Array.from({ length: settings.rounds }, () => null),
      })),
      round: 0,
      phase: "countdown",
      roundStartsAt: now + REACTION_COUNTDOWN_MS,
      signalAt: 0,
      roundEndsAt: 0,
      resultEndsAt: null,
      delays,
      rounds: makeRounds(rng, settings),
      rankHistory: [],
      finishedAt: null,
    };
    return beginRound(state, 0, now + REACTION_COUNTDOWN_MS);
  },

  onAction(state, playerId, action, now) {
    if (state.finishedAt !== null) return reject("The game is over.");
    const player = state.players.find((p) => p.id === playerId);
    if (!player || player.left) return reject("You're watching this game.");
    if (player.inFrom > state.round) return reject("You're in from the next round.");
    if (state.phase === "result") return reject("That round is over.");
    if (recordOf(player, state.round)) return reject("You've already tapped.");
    // Nothing was on screen yet: the client's clock is off, or the tap is made up.
    if (now < state.signalAt - EARLY_TOLERANCE_MS)
      return reject("Too soon — the options aren't up yet.");
    // Only the target counts. A wrong tile is turned down and the player keeps tapping, so a
    // rejection never locks anyone out or costs them the round.
    if (action.choice !== state.rounds[state.round]!.correct)
      return reject("Not that one — keep going.");
    const serverMs = Math.max(0, now - state.signalAt);
    const floor = Math.max(0, serverMs - NETWORK_ALLOWANCE_MS);
    const ms = Math.min(Math.max(action.clientElapsedMs, floor), serverMs);
    const next: ReactionState = {
      ...state,
      players: state.players.map((p) =>
        p.id === playerId ? withRecord(p, state.round, { ms, misses: action.misses ?? 0 }) : p,
      ),
    };
    // The round ends as soon as everyone still in has found the target.
    return allTapped(next) ? startResult(next, now) : next;
  },

  onPlayerJoined(state, player) {
    if (state.finishedAt !== null) return state;
    const known = state.players.find((p) => p.id === player.id);
    if (known) {
      // Back after leaving. A round already on without their tap is one they missed.
      const missed =
        state.phase !== "countdown" && known.inFrom <= state.round && !recordOf(known, state.round);
      const restored: ReactionPlayer = {
        ...known,
        left: false,
        records: missed
          ? [...known.records].map((r, i) => (i === state.round ? { ms: null, misses: 0 } : r))
          : known.records,
      };
      return { ...state, players: state.players.map((p) => (p.id === player.id ? restored : p)) };
    }
    // Mid-round, a newcomer waits for the next one; in the countdown they're straight in.
    const joined: ReactionPlayer = {
      id: player.id,
      nickname: player.nickname,
      left: false,
      inFrom: state.phase === "countdown" ? state.round : state.round + 1,
      records: Array.from({ length: state.settings.rounds }, () => null),
    };
    return { ...state, players: [...state.players, joined] };
  },

  onPlayerLeft(state, playerId, now) {
    const players = state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p));
    const next: ReactionState = { ...state, players };
    if (active(next).length === 0) return { ...next, finishedAt: now };
    // The round can still end on everyone else's taps.
    if (next.phase !== "result" && allTapped(next)) return startResult(next, now);
    return next;
  },

  tick(state, now) {
    if (state.finishedAt !== null) return state;
    if (state.phase === "countdown") {
      return now >= state.roundStartsAt ? { ...state, phase: "wait" } : state;
    }
    if (state.phase === "wait") {
      return now >= state.roundEndsAt ? startResult(state, now) : state;
    }
    if (state.resultEndsAt === null || now < state.resultEndsAt) return state;
    const next = state.round + 1;
    if (next >= state.settings.rounds) return { ...state, finishedAt: now, resultEndsAt: null };
    return beginRound(state, next, now);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    if (state.phase === "countdown") return state.roundStartsAt;
    if (state.phase === "wait") return state.roundEndsAt;
    return state.resultEndsAt;
  },

  isFinished: (state) => state.finishedAt !== null,

  summarize(state) {
    const stayed = standingsOf(state).filter((s) => !s.left);
    const rounds = state.settings.rounds;
    return {
      category: null,
      difficulty: null,
      mode: null,
      rounds,
      players: stayed.map((s) => ({
        playerId: s.playerId,
        placing: s.rank,
        // Scaled to a whole game, so a late joiner's score reads like everyone else's.
        score: s.played > 0 ? Math.round(((s.points + s.streakBonus) / s.played) * rounds) : 0,
        correct: null,
        bestMs: s.bestMs,
      })),
    };
  },

  viewFor,
};
