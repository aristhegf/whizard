import { bluffMasterGame } from "./bluffMaster/bluffMaster";
import { categoryClashGame } from "./categoryClash/categoryClash";
import { connectionsGame } from "./connections/connections";
import { drawAndGuessGame } from "./drawAndGuess/drawAndGuess";
import { emojiDecoderGame } from "./emojiDecoder/emojiDecoder";
import { impostorGame } from "./impostor/impostor";
import { higherLowerGame } from "./higherLower/higherLower";
import { howWellGame } from "./howWell/howWell";
import { jigsawGame } from "./jigsaw/jigsaw";
import { logicGame } from "./logic/logic";
import { memoryGame } from "./memory/memory";
import { mindReaderGame } from "./mindReader/mindReader";
import { patternsGame } from "./patterns/patterns";
import { mostLikelyToGame } from "./mostLikelyTo/mostLikelyTo";
import { quizGame } from "./quiz/quiz";
import { reactionGame } from "./reaction/reaction";
import { sayWhatGame } from "./sayWhat/sayWhat";
import { spotItGame } from "./spotIt/spotIt";
import { whoseEyesGame } from "./whoseEyes/whoseEyes";
import { wordChainGame } from "./wordChain/wordChain";
import { wouldYouRatherGame } from "./wouldYouRather/wouldYouRather";
import { predictMeGame } from "./predictMe/predictMe";
import { seekAndFindGame } from "./seekAndFind/seekAndFind";
import { wordRushGame } from "./wordRush/wordRush";
import type { GameModule } from "./types";

export type AnyGameModule = GameModule<unknown, unknown, unknown, unknown, unknown>;

export const GAMES = {
  quiz: quizGame as unknown as AnyGameModule,
  jigsaw: jigsawGame as unknown as AnyGameModule,
  "word-rush": wordRushGame as unknown as AnyGameModule,
  "spot-it": spotItGame as unknown as AnyGameModule,
  connections: connectionsGame as unknown as AnyGameModule,
  logic: logicGame as unknown as AnyGameModule,
  memory: memoryGame as unknown as AnyGameModule,
  reaction: reactionGame as unknown as AnyGameModule,
  "most-likely-to": mostLikelyToGame as unknown as AnyGameModule,
  impostor: impostorGame as unknown as AnyGameModule,
  "how-well": howWellGame as unknown as AnyGameModule,
  "bluff-master": bluffMasterGame as unknown as AnyGameModule,
  "higher-lower": higherLowerGame as unknown as AnyGameModule,
  "whose-eyes": whoseEyesGame as unknown as AnyGameModule,
  "emoji-decoder": emojiDecoderGame as unknown as AnyGameModule,
  "say-what": sayWhatGame as unknown as AnyGameModule,
  "mind-reader": mindReaderGame as unknown as AnyGameModule,
  "word-chain": wordChainGame as unknown as AnyGameModule,
  "category-clash": categoryClashGame as unknown as AnyGameModule,
  "would-you-rather": wouldYouRatherGame as unknown as AnyGameModule,
  "draw-and-guess": drawAndGuessGame as unknown as AnyGameModule,
  "predict-me": predictMeGame as unknown as AnyGameModule,
  patterns: patternsGame as unknown as AnyGameModule,
  "seek-and-find": seekAndFindGame as unknown as AnyGameModule,
} as const;

export type GameId = keyof typeof GAMES;

export const GAME_IDS = Object.keys(GAMES) as GameId[];

export function gameModule(id: GameId): AnyGameModule {
  return GAMES[id];
}

export function isGameId(id: string): id is GameId {
  return Object.hasOwn(GAMES, id);
}
