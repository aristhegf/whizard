import { BLUFF_ROUNDS } from "./bluffMaster/settings";
import { CATEGORY_CLASH_ROUNDS } from "./categoryClash/settings";
import { DRAW_ROUNDS } from "./drawAndGuess/settings";
import { EMOJI_DECODER_ROUNDS } from "./emojiDecoder/settings";
import { HIGHER_LOWER_ROUNDS } from "./higherLower/settings";
import { HOW_WELL_ROUNDS } from "./howWell/settings";
import { IMPOSTOR_ROUNDS } from "./impostor/settings";
import { MEMORY_ROUNDS } from "./memory/settings";
import { MIND_READER_ROUNDS } from "./mindReader/settings";
import { MOST_LIKELY_TO_ROUNDS } from "./mostLikelyTo/settings";
import { PATTERNS_ROUNDS } from "./patterns/settings";
import { PREDICT_ME_ROUNDS } from "./predictMe/settings";
import { QUIZ_QUESTION_COUNTS } from "./quiz/settings";
import { REACTION_ROUNDS } from "./reaction/settings";
import type { GameId } from "./registry";
import { SAY_WHAT_ROUNDS } from "./sayWhat/settings";
import { SPOT_IT_ROUNDS } from "./spotIt/settings";
import { WHOSE_EYES_ROUNDS } from "./whoseEyes/settings";
import { WORD_RUSH_ROUNDS } from "./wordRush/settings";
import { WOULD_YOU_RATHER_ROUNDS } from "./wouldYouRather/settings";

/** The free preset round counts for every round-based game. Any other count requires Pro. */
export const FREE_ROUND_PRESETS: Partial<Record<GameId, readonly number[]>> = {
  quiz: QUIZ_QUESTION_COUNTS,
  "word-rush": WORD_RUSH_ROUNDS,
  "spot-it": SPOT_IT_ROUNDS,
  "emoji-decoder": EMOJI_DECODER_ROUNDS,
  "say-what": SAY_WHAT_ROUNDS,
  "bluff-master": BLUFF_ROUNDS,
  "category-clash": CATEGORY_CLASH_ROUNDS,
  "draw-and-guess": DRAW_ROUNDS,
  "higher-lower": HIGHER_LOWER_ROUNDS,
  "how-well": HOW_WELL_ROUNDS,
  impostor: IMPOSTOR_ROUNDS,
  memory: MEMORY_ROUNDS,
  "mind-reader": MIND_READER_ROUNDS,
  "most-likely-to": MOST_LIKELY_TO_ROUNDS,
  patterns: PATTERNS_ROUNDS,
  "predict-me": PREDICT_ME_ROUNDS,
  reaction: REACTION_ROUNDS,
  "whose-eyes": WHOSE_EYES_ROUNDS,
  "would-you-rather": WOULD_YOU_RATHER_ROUNDS,
};

/** Whether these game settings request a Pro custom round count outside the free presets. */
export function usesCustomRounds(gameId: GameId, settings: unknown): boolean {
  const presets = FREE_ROUND_PRESETS[gameId];
  if (!presets || !settings || typeof settings !== "object") return false;
  const record = settings as Record<string, unknown>;
  // Bluff Master "Your Own" mode uses turnsEach, not rounds; Higher or Lower "endless" ignores rounds.
  if (gameId === "bluff-master" && record.mode === "own") return false;
  if (gameId === "higher-lower" && record.mode === "endless") return false;
  const count = gameId === "quiz" ? record.count : record.rounds;
  return typeof count === "number" && !presets.includes(count);
}
