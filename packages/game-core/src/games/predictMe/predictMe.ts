import { z } from "zod";
import { matchesAnswer, TYPED_ANSWER_MAX_LENGTH } from "../answers";
import type { GameModule, GamePlayer, Rejection } from "../types";
import {
  DEFAULT_PREDICT_ME_SETTINGS,
  predictMeSettingsSchema,
  type PredictMeContentRequest,
  type PredictMePrompt,
  type PredictMeSettings,
} from "./settings";

/**
 * Predict Me: each round one player is in the Hot Seat and privately types a short answer to a
 * personal prompt while everyone else simultaneously types their prediction of what they'll say.
 * At the reveal, automatic fuzzy matching scores exact/close predictions (+200 pts), and the
 * Hot Seat player can also tap "Close enough!" on any friend's prediction to award +150 pts.
 */

export const PREDICT_ME_COUNTDOWN_MS = 3000;
export const PREDICT_ME_REVEAL_MS = 8500;
export const PREDICT_ME_EXACT_POINTS = 200;
export const PREDICT_ME_ACCEPTED_POINTS = 150;
export const PREDICT_ME_SUBJECT_BONUS = 50;

export const predictMeActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("submit"), text: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH) }),
  /** Hot-seat player accepts a close-enough prediction during the reveal. */
  z.object({ type: z.literal("accept"), targetId: z.string().min(1).max(64) }),
  /** Hot-seat player advances past the reveal once they're done checking predictions. */
  z.object({ type: z.literal("next") }),
]);

export type PredictMeAction = z.infer<typeof predictMeActionSchema>;

interface PredictMePlayer {
  id: string;
  nickname: string;
  left: boolean;
  inFrom: number;
  points: number;
  matches: number;
}

export interface PredictMePrediction {
  playerId: string;
  nickname: string;
  text: string;
  status: "exact" | "accepted" | "miss";
  points: number;
}

export interface PredictMeRoundResult {
  round: number;
  prompt: PredictMePrompt;
  subjectId: string;
  subjectName: string;
  subjectAnswer: string | null;
  predictions: PredictMePrediction[];
}

export interface PredictMeState {
  settings: PredictMeSettings;
  prompts: PredictMePrompt[];
  players: PredictMePlayer[];
  round: number;
  phase: "countdown" | "answer" | "reveal";
  phaseStartsAt: number;
  phaseEndsAt: number;
  subjectId: string;
  /** Answers submitted this round by playerId (hidden until reveal). */
  submissions: Record<string, string>;
  /** The current reveal's predictions (mutable during reveal when subject taps "Close enough"). */
  currentResult: PredictMeRoundResult | null;
  history: PredictMeRoundResult[];
  finishedAt: number | null;
}

export interface PredictMeStanding {
  playerId: string;
  nickname: string;
  rank: number;
  points: number;
  matches: number;
  left: boolean;
}

export type PredictMeStage =
  | { kind: "countdown"; round: number; startsAt: number }
  | {
      kind: "answer";
      round: number;
      prompt: PredictMePrompt;
      subjectId: string;
      subjectName: string;
      startsAt: number;
      deadline: number;
      submitted: string[];
      total: number;
    }
  | {
      kind: "reveal";
      round: number;
      result: PredictMeRoundResult;
      endsAt: number;
    }
  | { kind: "done" };

export interface PredictMeView {
  game: "predict-me";
  rounds: number;
  answerSeconds: number;
  pack: PredictMeSettings["pack"];
  stage: PredictMeStage;
  isSubject: boolean;
  status: "playing" | "queued" | "left" | "watching";
  canSubmit: boolean;
  mySubmission: string | null;
  me: PredictMeStanding | null;
  standings: PredictMeStanding[];
  history: PredictMeRoundResult[];
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

const active = (state: PredictMeState) => state.players.filter((p) => !p.left);
const inRound = (p: PredictMePlayer, round: number) => !p.left && p.inFrom <= round;
const roundPlayers = (state: PredictMeState) =>
  state.players.filter((p) => inRound(p, state.round));

function pickSubject(players: PredictMePlayer[], round: number): string {
  const elig = players.filter((p) => !p.left);
  return elig[round % Math.max(1, elig.length)]?.id ?? players[0]?.id ?? "";
}

function startReveal(state: PredictMeState, at: number): PredictMeState {
  const subject = state.players.find((p) => p.id === state.subjectId);
  const subjectAnswer = state.submissions[state.subjectId]?.trim() ?? null;
  const predictions: PredictMePrediction[] = [];
  let matchedCount = 0;

  const pointsDelta = new Map<string, { pts: number; matched: number }>();
  for (const p of roundPlayers(state)) {
    if (p.id === state.subjectId) continue;
    const text = state.submissions[p.id]?.trim();
    if (!text) continue;
    const exact = subjectAnswer !== null && matchesAnswer(text, [subjectAnswer]);
    const pts = exact ? PREDICT_ME_EXACT_POINTS : 0;
    if (exact) {
      matchedCount += 1;
      pointsDelta.set(p.id, { pts, matched: 1 });
    }
    predictions.push({
      playerId: p.id,
      nickname: p.nickname,
      text,
      status: exact ? "exact" : "miss",
      points: pts,
    });
  }

  if (matchedCount > 0 && subject) {
    pointsDelta.set(subject.id, { pts: matchedCount * PREDICT_ME_SUBJECT_BONUS, matched: 0 });
  }

  const players = state.players.map((p) => {
    const d = pointsDelta.get(p.id);
    return d ? { ...p, points: p.points + d.pts, matches: p.matches + d.matched } : p;
  });

  const result: PredictMeRoundResult = {
    round: state.round,
    prompt: state.prompts[state.round]!,
    subjectId: state.subjectId,
    subjectName: subject?.nickname ?? "Player",
    subjectAnswer,
    predictions,
  };

  return {
    ...state,
    players,
    phase: "reveal",
    phaseStartsAt: at,
    phaseEndsAt: at + PREDICT_ME_REVEAL_MS,
    currentResult: result,
  };
}

function nextRoundOrFinish(state: PredictMeState, at: number): PredictMeState {
  const history = state.currentResult ? [...state.history, state.currentResult] : state.history;
  const next = state.round + 1;
  if (next >= state.prompts.length || active(state).length < 2) {
    return { ...state, history, currentResult: null, finishedAt: at };
  }
  const ms = state.settings.answerSeconds * 1000;
  return {
    ...state,
    round: next,
    phase: "answer",
    phaseStartsAt: at,
    phaseEndsAt: at + ms,
    subjectId: pickSubject(state.players, next),
    submissions: {},
    currentResult: null,
    history,
  };
}

function advance(state: PredictMeState, now: number): PredictMeState {
  let current = state;
  while (current.finishedAt === null) {
    if (current.phase === "countdown") {
      if (now < current.phaseStartsAt) break;
      current = { ...current, phase: "answer" };
      continue;
    }
    if (current.phase === "answer") {
      const rp = roundPlayers(current);
      if (rp.length > 0 && rp.every((p) => current.submissions[p.id] !== undefined)) {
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

function computeStandings(state: PredictMeState): PredictMeStanding[] {
  const ordered = state.players
    .map((p) => ({
      playerId: p.id,
      nickname: p.nickname,
      rank: 1,
      points: p.points,
      matches: p.matches,
      left: p.left,
    }))
    .sort((a, b) => {
      if (a.left !== b.left) return a.left ? 1 : -1;
      if (b.points !== a.points) return b.points - a.points;
      if (b.matches !== a.matches) return b.matches - a.matches;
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

export const predictMeGame: GameModule<
  PredictMeSettings,
  PredictMePrompt[],
  PredictMeState,
  PredictMeAction,
  PredictMeView
> = {
  id: "predict-me",
  name: "Predict Me",
  minPlayers: 2,
  maxPlayers: 20,
  settingsSchema: predictMeSettingsSchema,
  defaultSettings: DEFAULT_PREDICT_ME_SETTINGS,
  actionSchema: predictMeActionSchema,

  contentNeeded(settings): PredictMeContentRequest {
    return { kind: "predict-me-prompts", pack: settings.pack, count: settings.rounds };
  },

  typedText(action) {
    return action.type === "submit" ? action.text : null;
  },

  setup({ settings, content, players, now }) {
    const prompts = content.slice(0, settings.rounds);
    const list: PredictMePlayer[] = players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      left: false,
      inFrom: 0,
      points: 0,
      matches: 0,
    }));
    const answerStartsAt = now + PREDICT_ME_COUNTDOWN_MS;
    return {
      settings,
      prompts,
      players: list,
      round: 0,
      phase: "countdown",
      phaseStartsAt: answerStartsAt,
      phaseEndsAt: answerStartsAt + settings.answerSeconds * 1000,
      subjectId: pickSubject(list, 0),
      submissions: {},
      currentResult: null,
      history: [],
      finishedAt: prompts.length === 0 || list.length < 2 ? now : null,
    };
  },

  onAction(state, playerId, action, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return reject("The game is already over.");

    if (action.type === "submit") {
      if (current.phase !== "answer") return reject("Submissions aren't open right now.");
      const player = current.players.find((p) => p.id === playerId);
      if (!player || !inRound(player, current.round)) {
        return reject("You'll join from the next round.");
      }
      if (current.submissions[playerId] !== undefined) return reject("Already submitted.");
      const trimmed = action.text.trim();
      if (!trimmed) return reject("Type an answer first.");
      const next: PredictMeState = {
        ...current,
        submissions: { ...current.submissions, [playerId]: trimmed },
      };
      return advance(next, now);
    }

    if (action.type === "accept") {
      if (current.phase !== "reveal" || !current.currentResult) {
        return reject("Reveal isn't active right now.");
      }
      if (playerId !== current.subjectId) {
        return reject("Only the hot-seat player can accept close answers.");
      }
      const target = current.currentResult.predictions.find((p) => p.playerId === action.targetId);
      if (!target || target.status !== "miss") return reject("That prediction is already scored.");

      const predictions = current.currentResult.predictions.map((p) =>
        p.playerId === action.targetId
          ? { ...p, status: "accepted" as const, points: PREDICT_ME_ACCEPTED_POINTS }
          : p,
      );
      const players = current.players.map((p) => {
        if (p.id === action.targetId) {
          return { ...p, points: p.points + PREDICT_ME_ACCEPTED_POINTS, matches: p.matches + 1 };
        }
        if (p.id === current.subjectId) {
          return { ...p, points: p.points + PREDICT_ME_SUBJECT_BONUS };
        }
        return p;
      });
      return {
        ...current,
        players,
        currentResult: { ...current.currentResult, predictions },
      };
    }

    // "next" — hot-seat player skips remaining reveal wait.
    if (current.phase !== "reveal" || playerId !== current.subjectId) {
      return reject("Can't advance right now.");
    }
    return nextRoundOrFinish(current, now);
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
    const next = { ...current, players };
    if (active(next).length < 2) return { ...next, finishedAt: now };
    return advance(next, now);
  },

  onPlayerJoined(state, player: GamePlayer, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return current;
    const inFrom = current.phase === "countdown" ? current.round : current.round + 1;
    const existing = current.players.find((p) => p.id === player.id);
    if (existing) {
      return {
        ...current,
        players: current.players.map((p) =>
          p.id === player.id ? { ...p, left: false, inFrom: Math.max(p.inFrom, inFrom) } : p,
        ),
      };
    }
    return {
      ...current,
      players: [
        ...current.players,
        { id: player.id, nickname: player.nickname, left: false, inFrom, points: 0, matches: 0 },
      ],
    };
  },

  viewFor(state, playerId): PredictMeView {
    const standings = computeStandings(state);
    const player = state.players.find((p) => p.id === playerId);
    const status: PredictMeView["status"] = !player
      ? "watching"
      : player.left
        ? "left"
        : player.inFrom > state.round
          ? "queued"
          : "playing";
    const isSubject = playerId === state.subjectId;
    const mySubmission = state.submissions[playerId] ?? null;
    const canSubmit =
      state.finishedAt === null &&
      state.phase === "answer" &&
      status === "playing" &&
      mySubmission === null;

    let stage: PredictMeStage;
    if (state.finishedAt !== null) {
      stage = { kind: "done" };
    } else if (state.phase === "countdown") {
      stage = { kind: "countdown", round: state.round, startsAt: state.phaseStartsAt };
    } else if (state.phase === "answer") {
      const rp = roundPlayers(state);
      const subjectName = state.players.find((p) => p.id === state.subjectId)?.nickname ?? "Player";
      stage = {
        kind: "answer",
        round: state.round,
        prompt: state.prompts[state.round]!,
        subjectId: state.subjectId,
        subjectName,
        startsAt: state.phaseStartsAt,
        deadline: state.phaseEndsAt,
        submitted: rp.filter((p) => state.submissions[p.id] !== undefined).map((p) => p.id),
        total: rp.length,
      };
    } else {
      stage = {
        kind: "reveal",
        round: state.round,
        result: state.currentResult!,
        endsAt: state.phaseEndsAt,
      };
    }

    return {
      game: "predict-me",
      rounds: state.prompts.length,
      answerSeconds: state.settings.answerSeconds,
      pack: state.settings.pack,
      stage,
      isSubject,
      status,
      canSubmit,
      mySubmission,
      me: standings.find((s) => s.playerId === playerId) ?? null,
      standings,
      history: state.history,
      final: state.finishedAt !== null,
    };
  },

  summarize(state) {
    const standings = computeStandings(state);
    return {
      category: state.settings.pack,
      difficulty: null,
      mode: `${state.settings.answerSeconds}s`,
      rounds: state.history.length,
      players: standings.map((s) => ({
        playerId: s.playerId,
        placing: s.rank,
        score: s.points,
        correct: s.matches,
      })),
    };
  },
};
