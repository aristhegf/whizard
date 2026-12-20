import { z } from "zod";
import type { GameModule, GamePlayer, Rejection } from "../types";
import {
  DEFAULT_WOULD_YOU_RATHER_SETTINGS,
  wouldYouRatherSettingsSchema,
  type WouldYouRatherContentRequest,
  type WouldYouRatherPrompt,
  type WouldYouRatherSettings,
} from "./settings";

/**
 * Would You Rather: two wild options (A vs B) come up and everyone picks a side. Once everyone
 * votes or the clock runs out, the dramatic percentage split reveals who picked what. Reading
 * the room (picking the majority side) scores 100 points; an exact 50/50 split awards 150
 * "Split Mind" points to everyone who voted.
 */

export const WOULD_YOU_RATHER_COUNTDOWN_MS = 3000;
export const WOULD_YOU_RATHER_REVEAL_MS = 5500;
export const WOULD_YOU_RATHER_MAJORITY_POINTS = 100;
export const WOULD_YOU_RATHER_SPLIT_POINTS = 150;

export type WouldYouRatherSide = "a" | "b";

export const wouldYouRatherActionSchema = z.object({
  type: z.literal("vote"),
  side: z.enum(["a", "b"]),
});

export type WouldYouRatherAction = z.infer<typeof wouldYouRatherActionSchema>;

interface WouldYouRatherPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** First round this player votes in. Late joiners wait for the next round. */
  inFrom: number;
}

export interface WouldYouRatherRoundResult {
  prompt: WouldYouRatherPrompt;
  votesA: string[];
  votesB: string[];
  /** "a" | "b" for a clear majority, "tie" for a 50/50 split, null if nobody voted. */
  majority: WouldYouRatherSide | "tie" | null;
  scorers: string[];
  pointsAwarded: number;
}

export interface WouldYouRatherState {
  settings: WouldYouRatherSettings;
  prompts: WouldYouRatherPrompt[];
  players: WouldYouRatherPlayer[];
  round: number;
  phase: "countdown" | "vote" | "reveal";
  voteStartsAt: number;
  voteEndsAt: number;
  revealEndsAt: number | null;
  votes: Record<string, WouldYouRatherSide>;
  results: WouldYouRatherRoundResult[];
  finishedAt: number | null;
}

export interface WouldYouRatherStanding {
  playerId: string;
  nickname: string;
  rank: number;
  points: number;
  reads: number;
  splits: number;
  voted: number;
  left: boolean;
}

export interface WouldYouRatherRecap {
  round: number;
  prompt: WouldYouRatherPrompt;
  percentA: number;
  percentB: number;
  countA: number;
  countB: number;
  majority: WouldYouRatherSide | "tie" | null;
}

export type WouldYouRatherStage =
  | { kind: "countdown"; round: number; startsAt: number }
  | {
      kind: "vote";
      round: number;
      prompt: WouldYouRatherPrompt;
      startsAt: number;
      deadline: number;
      voted: string[];
      voters: number;
    }
  | {
      kind: "reveal";
      round: number;
      prompt: WouldYouRatherPrompt;
      endsAt: number;
      countA: number;
      countB: number;
      percentA: number;
      percentB: number;
      /** Player IDs who picked A/B, or null when votes are anonymous. */
      votersA: string[] | null;
      votersB: string[] | null;
      majority: WouldYouRatherSide | "tie" | null;
      pointsAwarded: number;
    }
  | { kind: "done" };

export interface WouldYouRatherView {
  game: "would-you-rather";
  rounds: number;
  voteMs: number;
  anonymousVotes: boolean;
  pack: WouldYouRatherSettings["pack"];
  stage: WouldYouRatherStage;
  status: "playing" | "queued" | "left" | "watching";
  canVote: boolean;
  myVote: WouldYouRatherSide | null;
  myPoints: number | null;
  me: WouldYouRatherStanding | null;
  standings: WouldYouRatherStanding[];
  history: WouldYouRatherRecap[];
  playerCount: number;
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

const active = (state: WouldYouRatherState) => state.players.filter((p) => !p.left);
const inRound = (p: WouldYouRatherPlayer, round: number) => !p.left && p.inFrom <= round;
const roundPlayers = (state: WouldYouRatherState) =>
  state.players.filter((p) => inRound(p, state.round));
const allVoted = (state: WouldYouRatherState) =>
  roundPlayers(state).every((p) => state.votes[p.id] !== undefined);

function percents(a: number, b: number): { percentA: number; percentB: number } {
  const total = a + b;
  if (total === 0) return { percentA: 50, percentB: 50 };
  const percentA = Math.round((a / total) * 100);
  return { percentA, percentB: 100 - percentA };
}

function startReveal(state: WouldYouRatherState, at: number): WouldYouRatherState {
  const votesA: string[] = [];
  const votesB: string[] = [];
  for (const p of roundPlayers(state)) {
    const side = state.votes[p.id];
    if (side === "a") votesA.push(p.id);
    else if (side === "b") votesB.push(p.id);
  }
  const total = votesA.length + votesB.length;
  let majority: WouldYouRatherSide | "tie" | null = null;
  let scorers: string[] = [];
  let pointsAwarded = 0;

  if (total > 0) {
    if (votesA.length > votesB.length) {
      majority = "a";
      scorers = votesA;
      pointsAwarded = WOULD_YOU_RATHER_MAJORITY_POINTS;
    } else if (votesB.length > votesA.length) {
      majority = "b";
      scorers = votesB;
      pointsAwarded = WOULD_YOU_RATHER_MAJORITY_POINTS;
    } else {
      majority = "tie";
      scorers = [...votesA, ...votesB];
      pointsAwarded = WOULD_YOU_RATHER_SPLIT_POINTS;
    }
  }

  const result: WouldYouRatherRoundResult = {
    prompt: state.prompts[state.round]!,
    votesA,
    votesB,
    majority,
    scorers,
    pointsAwarded,
  };
  return {
    ...state,
    phase: "reveal",
    revealEndsAt: at + WOULD_YOU_RATHER_REVEAL_MS,
    results: [...state.results, result],
  };
}

function nextRoundOrFinish(state: WouldYouRatherState, at: number): WouldYouRatherState {
  const next = state.round + 1;
  if (next >= state.prompts.length || active(state).length < 2) {
    return { ...state, revealEndsAt: null, finishedAt: at };
  }
  const voteMs = state.settings.voteSeconds * 1000;
  return {
    ...state,
    round: next,
    phase: "vote",
    voteStartsAt: at,
    voteEndsAt: at + voteMs,
    revealEndsAt: null,
    votes: {},
  };
}

function advance(state: WouldYouRatherState, now: number): WouldYouRatherState {
  let current = state;
  while (current.finishedAt === null) {
    if (current.phase === "countdown") {
      if (now < current.voteStartsAt) break;
      current = { ...current, phase: "vote" };
      continue;
    }
    if (current.phase === "vote") {
      if (allVoted(current) && roundPlayers(current).length > 0) {
        current = startReveal(current, Math.min(now, current.voteEndsAt));
        continue;
      }
      if (now >= current.voteEndsAt) {
        current = startReveal(current, current.voteEndsAt);
        continue;
      }
      break;
    }
    if (current.phase === "reveal") {
      if (current.revealEndsAt === null || now < current.revealEndsAt) break;
      current = nextRoundOrFinish(current, current.revealEndsAt);
      continue;
    }
  }
  return current;
}

function computeStandings(state: WouldYouRatherState): WouldYouRatherStanding[] {
  const stats = new Map<string, { points: number; reads: number; splits: number; voted: number }>();
  for (const p of state.players) {
    stats.set(p.id, { points: 0, reads: 0, splits: 0, voted: 0 });
  }
  for (const r of state.results) {
    for (const id of [...r.votesA, ...r.votesB]) {
      const s = stats.get(id);
      if (s) s.voted += 1;
    }
    for (const id of r.scorers) {
      const s = stats.get(id);
      if (!s) continue;
      s.points += r.pointsAwarded;
      if (r.majority === "tie") s.splits += 1;
      else s.reads += 1;
    }
  }

  const ordered = state.players
    .map((p) => {
      const s = stats.get(p.id)!;
      return {
        playerId: p.id,
        nickname: p.nickname,
        rank: 1,
        points: s.points,
        reads: s.reads,
        splits: s.splits,
        voted: s.voted,
        left: p.left,
      };
    })
    .sort((a, b) => {
      if (a.left !== b.left) return a.left ? 1 : -1;
      if (b.points !== a.points) return b.points - a.points;
      if (b.reads !== a.reads) return b.reads - a.reads;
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

function buildHistory(state: WouldYouRatherState): WouldYouRatherRecap[] {
  return state.results.map((r, i) => {
    const { percentA, percentB } = percents(r.votesA.length, r.votesB.length);
    return {
      round: i,
      prompt: r.prompt,
      percentA,
      percentB,
      countA: r.votesA.length,
      countB: r.votesB.length,
      majority: r.majority,
    };
  });
}

export const wouldYouRatherGame: GameModule<
  WouldYouRatherSettings,
  WouldYouRatherPrompt[],
  WouldYouRatherState,
  WouldYouRatherAction,
  WouldYouRatherView
> = {
  id: "would-you-rather",
  name: "Would You Rather",
  minPlayers: 2,
  maxPlayers: 20,
  settingsSchema: wouldYouRatherSettingsSchema,
  defaultSettings: DEFAULT_WOULD_YOU_RATHER_SETTINGS,
  actionSchema: wouldYouRatherActionSchema,

  contentNeeded(settings): WouldYouRatherContentRequest {
    return { kind: "would-you-rather-prompts", pack: settings.pack, count: settings.rounds };
  },

  setup({ settings, content, players, now }) {
    const prompts = content.slice(0, settings.rounds);
    const voteStartsAt = now + WOULD_YOU_RATHER_COUNTDOWN_MS;
    const voteEndsAt = voteStartsAt + settings.voteSeconds * 1000;
    return {
      settings,
      prompts,
      players: players.map((p) => ({ id: p.id, nickname: p.nickname, left: false, inFrom: 0 })),
      round: 0,
      phase: "countdown",
      voteStartsAt,
      voteEndsAt,
      revealEndsAt: null,
      votes: {},
      results: [],
      finishedAt: prompts.length === 0 ? now : null,
    };
  },

  onAction(state, playerId, action, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return reject("The game is already over.");
    if (current.phase !== "vote") return reject("Voting isn't open right now.");
    const player = current.players.find((p) => p.id === playerId);
    if (!player || !inRound(player, current.round)) {
      return reject("You'll join from the next round.");
    }
    if (current.votes[playerId] !== undefined) return reject("You've already voted.");

    const next: WouldYouRatherState = {
      ...current,
      votes: { ...current.votes, [playerId]: action.side },
    };
    return advance(next, now);
  },

  tick(state, now) {
    return advance(state, now);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    if (state.phase === "countdown") return state.voteStartsAt;
    if (state.phase === "vote") return state.voteEndsAt;
    return state.revealEndsAt;
  },

  isFinished(state) {
    return state.finishedAt !== null;
  },

  onPlayerLeft(state, playerId, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return current;
    const players = current.players.map((p) => (p.id === playerId ? { ...p, left: true } : p));
    const next = { ...current, players };
    if (active(next).length < 2) {
      return { ...next, revealEndsAt: null, finishedAt: now };
    }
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
        { id: player.id, nickname: player.nickname, left: false, inFrom },
      ],
    };
  },

  viewFor(state, playerId): WouldYouRatherView {
    const standings = computeStandings(state);
    const player = state.players.find((p) => p.id === playerId);
    const status: WouldYouRatherView["status"] = !player
      ? "watching"
      : player.left
        ? "left"
        : player.inFrom > state.round
          ? "queued"
          : "playing";

    const canVote =
      state.finishedAt === null &&
      state.phase === "vote" &&
      status === "playing" &&
      state.votes[playerId] === undefined;

    const myVote = state.votes[playerId] ?? null;
    const lastResult = state.results[state.results.length - 1];
    const myPoints =
      state.phase === "reveal" && lastResult && state.finishedAt === null
        ? lastResult.scorers.includes(playerId)
          ? lastResult.pointsAwarded
          : 0
        : null;

    let stage: WouldYouRatherStage;
    if (state.finishedAt !== null) {
      stage = { kind: "done" };
    } else if (state.phase === "countdown") {
      stage = { kind: "countdown", round: state.round, startsAt: state.voteStartsAt };
    } else if (state.phase === "vote") {
      const voters = roundPlayers(state);
      stage = {
        kind: "vote",
        round: state.round,
        prompt: state.prompts[state.round]!,
        startsAt: state.voteStartsAt,
        deadline: state.voteEndsAt,
        voted: voters.filter((p) => state.votes[p.id] !== undefined).map((p) => p.id),
        voters: voters.length,
      };
    } else {
      const r = lastResult!;
      const { percentA, percentB } = percents(r.votesA.length, r.votesB.length);
      stage = {
        kind: "reveal",
        round: state.round,
        prompt: r.prompt,
        endsAt: state.revealEndsAt!,
        countA: r.votesA.length,
        countB: r.votesB.length,
        percentA,
        percentB,
        votersA: state.settings.anonymousVotes ? null : r.votesA,
        votersB: state.settings.anonymousVotes ? null : r.votesB,
        majority: r.majority,
        pointsAwarded: r.pointsAwarded,
      };
    }

    return {
      game: "would-you-rather",
      rounds: state.prompts.length,
      voteMs: state.settings.voteSeconds * 1000,
      anonymousVotes: state.settings.anonymousVotes,
      pack: state.settings.pack,
      stage,
      status,
      canVote,
      myVote,
      myPoints,
      me: standings.find((s) => s.playerId === playerId) ?? null,
      standings,
      history: buildHistory(state),
      playerCount: active(state).length,
      final: state.finishedAt !== null,
    };
  },

  summarize(state) {
    const standings = computeStandings(state);
    return {
      category: state.settings.pack,
      difficulty: null,
      mode: state.settings.anonymousVotes ? "anonymous" : "open",
      rounds: state.results.length,
      players: standings.map((s) => ({
        playerId: s.playerId,
        placing: s.rank,
        score: s.points,
        correct: s.reads + s.splits,
      })),
    };
  },
};
