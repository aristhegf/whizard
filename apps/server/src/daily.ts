import { drawEmojiPuzzles } from "@whizard/content";
import { matchesAnswer, seededRng, type EmojiPuzzle, type Level } from "@whizard/game-core";
import { z } from "zod";
import { jsonError, readJson, type RequestContext } from "./http";

/**
 * Whizard Daily Challenge: five Emoji Decoder puzzles seeded deterministically by UTC date,
 * climbing from Easy (multiple-choice) to Medium/Hard (typed with dash hints). Everyone on
 * Earth gets the same five puzzles each day, with zero database writes required.
 */

const EPOCH_MS = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;
const DAILY_LEVELS: readonly Level[] = ["easy", "easy", "medium", "medium", "hard"];
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const CATEGORY_LABELS: Record<string, string> = {
  movies: "Movies",
  songs: "Songs",
  sayings: "Sayings",
  nigerian: "Naija & Africa",
  food: "Food",
  places: "Places",
};

/** UTC date key (`YYYY-MM-DD`) for `now`. */
export function todayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Sequential puzzle number starting at #1 on 2026-01-01. */
export function dayNumberFor(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const ms = Date.UTC(y!, (m ?? 1) - 1, d ?? 1);
  return Math.max(1, Math.floor((ms - EPOCH_MS) / DAY_MS) + 1);
}

/** Deterministic 32-bit FNV-1a seed from a date key. */
function seedFor(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Word-length hint ("_ _ _   _ _ _ _") so typed rounds stay fair without giving letters away. */
function letterShape(answer: string): string {
  return answer
    .split(/\s+/)
    .map((word) => word.replace(/[A-Za-z0-9]/g, "_"))
    .join("   ");
}

function shuffleChoices(items: string[], seed: number): string[] {
  const copy = [...items];
  const rng = seededRng(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/** Today's five puzzles, in order. */
export function dailyPuzzlesFor(dateKey: string): EmojiPuzzle[] {
  return drawEmojiPuzzles("mixed", DAILY_LEVELS, seedFor(dateKey));
}

export interface PublicDailyPuzzle {
  index: number;
  category: string;
  level: Level;
  emojis: string;
  /** Present on multiple-choice rounds (rounds 1–2 unless the puzzle is a saying). */
  choices: string[] | null;
  /** Letter-count dashes for typed rounds. */
  shape: string;
  maxTries: number;
}

/** `GET /api/daily`: today's five puzzles without the answers. */
export async function getDaily(): Promise<Response> {
  const date = todayKey();
  const dayNumber = dayNumberFor(date);
  const seed = seedFor(date);
  const puzzles: PublicDailyPuzzle[] = dailyPuzzlesFor(date).map((p, index) => {
    const multipleChoice = index < 2 && p.category !== "sayings" && p.decoys.length >= 3;
    return {
      index,
      category: CATEGORY_LABELS[p.category] ?? p.category,
      level: p.level,
      emojis: p.emojis,
      choices: multipleChoice
        ? shuffleChoices([p.answer, ...p.decoys.slice(0, 3)], seed ^ ((index + 1) * 0x9e3779b1))
        : null,
      shape: letterShape(p.answer),
      maxTries: multipleChoice ? 2 : 3,
    };
  });

  return Response.json(
    { date, dayNumber, puzzles },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}

const guessSchema = z.object({
  date: z.string().regex(DATE_KEY),
  index: z.number().int().min(0).max(4),
  guess: z.string().max(120).optional(),
  attempt: z.number().int().min(1).max(3).default(1),
  giveUp: z.boolean().optional(),
});

/** `POST /api/daily/guess`: checks one guess against that date's puzzle. */
export async function checkDailyGuess(context: RequestContext): Promise<Response> {
  const { date, index, guess, attempt, giveUp } = await readJson(context.request, guessSchema);
  // Reject far-future dates so players can't peek ahead.
  const maxAllowed = todayKey(Date.now() + DAY_MS);
  if (date > maxAllowed) {
    return jsonError(400, "invalid_date", "That daily challenge isn't out yet.");
  }

  const puzzle = dailyPuzzlesFor(date)[index];
  if (!puzzle) return jsonError(404, "not_found", "Puzzle not found.");

  const multipleChoice = index < 2 && puzzle.category !== "sayings" && puzzle.decoys.length >= 3;
  const maxTries = multipleChoice ? 2 : 3;

  if (giveUp) {
    return Response.json({
      correct: false,
      done: true,
      answer: puzzle.answer,
      explain: puzzle.how,
    });
  }

  const text = (guess ?? "").trim();
  if (!text) return jsonError(400, "empty_guess", "Type an answer first.");

  const correct = matchesAnswer(text, [puzzle.answer, ...puzzle.aliases]);
  const done = correct || attempt >= maxTries;
  return Response.json({
    correct,
    done,
    ...(done ? { answer: puzzle.answer, explain: puzzle.how } : {}),
  });
}
