import { drawQuestionPlan } from "@whizard/content";
import { levelPlan, randomSeed, randomToken, seededRng, shuffled } from "@whizard/game-core";
import {
  MAX_TESTS_PER_USER,
  TEST_SHOWS,
  testCreateSchema,
  testResumeSchema,
  testSaveSchema,
  testStartSchema,
  testUpdateSchema,
  type TestAnswers,
  type TestAttempt,
  type TestAway,
  type TestCreate,
  type TestDetail,
  type TestIntro,
  type TestPaper,
  type TestQuestion,
  type TestResult,
  type TestResume,
  type TestReviewItem,
  type TestSaved,
  type TestShows,
  type TestState,
  type TestSummary,
} from "@whizard/protocol";
import { requireUser } from "./account";
import { loadCategoryBank } from "./bank";
import { csvCell } from "./bankImport";
import { ownedBank, readBody, withinWriteLimit } from "./banks";
import type { Env } from "./env";
import { HttpError, readJson, requireSameOrigin, withinLimit, type RequestContext } from "./http";
import { requireAllowedName } from "./moderation";
import { isProUser, loadPro, peopleFor } from "./pro";
import { retiredQuestions } from "./reports";
import { siteSettings } from "./settings";
import { getTopics } from "./topics";

/**
 * Tests by link (see `tests.ts` in the protocol). Everything about marking is here: the browser
 * gets questions in an order made from the attempt's seed, with nothing to say which choice is
 * right, and every save is marked straight away, so a phone that dies still leaves a score.
 */

/** Answers sent as the time ran out still count when they arrive this much later. */
const GRACE_MS = 15_000;

interface TestRow {
  id: string;
  owner_id: string;
  title: string;
  note: string | null;
  source_name: string;
  questions: string;
  question_count: number;
  minutes: number | null;
  closes_at: number | null;
  shows: string;
  created_at: number;
}

interface AttemptRow {
  id: string;
  test_id: string;
  name: string;
  secret: string;
  seed: number;
  answers: string;
  answered: number;
  score: number;
  started_at: number;
  ends_at: number | null;
  submitted_at: number | null;
  away_times: number;
  away_seconds: number;
}

type Counts = { started: number; finished: number };

const testNotFound = () =>
  new HttpError(404, "test_not_found", "That test doesn’t exist, or was deleted.");

const param = (context: RequestContext, i: number) => decodeURIComponent(context.params[i] ?? "");

const questionsOf = (test: TestRow) => JSON.parse(test.questions) as TestQuestion[];

const showsOf = (test: TestRow): TestShows =>
  (TEST_SHOWS as readonly string[]).includes(test.shows) ? (test.shows as TestShows) : "score";

const isDone = (attempt: AttemptRow, now: number) =>
  attempt.submitted_at !== null || (attempt.ends_at !== null && now > attempt.ends_at + GRACE_MS);

function stateOf(test: TestRow, started: number, limit: number, now: number): TestState {
  if (test.closes_at !== null && now >= test.closes_at) return "closed";
  return started >= limit ? "full" : "open";
}

const toSummary = (test: TestRow, counts: Counts, limit: number, now: number): TestSummary => ({
  id: test.id,
  title: test.title,
  sourceName: test.source_name,
  questionCount: test.question_count,
  minutes: test.minutes,
  closesAt: test.closes_at,
  shows: showsOf(test),
  createdAt: test.created_at,
  ...counts,
  state: stateOf(test, counts.started, limit, now),
});

const awayOf = (row: AttemptRow): TestAway => ({
  times: row.away_times,
  seconds: row.away_seconds,
});

const toAttempt = (row: AttemptRow, now: number): TestAttempt => {
  const done = isDone(row, now);
  return {
    id: row.id,
    name: row.name,
    done,
    score: done ? row.score : null,
    answered: row.answered,
    away: awayOf(row),
    startedAt: row.started_at,
    finishedAt: done ? (row.submitted_at ?? row.ends_at) : null,
  };
};

// One person's order ------------------------------------------------------------------------------

/**
 * The order one person gets: for each place on their paper, which question it is and which of its
 * choices sits where. The same seed always gives the same order.
 */
function layoutOf(questions: readonly TestQuestion[], seed: number) {
  const rng = seededRng(seed);
  return shuffled([...questions.keys()], rng).map((question) => ({
    question,
    choices: shuffled([...questions[question]!.choices.keys()], rng),
  }));
}

/** Marks answers given in this person's order. The right choice is the stored first one. */
function mark(questions: readonly TestQuestion[], seed: number, answers: TestAnswers) {
  const layout = layoutOf(questions, seed);
  const clean = layout.map((_, i) => answers[i] ?? null);
  return {
    answers: clean,
    answered: clean.filter((a) => a !== null).length,
    score: layout.filter((place, i) => {
      const picked = clean[i];
      return picked != null && place.choices[picked] === 0;
    }).length,
  };
}

/** What they picked for each question, in the test's own order. */
function reviewOf(questions: readonly TestQuestion[], attempt: AttemptRow): TestReviewItem[] {
  const answers = JSON.parse(attempt.answers) as TestAnswers;
  const items: TestReviewItem[] = [];
  layoutOf(questions, attempt.seed).forEach((place, i) => {
    const question = questions[place.question]!;
    const picked = answers[i];
    const choice = picked == null ? undefined : place.choices[picked];
    items[place.question] = {
      prompt: question.prompt,
      picked: choice === undefined ? null : (question.choices[choice] ?? null),
      right: question.choices[0]!,
      correct: choice === 0,
      explanation: question.explanation,
    };
  });
  return items;
}

// For the organiser -------------------------------------------------------------------------------

async function ownTest(context: RequestContext) {
  const { user } = await requireUser(context);
  const test = await context.env.DB.prepare("SELECT * FROM tests WHERE id = ? AND owner_id = ?")
    .bind(param(context, 0), user.id)
    .first<TestRow>();
  if (!test) throw testNotFound();
  return { user, test };
}

async function requirePro(env: Env, userId: string, what: string) {
  if (await isProUser(env.DB, userId)) return;
  throw new HttpError(403, "pro_required", `${what} is a Whizard Pro feature.`);
}

/** `GET /api/tests`: the signed-in player's tests, newest first. */
export async function listTests(context: RequestContext): Promise<Response> {
  const { user } = await requireUser(context);
  const now = Date.now();
  const [{ results }, pro] = await Promise.all([
    context.env.DB.prepare(
      `SELECT t.id, t.owner_id, t.title, t.note, t.source_name, '[]' AS questions,
              t.question_count, t.minutes, t.closes_at, t.shows, t.created_at,
              COUNT(a.id) AS started,
              COUNT(CASE WHEN a.submitted_at IS NOT NULL OR a.ends_at < ?2 THEN 1 END) AS finished
         FROM tests t LEFT JOIN test_attempts a ON a.test_id = t.id
        WHERE t.owner_id = ?1
        GROUP BY t.id ORDER BY t.created_at DESC`,
    )
      .bind(user.id, now - GRACE_MS)
      .all<TestRow & Counts>(),
    loadPro(context.env.DB, user.id),
  ]);
  const limit = peopleFor(pro, now);
  return Response.json(
    {
      tests: results.map((row) =>
        toSummary(row, { started: row.started, finished: row.finished }, limit, now),
      ),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** The questions for a new test, and the name of where they came from. */
async function pickQuestions(
  env: Env,
  userId: string,
  { source, count }: TestCreate,
): Promise<{ name: string; questions: TestQuestion[] }> {
  const seed = randomSeed();
  if (source.kind === "bank") {
    await requirePro(env, userId, "Using your own questions in a test");
    const bank = await ownedBank(env, source.id, userId);
    const { results } = await env.DB.prepare(
      "SELECT prompt, choices, explanation FROM user_bank_questions WHERE bank_id = ? ORDER BY position",
    )
      .bind(bank.id)
      .all<{ prompt: string; choices: string; explanation: string }>();
    // Which ones is down to chance; the ones chosen stay in the bank's order.
    const chosen = new Set(shuffled([...results.keys()], seededRng(seed)).slice(0, count));
    return {
      name: bank.name,
      questions: results
        .filter((_, i) => chosen.has(i))
        .map((q) => ({
          prompt: q.prompt,
          choices: JSON.parse(q.choices) as string[],
          explanation: q.explanation,
        })),
    };
  }
  const [topics, site] = await Promise.all([getTopics(env), siteSettings(env)]);
  const topic = topics.find((t) => t.id === source.id);
  if (!topic || site.topicsOff.includes(topic.id)) {
    throw new HttpError(400, "topic_unavailable", "That topic isn’t available. Pick another.");
  }
  const bank = await loadCategoryBank(env, topic.id);
  const retired = await retiredQuestions(env, topic.id, bank);
  const drawn = drawQuestionPlan(
    topic.id,
    levelPlan(source.level, count),
    seed,
    {},
    bank.questions.filter((q) => !retired.has(q.id)),
  );
  return {
    name: topic.name,
    questions: drawn.map((q) => ({
      prompt: q.prompt,
      choices: [...q.choices],
      explanation: q.explanation,
    })),
  };
}

/** A closing time has to be ahead, or it would close the test before anyone could take it. */
function requireAhead(closesAt: number | null, now: number) {
  if (closesAt !== null && closesAt <= now) {
    throw new HttpError(400, "closes_in_past", "Pick a closing time that’s still to come.");
  }
}

/** `POST /api/tests` */
export async function createTest(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { user } = await requireUser(context);
  await withinWriteLimit(context);
  const { env } = context;
  const input = await readBody<TestCreate>(context, testCreateSchema, "invalid_test");
  const now = Date.now();
  requireAhead(input.closesAt, now);
  await requireAllowedName(env, input.title, ...(input.note ? [input.note] : []));

  const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM tests WHERE owner_id = ?")
    .bind(user.id)
    .first<{ n: number }>())!;
  if (n >= MAX_TESTS_PER_USER) {
    throw new HttpError(
      400,
      "too_many_tests",
      `You can keep up to ${MAX_TESTS_PER_USER} tests. Delete one to make room.`,
    );
  }

  const { name, questions } = await pickQuestions(env, user.id, input);
  if (questions.length < input.count) {
    throw new HttpError(
      400,
      "not_enough_questions",
      questions.length === 0
        ? "There are no questions there yet."
        : `There are only ${questions.length} questions there. Pick fewer.`,
    );
  }
  const id = randomToken(9);
  await env.DB.prepare(
    `INSERT INTO tests (id, owner_id, title, note, source_name, questions, question_count,
                        minutes, closes_at, shows, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      user.id,
      input.title,
      input.note || null,
      name,
      JSON.stringify(questions),
      questions.length,
      input.minutes,
      input.closesAt,
      input.shows,
      now,
    )
    .run();
  return Response.json({ id }, { status: 201 });
}

const attemptsOf = async (env: Env, testId: string) =>
  (
    await env.DB.prepare("SELECT * FROM test_attempts WHERE test_id = ? ORDER BY started_at")
      .bind(testId)
      .all<AttemptRow>()
  ).results;

/** `GET /api/tests/:id`: a test with its questions and everyone who has taken it. */
export async function getTest(context: RequestContext): Promise<Response> {
  const { user, test } = await ownTest(context);
  const now = Date.now();
  const [rows, pro] = await Promise.all([
    attemptsOf(context.env, test.id),
    loadPro(context.env.DB, user.id),
  ]);
  const attempts = rows.map((row) => toAttempt(row, now));
  const peopleLimit = peopleFor(pro, now);
  const counts = { started: rows.length, finished: attempts.filter((a) => a.done).length };
  const body: TestDetail = {
    ...toSummary(test, counts, peopleLimit, now),
    note: test.note,
    questions: questionsOf(test),
    attempts,
    peopleLimit,
  };
  return Response.json({ test: body }, { headers: { "Cache-Control": "no-store" } });
}

/** `PATCH /api/tests/:id` with `{ closesAt }`: now or earlier closes it, null keeps it open. */
export async function updateTest(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { test } = await ownTest(context);
  const { closesAt } = await readJson(context.request, testUpdateSchema);
  const db = context.env.DB;
  await db.batch([
    db.prepare("UPDATE tests SET closes_at = ? WHERE id = ?").bind(closesAt, test.id),
    // Without a time limit, closing is what ends it for people still answering.
    ...(test.minutes === null
      ? [
          db
            .prepare(
              "UPDATE test_attempts SET ends_at = ? WHERE test_id = ? AND submitted_at IS NULL",
            )
            .bind(closesAt, test.id),
        ]
      : []),
  ]);
  return Response.json({ ok: true });
}

/** `DELETE /api/tests/:id`: the test and everyone's results. */
export async function deleteTest(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { test } = await ownTest(context);
  const db = context.env.DB;
  await db.batch([
    db.prepare("DELETE FROM test_attempts WHERE test_id = ?").bind(test.id),
    db.prepare("DELETE FROM tests WHERE id = ?").bind(test.id),
  ]);
  return Response.json({ ok: true });
}

async function attemptOf(env: Env, testId: string, attemptId: string): Promise<AttemptRow> {
  const row = await env.DB.prepare("SELECT * FROM test_attempts WHERE id = ? AND test_id = ?")
    .bind(attemptId, testId)
    .first<AttemptRow>();
  if (!row) throw new HttpError(404, "attempt_not_found", "That result isn’t here any more.");
  return row;
}

/** `GET /api/tests/:id/attempts/:attempt`: what one person answered. Pro. */
export async function getAttempt(context: RequestContext): Promise<Response> {
  const { user, test } = await ownTest(context);
  await requirePro(context.env, user.id, "Seeing each person’s answers");
  const row = await attemptOf(context.env, test.id, param(context, 1));
  const now = Date.now();
  if (!isDone(row, now)) {
    throw new HttpError(409, "still_answering", `${row.name} is still answering.`);
  }
  return Response.json(
    { attempt: toAttempt(row, now), review: reviewOf(questionsOf(test), row) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** `DELETE /api/tests/:id/attempts/:attempt`: removes a result, so that name can start again. */
export async function deleteAttempt(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { test } = await ownTest(context);
  await context.env.DB.prepare("DELETE FROM test_attempts WHERE id = ? AND test_id = ?")
    .bind(param(context, 1), test.id)
    .run();
  return Response.json({ ok: true });
}

/** A cell a stranger typed: a spreadsheet mustn't run it as a formula. */
const typedCell = (value: string) => csvCell(/^[=+\-@\t]/.test(value) ? `'${value}` : value);

/** Dates as the organiser's own clock shows them. */
function clockFor(timeZone: string | null) {
  const options = { dateStyle: "short", timeStyle: "short", hourCycle: "h23" } as const;
  try {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: timeZone ?? "UTC" });
  } catch {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  }
}

/** `GET /api/tests/:id/results?tz=`: everyone's results as a CSV. Pro. */
export async function testResultsCsv(context: RequestContext): Promise<Response> {
  const { user, test } = await ownTest(context);
  await requirePro(context.env, user.id, "Downloading results");
  const now = Date.now();
  const questions = questionsOf(test);
  const clock = clockFor(context.url.searchParams.get("tz"));
  const lines = [
    [
      "Name",
      "Score",
      "Out of",
      "Percent",
      "Started",
      "Finished",
      "Times left the page",
      "Minutes away",
      ...questions.map((q, i) => typedCell(`${i + 1}. ${q.prompt}`)),
    ].join(","),
  ];
  for (const row of await attemptsOf(context.env, test.id)) {
    const { done, finishedAt, away } = toAttempt(row, now);
    lines.push(
      [
        typedCell(row.name),
        ...(done
          ? [row.score, questions.length, Math.round((row.score / questions.length) * 100)]
          : ["", questions.length, ""]),
        csvCell(clock.format(row.started_at)),
        finishedAt === null ? "Still answering" : csvCell(clock.format(finishedAt)),
        away.times,
        Math.round(away.seconds / 6) / 10,
        ...(done
          ? reviewOf(questions, row).map((item) =>
              item.correct ? "Right" : item.picked === null ? "" : "Wrong",
            )
          : questions.map(() => "")),
      ].join(","),
    );
  }
  // The mark at the start tells Excel the file is UTF-8, so names keep their accents.
  return new Response(`\ufeff${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="whizard-results-${test.id}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

// For the people taking it ------------------------------------------------------------------------

type OpenTest = TestRow & { organiser: string };

async function testByLink(context: RequestContext): Promise<OpenTest> {
  const test = await context.env.DB.prepare(
    `SELECT t.*, u.display_name AS organiser
       FROM tests t JOIN users u ON u.id = t.owner_id WHERE t.id = ?`,
  )
    .bind(param(context, 0))
    .first<OpenTest>();
  if (!test) throw testNotFound();
  return test;
}

async function limitOpening({ env, request }: RequestContext) {
  if (env.TEST_LIMIT && !(await withinLimit(env.TEST_LIMIT, request))) {
    throw new HttpError(429, "too_many", "Lots of people are starting. Try again in a minute.");
  }
}

/** `GET /api/tests/:id/intro`: what the link shows before starting. */
export async function getTestIntro(context: RequestContext): Promise<Response> {
  await limitOpening(context);
  const test = await testByLink(context);
  const now = Date.now();
  const [count, pro] = await Promise.all([
    context.env.DB.prepare("SELECT COUNT(*) AS n FROM test_attempts WHERE test_id = ?")
      .bind(test.id)
      .first<{ n: number }>(),
    loadPro(context.env.DB, test.owner_id),
  ]);
  const body: TestIntro = {
    id: test.id,
    title: test.title,
    note: test.note,
    organiser: test.organiser,
    questionCount: test.question_count,
    minutes: test.minutes,
    closesAt: test.closes_at,
    state: stateOf(test, count?.n ?? 0, peopleFor(pro, now), now),
  };
  return Response.json({ test: body }, { headers: { "Cache-Control": "no-store" } });
}

function paperOf(test: TestRow, attempt: AttemptRow, now: number): TestPaper {
  const questions = questionsOf(test);
  return {
    attemptId: attempt.id,
    key: attempt.secret,
    name: attempt.name,
    title: test.title,
    questions: layoutOf(questions, attempt.seed).map((place) => {
      const question = questions[place.question]!;
      return {
        prompt: question.prompt,
        choices: place.choices.map((choice) => question.choices[choice]!),
      };
    }),
    answers: JSON.parse(attempt.answers) as TestAnswers,
    away: awayOf(attempt),
    endsAt: attempt.ends_at,
    now,
  };
}

function resultOf(test: TestRow, attempt: AttemptRow): TestResult {
  const shows = showsOf(test);
  return {
    title: test.title,
    name: attempt.name,
    total: test.question_count,
    ...(shows === "nothing" ? {} : { score: attempt.score }),
    ...(shows === "answers" ? { review: reviewOf(questionsOf(test), attempt) } : {}),
  };
}

/** `POST /api/tests/:id/start` with `{ name }`: one try for each name. */
export async function startTest(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  await limitOpening(context);
  const { env } = context;
  const test = await testByLink(context);
  const { name } = await readBody<{ name: string }>(context, testStartSchema, "invalid_name");
  const now = Date.now();
  if (test.closes_at !== null && now >= test.closes_at) {
    throw new HttpError(409, "test_closed", "This test is closed.");
  }
  await requireAllowedName(env, name);
  const nameKey = name.toLowerCase();
  const attempt: AttemptRow = {
    id: randomToken(9),
    test_id: test.id,
    name,
    secret: randomToken(24),
    seed: randomSeed(),
    answers: JSON.stringify(Array<null>(test.question_count).fill(null)),
    answered: 0,
    score: 0,
    started_at: now,
    // Without a limit, the closing time is the end, if there is one.
    ends_at: test.minutes === null ? test.closes_at : now + test.minutes * 60_000,
    submitted_at: null,
    away_times: 0,
    away_seconds: 0,
  };
  const limit = peopleFor(await loadPro(env.DB, test.owner_id), now);
  // Counted and added in one step, so people starting together can't go past the limit.
  const added = await env.DB.prepare(
    `INSERT INTO test_attempts (id, test_id, name, name_key, secret, seed, answers, started_at, ends_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
      WHERE (SELECT COUNT(*) FROM test_attempts WHERE test_id = ?2) < ?10
     ON CONFLICT (test_id, name_key) DO NOTHING`,
  )
    .bind(
      attempt.id,
      test.id,
      name,
      nameKey,
      attempt.secret,
      attempt.seed,
      attempt.answers,
      now,
      attempt.ends_at,
      limit,
    )
    .run();
  if (added.meta.changes === 0) {
    const taken = await env.DB.prepare(
      "SELECT 1 FROM test_attempts WHERE test_id = ? AND name_key = ?",
    )
      .bind(test.id, nameKey)
      .first();
    if (taken) {
      throw new HttpError(
        409,
        "name_taken",
        `Someone has already started as ${name}. Add another name, or ask ${test.organiser} to let you start again.`,
      );
    }
    throw new HttpError(409, "test_full", `This test is full. Tell ${test.organiser}.`);
  }
  return Response.json({ paper: paperOf(test, attempt, now) }, { status: 201 });
}

/** The attempt this browser started, proved by the key it was given. */
async function ownAttempt(context: RequestContext, key: string) {
  const { env } = context;
  const id = param(context, 1);
  if (env.TEST_SAVE_LIMIT && !(await env.TEST_SAVE_LIMIT.limit({ key: id })).success) {
    throw new HttpError(429, "too_many", "That’s a lot at once. Try again in a moment.");
  }
  const test = await testByLink(context);
  const attempt = await attemptOf(env, test.id, id);
  if (attempt.secret !== key) {
    throw new HttpError(404, "attempt_not_found", "That result isn’t here any more.");
  }
  return { test, attempt };
}

/** `POST …/resume` with `{ key }`: after a reload, or a phone that went off. */
export async function resumeTest(context: RequestContext): Promise<Response> {
  requireSameOrigin(context);
  const { key } = await readJson(context.request, testResumeSchema);
  const { test, attempt } = await ownAttempt(context, key);
  const now = Date.now();
  const body: TestResume = isDone(attempt, now)
    ? { result: resultOf(test, attempt) }
    : { paper: paperOf(test, attempt, now) };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** Marks and stores the answers so far. Once it's done, or out of time, nothing more counts. */
async function keep(
  context: RequestContext,
  submit: boolean,
): Promise<{ test: TestRow; attempt: AttemptRow }> {
  requireSameOrigin(context);
  const { key, answers, away } = await readJson(context.request, testSaveSchema);
  const { test, attempt } = await ownAttempt(context, key);
  const now = Date.now();
  if (isDone(attempt, now)) return { test, attempt };
  const marked = mark(questionsOf(test), attempt.seed, answers);
  const submittedAt = submit ? Math.min(now, attempt.ends_at ?? now) : null;
  const stored = JSON.stringify(marked.answers);
  const saved = await context.env.DB.prepare(
    // Time away only grows, so an older save arriving late can't take any back.
    `UPDATE test_attempts SET answers = ?, answered = ?, score = ?, submitted_at = ?,
            away_times = MAX(away_times, ?), away_seconds = MAX(away_seconds, ?)
      WHERE id = ? AND submitted_at IS NULL`,
  )
    .bind(
      stored,
      marked.answered,
      marked.score,
      submittedAt,
      away?.times ?? 0,
      away?.seconds ?? 0,
      attempt.id,
    )
    .run();
  // Submitted from another tab in the meantime: that one stands.
  if (saved.meta.changes === 0) {
    return { test, attempt: await attemptOf(context.env, test.id, attempt.id) };
  }
  return { test, attempt: { ...attempt, ...marked, answers: stored, submitted_at: submittedAt } };
}

/** `PUT …/answers` with `{ key, answers }`: saved as they go. */
export async function saveTest(context: RequestContext): Promise<Response> {
  const { attempt } = await keep(context, false);
  const body: TestSaved = { done: isDone(attempt, Date.now()), endsAt: attempt.ends_at };
  return Response.json(body);
}

/** `POST …/submit` with `{ key, answers }` */
export async function submitTest(context: RequestContext): Promise<Response> {
  const { test, attempt } = await keep(context, true);
  return Response.json({ result: resultOf(test, attempt) });
}

// With the account --------------------------------------------------------------------------------

/** The signed-in player's tests, for the account's data export. */
export async function exportTests(env: Env, userId: string) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM tests WHERE owner_id = ? ORDER BY created_at",
  )
    .bind(userId)
    .all<TestRow>();
  return {
    tests: results.map((test) => ({
      title: test.title,
      note: test.note,
      questions: questionsOf(test),
      minutes: test.minutes,
      closesAt: test.closes_at === null ? null : new Date(test.closes_at).toISOString(),
      createdAt: new Date(test.created_at).toISOString(),
    })),
  };
}

/** Deleting an account takes its tests and their results with it. */
export function deleteTestStatements(db: D1Database, userId: string) {
  return [
    db
      .prepare(
        "DELETE FROM test_attempts WHERE test_id IN (SELECT id FROM tests WHERE owner_id = ?)",
      )
      .bind(userId),
    db.prepare("DELETE FROM tests WHERE owner_id = ?").bind(userId),
  ];
}
