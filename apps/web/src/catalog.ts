import type { GameId } from "@whizard/game-core";
import type { IconName } from "./ui/Icon";

export type GameGroup = "quiz" | "brain" | "skill" | "puzzle" | "party" | "couples";

/** The kinds of game on the Play screen, each with its chip's icon. */
export const GAME_GROUPS: { id: GameGroup | "all"; name: string; icon: IconName | null }[] = [
  { id: "all", name: "All", icon: null },
  { id: "quiz", name: "Quiz", icon: "bulb" },
  { id: "brain", name: "Brain Games", icon: "bulb" },
  { id: "puzzle", name: "Puzzles", icon: "puzzle" },
  { id: "skill", name: "Word & Skill", icon: "bolt" },
  { id: "party", name: "Party & Social", icon: "users" },
  { id: "couples", name: "Couples", icon: "heart" },
];

export interface CatalogGame {
  id: string;
  name: string;
  description: string;
  /** How few and how many can play, as the game's own rules have it: "2-20 players". */
  players: string;
  /** The game's one category: a game is in exactly one, never two. */
  groups: [GameGroup];
  art: string;
  /**
   * A full 16:10 picture for the game's card, edge to edge, in place of the drawn landscape
   * with `art` on it. `/art/covers/<id>.webp` (1280 wide) with a 640-wide `-640` beside it.
   */
  cover?: string;
  /** The glyph on the card's badge. */
  icon: IconName;
  /** Top and bottom of the card's colour wash. */
  colors: [string, string];
  /** Where the card goes, or null if it opens a room straight away or is still being made. */
  href: string | null;
  /** The game a room opens with, for games without a page of their own. */
  starts?: GameId;
}

/** A cover's smaller copy, for small cards and phones: `/art/covers/x.webp` → `x-640.webp`. */
export const coverSmall = (cover: string) => cover.replace(/\.webp$/, "-640.webp");

/** Both of a cover's sizes, for an `<img srcSet>`. */
export const coverSrcSet = (cover: string) => `${coverSmall(cover)} 640w, ${cover} 1280w`;

/** The fewest people a game can be played with, from its `players`. */
export const fewestPlayers = (game: Pick<CatalogGame, "players">) => parseInt(game.players, 10);

/** Whether people can play it yet. */
export const isPlayable = (game: CatalogGame) => game.href !== null || !!game.starts;

export const CATALOG: CatalogGame[] = [
  {
    id: "quiz",
    name: "Quiz",
    description: "Test your knowledge across fun topics",
    players: "1-20 players",
    // On the Games page Quiz is a section, not a tile: its games are the quiz's topics (Bible,
    // History, Music…). This entry still names and pictures quiz rooms.
    groups: ["quiz"],
    art: "/art/games/quiz.webp",
    icon: "help",
    colors: ["#ff8c1a", "#4a1530"],
    href: "/games/quiz",
  },
  {
    id: "jigsaw",
    name: "Jigsaw",
    description: "Race to put the picture back together",
    players: "1-20 players",
    groups: ["puzzle"],
    art: "/art/games/jigsaw.webp",
    cover: "/art/covers/jigsaw.webp",
    icon: "puzzle",
    colors: ["#ffb52c", "#3d1a6e"],
    href: "/games/jigsaw",
  },
  {
    id: "seek-and-find",
    name: "Seek & Find",
    description:
      "Explore a randomized 3D room in first-person and race to find every hidden relic (Pro · 3 free trials)",
    players: "1-20 players",
    groups: ["puzzle"],
    art: "/art/games/seek-and-find.webp",
    cover: "/art/covers/seek-and-find.webp",
    icon: "search",
    colors: ["#ffb52c", "#2d145c"],
    href: null,
    starts: "seek-and-find",
  },
  {
    id: "word-rush",
    name: "Word Rush",
    description: "Unscramble and fill in words fast",
    players: "1-20 players",
    groups: ["skill"],
    art: "/art/games/word-rush.webp",
    cover: "/art/covers/word-rush.webp",
    icon: "letters",
    colors: ["#6b45ff", "#23145a"],
    href: null,
    starts: "word-rush",
  },
  {
    id: "memory",
    name: "Memory",
    description: "Remember, match and win",
    players: "1-12 players",
    groups: ["skill"],
    art: "/art/games/memory.webp",
    cover: "/art/covers/memory.webp",
    icon: "star",
    colors: ["#15b58c", "#0b2a3c"],
    href: null,
    starts: "memory",
  },
  {
    id: "logic",
    name: "Sudoku",
    description: "Crack the grid with clues and clear thinking",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/logic.webp",
    cover: "/art/covers/logic.webp",
    icon: "grid",
    colors: ["#1aa6ff", "#0c1d5c"],
    href: null,
    starts: "logic",
  },
  {
    id: "patterns",
    name: "Pattern / Sequences",
    description: "Crack the number or visual pattern before the clock runs out",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/patterns.webp",
    cover: "/art/covers/patterns.webp",
    icon: "bulb",
    colors: ["#06b6d4", "#1e1b4b"],
    href: null,
    starts: "patterns",
  },
  {
    id: "connections",
    name: "Connections",
    description: "Find the four groups hiding in sixteen words",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/connections.webp",
    cover: "/art/covers/connections.webp",
    icon: "link2",
    colors: ["#b05bff", "#2a0f5c"],
    href: null,
    starts: "connections",
  },
  {
    id: "reaction",
    name: "Reaction",
    description: "Be the fastest. Sharp eyes, quick fingers.",
    players: "1-20 players",
    groups: ["skill"],
    art: "/art/games/reaction.webp",
    cover: "/art/covers/reaction.webp",
    icon: "bolt",
    colors: ["#2f78ff", "#101c5e"],
    href: null,
    starts: "reaction",
  },
  {
    id: "category-clash",
    name: "Category Clash",
    description: "A category, a letter, and only the answers nobody else thought of",
    players: "1-16 players",
    groups: ["skill"],
    art: "/art/games/category-clash.webp",
    cover: "/art/covers/category-clash.webp",
    icon: "layers",
    colors: ["#ff7a45", "#3b1250"],
    href: null,
    starts: "category-clash",
  },
  {
    id: "word-chain",
    name: "Word Chain",
    description: "Keep the chain going, last letter to first",
    players: "1-12 players",
    groups: ["skill"],
    art: "/art/games/word-chain.webp",
    cover: "/art/covers/word-chain.webp",
    icon: "link2",
    colors: ["#2ec4a0", "#0d2e3a"],
    href: null,
    starts: "word-chain",
  },
  {
    id: "emoji-decoder",
    name: "Emoji Decoder",
    description: "Crack the phrase hidden in the emojis",
    players: "1-20 players",
    groups: ["puzzle"],
    art: "/art/games/emoji-decoder.webp",
    cover: "/art/covers/emoji-decoder.webp",
    icon: "star",
    colors: ["#ffb02e", "#4a1d6e"],
    href: null,
    starts: "emoji-decoder",
  },
  {
    id: "say-what",
    name: "Say What?",
    description: "Decode phonetic gibberish and visual rebus wordplay",
    players: "1-20 players",
    groups: ["puzzle"],
    art: "/art/games/say-what.webp",
    cover: "/art/covers/say-what.webp",
    icon: "chat",
    colors: ["#ff6b4a", "#3d1266"],
    href: null,
    starts: "say-what",
  },
  {
    id: "spot-it",
    name: "Spot It",
    description: "Spot the odd one out before time runs out",
    players: "1-20 players",
    groups: ["skill"],
    art: "/art/games/spot-it.webp",
    cover: "/art/covers/spot-it.webp",
    icon: "search",
    colors: ["#3ccc45", "#0d3230"],
    href: null,
    starts: "spot-it",
  },
  {
    id: "higher-lower",
    name: "Higher or Lower",
    description: "Is the next one higher or lower? Keep your streak alive",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/higher-lower.webp",
    cover: "/art/covers/higher-lower.webp",
    icon: "chart",
    colors: ["#ffb020", "#3a1160"],
    href: null,
    starts: "higher-lower",
  },
  {
    id: "most-likely-to",
    name: "Most Likely To",
    description: "Hilarious questions about your group",
    players: "3-20 players",
    groups: ["party"],
    art: "/art/games/most-likely-to.webp",
    cover: "/art/covers/most-likely-to.webp",
    icon: "users",
    colors: ["#ff4545", "#4a0c26"],
    href: null,
    starts: "most-likely-to",
  },
  {
    id: "would-you-rather",
    name: "Would You Rather",
    description: "Two wild choices — pick a side and see how the room splits",
    players: "2-20 players",
    groups: ["party"],
    art: "/art/games/would-you-rather.webp",
    cover: "/art/covers/would-you-rather.webp",
    icon: "users",
    colors: ["#ff4f8b", "#241975"],
    href: null,
    starts: "would-you-rather",
  },
  {
    id: "bluff-master",
    name: "Bluff Master",
    description: "Two truths and a lie: can you spot the bluff?",
    players: "1-20 players",
    groups: ["party"],
    art: "/art/games/bluff-master.webp",
    cover: "/art/covers/bluff-master.webp",
    icon: "chat",
    colors: ["#ff5fa2", "#3b0f5c"],
    href: null,
    starts: "bluff-master",
  },
  {
    id: "whose-eyes",
    name: "Whose Eyes?",
    description: "Name the famous face from just their eyes",
    players: "1-20 players",
    groups: ["party"],
    art: "/art/games/whose-eyes.webp",
    cover: "/art/covers/whose-eyes.webp",
    icon: "eye",
    colors: ["#ffb52c", "#4a1a12"],
    href: null,
    starts: "whose-eyes",
  },
  {
    id: "how-well",
    name: "How Well Do You Know Me?",
    description: "Find out who really knows you",
    players: "2-20 players",
    groups: ["couples"],
    art: "/art/games/how-well.webp",
    cover: "/art/covers/how-well.webp",
    icon: "heart",
    colors: ["#a347ff", "#2d0d5c"],
    href: null,
    starts: "how-well",
  },
  {
    id: "predict-me",
    name: "Predict Me",
    description: "One player answers in secret — everyone else predicts what they'll say",
    players: "2-20 players",
    groups: ["couples"],
    art: "/art/games/predict-me.webp",
    cover: "/art/covers/predict-me.webp",
    icon: "heart",
    colors: ["#ec4899", "#3b0764"],
    href: null,
    starts: "predict-me",
  },
  {
    id: "mind-reader",
    name: "Mind Reader",
    description: "Guess the secret from clues, the fewer the better",
    players: "1-20 players",
    groups: ["brain"],
    art: "/art/games/mind-reader.webp",
    cover: "/art/covers/mind-reader.webp",
    icon: "bulb",
    colors: ["#8a4dff", "#1b0f4a"],
    href: null,
    starts: "mind-reader",
  },
  {
    id: "impostor",
    name: "Impostor",
    description: "Find the impostor before it’s too late",
    players: "4-12 players",
    groups: ["party"],
    art: "/art/games/impostor.webp",
    cover: "/art/covers/impostor.webp",
    icon: "shield",
    colors: ["#5b3cf0", "#171456"],
    href: null,
    starts: "impostor",
  },
  {
    id: "draw-and-guess",
    name: "Draw & Guess",
    description: "Sketch the secret word fast while your friends race to guess it",
    players: "2-16 players",
    groups: ["party"],
    art: "/art/games/draw-and-guess.webp",
    cover: "/art/covers/draw-and-guess.webp",
    icon: "pencil",
    colors: ["#ff9e2c", "#2d1266"],
    href: null,
    starts: "draw-and-guess",
  },
];

export const cardWash = ([top, bottom]: [string, string]) =>
  `linear-gradient(165deg, ${top} 0%, color-mix(in oklab, ${top} 55%, ${bottom}) 45%, ${bottom} 100%)`;
