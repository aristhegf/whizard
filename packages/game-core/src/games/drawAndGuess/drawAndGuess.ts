import { z } from "zod";
import { answerKey, editDistance, matchesAnswer, TYPED_ANSWER_MAX_LENGTH } from "../answers";
import type { ImpostorContentRequest, ImpostorWord } from "../impostor/settings";
import type { GameModule, GamePlayer, Rejection } from "../types";
import {
  DEFAULT_DRAW_AND_GUESS_SETTINGS,
  DRAW_CANVAS_H,
  DRAW_CANVAS_W,
  DRAW_COLORS,
  DRAW_SIZES,
  drawAndGuessSettingsSchema,
  type DrawAndGuessSettings,
  type DrawStroke,
} from "./settings";

/**
 * Draw & Guess: players take turns drawing a secret word on a shared canvas while everyone else
 * races to guess it. Strokes stream live as compact quantized points; progressive letter hints
 * appear as time runs down; faster guessers score more and the drawer earns points for every
 * player who cracks their drawing.
 */

export const DRAW_COUNTDOWN_MS = 3000;
export const DRAW_PICK_MS = 10_000;
export const DRAW_REVEAL_MS = 5000;
export const DRAW_MAX_TURNS = 18;
export const DRAW_MAX_STROKES = 140;
export const DRAW_MAX_POINTS_PER_STROKE = 200;

export const drawAndGuessActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pickWord"), index: z.number().int().min(0).max(2) }),
  z.object({
    type: z.literal("stroke"),
    color: z
      .number()
      .int()
      .min(0)
      .max(DRAW_COLORS.length - 1),
    size: z
      .number()
      .int()
      .min(0)
      .max(DRAW_SIZES.length - 1),
    points: z
      .array(z.number().int().min(0).max(Math.max(DRAW_CANVAS_W, DRAW_CANVAS_H)))
      .min(2)
      .max(DRAW_MAX_POINTS_PER_STROKE)
      .refine((pts) => pts.length % 2 === 0, "Points must be x,y pairs."),
  }),
  z.object({ type: z.literal("undo") }),
  z.object({ type: z.literal("clear") }),
  z.object({ type: z.literal("guess"), text: z.string().min(1).max(TYPED_ANSWER_MAX_LENGTH) }),
]);

export type DrawAndGuessAction = z.infer<typeof drawAndGuessActionSchema>;

interface DrawPlayer {
  id: string;
  nickname: string;
  left: boolean;
  points: number;
  guessedCount: number;
}

export interface DrawGuessFeedItem {
  id: number;
  playerId: string;
  nickname: string;
  /** Masked to "Guessed it!" when correct so the secret word isn't leaked. */
  text: string;
  kind: "wrong" | "close" | "correct";
}

export interface DrawAndGuessState {
  settings: DrawAndGuessSettings;
  words: ImpostorWord[];
  players: DrawPlayer[];
  /** Ordered list of drawer player IDs, one per turn. */
  turnOrder: string[];
  turn: number;
  phase: "countdown" | "pick" | "draw" | "reveal";
  phaseStartsAt: number;
  phaseEndsAt: number;
  /** The 3 candidate words offered to the current drawer. */
  choices: string[];
  /** The chosen secret word for this turn (null while picking). */
  word: string | null;
  strokes: DrawStroke[];
  guesses: DrawGuessFeedItem[];
  /** Player IDs who guessed correctly this turn -> points earned. */
  solved: Record<string, number>;
  drawerPointsThisTurn: number;
  nextGuessId: number;
  lastTickAt: number;
  finishedAt: number | null;
}

export interface DrawAndGuessStanding {
  playerId: string;
  nickname: string;
  rank: number;
  points: number;
  guessedCount: number;
  left: boolean;
}

export type DrawAndGuessStage =
  | { kind: "countdown"; turn: number; totalTurns: number; startsAt: number }
  | {
      kind: "pick";
      turn: number;
      totalTurns: number;
      drawerId: string;
      drawerName: string;
      deadline: number;
      /** Only populated for the drawer; null for everyone else. */
      choices: string[] | null;
    }
  | {
      kind: "draw";
      turn: number;
      totalTurns: number;
      drawerId: string;
      drawerName: string;
      startsAt: number;
      deadline: number;
      /** Full word for the drawer (or once you've guessed it); null for unsolved guessers. */
      word: string | null;
      /** Underscore hint with progressive revealed letters, e.g. "_ I _ _ A". */
      hint: string;
      strokes: DrawStroke[];
      guesses: DrawGuessFeedItem[];
      solvedIds: string[];
      totalGuessers: number;
    }
  | {
      kind: "reveal";
      turn: number;
      totalTurns: number;
      drawerId: string;
      drawerName: string;
      word: string;
      strokes: DrawStroke[];
      solved: { playerId: string; nickname: string; points: number }[];
      drawerPoints: number;
      endsAt: number;
    }
  | { kind: "done" };

export interface DrawAndGuessView {
  game: "draw-and-guess";
  rounds: number;
  drawSeconds: number;
  wordPack: DrawAndGuessSettings["wordPack"];
  stage: DrawAndGuessStage;
  isDrawer: boolean;
  haveGuessed: boolean;
  me: DrawAndGuessStanding | null;
  standings: DrawAndGuessStanding[];
  final: boolean;
}

const reject = (message: string): Rejection => ({ rejected: message });

const activePlayers = (state: DrawAndGuessState) => state.players.filter((p) => !p.left);

function currentDrawerId(state: DrawAndGuessState): string | null {
  return state.turnOrder[state.turn] ?? null;
}

function activeGuessers(state: DrawAndGuessState): DrawPlayer[] {
  const drawer = currentDrawerId(state);
  return state.players.filter((p) => !p.left && p.id !== drawer);
}

/** Pulls 3 candidate words for `turn`, cycling safely if the list is short. */
function choicesForTurn(words: ImpostorWord[], turn: number): string[] {
  if (words.length === 0) return ["Star", "House", "Tree"];
  const out: string[] = [];
  for (let i = 0; i < 3; i++) {
    out.push(words[(turn * 3 + i) % words.length]!.word);
  }
  return out;
}

/** Builds "_ _ _ _ _" with 1–2 progressive hints as the draw clock passes 50% / 75%. */
function maskedHint(word: string, progress: number): string {
  const letterIndices: number[] = [];
  for (let i = 0; i < word.length; i++) {
    if (/[A-Za-z0-9]/.test(word[i]!)) letterIndices.push(i);
  }
  const reveal = new Set<number>();
  if (letterIndices.length >= 4 && progress >= 0.5) {
    reveal.add(letterIndices[0]!);
  }
  if (letterIndices.length >= 6 && progress >= 0.75) {
    reveal.add(letterIndices[Math.floor(letterIndices.length / 2)]!);
  }
  return [...word]
    .map((ch, idx) => {
      if (ch === " ") return "  ";
      if (!/[A-Za-z0-9]/.test(ch)) return ch;
      return reveal.has(idx) ? ch.toUpperCase() : "_";
    })
    .join(" ");
}

function startPick(state: DrawAndGuessState, turn: number, at: number): DrawAndGuessState {
  // Skip turns whose drawer has already left.
  let idx = turn;
  while (idx < state.turnOrder.length) {
    const id = state.turnOrder[idx]!;
    const player = state.players.find((p) => p.id === id);
    if (player && !player.left) break;
    idx++;
  }
  if (idx >= state.turnOrder.length || activePlayers(state).length < 2) {
    return { ...state, finishedAt: at };
  }
  return {
    ...state,
    turn: idx,
    phase: "pick",
    phaseStartsAt: at,
    phaseEndsAt: at + DRAW_PICK_MS,
    choices: choicesForTurn(state.words, idx),
    word: null,
    strokes: [],
    guesses: [],
    solved: {},
    drawerPointsThisTurn: 0,
  };
}

function startDraw(state: DrawAndGuessState, word: string, at: number): DrawAndGuessState {
  return {
    ...state,
    phase: "draw",
    phaseStartsAt: at,
    phaseEndsAt: at + state.settings.drawSeconds * 1000,
    word,
    strokes: [],
    guesses: [],
    solved: {},
    drawerPointsThisTurn: 0,
  };
}

function startReveal(state: DrawAndGuessState, at: number): DrawAndGuessState {
  const drawerId = currentDrawerId(state);
  const solvedCount = Object.keys(state.solved).length;
  const drawerPts = Math.min(500, solvedCount * 100);
  const players = state.players.map((p) =>
    p.id === drawerId ? { ...p, points: p.points + drawerPts } : p,
  );
  return {
    ...state,
    players,
    phase: "reveal",
    phaseStartsAt: at,
    phaseEndsAt: at + DRAW_REVEAL_MS,
    drawerPointsThisTurn: drawerPts,
  };
}

function advance(state: DrawAndGuessState, now: number): DrawAndGuessState {
  let current: DrawAndGuessState = { ...state, lastTickAt: Math.max(state.lastTickAt, now) };
  while (current.finishedAt === null) {
    if (current.phase === "countdown") {
      if (now < current.phaseEndsAt) break;
      current = startPick(current, 0, current.phaseEndsAt);
      continue;
    }
    if (current.phase === "pick") {
      if (now < current.phaseEndsAt) break;
      current = startDraw(current, current.choices[0] ?? "Star", current.phaseEndsAt);
      continue;
    }
    if (current.phase === "draw") {
      const guessers = activeGuessers(current);
      if (guessers.length > 0 && guessers.every((g) => current.solved[g.id] !== undefined)) {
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
      current = startPick(current, current.turn + 1, current.phaseEndsAt);
      continue;
    }
  }
  return current;
}

function computeStandings(state: DrawAndGuessState): DrawAndGuessStanding[] {
  const ordered = state.players
    .map((p) => ({
      playerId: p.id,
      nickname: p.nickname,
      rank: 1,
      points: p.points,
      guessedCount: p.guessedCount,
      left: p.left,
    }))
    .sort((a, b) => {
      if (a.left !== b.left) return a.left ? 1 : -1;
      if (b.points !== a.points) return b.points - a.points;
      if (b.guessedCount !== a.guessedCount) return b.guessedCount - a.guessedCount;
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

export const drawAndGuessGame: GameModule<
  DrawAndGuessSettings,
  ImpostorWord[],
  DrawAndGuessState,
  DrawAndGuessAction,
  DrawAndGuessView
> = {
  id: "draw-and-guess",
  name: "Draw & Guess",
  minPlayers: 2,
  maxPlayers: 16,
  settingsSchema: drawAndGuessSettingsSchema,
  defaultSettings: DEFAULT_DRAW_AND_GUESS_SETTINGS,
  actionSchema: drawAndGuessActionSchema,

  contentNeeded(settings, players): ImpostorContentRequest {
    const turns = Math.min(DRAW_MAX_TURNS, Math.max(2, players) * settings.rounds);
    return { kind: "impostor-words", pack: settings.wordPack, count: turns * 3 };
  },

  typedText(action) {
    return action.type === "guess" ? action.text : null;
  },

  setup({ settings, content, players, now }) {
    const turnOrder: string[] = [];
    for (let r = 0; r < settings.rounds; r++) {
      for (const p of players) {
        if (turnOrder.length < DRAW_MAX_TURNS) turnOrder.push(p.id);
      }
    }
    return {
      settings,
      words: content,
      players: players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        left: false,
        points: 0,
        guessedCount: 0,
      })),
      turnOrder,
      turn: 0,
      phase: "countdown",
      phaseStartsAt: now,
      phaseEndsAt: now + DRAW_COUNTDOWN_MS,
      choices: [],
      word: null,
      strokes: [],
      guesses: [],
      solved: {},
      drawerPointsThisTurn: 0,
      nextGuessId: 1,
      lastTickAt: now,
      finishedAt: players.length < 2 ? now : null,
    };
  },

  onAction(state, playerId, action, now) {
    const current = advance(state, now);
    if (current.finishedAt !== null) return reject("The game is already over.");
    const drawerId = currentDrawerId(current);

    if (action.type === "pickWord") {
      if (current.phase !== "pick" || playerId !== drawerId) {
        return reject("Only the drawer can pick a word right now.");
      }
      const chosen = current.choices[action.index];
      if (!chosen) return reject("Pick one of the three words.");
      return startDraw(current, chosen, now);
    }

    if (action.type === "stroke" || action.type === "undo" || action.type === "clear") {
      if (current.phase !== "draw" || playerId !== drawerId) {
        return reject("Only the drawer can draw right now.");
      }
      if (action.type === "clear") return { ...current, strokes: [] };
      if (action.type === "undo") return { ...current, strokes: current.strokes.slice(0, -1) };
      if (current.strokes.length >= DRAW_MAX_STROKES) {
        return reject("Canvas is full — undo or clear to draw more.");
      }
      const stroke: DrawStroke = {
        color: action.color,
        size: action.size,
        points: action.points,
      };
      return { ...current, strokes: [...current.strokes, stroke] };
    }

    // Guess action
    if (current.phase !== "draw" || !current.word) return reject("Guessing isn't open right now.");
    if (playerId === drawerId) return reject("You're drawing this round!");
    const player = current.players.find((p) => p.id === playerId && !p.left);
    if (!player) return reject("You're not in this round.");
    if (current.solved[playerId] !== undefined) return reject("You already guessed it!");

    const trimmed = action.text.trim();
    if (!trimmed) return reject("Type a guess first.");

    const correct = matchesAnswer(trimmed, [current.word]);
    if (correct) {
      const totalMs = Math.max(1, current.phaseEndsAt - current.phaseStartsAt);
      const leftRatio = Math.max(0, Math.min(1, (current.phaseEndsAt - now) / totalMs));
      const pts = Math.round(150 + 350 * leftRatio);
      const players = current.players.map((p) =>
        p.id === playerId ? { ...p, points: p.points + pts, guessedCount: p.guessedCount + 1 } : p,
      );
      const item: DrawGuessFeedItem = {
        id: current.nextGuessId,
        playerId,
        nickname: player.nickname,
        text: `Guessed it! (+${pts})`,
        kind: "correct",
      };
      const next: DrawAndGuessState = {
        ...current,
        players,
        solved: { ...current.solved, [playerId]: pts },
        guesses: [...current.guesses.slice(-24), item],
        nextGuessId: current.nextGuessId + 1,
      };
      return advance(next, now);
    }

    const close =
      answerKey(current.word).length >= 4 &&
      editDistance(answerKey(trimmed), answerKey(current.word), 2) <= 2;
    const item: DrawGuessFeedItem = {
      id: current.nextGuessId,
      playerId,
      nickname: player.nickname,
      text: trimmed,
      kind: close ? "close" : "wrong",
    };
    return {
      ...current,
      guesses: [...current.guesses.slice(-24), item],
      nextGuessId: current.nextGuessId + 1,
    };
  },

  tick(state, now) {
    return advance(state, now);
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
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
    if (activePlayers(next).length < 2) {
      return { ...next, finishedAt: now };
    }
    // If the active drawer left mid-pick or mid-draw, end the turn immediately.
    if ((next.phase === "pick" || next.phase === "draw") && currentDrawerId(next) === playerId) {
      return next.word ? startReveal(next, now) : startPick(next, next.turn + 1, now);
    }
    return advance(next, now);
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
        { id: player.id, nickname: player.nickname, left: false, points: 0, guessedCount: 0 },
      ],
    };
  },

  viewFor(state, playerId): DrawAndGuessView {
    const standings = computeStandings(state);
    const drawerId = currentDrawerId(state) ?? "";
    const drawerName = state.players.find((p) => p.id === drawerId)?.nickname ?? "Drawer";
    const isDrawer = playerId === drawerId;
    const haveGuessed = state.solved[playerId] !== undefined;
    const totalTurns = state.turnOrder.length;

    let stage: DrawAndGuessStage;
    if (state.finishedAt !== null) {
      stage = { kind: "done" };
    } else if (state.phase === "countdown") {
      stage = { kind: "countdown", turn: state.turn, totalTurns, startsAt: state.phaseEndsAt };
    } else if (state.phase === "pick") {
      stage = {
        kind: "pick",
        turn: state.turn,
        totalTurns,
        drawerId,
        drawerName,
        deadline: state.phaseEndsAt,
        choices: isDrawer ? state.choices : null,
      };
    } else if (state.phase === "draw") {
      const totalMs = Math.max(1, state.phaseEndsAt - state.phaseStartsAt);
      const progress = Math.max(0, Math.min(1, (state.lastTickAt - state.phaseStartsAt) / totalMs));
      stage = {
        kind: "draw",
        turn: state.turn,
        totalTurns,
        drawerId,
        drawerName,
        startsAt: state.phaseStartsAt,
        deadline: state.phaseEndsAt,
        word: isDrawer || haveGuessed ? state.word : null,
        hint: state.word ? maskedHint(state.word, progress) : "",
        strokes: state.strokes,
        guesses: state.guesses,
        solvedIds: Object.keys(state.solved),
        totalGuessers: activeGuessers(state).length,
      };
    } else {
      const solved = Object.entries(state.solved).map(([id, points]) => ({
        playerId: id,
        nickname: state.players.find((p) => p.id === id)?.nickname ?? "Player",
        points,
      }));
      stage = {
        kind: "reveal",
        turn: state.turn,
        totalTurns,
        drawerId,
        drawerName,
        word: state.word ?? "",
        strokes: state.strokes,
        solved,
        drawerPoints: state.drawerPointsThisTurn,
        endsAt: state.phaseEndsAt,
      };
    }

    return {
      game: "draw-and-guess",
      rounds: state.settings.rounds,
      drawSeconds: state.settings.drawSeconds,
      wordPack: state.settings.wordPack,
      stage,
      isDrawer,
      haveGuessed,
      me: standings.find((s) => s.playerId === playerId) ?? null,
      standings,
      final: state.finishedAt !== null,
    };
  },

  summarize(state) {
    const standings = computeStandings(state);
    return {
      category: state.settings.wordPack,
      difficulty: null,
      mode: `${state.settings.drawSeconds}s`,
      rounds: state.turnOrder.length,
      players: standings.map((s) => ({
        playerId: s.playerId,
        placing: s.rank,
        score: s.points,
        correct: s.guessedCount,
      })),
    };
  },
};
