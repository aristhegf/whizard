import { z } from "zod";
import { answerKey, matchesAnswer, normalizeAnswer, TYPED_ANSWER_MAX_LENGTH } from "../answers";
import type { GameModule, GamePlayer, GameSummary, Rejection } from "../types";
import {
  CATEGORY_CLASH_ROUNDS,
  DEFAULT_CATEGORY_CLASH_SETTINGS,
  categoryClashSettingsSchema,
  type CategoryClashRound,
  type CategoryClashSettings,
} from "./settings";

/**
 * Category Clash: a category and a letter ("An animal beginning with B"). Everyone types as many
 * answers as they can before the server's clock ends; nobody sees anyone else's until the
 * reveal. Then, Scattergories-style: a valid answer scores, one that two or more players gave
 * scores nothing, one only you gave scores a bonus, and a rare one scores extra. Answers are
 * checked against the category's list (generously, see `../answers`); with friends, one that
 * isn't on the list goes to a quick vote, and solo it simply doesn't count.
 */

export const CATEGORY_CLASH_COUNTDOWN_MS = 3000;
export const CATEGORY_CLASH_VOTE_MS = 15_000;
export const CATEGORY_CLASH_REVEAL_MS = 9000;
/** Answers one player can give in a round. */
export const CATEGORY_CLASH_MAX_ANSWERS = 20;
export const CATEGORY_CLASH_POINTS = 100;
/** On top, with others playing, for an answer only you gave. */
export const CATEGORY_CLASH_UNIQUE_BONUS = 50;
/** On top, for a rare answer from the list. */
export const CATEGORY_CLASH_RARE_BONUS = 50;
/** Examples from the list shown at the reveal. */
export const CATEGORY_CLASH_EXAMPLES = 5;

export const categoryClashActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("answer"),
    round: z.number().int().min(0),
    text: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH),
  }),
  z.object({ type: z.literal("remove"), round: z.number().int().min(0), index: z.number().int() }),
  z.object({ type: z.literal("done"), round: z.number().int().min(0) }),
  z.object({
    type: z.literal("vote"),
    round: z.number().int().min(0),
    key: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH),
    accept: z.boolean(),
  }),
]);
export type CategoryClashAction = z.infer<typeof categoryClashActionSchema>;

export type CategoryClashStatus =
  /** On the list, or accepted by the vote, and nobody else gave it. */
  | "valid"
  /** Two or more players gave it. */
  | "repeat"
  /** Not on the list, and the vote (or playing solo) didn't let it count. */
  | "rejected";

export interface CategoryClashScored {
  text: string;
  /** The list's own spelling when it matched. */
  answer: string | null;
  status: CategoryClashStatus;
  rare: boolean;
  /** Accepted by the others' vote rather than the list. */
  voted: boolean;
  points: number;
}

/** An answer that isn't on the list, put to the others. */
export interface CategoryClashChallenge {
  key: string;
  text: string;
  /** Who gave it: they don't vote on it. */
  by: string[];
  votes: Record<string, boolean>;
}

interface ClashPlayer {
  id: string;
  nickname: string;
  left: boolean;
  /** The first round they play: someone joining mid-round starts on the next. */
  inFrom: number;
  /** What they typed, by round. */
  answers: string[][];
  /** Scored at each reveal, by round. */
  scored: (CategoryClashScored[] | null)[];
  done: boolean;
}

export interface CategoryClashState {
  settings: CategoryClashSettings;
  solo: boolean;
  /** Server only: each round's accepted answers. */
  rounds: CategoryClashRound[];
  round: number;
  phase: "countdown" | "answer" | "vote" | "reveal";
  /** When the current phase began and ends. */
  startsAt: number;
  endsAt: number;
  players: ClashPlayer[];
  challenges: CategoryClashChallenge[];
  finishedAt: number | null;
}

export interface CategoryClashStanding {
  playerId: string;
  nickname: string;
  rank: number;
  score: number;
  /** Answers that scored. */
  valid: number;
  left: boolean;
}

export interface CategoryClashResult {
  playerId: string;
  answers: CategoryClashScored[];
  points: number;
}

export type CategoryClashStage =
  | { kind: "countdown"; round: number; startsAt: number; prompt: string; letter: string }
  | {
      kind: "answer";
      round: number;
      prompt: string;
      letter: string;
      startsAt: number;
      endsAt: number;
      /** Your own answers so far. Nobody else's are sent. */
      mine: string[];
      /** How many answers each player has, and who's done, but never what they are. */
      counts: { playerId: string; count: number; done: boolean }[];
    }
  | {
      kind: "vote";
      round: number;
      prompt: string;
      letter: string;
      endsAt: number;
      challenges: { key: string; text: string; yours: boolean; myVote: boolean | null }[];
    }
  | {
      kind: "reveal";
      round: number;
      prompt: string;
      letter: string;
      endsAt: number;
      results: CategoryClashResult[];
      /** A few answers from the list, for what you might have said. */
      examples: string[];
    }
  | { kind: "queued" }
  | { kind: "watching" }
  | { kind: "done"; review: { prompt: string; letter: string; points: number; valid: number }[] };

export interface CategoryClashView {
  game: "category-clash";
  rounds: number;
  pack: CategoryClashSettings["pack"];
  solo: boolean;
  stage: CategoryClashStage;
  me: CategoryClashStanding | null;
  standings: CategoryClashStanding[];
  playerCount: number;
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

const inRound = (p: ClashPlayer, round: number) => !p.left && p.inFrom <= round;
const active = (s: CategoryClashState) => s.players.filter((p) => !p.left);
const playing = (s: CategoryClashState) => s.players.filter((p) => inRound(p, s.round));

/** The letter an answer starts with, once "the" and the like are set aside. */
export const firstLetter = (text: string) => normalizeAnswer(text).replace(/[^a-z]/g, "")[0] ?? "";

const listMatch = (round: CategoryClashRound, text: string) =>
  round.answers.find((a) => matchesAnswer(text, [a.answer, ...a.aliases])) ?? null;

function withPlayer(s: CategoryClashState, id: string, change: (p: ClashPlayer) => ClashPlayer) {
  return { ...s, players: s.players.map((p) => (p.id === id ? change(p) : p)) };
}

function beginRound(s: CategoryClashState, round: number, at: number): CategoryClashState {
  // Only show the 3-second countdown before the first round; later rounds open straight away.
  const first = round === 0;
  return {
    ...s,
    round,
    phase: first ? "countdown" : "answer",
    startsAt: at,
    endsAt: at + (first ? CATEGORY_CLASH_COUNTDOWN_MS : s.settings.seconds * 1000),
    challenges: [],
    players: s.players.map((p) => ({ ...p, done: false })),
  };
}

/** The answers that aren't on the list, one challenge each, for the others to vote on. */
function challengesFor(s: CategoryClashState): CategoryClashChallenge[] {
  const round = s.rounds[s.round]!;
  const byKey = new Map<string, CategoryClashChallenge>();
  for (const p of playing(s)) {
    for (const text of p.answers[s.round] ?? []) {
      if (listMatch(round, text)) continue;
      const key = answerKey(text);
      const c = byKey.get(key) ?? { key, text, by: [], votes: {} };
      if (!c.by.includes(p.id)) c.by.push(p.id);
      byKey.set(key, c);
    }
  }
  // An answer two players gave scores nothing anyway, so only one player's go to the vote.
  return [...byKey.values()].filter((c) => c.by.length === 1);
}

const accepted = (c: CategoryClashChallenge) => {
  const votes = Object.values(c.votes);
  const yes = votes.filter(Boolean).length;
  return yes > votes.length - yes;
};

/** Scores the round: the list, the votes, and who else gave each answer. */
function score(s: CategoryClashState): CategoryClashState {
  const round = s.rounds[s.round]!;
  const inIt = playing(s);
  const multi = inIt.length > 1;
  const votes = new Map(s.challenges.map((c) => [c.key, c]));
  type Entry = { text: string; match: (typeof round.answers)[number] | null; key: string };
  const entries = new Map<string, Entry[]>();
  const givers = new Map<string, Set<string>>();
  for (const p of inIt) {
    const mine: Entry[] = [];
    for (const text of p.answers[s.round] ?? []) {
      const match = listMatch(round, text);
      const key = match ? `list:${match.answer}` : `typed:${answerKey(text)}`;
      // The same answer twice from one player counts once.
      if (mine.some((e) => e.key === key)) continue;
      mine.push({ text, match, key });
      givers.set(key, (givers.get(key) ?? new Set()).add(p.id));
    }
    entries.set(p.id, mine);
  }
  return {
    ...s,
    players: s.players.map((p) => {
      if (!inRound(p, s.round)) return p;
      const scored = (entries.get(p.id) ?? []).map((e): CategoryClashScored => {
        const challenge = e.match ? null : votes.get(answerKey(e.text));
        const voted = !e.match && !s.solo && !!challenge && accepted(challenge);
        const ok = !!e.match || voted;
        const repeat = multi && givers.get(e.key)!.size > 1;
        const rare = !!e.match?.rare;
        // Two players with the same answer score nothing for it, listed or not.
        const status: CategoryClashStatus = repeat ? "repeat" : ok ? "valid" : "rejected";
        const points =
          status === "valid"
            ? CATEGORY_CLASH_POINTS +
              (multi ? CATEGORY_CLASH_UNIQUE_BONUS : 0) +
              (rare ? CATEGORY_CLASH_RARE_BONUS : 0)
            : 0;
        return { text: e.text, answer: e.match?.answer ?? null, status, rare, voted, points };
      });
      const scoredRounds = [...p.scored];
      scoredRounds[s.round] = scored;
      return { ...p, scored: scoredRounds };
    }),
  };
}

function toVoteOrReveal(s: CategoryClashState, at: number): CategoryClashState {
  const challenges = s.solo ? [] : challengesFor(s);
  if (challenges.length > 0) {
    return { ...s, phase: "vote", startsAt: at, endsAt: at + CATEGORY_CLASH_VOTE_MS, challenges };
  }
  return reveal({ ...s, challenges: [] }, at);
}

function reveal(s: CategoryClashState, at: number): CategoryClashState {
  return { ...score(s), phase: "reveal", startsAt: at, endsAt: at + CATEGORY_CLASH_REVEAL_MS };
}

/** Everyone who can vote on every challenge has. */
const allVoted = (s: CategoryClashState) =>
  s.challenges.every((c) => playing(s).every((p) => c.by.includes(p.id) || p.id in c.votes));

const allDone = (s: CategoryClashState) => playing(s).every((p) => p.done);

const totalOf = (p: ClashPlayer) =>
  p.scored.reduce((sum, r) => sum + (r?.reduce((a, x) => a + x.points, 0) ?? 0), 0);
const validOf = (p: ClashPlayer) =>
  p.scored.reduce((sum, r) => sum + (r?.filter((x) => x.status === "valid").length ?? 0), 0);

export function standingsOf(s: CategoryClashState): CategoryClashStanding[] {
  const rows = [...s.players].sort(
    (a, b) =>
      Number(a.left) - Number(b.left) ||
      totalOf(b) - totalOf(a) ||
      validOf(b) - validOf(a) ||
      a.nickname.localeCompare(b.nickname),
  );
  return rows.map((p, i) => ({
    playerId: p.id,
    nickname: p.nickname,
    rank: i + 1,
    score: totalOf(p),
    valid: validOf(p),
    left: p.left,
  }));
}

function stageFor(s: CategoryClashState, player: ClashPlayer | undefined): CategoryClashStage {
  if (s.finishedAt !== null) {
    return {
      kind: "done",
      review: s.rounds.map((r, i) => {
        const scored = player?.scored[i] ?? [];
        return {
          prompt: r.prompt,
          letter: r.letter,
          points: scored.reduce((a, x) => a + x.points, 0),
          valid: scored.filter((x) => x.status === "valid").length,
        };
      }),
    };
  }
  if (!player || player.left) return { kind: "watching" };
  if (player.inFrom > s.round) return { kind: "queued" };
  const round = s.rounds[s.round]!;
  const base = { round: s.round, prompt: round.prompt, letter: round.letter };
  switch (s.phase) {
    case "countdown":
      return { kind: "countdown", ...base, startsAt: s.endsAt };
    case "answer":
      return {
        kind: "answer",
        ...base,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        mine: player.answers[s.round] ?? [],
        counts: playing(s).map((p) => ({
          playerId: p.id,
          count: (p.answers[s.round] ?? []).length,
          done: p.done,
        })),
      };
    case "vote":
      return {
        kind: "vote",
        ...base,
        endsAt: s.endsAt,
        challenges: s.challenges.map((c) => ({
          key: c.key,
          text: c.text,
          yours: c.by.includes(player.id),
          myVote: c.votes[player.id] ?? null,
        })),
      };
    case "reveal":
      return {
        kind: "reveal",
        ...base,
        endsAt: s.endsAt,
        results: playing(s).map((p) => {
          const answers = p.scored[s.round] ?? [];
          return {
            playerId: p.id,
            answers,
            points: answers.reduce((a, x) => a + x.points, 0),
          };
        }),
        examples: round.answers
          .filter(
            (a) =>
              !playing(s).some((p) => (p.scored[s.round] ?? []).some((x) => x.answer === a.answer)),
          )
          .slice(0, CATEGORY_CLASH_EXAMPLES)
          .map((a) => a.answer),
      };
  }
}

function viewFor(s: CategoryClashState, playerId: string): CategoryClashView {
  const player = s.players.find((p) => p.id === playerId);
  const standings = standingsOf(s);
  return {
    game: "category-clash",
    rounds: s.rounds.length,
    pack: s.settings.pack,
    solo: s.solo,
    stage: stageFor(s, player),
    me: standings.find((r) => r.playerId === playerId) ?? null,
    standings,
    playerCount: s.players.length,
    final: s.finishedAt !== null,
  };
}

const newPlayer = (p: GamePlayer, inFrom: number, rounds: number): ClashPlayer => ({
  id: p.id,
  nickname: p.nickname,
  left: false,
  inFrom,
  answers: Array.from({ length: rounds }, () => []),
  scored: Array.from({ length: rounds }, () => null),
  done: false,
});

export const categoryClashGame: GameModule<
  CategoryClashSettings,
  CategoryClashRound[],
  CategoryClashState,
  CategoryClashAction,
  CategoryClashView
> = {
  id: "category-clash",
  name: "Category Clash",
  minPlayers: 1,
  maxPlayers: 16,
  settingsSchema: categoryClashSettingsSchema,
  defaultSettings: DEFAULT_CATEGORY_CLASH_SETTINGS,
  actionSchema: categoryClashActionSchema,

  contentNeeded: (settings, players) => ({
    kind: "category-clash",
    pack: settings.pack,
    rounds: settings.rounds,
    solo: players <= 1,
  }),

  setup({ settings, players, content, now }) {
    const rounds = content.slice(0, Math.max(...CATEGORY_CLASH_ROUNDS));
    const state: CategoryClashState = {
      settings,
      solo: players.length === 1,
      rounds,
      round: 0,
      phase: "countdown",
      startsAt: now,
      endsAt: now,
      players: players.map((p) => newPlayer(p, 0, rounds.length)),
      challenges: [],
      finishedAt: rounds.length === 0 ? now : null,
    };
    return beginRound(state, 0, now);
  },

  typedText: (action) => (action.type === "answer" ? action.text.trim() : null),

  onAction(s, playerId, action, now) {
    if (s.finishedAt !== null) return reject("The game is over.");
    const player = s.players.find((p) => p.id === playerId);
    if (!player || player.left) return reject("You're watching this game.");
    if (player.inFrom > s.round) return reject("You're in from the next round.");
    if (action.round !== s.round) return reject("That round is over.");
    const round = s.rounds[s.round]!;

    if (action.type === "vote") {
      if (s.phase !== "vote") return reject("The vote is over.");
      const c = s.challenges.find((x) => x.key === action.key);
      if (!c) return reject("There's no such answer to vote on.");
      if (c.by.includes(playerId)) return reject("You can't vote on your own answer.");
      const next: CategoryClashState = {
        ...s,
        challenges: s.challenges.map((x) =>
          x.key === c.key ? { ...x, votes: { ...x.votes, [playerId]: action.accept } } : x,
        ),
      };
      return allVoted(next) ? reveal(next, now) : next;
    }

    if (s.phase !== "answer") return reject("Answers are closed.");
    if (action.type === "done") {
      const next = withPlayer(s, playerId, (p) => ({ ...p, done: true }));
      return allDone(next) ? toVoteOrReveal(next, now) : next;
    }
    const mine = player.answers[s.round] ?? [];
    if (action.type === "remove") {
      if (action.index < 0 || action.index >= mine.length) return reject("No such answer.");
      return withPlayer(s, playerId, (p) => {
        const answers = [...p.answers];
        answers[s.round] = mine.filter((_, i) => i !== action.index);
        return { ...p, answers };
      });
    }
    const text = action.text.trim().replace(/\s+/g, " ");
    if (!answerKey(text)) return reject("Type an answer.");
    if (firstLetter(text) !== round.letter.toLowerCase()) {
      return reject(`It must start with ${round.letter.toUpperCase()}.`);
    }
    if (mine.some((m) => answerKey(m) === answerKey(text))) return reject("You've got that one.");
    if (mine.length >= CATEGORY_CLASH_MAX_ANSWERS) return reject("That's plenty for one round!");
    return withPlayer(s, playerId, (p) => {
      const answers = [...p.answers];
      answers[s.round] = [...mine, text];
      return { ...p, answers, done: false };
    });
  },

  onPlayerJoined(s, player) {
    if (s.finishedAt !== null) return s;
    const known = s.players.find((p) => p.id === player.id);
    if (known) {
      if (!known.left) return s;
      return withPlayer(s, player.id, (p) => ({ ...p, left: false }));
    }
    const inFrom = s.phase === "countdown" ? s.round : s.round + 1;
    return { ...s, players: [...s.players, newPlayer(player, inFrom, s.rounds.length)] };
  },

  onPlayerLeft(s, playerId, now) {
    const next = withPlayer(s, playerId, (p) => ({ ...p, left: true }));
    if (next.finishedAt !== null) return next;
    if (active(next).length === 0) return { ...next, finishedAt: now };
    if (next.phase === "answer" && playing(next).length > 0 && allDone(next)) {
      return toVoteOrReveal(next, now);
    }
    if (next.phase === "vote" && allVoted(next)) return reveal(next, now);
    return next;
  },

  tick(s, now) {
    if (s.finishedAt !== null || now < s.endsAt) return s;
    switch (s.phase) {
      case "countdown":
        return {
          ...s,
          phase: "answer",
          startsAt: s.endsAt,
          endsAt: s.endsAt + s.settings.seconds * 1000,
        };
      case "answer":
        return toVoteOrReveal(s, s.endsAt);
      case "vote":
        return reveal(s, s.endsAt);
      case "reveal": {
        const next = s.round + 1;
        if (next >= s.rounds.length) return { ...s, finishedAt: s.endsAt };
        return beginRound(s, next, s.endsAt);
      }
    }
  },

  nextWakeAt: (s) => (s.finishedAt !== null ? null : s.endsAt),

  isFinished: (s) => s.finishedAt !== null,

  summarize(s): GameSummary {
    const stayed = standingsOf(s).filter((r) => !r.left);
    return {
      category: s.settings.pack,
      difficulty: null,
      mode: s.solo ? "solo" : null,
      rounds: s.rounds.length,
      players: stayed.map((r, i) => ({
        playerId: r.playerId,
        placing: i + 1,
        score: r.score,
        correct: r.valid,
      })),
    };
  },

  viewFor,
};
