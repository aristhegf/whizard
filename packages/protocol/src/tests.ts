import { z } from "zod";

/**
 * Tests by link: someone with an account picks questions, a time limit and a closing time, and
 * shares a link. Anyone with it types their name and takes the test alone, once, whenever they
 * like until it closes. Marking happens on the server, and the right answers never reach a
 * person who is still answering.
 */

export const TEST_TITLE_MAX = 80;
export const TEST_NOTE_MAX = 300;
export const TEST_NAME_MAX = 60;
/** Most questions one test may ask. */
export const TEST_QUESTIONS_MAX = 100;
/** Most tests one account may keep. */
export const MAX_TESTS_PER_USER = 200;
export const TEST_MINUTES = [5, 10, 15, 20, 30, 45, 60, 90, 120] as const;

/** What someone sees once they've finished: nothing, their score, or the right answers too. */
export const TEST_SHOWS = ["nothing", "score", "answers"] as const;
export type TestShows = (typeof TEST_SHOWS)[number];

export const TEST_LEVELS = ["auto", "easy", "medium", "hard"] as const;
export type TestLevel = (typeof TEST_LEVELS)[number];

export const testCreateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the test a name.")
    .max(TEST_TITLE_MAX, `The name can be up to ${TEST_TITLE_MAX} characters.`),
  note: z
    .string()
    .trim()
    .max(TEST_NOTE_MAX, `The note can be up to ${TEST_NOTE_MAX} characters.`)
    .optional(),
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("topic"), id: z.string().min(1), level: z.enum(TEST_LEVELS) }),
    z.object({ kind: z.literal("bank"), id: z.string().min(1) }),
  ]),
  count: z.number().int().min(1, "Pick how many questions.").max(TEST_QUESTIONS_MAX),
  /** Null: no time limit. */
  minutes: z
    .number()
    .int()
    .refine((n) => (TEST_MINUTES as readonly number[]).includes(n), "Pick a time limit.")
    .nullable(),
  /** When nobody new can start; null leaves it open. */
  closesAt: z.number().int().nullable(),
  shows: z.enum(TEST_SHOWS),
});
export type TestCreate = z.infer<typeof testCreateSchema>;

/** `PATCH /api/tests/:id`: closing it now, reopening it, or moving the closing time. */
export const testUpdateSchema = z.object({ closesAt: z.number().int().nullable() });

export const testStartSchema = z.object({
  name: z
    .string()
    .transform((s) => s.normalize("NFC").replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(2, "Type your name.")
        .max(TEST_NAME_MAX, `Your name can be up to ${TEST_NAME_MAX} characters.`),
    ),
});

/** Which choice was picked for each question, in the order this person sees them. */
export type TestAnswers = (number | null)[];

/** How often someone left the page while answering, and for how long altogether. */
export interface TestAway {
  times: number;
  seconds: number;
}

export const testSaveSchema = z.object({
  key: z.string().min(1).max(64),
  away: z
    .object({
      times: z.number().int().min(0).max(10_000),
      seconds: z.number().int().min(0).max(100_000_000),
    })
    .optional(),
  answers: z.array(z.number().int().min(0).max(3).nullable()).max(TEST_QUESTIONS_MAX),
});
export const testResumeSchema = z.object({ key: z.string().min(1).max(64) });

/** `closed`: past its closing time. `full`: as many people as the organiser's plan covers. */
export type TestState = "open" | "closed" | "full";

/** A test in its organiser's list. */
export interface TestSummary {
  id: string;
  title: string;
  /** The topic or bank the questions came from. */
  sourceName: string;
  questionCount: number;
  minutes: number | null;
  closesAt: number | null;
  shows: TestShows;
  createdAt: number;
  /** People who have started, and those who are done. */
  started: number;
  finished: number;
  state: TestState;
}

/** One person's try, as the organiser sees it. */
export interface TestAttempt {
  id: string;
  name: string;
  done: boolean;
  /** Null while they're still answering. */
  score: number | null;
  answered: number;
  away: TestAway;
  startedAt: number;
  finishedAt: number | null;
}

export interface TestQuestion {
  prompt: string;
  /** The right one first. */
  choices: string[];
  explanation: string;
}

export interface TestDetail extends TestSummary {
  note: string | null;
  questions: TestQuestion[];
  attempts: TestAttempt[];
  /** How many people may take it on the organiser's plan today. */
  peopleLimit: number;
}

/** One question of someone's test with what they picked and what was right. */
export interface TestReviewItem {
  prompt: string;
  /** Null when they left it out. */
  picked: string | null;
  right: string;
  correct: boolean;
  explanation: string;
}

/** What the link shows before starting. */
export interface TestIntro {
  id: string;
  title: string;
  note: string | null;
  organiser: string;
  questionCount: number;
  minutes: number | null;
  closesAt: number | null;
  state: TestState;
}

/** A test under way: the questions in this person's own order, without the answers. */
export interface TestPaper {
  attemptId: string;
  /** Proves later requests come from the same person; kept only in their browser. */
  key: string;
  name: string;
  title: string;
  questions: { prompt: string; choices: string[] }[];
  answers: TestAnswers;
  away: TestAway;
  /** Null when there's no limit. */
  endsAt: number | null;
  /** The server's clock, so a phone with the wrong time still counts down correctly. */
  now: number;
}

export interface TestResult {
  title: string;
  name: string;
  /** Absent when the organiser chose not to show it. */
  score?: number;
  total: number;
  review?: TestReviewItem[];
}

/** `POST …/resume`: carry on where they left off, or the result if they're done. */
export type TestResume = { paper: TestPaper } | { result: TestResult };

/** After saving: whether time is up, and when it will be, in case the organiser moved it. */
export interface TestSaved {
  done: boolean;
  endsAt: number | null;
}
