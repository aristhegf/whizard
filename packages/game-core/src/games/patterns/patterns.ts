import { z } from "zod";
import { seededRng, shuffled, type Rng } from "../../random";
import type { Level } from "../levels";
import type { GameModule, GamePlayer, Rejection } from "../types";
import {
  DEFAULT_PATTERNS_SETTINGS,
  patternsSettingsSchema,
  type PatternPuzzle,
  type PatternsLevel,
  type PatternsSettings,
} from "./settings";

/**
 * Pattern / Sequences: everyone gets the same procedurally generated number, letter, or visual
 * sequence ("3, 7, 11, 15, ?") and races to pick the next item from four plausible options.
 * Zero content bank needed — infinite deterministic puzzles from the room's seed.
 */

export const PATTERNS_COUNTDOWN_MS = 3000;
export const PATTERNS_REVEAL_MS = 2600;
export const PATTERNS_STREAK_BONUS = 150;

export const patternsActionSchema = z.object({
  type: z.literal("pick"),
  index: z.number().int().min(0).max(3),
});

export type PatternsAction = z.infer<typeof patternsActionSchema>;

interface PatternsPlayer {
  id: string;
  nickname: string;
  left: boolean;
  points: number;
  correct: number;
  streak: number;
  bestStreak: number;
  totalMs: number;
}

export interface PatternsPick {
  index: number;
  correct: boolean;
  points: number;
  timeMs: number;
}

export interface PatternsState {
  settings: PatternsSettings;
  puzzles: PatternPuzzle[];
  players: PatternsPlayer[];
  round: number;
  phase: "countdown" | "play" | "reveal";
  phaseStartsAt: number;
  phaseEndsAt: number;
  picks: Record<string, PatternsPick>;
  finishedAt: number | null;
}

export interface PatternsStanding {
  playerId: string;
  nickname: string;
  rank: number;
  points: number;
  correct: number;
  streak: number;
  bestStreak: number;
  left: boolean;
}

export type PatternsStage =
  | { kind: "countdown"; round: number; startsAt: number }
  | {
      kind: "play";
      round: number;
      level: Level;
      sequence: string[];
      choices: string[];
      startsAt: number;
      deadline: number;
      answered: string[];
      total: number;
    }
  | {
      kind: "reveal";
      round: number;
      level: Level;
      sequence: string[];
      choices: string[];
      answerIndex: number;
      rule: string;
      endsAt: number;
    }
  | { kind: "done" };

export interface PatternsView {
  game: "patterns";
  rounds: number;
  timeLimitSeconds: number;
  level: PatternsLevel;
  stage: PatternsStage;
  myPick: PatternsPick | null;
  me: PatternsStanding | null;
  standings: PatternsStanding[];
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

const EMOJI_SETS: readonly (readonly string[])[] = [
  ["🔴", "🔵", "🟡", "🟢"],
  ["🌙", "⭐", "☀️", "☁️"],
  ["🔥", "💧", "⚡", "🌿"],
  ["♠️", "♥️", "♦️", "♣️"],
  ["🍎", "🍌", "🍇", "🍉"],
  ["▲", "●", "■", "◆"],
];

function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function makeNumericChoices(
  answer: number,
  offsets: number[],
  rng: Rng,
): {
  choices: string[];
  answerIndex: number;
} {
  const decoys = new Set<number>();
  for (const off of offsets) {
    if (decoys.size >= 3) break;
    const cand = answer + off;
    if (cand !== answer && cand >= 0) decoys.add(cand);
  }
  let bump = 1;
  while (decoys.size < 3) {
    if (!decoys.has(answer + bump)) decoys.add(answer + bump);
    bump++;
  }
  const list = shuffled([String(answer), ...[...decoys].map(String)], rng);
  return { choices: list, answerIndex: list.indexOf(String(answer)) };
}

/** Procedurally generates one deterministic sequence puzzle at `level`. */
export function generatePattern(level: Level, rng: Rng): PatternPuzzle {
  if (level === "easy") {
    const kind = randInt(rng, 0, 2);
    if (kind === 0) {
      // Arithmetic (+d or -d)
      const step = randInt(rng, 2, 9);
      const up = rng() < 0.75;
      const start = up ? randInt(rng, 1, 20) : randInt(rng, step * 5 + 4, step * 5 + 25);
      const delta = up ? step : -step;
      const nums = Array.from({ length: 6 }, (_, i) => start + i * delta);
      const answer = nums[5]!;
      const { choices, answerIndex } = makeNumericChoices(
        answer,
        [delta, -delta, delta * 2, 1, -1],
        rng,
      );
      return {
        level,
        sequence: nums.slice(0, 5).map(String),
        choices,
        answerIndex,
        rule: up ? `Add ${step} each time` : `Subtract ${step} each time`,
      };
    }
    if (kind === 1) {
      // Doubling
      const start = randInt(rng, 1, 5);
      const nums = Array.from({ length: 6 }, (_, i) => start * 2 ** i);
      const answer = nums[5]!;
      const { choices, answerIndex } = makeNumericChoices(
        answer,
        [nums[4]!, -nums[3]!, nums[3]!, 2],
        rng,
      );
      return {
        level,
        sequence: nums.slice(0, 5).map(String),
        choices,
        answerIndex,
        rule: "Double the number each time",
      };
    }
    // Visual repeating cycle (A B A B A -> B, or A B C A B -> C)
    const palette = shuffled([...EMOJI_SETS[randInt(rng, 0, EMOJI_SETS.length - 1)]!], rng);
    const period = rng() < 0.5 ? 2 : 3;
    const seq = Array.from({ length: 5 }, (_, i) => palette[i % period]!);
    const answer = palette[5 % period]!;
    const choices = shuffled(palette.slice(0, 4), rng);
    return {
      level,
      sequence: seq,
      choices,
      answerIndex: choices.indexOf(answer),
      rule: `Repeats every ${period} symbols`,
    };
  }

  if (level === "medium") {
    const kind = randInt(rng, 0, 2);
    if (kind === 0) {
      // Growing step: +d, +(d+1), +(d+2)...
      const start = randInt(rng, 1, 12);
      const base = randInt(rng, 1, 4);
      const nums = [start];
      for (let i = 0; i < 5; i++) nums.push(nums[i]! + base + i);
      const answer = nums[5]!;
      const { choices, answerIndex } = makeNumericChoices(answer, [1, -1, 2, -2, 3], rng);
      return {
        level,
        sequence: nums.slice(0, 5).map(String),
        choices,
        answerIndex,
        rule: `Step grows by 1 each time (+${base}, +${base + 1}, +${base + 2}…)`,
      };
    }
    if (kind === 1) {
      // Alternating +a, -b
      const a = randInt(rng, 4, 9);
      const b = randInt(rng, 1, a - 2);
      const nums = [randInt(rng, 5, 18)];
      for (let i = 0; i < 5; i++) nums.push(nums[i]! + (i % 2 === 0 ? a : -b));
      const answer = nums[5]!;
      const { choices, answerIndex } = makeNumericChoices(answer, [a, -b, 2, -2], rng);
      return {
        level,
        sequence: nums.slice(0, 5).map(String),
        choices,
        answerIndex,
        rule: `Alternates +${a}, then −${b}`,
      };
    }
    // Shifted squares: n^2 + k
    const k = randInt(rng, 0, 5);
    const offset = randInt(rng, 1, 3);
    const nums = Array.from({ length: 6 }, (_, i) => (i + offset) ** 2 + k);
    const answer = nums[5]!;
    const { choices, answerIndex } = makeNumericChoices(answer, [2, -2, 4, -4, 1], rng);
    return {
      level,
      sequence: nums.slice(0, 5).map(String),
      choices,
      answerIndex,
      rule: k === 0 ? "Square numbers (n²)" : `Square numbers plus ${k} (n² + ${k})`,
    };
  }

  // Hard
  const kind = randInt(rng, 0, 2);
  if (kind === 0) {
    // Fibonacci-style sum of previous two
    const a = randInt(rng, 1, 5);
    const b = randInt(rng, 2, 7);
    const nums = [a, b];
    for (let i = 2; i < 6; i++) nums.push(nums[i - 1]! + nums[i - 2]!);
    const answer = nums[5]!;
    const { choices, answerIndex } = makeNumericChoices(answer, [2, -2, nums[3]!, -3], rng);
    return {
      level,
      sequence: nums.slice(0, 5).map(String),
      choices,
      answerIndex,
      rule: "Each number is the sum of the two before it",
    };
  }
  if (kind === 1) {
    // x2 + c
    const c = randInt(rng, 1, 3) * (rng() < 0.7 ? 1 : -1);
    const nums = [randInt(rng, 2, 5)];
    for (let i = 0; i < 5; i++) nums.push(nums[i]! * 2 + c);
    const answer = nums[5]!;
    const { choices, answerIndex } = makeNumericChoices(answer, [2, -2, c * 2, 4], rng);
    return {
      level,
      sequence: nums.slice(0, 5).map(String),
      choices,
      answerIndex,
      rule: c > 0 ? `Double and add ${c}` : `Double and subtract ${Math.abs(c)}`,
    };
  }
  // Growing-gap alphabet: A, C, F, J, O -> U (+2, +3, +4, +5, +6)
  const start = randInt(rng, 0, 4);
  const letters: string[] = [];
  let pos = start;
  for (let i = 0; i < 6; i++) {
    letters.push(String.fromCharCode(65 + pos));
    pos += i + 2;
  }
  const answerPos = pos - 7;
  const answer = letters[5]!;
  const decoys = new Set<string>();
  for (const d of [-1, 1, -2, 2, -3, 3, -4, 4]) {
    if (decoys.size >= 3) break;
    const p = answerPos + d;
    if (p >= 0 && p < 26) {
      const ch = String.fromCharCode(65 + p);
      if (ch !== answer) decoys.add(ch);
    }
  }
  const choices = shuffled([answer, ...decoys], rng);
  return {
    level,
    sequence: letters.slice(0, 5),
    choices,
    answerIndex: choices.indexOf(answer),
    rule: "Alphabet jump grows by 1 each step (+2, +3, +4…)",
  };
}

function levelPlan(choice: PatternsLevel, rounds: number): Level[] {
  if (choice !== "auto") return Array.from({ length: rounds }, () => choice);
  return Array.from({ length: rounds }, (_, i) => {
    const ratio = i / Math.max(1, rounds - 1);
    if (ratio < 0.35) return "easy";
    if (ratio < 0.72) return "medium";
    return "hard";
  });
}

const active = (state: PatternsState) => state.players.filter((p) => !p.left);

function startReveal(state: PatternsState, at: number): PatternsState {
  // Reset streaks for active players who didn't answer in time.
  const players = state.players.map((p) =>
    !p.left && state.picks[p.id] === undefined ? { ...p, streak: 0 } : p,
  );
  return {
    ...state,
    players,
    phase: "reveal",
    phaseStartsAt: at,
    phaseEndsAt: at + PATTERNS_REVEAL_MS,
  };
}

function nextRoundOrFinish(state: PatternsState, at: number): PatternsState {
  const next = state.round + 1;
  if (next >= state.puzzles.length) {
    return { ...state, finishedAt: at };
  }
  return {
    ...state,
    round: next,
    phase: "play",
    phaseStartsAt: at,
    phaseEndsAt: at + state.settings.timeLimitSeconds * 1000,
    picks: {},
  };
}

function advance(state: PatternsState, now: number): PatternsState {
  let current = state;
  while (current.finishedAt === null) {
    if (current.phase === "countdown") {
      if (now < current.phaseStartsAt) break;
      current = { ...current, phase: "play" };
      continue;
    }
    if (current.phase === "play") {
      const act = active(current);
      if (act.length > 0 && act.every((p) => current.picks[p.id] !== undefined)) {
        current = startReveal(current, Math.min(now, current.phaseEndsAt));
        continue;
      }
      if (now >= current.phaseEndsAt) {
        current = startReveal(current, current.phaseEndsAt);
        continue;
      }
      break;
    }
    if (current.phase === "reveal") {
      if (now < current.phaseEndsAt) break;
      current = nextRoundOrFinish(current, current.phaseEndsAt);
      continue;
    }
  }
  return current;
}

function computeStandings(state: PatternsState): PatternsStanding[] {
  const ordered = state.players
    .map((p) => ({
      playerId: p.id,
      nickname: p.nickname,
      rank: 1,
      points: p.points,
      correct: p.correct,
      streak: p.streak,
      bestStreak: p.bestStreak,
      left: p.left,
    }))
    .sort((a, b) => {
      if (a.left !== b.left) return a.left ? 1 : -1;
      if (b.points !== a.points) return b.points - a.points;
      if (b.correct !== a.correct) return b.correct - a.correct;
      return a.nickname.localeCompare(b.nickname);
    });
  for (let i = 0; i < ordered.length; i++) {
    const prev = ordered[i - 1];
    const curr = ordered[i]!;
    if (prev && prev.left === curr.left && prev.points === curr.points) {
      curr.rank = prev.rank;
    } else {
      curr.rank = i + 1;
    }
  }
  return ordered;
}

export const patternsGame: GameModule<
  PatternsSettings,
  unknown,
  PatternsState,
  PatternsAction,
  PatternsView
> = {
  id: "patterns",
  name: "Pattern / Sequences",
  minPlayers: 1,
  maxPlayers: 20,
  settingsSchema: patternsSettingsSchema,
  defaultSettings: DEFAULT_PATTERNS_SETTINGS,
  actionSchema: patternsActionSchema,

  contentNeeded() {
    return null;
  },

  setup({ settings, players, seed, now }) {
    const rng = seededRng(seed);
    const puzzles = levelPlan(settings.level, settings.rounds).map((lvl) =>
      generatePattern(lvl, rng),
    );
    const playStartsAt = now + PATTERNS_COUNTDOWN_MS;
    return {
      settings,
      puzzles,
      players: players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        left: false,
        points: 0,
        correct: 0,
        streak: 0,
        bestStreak: 0,
        totalMs: 0,
      })),
      round: 0,
      phase: "countdown",
      phaseStartsAt: playStartsAt,
      phaseEndsAt: playStartsAt + settings.timeLimitSeconds * 1000,
      picks: {},
      finishedAt: null,
    };
  },

  onAction(state, playerId, action, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return reject("The game is already over.");
    if (current.phase !== "play") return reject("Wait for the next sequence.");
    const player = current.players.find((p) => p.id === playerId && !p.left);
    if (!player) return reject("You're not in this game.");
    if (current.picks[playerId] !== undefined) return reject("Already answered.");

    const puzzle = current.puzzles[current.round]!;
    const correct = action.index === puzzle.answerIndex;
    const totalMs = Math.max(1, current.phaseEndsAt - current.phaseStartsAt);
    const elapsed = Math.max(0, Math.min(totalMs, now - current.phaseStartsAt));
    const leftRatio = Math.max(0, Math.min(1, (current.phaseEndsAt - now) / totalMs));
    const nextStreak = correct ? player.streak + 1 : 0;
    const streakBonus = correct && nextStreak >= 3 ? PATTERNS_STREAK_BONUS : 0;
    const points = correct ? Math.round(400 + 600 * leftRatio) + streakBonus : 0;

    const pick: PatternsPick = { index: action.index, correct, points, timeMs: elapsed };
    const players = current.players.map((p) =>
      p.id === playerId
        ? {
            ...p,
            points: p.points + points,
            correct: p.correct + (correct ? 1 : 0),
            streak: nextStreak,
            bestStreak: Math.max(p.bestStreak, nextStreak),
            totalMs: p.totalMs + elapsed,
          }
        : p,
    );

    return advance({ ...current, players, picks: { ...current.picks, [playerId]: pick } }, now);
  },

  tick(state, now) {
    return advance(state, now);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    if (state.phase === "countdown") return state.phaseStartsAt;
    return state.phaseEndsAt;
  },

  isFinished(state) {
    return state.finishedAt !== null;
  },

  onPlayerLeft(state, playerId, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return current;
    const players = current.players.map((p) => (p.id === playerId ? { ...p, left: true } : p));
    return advance({ ...current, players }, now);
  },

  onPlayerJoined(state, player: GamePlayer, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return current;
    const existing = current.players.find((p) => p.id === player.id);
    if (existing) {
      return {
        ...current,
        players: current.players.map((p) => (p.id === player.id ? { ...p, left: false } : p)),
      };
    }
    return {
      ...current,
      players: [
        ...current.players,
        {
          id: player.id,
          nickname: player.nickname,
          left: false,
          points: 0,
          correct: 0,
          streak: 0,
          bestStreak: 0,
          totalMs: 0,
        },
      ],
    };
  },

  viewFor(state, playerId): PatternsView {
    const standings = computeStandings(state);
    const puzzle = state.puzzles[state.round];
    let stage: PatternsStage;

    if (state.finishedAt !== null || !puzzle) {
      stage = { kind: "done" };
    } else if (state.phase === "countdown") {
      stage = { kind: "countdown", round: state.round, startsAt: state.phaseStartsAt };
    } else if (state.phase === "play") {
      const act = active(state);
      stage = {
        kind: "play",
        round: state.round,
        level: puzzle.level,
        sequence: puzzle.sequence,
        choices: puzzle.choices,
        startsAt: state.phaseStartsAt,
        deadline: state.phaseEndsAt,
        answered: act.filter((p) => state.picks[p.id] !== undefined).map((p) => p.id),
        total: act.length,
      };
    } else {
      stage = {
        kind: "reveal",
        round: state.round,
        level: puzzle.level,
        sequence: puzzle.sequence,
        choices: puzzle.choices,
        answerIndex: puzzle.answerIndex,
        rule: puzzle.rule,
        endsAt: state.phaseEndsAt,
      };
    }

    return {
      game: "patterns",
      rounds: state.puzzles.length,
      timeLimitSeconds: state.settings.timeLimitSeconds,
      level: state.settings.level,
      stage,
      myPick: state.picks[playerId] ?? null,
      me: standings.find((s) => s.playerId === playerId) ?? null,
      standings,
      final: state.finishedAt !== null,
    };
  },

  summarize(state) {
    const standings = computeStandings(state);
    return {
      category: null,
      difficulty: state.settings.level,
      mode: `${state.settings.timeLimitSeconds}s`,
      rounds: state.puzzles.length,
      players: standings.map((s) => ({
        playerId: s.playerId,
        placing: s.rank,
        score: s.points,
        correct: s.correct,
      })),
    };
  },
};
