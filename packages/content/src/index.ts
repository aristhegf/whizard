// Server-only: this package contains the answers, so the web app must never import it.
import {
  BLUFF_TOPIC_IDS,
  type BluffSet,
  type BluffTopic,
  type ConnectionsPuzzle,
  EMOJI_DECODER_CHOICES,
  SAY_WHAT_CHOICES,
  matchesAnswer,
  playsIn,
  type EmojiDecoderCategory,
  type EmojiPuzzle,
  type EmojiPuzzleCategory,
  type SayWhatPuzzle,
  type SayWhatPuzzleType,
  type SayWhatTypeChoice,
  type MostLikelyToPack,
  type MostLikelyToPrompt,
  IMPOSTOR_CATEGORY_IDS,
  IMPOSTOR_GUESS_OPTIONS,
  type ImpostorPack,
  type ImpostorWord,
  type HigherLowerCategory,
  type HigherLowerRound,
  type HowWellPack,
  type HowWellQuestion,
  WHOSE_EYES_DIFFICULTIES,
  WHOSE_EYES_UNSET_DIFFICULTY,
  type WhoseEyesDifficulty,
  type WhoseEyesDifficultyChoice,
  type WhoseEyesPerson,
  type MindReaderSecret,
  type MindReaderSecretTopic,
  type MindReaderTopic,
  type WordChainAnswer,
  firstLetter,
  type CategoryClashPack,
  type CategoryClashRound,
  type CategoryPack,
  type WordChainContent,
  type WordChainMode,
  type WordChainPack,
  type WouldYouRatherPack,
  type WouldYouRatherPrompt,
  type PredictMePack,
  type PredictMePrompt,
  jigsawContentId,
  pickJigsawPicture,
  seededRng,
  shuffled,
  type ContentRequest,
  type QuizCategory,
  type QuizDifficulty,
  type ShippedTopicId,
  type Level,
  type WordLevel,
} from "@whizard/game-core";
import { z } from "zod";
import animals from "./questions/animals.json";
import bible from "./questions/bible.json";
import football from "./questions/football.json";
import generalKnowledge from "./questions/general-knowledge.json";
import geography from "./questions/geography.json";
import history from "./questions/history.json";
import holiday from "./questions/holiday.json";
import movies from "./questions/movies.json";
import music from "./questions/music.json";
import nigerianCulture from "./questions/nigerian-culture.json";
import popCulture from "./questions/pop-culture.json";
import quran from "./questions/quran.json";
import science from "./questions/science.json";
import bluffFile from "./bluff/sets.json";
import connectionsFile from "./connections/puzzles.json";
import hlCountries from "./higherLower/countries.json";
import hlFootball from "./higherLower/football.json";
import hlMovies from "./higherLower/movies.json";
import hlMusic from "./higherLower/music.json";
import hlNigeria from "./higherLower/nigeria.json";
import hlScience from "./higherLower/science.json";
import emojiCompounds from "./emojiDecoder/compounds.json";
import emojiFood from "./emojiDecoder/food.json";
import emojiMovies from "./emojiDecoder/movies.json";
import emojiNaija from "./emojiDecoder/naija.json";
import emojiPlaces from "./emojiDecoder/places.json";
import emojiSayings from "./emojiDecoder/sayings.json";
import emojiSongs from "./emojiDecoder/songs.json";
import sayWhatGibberish from "./sayWhat/gibberish.json";
import sayWhatRebus from "./sayWhat/rebus.json";
import howWellBestFriends from "./howWell/best-friends.json";
import howWellCouples from "./howWell/couples.json";
import howWellFamily from "./howWell/family.json";
import howWellFriendGroup from "./howWell/friend-group.json";
import impostorFile from "./impostor/words.json";
import mindReaderAfrica from "./mindReader/africa.json";
import mindReaderAnimals from "./mindReader/animals.json";
import mindReaderFood from "./mindReader/food.json";
import mindReaderPlaces from "./mindReader/places.json";
import mindReaderThings from "./mindReader/things.json";
import mostLikelyToFile from "./prompts/most-likely-to.json";
import wouldYouRatherFile from "./prompts/would-you-rather.json";
import predictMeFile from "./prompts/predict-me.json";
import whoseEyesFile from "./whoseEyes/people.json";
import {
  storedBluffSetSchema,
  storedConnectionsSchema,
  storedHigherLowerDeckSchema,
  storedEmojiFileSchema,
  storedSayWhatGibberishFileSchema,
  storedSayWhatRebusFileSchema,
  storedHowWellSchema,
  storedCategoryListSchema,
  storedImpostorCategorySchema,
  storedMindReaderFileSchema,
  storedMostLikelyToPromptSchema,
  storedWouldYouRatherPromptSchema,
  storedPredictMePromptSchema,
  storedQuestionSchema,
  storedWhoseEyesSchema,
  storedWordSchema,
  type StoredBluffSet,
  type StoredConnections,
  type StoredHigherLowerCard,
  type StoredHigherLowerDeck,
  type StoredHowWell,
  type StoredImpostorWord,
  type StoredMostLikelyToPrompt,
  type StoredWouldYouRatherPrompt,
  type StoredPredictMePrompt,
  type StoredQuestion,
  type StoredWhoseEyes,
  type StoredWord,
} from "./schema";
import wordFile from "./words/words.json";
import catAfricanCities from "./categories/african-cities.json";
import catAfricanCountries from "./categories/african-countries.json";
import catAfrobeatsWords from "./categories/afrobeats-words.json";
import catAnimals from "./categories/animals.json";
import catBirds from "./categories/birds.json";
import catBodyParts from "./categories/body-parts.json";
import catCapitalCities from "./categories/capital-cities.json";
import catCarBrands from "./categories/car-brands.json";
import catCartoonCharacters from "./categories/cartoon-characters.json";
import catClothing from "./categories/clothing.json";
import catColours from "./categories/colours.json";
import catCountries from "./categories/countries.json";
import catDrinks from "./categories/drinks.json";
import catEmotions from "./categories/emotions.json";
import catFoods from "./categories/foods.json";
import catFootballClubs from "./categories/football-clubs.json";
import catFruits from "./categories/fruits.json";
import catHouseItems from "./categories/house-items.json";
import catInstruments from "./categories/instruments.json";
import catJobs from "./categories/jobs.json";
import catKitchen from "./categories/kitchen.json";
import catLanguages from "./categories/languages.json";
import catNaijaSlang from "./categories/naija-slang.json";
import catNigerianCities from "./categories/nigerian-cities.json";
import catNigerianFoods from "./categories/nigerian-foods.json";
import catNigerianNames from "./categories/nigerian-names.json";
import catNigerianStates from "./categories/nigerian-states.json";
import catSchoolSubjects from "./categories/school-subjects.json";
import catSeaCreatures from "./categories/sea-creatures.json";
import catSports from "./categories/sports.json";
import catTools from "./categories/tools.json";
import catToysGames from "./categories/toys-games.json";
import catTransport from "./categories/transport.json";
import chainStarters from "./wordChain/starters.json";

export * from "./quality";
export * from "./schema";
export { loadEnglishWords } from "./dictionary";

/** One file per category. They ship with the Worker until reports and history need D1. */
export const QUESTION_FILES: Record<ShippedTopicId, unknown> = {
  bible,
  quran,
  geography,
  history,
  science,
  animals,
  football,
  movies,
  music,
  "nigerian-culture": nigerianCulture,
  "general-knowledge": generalKnowledge,
  "pop-culture": popCulture,
  holiday,
};

export const QUESTIONS: readonly StoredQuestion[] = Object.values(QUESTION_FILES).flatMap((file) =>
  z.array(storedQuestionSchema).parse(file),
);

export const WORDS: readonly StoredWord[] = z.array(storedWordSchema).parse(wordFile);

export const CONNECTIONS: readonly StoredConnections[] = z
  .array(storedConnectionsSchema)
  .parse(connectionsFile);

export const MOST_LIKELY_TO_PROMPTS: readonly StoredMostLikelyToPrompt[] = z
  .array(storedMostLikelyToPromptSchema)
  .parse(mostLikelyToFile);

export const WOULD_YOU_RATHER_PROMPTS: readonly StoredWouldYouRatherPrompt[] = z
  .array(storedWouldYouRatherPromptSchema)
  .parse(wouldYouRatherFile);

export const PREDICT_ME_PROMPTS: readonly StoredPredictMePrompt[] = z
  .array(storedPredictMePromptSchema)
  .parse(predictMeFile);

/** `Ice cream` → `ice-cream`, for Impostor word IDs. */
const slug = (word: string) =>
  word
    .toLowerCase()
    .replace(/[^a-z]+/g, "-")
    .replace(/^-|-$/g, "");

/** Impostor's secret words, every category's in one list. */
export const IMPOSTOR_WORDS: readonly StoredImpostorWord[] = z
  .array(storedImpostorCategorySchema)
  .parse(impostorFile)
  .flatMap(({ category, words }) =>
    words.map((word) => ({ id: `impostor-${category}-${slug(word)}`, category, word })),
  );

/** How Well Do You Know Me? questions, one file per pack. */
export const HOW_WELL_FILES: Record<HowWellPack, unknown> = {
  couples: howWellCouples,
  "best-friends": howWellBestFriends,
  family: howWellFamily,
  "friend-group": howWellFriendGroup,
};

export const HOW_WELL_QUESTIONS: readonly StoredHowWell[] = Object.values(HOW_WELL_FILES).flatMap(
  (file) => z.array(storedHowWellSchema).parse(file),
);

/** Bluff Master's Classic sets: two truths and a lie each. */
export const BLUFF_SETS: readonly StoredBluffSet[] = z.array(storedBluffSetSchema).parse(bluffFile);

/**
 * Bluff Master sets, one per round, all different, the least used first (as with questions).
 * One topic keeps to it; Mixed takes the topics in turn, in an order from the seed.
 */
export function drawBluffSets(
  topic: BluffTopic,
  count: number,
  seed: number,
  options: DrawOptions = {},
  sets: readonly StoredBluffSet[] = BLUFF_SETS,
): BluffSet[] {
  const rng = seededRng(seed);
  const topics =
    topic === "mixed"
      ? shuffled(
          BLUFF_TOPIC_IDS.filter((t) => t !== "mixed"),
          rng,
        )
      : [topic];
  const queues = topics.map((t) =>
    leastUsed(
      sets.filter((s) => s.topic === t),
      rng,
      options,
    ),
  );
  const picked: StoredBluffSet[] = [];
  for (let i = 0; picked.length < count && i < count * topics.length; i++) {
    const next = queues[i % topics.length]!.shift();
    if (next) picked.push(next);
  }
  return picked;
}
/** Higher or Lower's decks, one file per category. */
export const HIGHER_LOWER_FILES: Record<Exclude<HigherLowerCategory, "mixed">, unknown> = {
  countries: hlCountries,
  football: hlFootball,
  music: hlMusic,
  movies: hlMovies,
  nigeria: hlNigeria,
  science: hlScience,
};

export const HIGHER_LOWER_DECKS: readonly StoredHigherLowerDeck[] = Object.values(
  HIGHER_LOWER_FILES,
).flatMap((file) => z.array(storedHigherLowerDeckSchema).parse(file));
/** Where Whose Eyes? pictures are served from: the web app's public folder. */
export const WHOSE_EYES_ART_PATH = "/art/whose-eyes/";

/** The famous people for Whose Eyes?, every topic in one file. */
export const WHOSE_EYES_STORED: readonly StoredWhoseEyes[] = z
  .array(storedWhoseEyesSchema)
  .parse(whoseEyesFile);

export const WHOSE_EYES_PEOPLE: readonly WhoseEyesPerson[] = WHOSE_EYES_STORED.map((p) => ({
  ...p,
  id: `whose-eyes-${p.id}`,
  eyes: WHOSE_EYES_ART_PATH + p.eyes,
  photo: WHOSE_EYES_ART_PATH + p.photo,
  credit: p.credit ?? { author: "", license: "", licenseUrl: "", source: "" },
}));

/** Emoji Decoder's puzzles, one file per category. */
export const EMOJI_FILES: Record<EmojiPuzzleCategory, unknown> = {
  compounds: emojiCompounds,
  movies: emojiMovies,
  songs: emojiSongs,
  sayings: emojiSayings,
  naija: emojiNaija,
  food: emojiFood,
  places: emojiPlaces,
};

/** Every puzzle, without its decoys: those are picked per game, from the same category. */
export const EMOJI_PUZZLES: readonly Omit<EmojiPuzzle, "decoys">[] = Object.values(
  EMOJI_FILES,
).flatMap((file) => {
  const { category, puzzles } = storedEmojiFileSchema.parse(file);
  return puzzles.map((p) => ({
    id: `emoji-${category}-${slug(p.answer)}`,
    category: category as EmojiPuzzleCategory,
    ...p,
  }));
});

/** Say What?'s puzzles, one file per puzzle type (Gibberish and Rebus). */
export const SAY_WHAT_FILES: Record<SayWhatPuzzleType, unknown> = {
  gibberish: sayWhatGibberish,
  rebus: sayWhatRebus,
};

type StoredSayWhatPuzzle =
  | Omit<Extract<SayWhatPuzzle, { type: "gibberish" }>, "decoys">
  | Omit<Extract<SayWhatPuzzle, { type: "rebus" }>, "decoys">;

export const SAY_WHAT_PUZZLES: readonly StoredSayWhatPuzzle[] = [
  ...storedSayWhatGibberishFileSchema.parse(sayWhatGibberish).puzzles.map((p) => ({
    id: `say-what-gibberish-${slug(p.answer)}`,
    type: "gibberish" as const,
    ...p,
  })),
  ...storedSayWhatRebusFileSchema.parse(sayWhatRebus).puzzles.map((p) => ({
    id: `say-what-rebus-${slug(p.answer)}`,
    type: "rebus" as const,
    ...p,
  })),
];

/** Mind Reader's secrets, one file per topic. */
export const MIND_READER_FILES: Record<MindReaderSecretTopic, unknown> = {
  animals: mindReaderAnimals,
  places: mindReaderPlaces,
  food: mindReaderFood,
  things: mindReaderThings,
  africa: mindReaderAfrica,
};

export const MIND_READER_SECRETS: readonly MindReaderSecret[] = Object.values(
  MIND_READER_FILES,
).flatMap((file) => {
  const { topic, secrets } = storedMindReaderFileSchema.parse(file);
  return secrets.map((s) => ({
    id: `mind-reader-${topic}-${slug(s.answer)}`,
    topic: topic as MindReaderSecretTopic,
    ...s,
  }));
});

/**
 * Lists of answers by category, shared by the games that need them (Word Chain's Category
 * Chain). An entry is written "Answer|alias|alias".
 */
export const CATEGORY_FILES: Record<string, unknown> = {
  "african-cities": catAfricanCities,
  "african-countries": catAfricanCountries,
  "afrobeats-words": catAfrobeatsWords,
  animals: catAnimals,
  birds: catBirds,
  "body-parts": catBodyParts,
  "capital-cities": catCapitalCities,
  "car-brands": catCarBrands,
  "cartoon-characters": catCartoonCharacters,
  clothing: catClothing,
  colours: catColours,
  countries: catCountries,
  drinks: catDrinks,
  emotions: catEmotions,
  foods: catFoods,
  "football-clubs": catFootballClubs,
  fruits: catFruits,
  "house-items": catHouseItems,
  instruments: catInstruments,
  jobs: catJobs,
  kitchen: catKitchen,
  languages: catLanguages,
  "naija-slang": catNaijaSlang,
  "nigerian-cities": catNigerianCities,
  "nigerian-foods": catNigerianFoods,
  "nigerian-names": catNigerianNames,
  "nigerian-states": catNigerianStates,
  "school-subjects": catSchoolSubjects,
  "sea-creatures": catSeaCreatures,
  sports: catSports,
  tools: catTools,
  "toys-games": catToysGames,
  transport: catTransport,
};

export interface CategoryListAnswer extends WordChainAnswer {
  rare: boolean;
}

export interface CategoryList {
  id: string;
  name: string;
  prompt: string;
  pack: CategoryPack;
  level: 1 | 2 | 3;
  answers: CategoryListAnswer[];
}

export const CATEGORY_LISTS: Readonly<Record<string, CategoryList>> = Object.fromEntries(
  Object.entries(CATEGORY_FILES).map(([id, file]) => {
    const list = storedCategoryListSchema.parse(file);
    const answers = list.answers.map((entry) => {
      const rare = entry.startsWith("*");
      const [answer, ...aliases] = entry
        .replace(/^\*/, "")
        .split("|")
        .map((part) => part.trim());
      return { answer: answer!, aliases, rare };
    });
    return [id, { ...list, answers }];
  }),
);

export const WORD_CHAIN_STARTERS: readonly string[] = z.array(z.string()).parse(chainStarters);

/**
 * Word Chain's start: a common word for Last Letter, the least used lately; for Category Chain,
 * one of the category's own answers, and the category's whole list to check words against.
 */
export function drawWordChain(
  mode: WordChainMode,
  pack: WordChainPack,
  seed: number,
  options: DrawOptions = {},
): WordChainContent[] {
  const rng = seededRng(seed);
  if (mode === "category") {
    const list = CATEGORY_LISTS[pack]!;
    const singleWord = list.answers.filter((a) => /^[A-Za-z]+$/.test(a.answer));
    const starter = shuffled(singleWord.length > 0 ? singleWord : list.answers, rng)[0]!;
    return [{ id: `word-chain-${pack}`, starter: starter.answer, answers: list.answers }];
  }
  const pool = WORD_CHAIN_STARTERS.map((word) => ({ id: `word-chain-${word}` }));
  const pick = leastUsed(pool, rng, options)[0]!;
  return [{ id: pick.id, starter: pick.id.slice("word-chain-".length), answers: [] }];
}

export type QuestionCounts = Partial<Record<QuizCategory, Record<QuizDifficulty, number>>>;

export function questionCounts(questions: readonly StoredQuestion[] = QUESTIONS): QuestionCounts {
  const counts: QuestionCounts = {};
  for (const q of questions) {
    const row = (counts[q.category] ??= { easy: 0, medium: 0, hard: 0 });
    row[q.difficulty]++;
  }
  return counts;
}

/** Who in a game has seen a question before, from their history across rooms. */
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

export function findQuestion(id: string): StoredQuestion | undefined {
  return BY_ID.get(id);
}

/**
 * A short fingerprint of a question's wording and answers. Reports are tied to it, so once a
 * reported question is fixed, the old reports no longer count against it.
 */
export function questionVersion(q: Pick<StoredQuestion, "prompt" | "choices">): string {
  let hash = 0x811c9dc5;
  for (const char of JSON.stringify([q.prompt, q.choices])) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export interface QuestionSeen {
  /** How many of the players have seen it. */
  players: number;
  /** When the most recent of them saw it. */
  lastSeenAt: number;
}

export interface DrawOptions {
  /** Question IDs this room used, newest first. */
  recent?: readonly string[];
  /** The players' own history. */
  seen?: ReadonlyMap<string, QuestionSeen>;
  /** Questions taken out of play, e.g. after reports. */
  retired?: ReadonlySet<string>;
  /**
   * The room's countries: about half of what's drawn is for them and the rest is General, each
   * making up for the other when it runs short, and nothing is for anywhere else. Left out,
   * countries don't matter.
   */
  countries?: readonly string[];
}

/**
 * Puts the least used items first: ones this room hasn't used and none of the players has seen,
 * then ones fewer players have seen, then the ones seen longest ago. Ties are broken by the seed.
 */
function leastUsed<T extends { id: string }>(
  pool: readonly T[],
  rng: () => number,
  options: DrawOptions,
): T[] {
  const recent = new Map((options.recent ?? []).map((id, i, all) => [id, all.length - i]));
  return shuffled(
    pool.filter((item) => !options.retired?.has(item.id)),
    rng,
  )
    .map((item) => {
      const seen = options.seen?.get(item.id);
      // Higher is worse: used in this room lately, seen by more players, seen more recently.
      return { item, key: [recent.get(item.id) ?? 0, seen?.players ?? 0, seen?.lastSeenAt ?? 0] };
    })
    .sort((a, b) => a.key[0]! - b.key[0]! || a.key[1]! - b.key[1]! || a.key[2]! - b.key[2]!)
    .map((r) => r.item);
}

type ForCountries = { id: string; countries?: readonly string[] | undefined };

/** What a room of these countries can be given: all of it, if none of it is for them. */
function forCountries<T extends ForCountries>(items: readonly T[], options: DrawOptions) {
  if (!options.countries) return items;
  const fits = items.filter((item) => playsIn(item, options.countries!));
  return fits.length > 0 ? fits : items;
}

/**
 * Takes a game's items one at a time from queues with the least used first, mixing the room's
 * countries with General: half the turns are for a country (each of the room's in turn) and half
 * for General. A turn's own kind goes first while there's one nobody here has had; then the
 * other kind; and once they've had them all, its own kind again. Without countries it's simply
 * the front of the queue.
 */
function mixer(count: number, rng: () => number, options: DrawOptions) {
  const { countries } = options;
  if (!countries?.length) return <T extends ForCountries>(queue: T[]) => queue.shift();
  const order = shuffled(countries, rng);
  const local = Math.round(count / 2);
  const turns: (string | null)[] = shuffled(
    Array.from({ length: count }, (_, i) => (i < local ? order[i % order.length]! : null)),
    rng,
  );
  const used = new Set(options.recent);
  const fresh = (item: ForCountries) => !used.has(item.id) && !options.seen?.has(item.id);
  let turn = 0;
  return <T extends ForCountries>(queue: T[]): T | undefined => {
    const country = turns[turn++ % turns.length] ?? null;
    const general = (item: T) => !item.countries?.length;
    const kinds: ((item: T) => boolean)[] = country
      ? [(item) => !!item.countries?.includes(country), (item) => !general(item)]
      : [general];
    let at = -1;
    for (const kind of [
      ...kinds.map((kind) => (item: T) => fresh(item) && kind(item)),
      fresh,
      ...kinds,
      () => true,
    ]) {
      at = queue.findIndex(kind);
      if (at >= 0) break;
    }
    return at < 0 ? undefined : queue.splice(at, 1)[0];
  };
}

/** Picks a game's questions, avoiding repeats as far as the bank allows, in a shuffled order. */
export function drawQuestions(
  category: QuizCategory,
  difficulty: QuizDifficulty,
  count: number,
  seed: number,
  options: DrawOptions = {},
  questions: readonly StoredQuestion[] = QUESTIONS,
): StoredQuestion[] {
  const rng = seededRng(seed);
  const pool = questions.filter((q) => q.category === category && q.difficulty === difficulty);
  return shuffled(leastUsed(pool, rng, options).slice(0, count), rng);
}

/** Where to borrow from when a level runs out: the nearest level first, the one below on a tie. */
const BORROW: Record<QuizDifficulty, QuizDifficulty[]> = {
  easy: ["medium", "hard"],
  medium: ["easy", "hard"],
  hard: ["medium", "easy"],
};

/**
 * One item per entry in `levels`, at that level, in that order, the least used first. A level
 * that runs out borrows from the nearest one, so a long game still gets enough and nothing
 * repeats within it. Only when every level has run out does the game get fewer.
 */
function drawByLevel<T extends ForCountries>(
  items: readonly T[],
  levelOf: (item: T) => QuizDifficulty,
  levels: readonly QuizDifficulty[],
  seed: number,
  options: DrawOptions,
): T[] {
  const rng = seededRng(seed);
  const pool = forCountries(items, options);
  const queues = new Map<QuizDifficulty, T[]>();
  const queue = (level: QuizDifficulty) => {
    if (!queues.has(level)) {
      queues.set(
        level,
        leastUsed(
          pool.filter((item) => levelOf(item) === level),
          rng,
          options,
        ),
      );
    }
    return queues.get(level)!;
  };
  const take = mixer(levels.length, rng, options);
  return levels.flatMap((level) => {
    const from = [level, ...BORROW[level]].find((l) => queue(l).length > 0);
    return from ? [take(queue(from))!] : [];
  });
}

/**
 * A game's questions for a level plan, in the plan's order, so an Auto game gets harder as it
 * goes. A level that runs out borrows from the nearest one.
 */
export function drawQuestionPlan(
  category: QuizCategory,
  levels: readonly QuizDifficulty[],
  seed: number,
  options: DrawOptions = {},
  questions: readonly StoredQuestion[] = QUESTIONS,
): StoredQuestion[] {
  const pool = questions.filter((q) => q.category === category);
  return drawByLevel(pool, (q) => q.difficulty, levels, seed, options);
}

/** Picks one Word Rush word per round, at that round's level, avoiding repeats the same way. */
export function drawWords(
  levels: readonly WordLevel[],
  seed: number,
  options: DrawOptions = {},
  words: readonly StoredWord[] = WORDS,
): StoredWord[] {
  return drawByLevel(words, (w) => w.level, levels, seed, options);
}

/**
 * Connections puzzles at the level asked for, the least used ones, as with questions: one for a
 * race, or one per round for Elimination, all different.
 */
export function drawConnections(
  level: Level,
  seed: number,
  options: DrawOptions = {},
  puzzles: readonly StoredConnections[] = CONNECTIONS,
  count = 1,
): ConnectionsPuzzle[] {
  const pool = puzzles.filter((p) => p.level === level);
  return leastUsed(pool.length > 0 ? pool : puzzles, seededRng(seed), options).slice(0, count);
}

/**
 * One Most Likely To prompt per round from a pack, all different, the least used first (as with
 * questions), in an order from the seed.
 */
export function drawMostLikelyToPrompts(
  pack: MostLikelyToPack,
  count: number,
  seed: number,
  options: DrawOptions = {},
  prompts: readonly StoredMostLikelyToPrompt[] = MOST_LIKELY_TO_PROMPTS,
): MostLikelyToPrompt[] {
  const rng = seededRng(seed);
  const pool = prompts.filter((p) => p.pack === pack);
  return shuffled(leastUsed(pool, rng, options).slice(0, count), rng);
}

/** One Would You Rather dilemma per round from the chosen pack, least used first. */
export function drawWouldYouRatherPrompts(
  pack: WouldYouRatherPack,
  count: number,
  seed: number,
  options: DrawOptions = {},
  prompts: readonly StoredWouldYouRatherPrompt[] = WOULD_YOU_RATHER_PROMPTS,
): WouldYouRatherPrompt[] {
  const rng = seededRng(seed);
  const pool = prompts.filter((p) => p.pack === pack);
  return shuffled(leastUsed(pool, rng, options).slice(0, count), rng);
}

/** One Predict Me prompt per round from the chosen pack, least used first. */
export function drawPredictMePrompts(
  pack: PredictMePack,
  count: number,
  seed: number,
  options: DrawOptions = {},
  prompts: readonly StoredPredictMePrompt[] = PREDICT_ME_PROMPTS,
): PredictMePrompt[] {
  const rng = seededRng(seed);
  const pool = prompts.filter((p) => p.pack === pack);
  return shuffled(leastUsed(pool, rng, options).slice(0, count), rng);
}

/**
 * Impostor's secret words, one per round, never the same one twice in a game, the least used
 * first as with questions. One category's pack keeps to it; Mixed takes the categories in turn,
 * in an order from the seed. Each word comes with seven others from its category for the caught
 * impostor's last chance, none of them another round's word.
 */
export function drawImpostorWords(
  pack: ImpostorPack,
  count: number,
  seed: number,
  options: DrawOptions = {},
  words: readonly StoredImpostorWord[] = IMPOSTOR_WORDS,
): ImpostorWord[] {
  const rng = seededRng(seed);
  const categories = pack === "mixed" ? shuffled(IMPOSTOR_CATEGORY_IDS, rng) : [pack];
  const queues = new Map(
    categories.map((category) => [
      category,
      leastUsed(
        words.filter((w) => w.category === category),
        rng,
        options,
      ),
    ]),
  );
  const picked: StoredImpostorWord[] = [];
  for (let i = 0; picked.length < count && i < count * categories.length; i++) {
    const next = queues.get(categories[i % categories.length]!)!.shift();
    if (next) picked.push(next);
  }
  const used = new Set(picked.map((w) => w.id));
  return picked.map((w) => ({
    id: w.id,
    category: w.category,
    word: w.word,
    decoys: shuffled(
      words.filter((other) => other.category === w.category && !used.has(other.id)),
      rng,
    )
      .slice(0, IMPOSTOR_GUESS_OPTIONS - 1)
      .map((other) => other.word),
  }));
}

/**
 * How Well Do You Know Me? questions from one pack, one per round: the least used first, all
 * different, in an order from the seed.
 */
export function drawHowWell(
  pack: HowWellPack,
  count: number,
  seed: number,
  options: DrawOptions = {},
  questions: readonly StoredHowWell[] = HOW_WELL_QUESTIONS,
): HowWellQuestion[] {
  const rng = seededRng(seed);
  const pool = questions.filter((q) => q.pack === pack);
  return shuffled(leastUsed(pool, rng, options).slice(0, count), rng);
}

/** Rounds in a row from one deck before the chain moves to another: alone, and in Mixed. */
const HIGHER_LOWER_RUN = 6;
const HIGHER_LOWER_MIXED_RUN = 4;

/** Whether two cards make a fair round: different values, far enough apart to call. */
export function fairPair(
  deck: StoredHigherLowerDeck,
  a: StoredHigherLowerCard,
  b: StoredHigherLowerCard,
) {
  if (a.value === b.value) return false;
  if (deck.years) return true;
  return Math.max(a.value, b.value) / Math.min(a.value, b.value) >= deck.minRatio;
}

/** How alike two values are, 0 for the same: close ones make the best rounds. */
function distance(deck: StoredHigherLowerDeck, a: number, b: number) {
  return deck.years ? Math.abs(a - b) / 15 : Math.abs(Math.log(a / b)) / Math.log(3);
}

/**
 * Higher or Lower's rounds as one chain: each round's hidden card is the next round's open one.
 * A run of rounds keeps to one deck, the next card picked from the least used ones close in
 * value (within about three times, or fifteen years) wherever there is one, never an equal
 * value, then the chain starts afresh in another deck. One category's decks take turns; Mixed
 * takes every category's in turn. No card is used twice in a game.
 */
export function drawHigherLower(
  category: HigherLowerCategory,
  count: number,
  seed: number,
  options: DrawOptions = {},
  decks: readonly StoredHigherLowerDeck[] = HIGHER_LOWER_DECKS,
): HigherLowerRound[] {
  const rng = seededRng(seed);
  const pool = shuffled(
    decks.filter((d) => category === "mixed" || d.category === category),
    rng,
  );
  const run = category === "mixed" ? HIGHER_LOWER_MIXED_RUN : HIGHER_LOWER_RUN;
  const used = new Set<string>();
  const rounds: HigherLowerRound[] = [];
  let idle = 0;
  for (let turn = 0; rounds.length < count && idle < pool.length; turn++) {
    const deck = pool[turn % pool.length]!;
    const metric = {
      id: deck.id,
      label: deck.label,
      prefix: deck.prefix,
      suffix: deck.suffix,
      higher: deck.higher,
      lower: deck.lower,
      years: deck.years,
    };
    const fresh = leastUsed(
      deck.cards.filter((c) => !used.has(c.id)),
      rng,
      options,
    );
    let a = fresh.find((card) => fresh.some((b) => fairPair(deck, card, b)));
    let added = 0;
    while (a && added < run && rounds.length < count) {
      used.add(a.id);
      const from = a;
      const fair = fresh.filter((c) => !used.has(c.id) && fairPair(deck, from, c));
      const near = fair.filter((c) => distance(deck, from.value, c.value) <= 1);
      const b = (near.length > 0 ? near : fair)[0];
      if (!b) break;
      used.add(b.id);
      rounds.push({ id: b.id, metric, a: from, b });
      added++;
      a = b;
    }
    idle = added > 0 ? 0 : idle + 1;
  }
  return rounds;
}

/**
 * Whose Eyes?' famous people, one a round from the categories (none: a mixture of them all),
 * the least seen first as with questions. Never the same one twice in a game, not even someone
 * who is in two of the categories. A difficulty goes for all the categories at once; one with
 * too few people borrows from the nearest, the easier one on a tie. Auto takes anyone. Half are
 * from the room's countries, if it has any, as with questions; when the categories haven't got
 * enough people for the room, the rest come from the other categories, not from other countries.
 */
export function drawWhoseEyes(
  categories: readonly string[],
  count: number,
  seed: number,
  options: DrawOptions = {},
  people: readonly WhoseEyesPerson[] = WHOSE_EYES_PEOPLE,
  difficulty: WhoseEyesDifficultyChoice = "auto",
): WhoseEyesPerson[] {
  const rng = seededRng(seed);
  const { countries } = options;
  const pool = people.filter(
    (p) =>
      (categories.length === 0 || categories.includes(p.topic)) &&
      (!countries || playsIn(p, countries)),
  );
  const names = new Set<string>();
  const ranked = leastUsed(pool, rng, options);
  // How far each is from the difficulty asked for, nearest first.
  let away: (person: WhoseEyesPerson) => number = () => 0;
  if (difficulty !== "auto") {
    const rank = (d: WhoseEyesDifficulty) => WHOSE_EYES_DIFFICULTIES.indexOf(d);
    const wanted = rank(difficulty);
    // Half a step more for the harder side, so a tie goes to the easier one.
    away = (p) => {
      const by = rank(p.difficulty ?? WHOSE_EYES_UNSET_DIFFICULTY) - wanted;
      return by > 0 ? by + 0.5 : -by;
    };
    ranked.sort((a, b) => away(a) - away(b));
  }
  const different = ranked.filter((p) => {
    const name = p.name.toLowerCase();
    return !names.has(name) && names.add(name);
  });
  const take = mixer(count, rng, options);
  const drawn: WhoseEyesPerson[] = [];
  while (drawn.length < count && different.length > 0) {
    // Only from the nearest difficulty that still has someone.
    const nearest = away(different[0]!);
    const end = different.findIndex((p) => away(p) !== nearest);
    const group = different.splice(0, end < 0 ? different.length : end);
    drawn.push(take(group)!);
    different.unshift(...group);
  }
  if (countries && categories.length > 0 && drawn.length < count) {
    const others = people.filter(
      (p) =>
        !categories.includes(p.topic) && !names.has(p.name.toLowerCase()) && playsIn(p, countries),
    );
    const more = count - drawn.length;
    if (others.length > 0) {
      drawn.push(...drawWhoseEyes([], more, seed + 1, options, others, difficulty));
    }
  }
  return shuffled(drawn, rng);
}

/**
 * Emoji Decoder's puzzles, one per round at that round's level, from the category (or every
 * category for Mixed), the least used first, as with questions. Each comes with wrong answers
 * from its own category for Easy's multiple choice, none of them another round's answer or one
 * that would pass for the right one.
 */
export function drawEmojiPuzzles(
  category: EmojiDecoderCategory,
  levels: readonly Level[],
  seed: number,
  options: DrawOptions = {},
  puzzles: readonly Omit<EmojiPuzzle, "decoys">[] = EMOJI_PUZZLES,
): EmojiPuzzle[] {
  const pool = category === "mixed" ? puzzles : puzzles.filter((p) => p.category === category);
  const picked = drawByLevel(pool, (p) => p.level, levels, seed, options);
  const used = new Set(picked.map((p) => p.id));
  const rng = seededRng(seed ^ 0x5eed);
  return picked.map((p) => ({
    ...p,
    decoys: shuffled(
      puzzles.filter(
        (other) =>
          other.category === p.category &&
          !used.has(other.id) &&
          !matchesAnswer(other.answer, [p.answer, ...p.aliases]),
      ),
      rng,
    )
      .slice(0, EMOJI_DECODER_CHOICES - 1)
      .map((other) => other.answer),
  }));
}

/**
 * Say What?'s puzzles, one per round at that round's level, from the chosen type (or both for
 * Mixed), the least used first. Each gets wrong answers from its own type for Easy's choices,
 * never another round's answer or one that matches the right answer.
 */
export function drawSayWhatPuzzles(
  type: SayWhatTypeChoice,
  levels: readonly Level[],
  seed: number,
  options: DrawOptions = {},
  puzzles: readonly StoredSayWhatPuzzle[] = SAY_WHAT_PUZZLES,
): SayWhatPuzzle[] {
  const pool = type === "mixed" ? puzzles : puzzles.filter((p) => p.type === type);
  const picked = drawByLevel(pool, (p) => p.level, levels, seed, options);
  const used = new Set(picked.map((p) => p.id));
  const rng = seededRng(seed ^ 0x5a77);
  return picked.map((p) => ({
    ...p,
    decoys: shuffled(
      puzzles.filter(
        (other) =>
          other.type === p.type &&
          !used.has(other.id) &&
          !matchesAnswer(other.answer, [p.answer, ...p.aliases]),
      ),
      rng,
    )
      .slice(0, SAY_WHAT_CHOICES - 1)
      .map((other) => other.answer),
  }));
}

/**
 * Mind Reader's secrets, one per round at that round's level, from the topic (or every topic for
 * Mixed), the least used first, as with questions. A level that runs out borrows from the
 * nearest one.
 */
export function drawMindReader(
  topic: MindReaderTopic,
  levels: readonly Level[],
  seed: number,
  options: DrawOptions = {},
  secrets: readonly MindReaderSecret[] = MIND_READER_SECRETS,
): MindReaderSecret[] {
  const pool = topic === "mixed" ? secrets : secrets.filter((s) => s.topic === topic);
  return drawByLevel(pool, (s) => s.level, levels, seed, options);
}

/** A category's answers by the letter they start with, as the game judges it. */
export function lettersOf(list: CategoryList): Map<string, CategoryListAnswer[]> {
  const byLetter = new Map<string, CategoryListAnswer[]>();
  for (const a of list.answers) {
    const letter = firstLetter(a.answer);
    if (letter) byLetter.set(letter, [...(byLetter.get(letter) ?? []), a]);
  }
  return byLetter;
}

/** A letter is fair for a category only with at least this many answers starting with it. */
export const CATEGORY_CLASH_MIN_ANSWERS = 4;

/** The fair letters of a category, the commonest first. */
export function fairLetters(list: CategoryList): string[] {
  return [...lettersOf(list).entries()]
    .filter(([, answers]) => answers.length >= CATEGORY_CLASH_MIN_ANSWERS)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([letter]) => letter);
}

/**
 * Category Clash's rounds: a category and a fair letter each, no category twice until the pack
 * runs out, the least used pairs first. With friends, any category and one of its commoner
 * letters. Solo climbs: broad categories and common letters first, narrow ones and rarer
 * letters by the end.
 */
export function drawCategoryClash(
  pack: CategoryClashPack,
  rounds: number,
  solo: boolean,
  seed: number,
  options: DrawOptions = {},
  lists: readonly CategoryList[] = Object.values(CATEGORY_LISTS),
): CategoryClashRound[] {
  const rng = seededRng(seed);
  const pool = lists.filter((l) => (pack === "mixed" || l.pack === pack) && fairLetters(l).length);
  if (pool.length === 0) return [];
  const order = leastUsed(
    pool.map((l) => ({ ...l, id: `category-clash-${l.id}` })),
    rng,
    options,
  );
  const picked: CategoryClashRound[] = [];
  const usedLists: string[] = [];
  for (let i = 0; i < rounds; i++) {
    const progress = rounds > 1 ? i / (rounds - 1) : 0;
    const want = solo ? (progress < 0.34 ? 1 : progress < 0.67 ? 2 : 3) : null;
    const fresh = order.filter((l) => !usedLists.includes(l.id));
    const choices = fresh.length > 0 ? fresh : order;
    const list =
      want === null
        ? choices[0]!
        : [...choices].sort((a, b) => Math.abs(a.level - want) - Math.abs(b.level - want))[0]!;
    usedLists.push(list.id);
    const letters = fairLetters(list);
    let letter: string;
    if (solo) {
      // From the commonest letter at the start to rarer ones at the end.
      const at = Math.min(
        letters.length - 1,
        Math.floor(progress * (letters.length - 1) + rng() * Math.min(3, letters.length / 4)),
      );
      letter = letters[at]!;
    } else {
      const common = letters.slice(0, Math.max(1, Math.ceil(letters.length * 0.6)));
      letter = common[Math.floor(rng() * common.length)]!;
    }
    picked.push({
      // The category, as the room tracks it: the least used come first next game.
      id: list.id,
      prompt: list.prompt,
      categoryId: list.id.replace(/^category-clash-/, ""),
      letter: letter.toUpperCase(),
      answers: lettersOf(list).get(letter)!,
    });
  }
  return picked;
}

/** `questions` is the bank to draw from: the one that ships, or it with admin edits applied. */
export function drawContent(
  request: ContentRequest,
  seed: number,
  options: DrawOptions = {},
  questions: readonly StoredQuestion[] = QUESTIONS,
): unknown[] {
  switch (request.kind) {
    case "quiz-questions":
      return drawQuestionPlan(request.category, request.levels, seed, options, questions);
    case "jigsaw-picture": {
      const picture = pickJigsawPicture(request, seed, options.recent);
      return [{ id: jigsawContentId(picture.id), picture }];
    }
    case "words":
      return drawWords(request.levels, seed, options);
    case "connections-puzzle":
      return drawConnections(request.level, seed, options, CONNECTIONS, request.count ?? 1);
    case "most-likely-to-prompts":
      return drawMostLikelyToPrompts(request.pack, request.count, seed, options);
    case "impostor-words":
      return drawImpostorWords(request.pack, request.count, seed, options);
    case "how-well-questions":
      return drawHowWell(request.pack, request.count, seed, options);
    case "bluff-sets":
      return drawBluffSets(request.topic, request.count, seed, options);
    case "higher-lower-rounds":
      return drawHigherLower(request.category, request.count, seed, options);
    case "whose-eyes-people":
      return drawWhoseEyes(
        request.categories,
        request.count,
        seed,
        options,
        WHOSE_EYES_PEOPLE,
        request.difficulty,
      );
    case "emoji-puzzles":
      return drawEmojiPuzzles(request.category, request.levels, seed, options);
    case "say-what-puzzles":
      return drawSayWhatPuzzles(request.type, request.levels, seed, options);
    case "mind-reader-secrets":
      return drawMindReader(request.topic, request.levels, seed, options);
    case "word-chain":
      return drawWordChain(request.mode, request.pack, seed, options);
    case "category-clash":
      return drawCategoryClash(request.pack, request.rounds, request.solo, seed, options);
    case "would-you-rather-prompts":
      return drawWouldYouRatherPrompts(request.pack, request.count, seed, options);
    case "predict-me-prompts":
      return drawPredictMePrompts(request.pack, request.count, seed, options);
  }
}
