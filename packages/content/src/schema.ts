import {
  isCountryList,
  isPlaceList,
  BLUFF_TOPIC_IDS,
  CONNECTIONS_GROUP_SIZE,
  HIGHER_LOWER_CATEGORY_IDS,
  EMOJI_PUZZLE_CATEGORIES,
  IMPOSTOR_CATEGORY_IDS,
  HOW_WELL_NAME_PLACEHOLDER,
  HOW_WELL_PACK_IDS,
  LEVELS,
  MIND_READER_CLUES,
  MIND_READER_SECRET_TOPICS,
  MOST_LIKELY_TO_PACK_IDS,
  WOULD_YOU_RATHER_PACK_IDS,
  PREDICT_ME_PACK_IDS,
  QUIZ_DIFFICULTIES,
  WHOSE_EYES_DIFFICULTIES,
  WHOSE_EYES_TOPIC_IDS,
  WORD_LEVELS,
  topicIdSchema,
  type ImpostorCategory,
} from "@whizard/game-core";
import { z } from "zod";

export const PROMPT_MAX = 120;
export const CHOICE_MAX = 40;
export const EXPLANATION_MAX = 160;

/** The countries something is for, where it's only well known in some; left out, it's General. */
const countriesSchema = z.array(z.string()).min(1).refine(isCountryList).optional();

export const storedQuestionSchema = z.object({
  id: z.string().min(1),
  category: topicIdSchema,
  topic: z.string().min(1),
  difficulty: z.enum(QUIZ_DIFFICULTIES),
  prompt: z.string().min(1).max(PROMPT_MAX),
  /** Exactly four; the first is the correct answer. */
  choices: z.array(z.string().min(1).max(CHOICE_MAX)).length(4),
  explanation: z.string().min(1).max(EXPLANATION_MAX),
  /** Where the answer can be checked, e.g. a Bible verse. */
  reference: z.string().min(1).optional(),
  countries: countriesSchema,
});

export type StoredQuestion = z.infer<typeof storedQuestionSchema>;

const upperWord = z.string().regex(/^[A-Z]+$/);

/** A Word Rush word. Built from words/source.txt by `pnpm --filter @whizard/content words`. */
export const storedWordSchema = z.object({
  id: z.string().regex(/^word-\d{3}$/),
  level: z.enum(WORD_LEVELS),
  hint: z.string().min(1).max(24),
  word: upperWord.min(4).max(10),
  also: z.array(upperWord),
  gaps: z.array(z.number().int().min(1)),
  fits: z.array(upperWord),
});

export type StoredWord = z.infer<typeof storedWordSchema>;

/** A word on a Connections tile: capitals, with spaces or hyphens inside. */
const tileWord = z
  .string()
  .regex(/^[A-Z][A-Z -]*[A-Z]$/)
  .max(14);

/** A Connections puzzle: four groups of four, from the plainest link to the trickiest. */
export const storedConnectionsSchema = z
  .object({
    id: z.string().regex(/^connections-\d{3}$/),
    level: z.enum(LEVELS),
    groups: z
      .array(
        z.object({
          name: z.string().min(1).max(28),
          words: z.array(tileWord).length(CONNECTIONS_GROUP_SIZE),
        }),
      )
      .length(4),
  })
  .refine((p) => new Set(p.groups.flatMap((g) => g.words)).size === 16, {
    message: "Every word on the board must be different.",
  });

export type StoredConnections = z.infer<typeof storedConnectionsSchema>;

export const MOST_LIKELY_TO_PROMPT_MAX = 60;

/**
 * A Most Likely To prompt: the end of the sentence "Most likely to …", in lower case, with no
 * full stop ("forget their own birthday"). Its id names its pack.
 */
export const storedMostLikelyToPromptSchema = z
  .object({
    id: z.string().regex(/^mlt-[a-z]+-\d{3}$/),
    pack: z.enum(MOST_LIKELY_TO_PACK_IDS),
    text: z
      .string()
      .min(8)
      .max(MOST_LIKELY_TO_PROMPT_MAX)
      .regex(/^[a-z][a-zA-Z0-9 ',-]*[a-z]$/),
  })
  .refine((p) => p.id.startsWith(`mlt-${p.pack}-`), {
    message: "A prompt's id must name its pack.",
  })
  .refine((p) => !/^most likely/i.test(p.text), {
    message: "The screen adds “Most likely to”; the prompt is only the rest.",
  });

export type StoredMostLikelyToPrompt = z.infer<typeof storedMostLikelyToPromptSchema>;

/** A Would You Rather dilemma: two options, A and B, in a pack. */
export const storedWouldYouRatherPromptSchema = z
  .object({
    id: z.string().regex(/^wyr-[a-z]+-\d{3}$/),
    pack: z.enum(WOULD_YOU_RATHER_PACK_IDS),
    a: z.string().min(4).max(110),
    b: z.string().min(4).max(110),
  })
  .refine((p) => p.id.startsWith(`wyr-${p.pack}-`), {
    message: "A dilemma's id must name its pack.",
  })
  .refine((p) => p.a.toLowerCase() !== p.b.toLowerCase(), {
    message: "Options A and B must be different.",
  });

export type StoredWouldYouRatherPrompt = z.infer<typeof storedWouldYouRatherPromptSchema>;

/** A Predict Me prompt: personal open-ended question with `{name}` for others. */
export const storedPredictMePromptSchema = z
  .object({
    id: z.string().regex(/^pm-[a-z]+-\d{3}$/),
    pack: z.enum(PREDICT_ME_PACK_IDS),
    self: z.string().min(8).max(120),
    others: z.string().min(8).max(120).includes("{name}"),
  })
  .refine((p) => p.id.startsWith(`pm-${p.pack}-`), {
    message: "A Predict Me prompt's id must name its pack.",
  });

export type StoredPredictMePrompt = z.infer<typeof storedPredictMePromptSchema>;

/** An Impostor word: a capital first, then letters, with single spaces or hyphens inside. */
const impostorWord = z
  .string()
  .regex(/^[A-Z][a-z]*(?:[ -][A-Za-z][a-z]*)*$/)
  .max(20);

/** One Impostor category's words, as they're written in impostor/words.json. */
export const storedImpostorCategorySchema = z.object({
  category: z.enum(IMPOSTOR_CATEGORY_IDS),
  words: z.array(impostorWord).min(40),
});

export type StoredImpostorCategory = z.infer<typeof storedImpostorCategorySchema>;

/** A secret word for one round of Impostor, with an ID that tracks who has had it. */
export interface StoredImpostorWord {
  /** `impostor-<category>-<word>`, e.g. `impostor-food-ice-cream`. */
  id: string;
  category: ImpostorCategory;
  word: string;
}

export const HOW_WELL_PROMPT_MAX = 90;
export const HOW_WELL_CHOICE_MAX = 32;

/**
 * A How Well Do You Know Me? question. It has no right answer — the subject's own pick is the
 * answer — and says `{name}` where the subject's nickname goes.
 */
export const storedHowWellSchema = z
  .object({
    id: z.string().regex(/^how-well-[a-z-]+-\d{3}$/),
    pack: z.enum(HOW_WELL_PACK_IDS),
    prompt: z
      .string()
      .min(1)
      .max(HOW_WELL_PROMPT_MAX)
      .refine((p) => p.includes(HOW_WELL_NAME_PLACEHOLDER), {
        message: `The prompt must say ${HOW_WELL_NAME_PLACEHOLDER} where the subject's name goes.`,
      }),
    choices: z.array(z.string().min(1).max(HOW_WELL_CHOICE_MAX)).length(4),
  })
  .refine((q) => new Set(q.choices.map((c) => c.toLowerCase())).size === 4, {
    message: "Every choice must be different.",
  })
  .refine((q) => q.id.startsWith(`how-well-${q.pack}-`), {
    message: "The id must name the question's pack.",
  });

export type StoredHowWell = z.infer<typeof storedHowWellSchema>;

const bluffStatementSchema = z.object({
  text: z.string().min(8).max(100),
  /** For a truth, why it's true; for the lie, what's really so. */
  note: z.string().min(8).max(130),
});

/** A Bluff Master set: two truths and a lie on one topic, with a source for the correction. */
export const storedBluffSetSchema = z
  .object({
    id: z.string().regex(/^bluff-[a-z]+-\d{3}$/),
    topic: z.enum(BLUFF_TOPIC_IDS).exclude(["mixed"]),
    truths: z.tuple([bluffStatementSchema, bluffStatementSchema]),
    lie: bluffStatementSchema,
    source: z.string().min(3).max(80),
  })
  .refine((s) => s.id.startsWith(`bluff-${s.topic}-`), {
    message: "A set's id must name its topic.",
  });

export type StoredBluffSet = z.infer<typeof storedBluffSetSchema>;
/** A Higher or Lower card: a thing, its value, and the year and source of the figure. */
export const storedHigherLowerCardSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(60),
  detail: z.string().min(1).max(60).nullable(),
  emoji: z.string().min(1).max(16),
  value: z.number().positive(),
  /** The year the figure is for, shown on the card. */
  year: z.number().int().min(1800).max(2026),
  /** Where the figure can be checked: "UN World Population Prospects 2024". */
  source: z.string().min(3).max(80),
});

/**
 * A Higher or Lower deck: cards measured the same way (populations, goals, release years), so
 * any two of them can be compared. `minRatio` keeps apart figures too close to call fairly once
 * rounded: 1.1 never pairs values within 10% of each other.
 */
export const storedHigherLowerDeckSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    category: z.enum(HIGHER_LOWER_CATEGORY_IDS).exclude(["mixed"]),
    label: z.string().min(1).max(50),
    prefix: z.string().max(2),
    suffix: z.string().max(12),
    higher: z.string().min(1).max(16),
    lower: z.string().min(1).max(16),
    years: z.boolean(),
    minRatio: z.number().min(1).max(2),
    cards: z.array(storedHigherLowerCardSchema).min(8),
  })
  .refine((d) => d.cards.every((c) => c.id.startsWith(`${d.id}-`)), {
    message: "Every card's id must start with its deck's.",
  });

export type StoredHigherLowerDeck = z.infer<typeof storedHigherLowerDeckSchema>;
export type StoredHigherLowerCard = z.infer<typeof storedHigherLowerCardSchema>;
/** A famous person for Whose Eyes?, as stored: the pictures by file name in /art/whose-eyes/. */
export const storedWhoseEyesSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)+$/),
  topic: z.enum(WHOSE_EYES_TOPIC_IDS),
  name: z.string().min(1).max(60),
  answers: z.array(z.string().min(1).max(60)).min(1),
  /** As for questions, with "general" beside them for someone known everywhere too. */
  countries: z.array(z.string()).min(1).refine(isPlaceList).optional(),
  /** How hard they are to name; what admins set since wins over it. */
  difficulty: z.enum(WHOSE_EYES_DIFFICULTIES),
  eyes: z.string().regex(/^[0-9a-f]{16}\.webp$/),
  photo: z.string().regex(/^[0-9a-f]{16}\.webp$/),
  /** Only for a photo whose licence asks for it; one free of any (public domain, CC0) has none. */
  credit: z
    .object({
      author: z.string().min(1).max(200),
      license: z.string().min(1).max(60),
      licenseUrl: z.union([z.literal(""), z.url()]),
      source: z.url(),
    })
    .optional(),
});

export type StoredWhoseEyes = z.infer<typeof storedWhoseEyesSchema>;

export const EMOJI_ANSWER_MAX = 40;
export const EMOJI_HOW_MAX = 110;

/** One Emoji Decoder puzzle as it's written in a category's file; its ID comes from its answer. */
export const storedEmojiPuzzleSchema = z.object({
  level: z.enum(LEVELS),
  emojis: z.string().min(1).max(40),
  answer: z.string().min(2).max(EMOJI_ANSWER_MAX),
  aliases: z.array(z.string().min(2).max(EMOJI_ANSWER_MAX)),
  how: z.string().min(8).max(EMOJI_HOW_MAX),
});

/** One Emoji Decoder category's file: `emojiDecoder/<category>.json`. */
export const storedEmojiFileSchema = z.object({
  category: z.enum(EMOJI_PUZZLE_CATEGORIES as [string, ...string[]]),
  puzzles: z.array(storedEmojiPuzzleSchema),
});

export type StoredEmojiPuzzle = z.infer<typeof storedEmojiPuzzleSchema>;

export const SAY_WHAT_ANSWER_MAX = 40;
export const SAY_WHAT_HOW_MAX = 120;

export const rebusTokenSchema = z.object({
  text: z.string().min(1).max(24),
  size: z.enum(["sm", "md", "lg"]).optional(),
  color: z.enum(["gold", "coral", "mint", "sky", "violet", "muted"]).optional(),
  rotate: z.number().min(-180).max(180).optional(),
  strike: z.boolean().optional(),
  reverse: z.boolean().optional(),
  box: z.boolean().optional(),
});

export const rebusClueSchema = z.discriminatedUnion("layout", [
  z.object({
    layout: z.literal("stack"),
    items: z.array(rebusTokenSchema).min(2).max(4),
    divider: z.boolean().optional(),
  }),
  z.object({
    layout: z.literal("repeat"),
    text: z.string().min(1).max(20),
    count: z.number().int().min(2).max(4),
    direction: z.enum(["row", "column"]).optional(),
  }),
  z.object({
    layout: z.literal("vertical"),
    text: z.string().min(2).max(14),
    direction: z.enum(["down", "up"]).optional(),
  }),
  z.object({
    layout: z.literal("scramble"),
    letters: z.string().min(3).max(24),
  }),
  z.object({
    layout: z.literal("row"),
    items: z.array(rebusTokenSchema).min(1).max(6),
    gap: z.enum(["tight", "normal", "wide"]).optional(),
  }),
  z.object({
    layout: z.literal("inside"),
    left: z.string().min(1).max(12),
    inner: z.string().min(1).max(16),
    right: z.string().min(1).max(12),
  }),
]);

export const storedSayWhatGibberishFileSchema = z.object({
  type: z.literal("gibberish"),
  puzzles: z.array(
    z.object({
      level: z.enum(LEVELS),
      clue: z.string().min(3).max(60),
      answer: z.string().min(2).max(SAY_WHAT_ANSWER_MAX),
      aliases: z.array(z.string().min(2).max(SAY_WHAT_ANSWER_MAX)),
      how: z.string().min(8).max(SAY_WHAT_HOW_MAX),
    }),
  ),
});

export const storedSayWhatRebusFileSchema = z.object({
  type: z.literal("rebus"),
  puzzles: z.array(
    z.object({
      level: z.enum(LEVELS),
      clue: rebusClueSchema,
      answer: z.string().min(2).max(SAY_WHAT_ANSWER_MAX),
      aliases: z.array(z.string().min(2).max(SAY_WHAT_ANSWER_MAX)),
      how: z.string().min(8).max(SAY_WHAT_HOW_MAX),
    }),
  ),
});
export const MIND_READER_ANSWER_MAX = 32;
export const MIND_READER_CLUE_MAX = 90;
export const MIND_READER_FACT_MAX = 160;

/** One Mind Reader secret as it's written in a topic's file; its ID comes from its answer. */
export const storedMindReaderEntrySchema = z.object({
  level: z.enum(LEVELS),
  answer: z.string().min(2).max(MIND_READER_ANSWER_MAX),
  aliases: z.array(z.string().min(2).max(MIND_READER_ANSWER_MAX)),
  clues: z.array(z.string().min(8).max(MIND_READER_CLUE_MAX)).length(MIND_READER_CLUES),
  fact: z.string().min(20).max(MIND_READER_FACT_MAX),
});

/** One Mind Reader topic's file: `mindReader/<topic>.json`. */
export const storedMindReaderFileSchema = z.object({
  topic: z.enum(MIND_READER_SECRET_TOPICS as [string, ...string[]]),
  secrets: z.array(storedMindReaderEntrySchema),
});

export type StoredMindReaderEntry = z.infer<typeof storedMindReaderEntrySchema>;

/** A list of answers for a category, as written in `categories/<id>.json`. */
export const storedCategoryListSchema = z.object({
  id: z.string().regex(/^[a-z-]+$/),
  name: z.string().min(1),
  /** How a round asks for it: "An animal" (then "beginning with B"). */
  prompt: z.string().min(3),
  pack: z.enum(["everyday", "naija", "world", "fun"]),
  /** 1 broad, 2 middling, 3 narrow: solo Category Clash climbs through them. */
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** "Answer|alias|alias", with a leading * for a rare answer. */
  answers: z
    .array(
      z
        .string()
        .min(2)
        .regex(/^\*?[^|*]+(\|[^|*]+)*$/),
    )
    .min(35),
});
