import {
  FREE_PEOPLE,
  type TestDetail,
  type TestIntro,
  type TestPaper,
  type TestResult,
  type TestResume,
  type TestReviewItem,
  type TestSummary,
} from "@whizard/protocol";
import { describe, expect, it, vi } from "vitest";
import type { Env } from "./env";
import { createSession } from "./sessions";
import { addUser, testDb } from "./testDb";

// The Worker's Durable Object base isn't Node's to load; the routes under test never touch one.
vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const app = (await import("./index")).default;

const ctx = {
  waitUntil: () => {},
  passThroughOnException: () => {},
} as unknown as ExecutionContext;
const HOUR = 60 * 60 * 1000;

async function setup({ people = 0 }: { people?: number } = {}) {
  const env = { DB: await testDb() } as unknown as Env;
  await addUser(env.DB, "teacher", "Mrs Bello");
  await addUser(env.DB, "other");
  if (people > 0) {
    await env.DB.prepare(
      `INSERT INTO pro_memberships (user_id, since, until, source, updated_at, people)
       VALUES ('teacher', 0, NULL, 'free', 0, ?)`,
    )
      .bind(people)
      .run();
  }
  const cookies: Record<string, string> = {};
  for (const id of ["teacher", "other"]) {
    cookies[id] = (await createSession(env, id, Date.now())).split(";")[0]!;
  }
  /** A request as `who`, or as someone without an account. */
  const send = (method: string, path: string, body?: unknown, who?: string) =>
    app.fetch(
      new Request(`http://localhost/api/tests${path}`, {
        method,
        headers: {
          Origin: "http://localhost",
          ...(who ? { Cookie: cookies[who]! } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      env,
      ctx,
    );
  const get = async <T>(path: string, who = "teacher") =>
    (await (await send("GET", path, undefined, who)).json()) as T;
  const make = async (over: Record<string, unknown> = {}) => {
    const res = await send(
      "POST",
      "",
      {
        title: "Week 3",
        source: { kind: "topic", id: "bible", level: "auto" },
        count: 5,
        minutes: 30,
        closesAt: null,
        shows: "score",
        ...over,
      },
      "teacher",
    );
    return { res, id: res.ok ? ((await res.clone().json()) as { id: string }).id : "" };
  };
  const start = async (id: string, name: string) => {
    const res = await send("POST", `/${id}/start`, { name });
    return {
      res,
      paper: res.ok ? ((await res.clone().json()) as { paper: TestPaper }).paper : null,
    };
  };
  /** Which choice is right for each question on someone's own paper. */
  const rightAnswers = async (id: string, paper: TestPaper) => {
    const { test } = await get<{ test: TestDetail }>(`/${id}`);
    const right = new Map(test.questions.map((q) => [q.prompt, q.choices[0]!]));
    return paper.questions.map((q) => q.choices.indexOf(right.get(q.prompt)!));
  };
  return { env, send, get, make, start, rightAnswers };
}

const codeOf = async (res: Response) =>
  ((await res.json()) as { error: { code: string } }).error.code;

/** A bank of `n` questions for the teacher. */
async function addBank(env: Env, n: number, owner = "teacher") {
  await env.DB.prepare(
    `INSERT INTO user_banks (id, owner_id, name, is_public, created_at, updated_at)
     VALUES (?, ?, 'My bank', 0, 0, 0)`,
  )
    .bind(`bank_${owner}`, owner)
    .run();
  for (let i = 0; i < n; i++) {
    await env.DB.prepare(
      `INSERT INTO user_bank_questions (id, bank_id, prompt, choices, explanation, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'Because.', ?, 0, 0)`,
    )
      .bind(`${owner}${i}`, `bank_${owner}`, `Q${i}?`, JSON.stringify(["R", "a", "b", "c"]), i)
      .run();
  }
}

describe("making a test", () => {
  it("draws questions from a topic and lists the test", async () => {
    const { get, make } = await setup();
    const { res, id } = await make();
    expect(res.status).toBe(201);
    const { tests } = await get<{ tests: TestSummary[] }>("");
    expect(tests).toMatchObject([
      { id, title: "Week 3", questionCount: 5, started: 0, finished: 0, state: "open" },
    ]);
    const { test } = await get<{ test: TestDetail }>(`/${id}`);
    expect(test.questions).toHaveLength(5);
    expect(test.peopleLimit).toBe(FREE_PEOPLE);
  });

  it("needs an account, and Pro for your own questions", async () => {
    const free = await setup();
    await addBank(free.env, 3);
    expect((await free.send("GET", "")).status).toBe(401);
    const own = { source: { kind: "bank", id: "bank_teacher" }, count: 3 };
    expect(await codeOf((await free.make(own)).res)).toBe("pro_required");

    const pro = await setup({ people: 50 });
    await addBank(pro.env, 3);
    await addBank(pro.env, 3, "other");
    expect((await pro.make(own)).res.status).toBe(201);
    expect(await codeOf((await pro.make({ ...own, count: 4 })).res)).toBe("not_enough_questions");
    const theirs = { source: { kind: "bank", id: "bank_other" }, count: 3 };
    expect((await pro.make(theirs)).res.status).toBe(404);
  });

  it("refuses a closing time that has passed", async () => {
    const { make } = await setup();
    expect(await codeOf((await make({ closesAt: Date.now() - 1 })).res)).toBe("closes_in_past");
  });

  it("is only its maker’s to see, change or delete", async () => {
    const { send, make } = await setup();
    const { id } = await make();
    for (const method of ["GET", "PATCH", "DELETE"]) {
      const body = method === "PATCH" ? { closesAt: null } : undefined;
      expect((await send(method, `/${id}`, body, "other")).status).toBe(404);
      expect((await send(method, `/${id}`, body)).status).toBe(401);
    }
  });
});

describe("taking a test", () => {
  it("never sends the right answers while someone is answering", async () => {
    const { get, make, send, start } = await setup();
    const { id } = await make({ shows: "answers" });
    const intro = await get<{ test: TestIntro }>(`/${id}/intro`, "");
    expect(intro.test).toMatchObject({ organiser: "Mrs Bello", questionCount: 5, state: "open" });
    expect(JSON.stringify(intro)).not.toContain("choices");
    const { paper } = await start(id, "Ada");
    expect(paper!.questions).toHaveLength(5);
    expect(Object.keys(paper!.questions[0]!).sort()).toEqual(["choices", "prompt"]);
    const saved = await send("PUT", `/${id}/attempts/${paper!.attemptId}/answers`, {
      key: paper!.key,
      answers: [0],
    });
    expect(Object.keys((await saved.json()) as object).sort()).toEqual(["done", "endsAt"]);
  });

  it("marks on the server, and the first submission stands", async () => {
    const { get, make, rightAnswers, send, start } = await setup();
    const { id } = await make();
    const { paper } = await start(id, "Ada");
    const right = await rightAnswers(id, paper!);
    const answers = [...right.slice(0, 3), (right[3]! + 1) % 4, null];
    const submit = (given: (number | null)[]) =>
      send("POST", `/${id}/attempts/${paper!.attemptId}/submit`, {
        key: paper!.key,
        answers: given,
      });
    const { result } = (await (await submit(answers)).json()) as { result: TestResult };
    expect(result).toMatchObject({ name: "Ada", score: 3, total: 5 });
    expect(result.review).toBeUndefined();
    const again = (await (await submit(right)).json()) as { result: TestResult };
    expect(again.result.score).toBe(3);
    const { test } = await get<{ test: TestDetail }>(`/${id}`);
    expect(test.attempts).toMatchObject([{ name: "Ada", done: true, score: 3, answered: 4 }]);
  });

  it("shows afterwards only what the organiser chose", async () => {
    const { make, send, start } = await setup();
    for (const shows of ["nothing", "answers"]) {
      const { id } = await make({ shows });
      const { paper } = await start(id, "Ada");
      const res = await send("POST", `/${id}/attempts/${paper!.attemptId}/submit`, {
        key: paper!.key,
        answers: [],
      });
      const { result } = (await res.json()) as { result: TestResult };
      expect(result.score).toBe(shows === "nothing" ? undefined : 0);
      expect(result.review?.length).toBe(shows === "nothing" ? undefined : 5);
    }
  });

  it("gives each name one try, until the organiser removes it", async () => {
    const { make, send, start } = await setup();
    const { id } = await make();
    const { paper } = await start(id, "Ada  Obi");
    expect(paper!.name).toBe("Ada Obi");
    expect(await codeOf((await start(id, " ada obi ")).res)).toBe("name_taken");
    await send("DELETE", `/${id}/attempts/${paper!.attemptId}`, undefined, "teacher");
    expect((await start(id, "Ada Obi")).res.status).toBe(201);
  });

  it("keeps how often someone left the page, and never less than before", async () => {
    const { get, make, send, start } = await setup();
    const { id } = await make();
    const { paper } = await start(id, "Ada");
    const save = (away?: { times: number; seconds: number }) =>
      send("PUT", `/${id}/attempts/${paper!.attemptId}/answers`, {
        key: paper!.key,
        answers: [0, null, null, null, null],
        ...(away ? { away } : {}),
      });
    await save({ times: 2, seconds: 75 });
    await save({ times: 1, seconds: 20 });
    // A page open since before this was counted doesn't say.
    expect((await save()).status).toBe(200);
    const { test } = await get<{ test: TestDetail }>(`/${id}`);
    expect(test.attempts[0]!.away).toEqual({ times: 2, seconds: 75 });
  });

  it("carries on after a reload, only with the key", async () => {
    const { make, send, start } = await setup();
    const { id } = await make();
    const { paper } = await start(id, "Ada");
    const at = `/${id}/attempts/${paper!.attemptId}`;
    await send("PUT", `${at}/answers`, { key: paper!.key, answers: [2, null, 1] });
    const back = (await (await send("POST", `${at}/resume`, { key: paper!.key })).json()) as {
      paper: TestPaper;
    };
    expect(back.paper.answers).toEqual([2, null, 1, null, null]);
    expect(back.paper.questions).toEqual(paper!.questions);
    expect((await send("POST", `${at}/resume`, { key: "guess" })).status).toBe(404);
  });

  it("ends when time runs out, keeping what was saved", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { get, make, rightAnswers, send, start } = await setup();
      const { id } = await make({ minutes: 10 });
      const { paper } = await start(id, "Ada");
      const right = await rightAnswers(id, paper!);
      const at = `/${id}/attempts/${paper!.attemptId}`;
      await send("PUT", `${at}/answers`, { key: paper!.key, answers: right.slice(0, 2) });
      vi.setSystemTime(Date.now() + 11 * 60 * 1000);
      // Too late for more answers.
      await send("PUT", `${at}/answers`, { key: paper!.key, answers: right });
      const resumed = (await (
        await send("POST", `${at}/resume`, { key: paper!.key })
      ).json()) as TestResume;
      expect(resumed).toMatchObject({ result: { score: 2, total: 5 } });
      const { test } = await get<{ test: TestDetail }>(`/${id}`);
      expect(test).toMatchObject({ finished: 1, attempts: [{ done: true, score: 2 }] });
      const { tests } = await get<{ tests: TestSummary[] }>("");
      expect(tests[0]!.finished).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets nobody new start once closed, but lets people finish", async () => {
    const { make, send, start } = await setup();
    const { id } = await make({ closesAt: Date.now() + HOUR });
    const { paper } = await start(id, "Ada");
    await send("PATCH", `/${id}`, { closesAt: Date.now() }, "teacher");
    expect(await codeOf((await start(id, "Bola")).res)).toBe("test_closed");
    const res = await send("PUT", `/${id}/attempts/${paper!.attemptId}/answers`, {
      key: paper!.key,
      answers: [1],
    });
    expect(await res.json()).toMatchObject({ done: false });
  });

  it("without a time limit, ends at the closing time, wherever that is moved", async () => {
    const { make, send, start } = await setup();
    const closesAt = Date.now() + HOUR;
    const { id } = await make({ minutes: null, closesAt });
    const { paper } = await start(id, "Ada");
    expect(paper!.endsAt).toBe(closesAt);
    await send("PATCH", `/${id}`, { closesAt: closesAt + HOUR }, "teacher");
    const res = await send("PUT", `/${id}/attempts/${paper!.attemptId}/answers`, {
      key: paper!.key,
      answers: [1],
    });
    expect(await res.json()).toEqual({ done: false, endsAt: closesAt + HOUR });
  });

  it("stops at the number of people the plan covers", async () => {
    for (const [people, limit] of [
      [0, FREE_PEOPLE],
      [150, 150],
    ] as const) {
      const { get, make, start } = await setup({ people });
      const { id } = await make();
      const all = await Promise.all(
        Array.from({ length: limit + 5 }, (_, i) => start(id, `Person ${i}`)),
      );
      expect(all.filter((a) => a.res.status === 201)).toHaveLength(limit);
      expect(await codeOf(all.at(-1)!.res)).toBe("test_full");
      expect((await get<{ test: TestIntro }>(`/${id}/intro`)).test.state).toBe("full");
    }
  });
});

describe("results", () => {
  it("are downloadable, and open person by person, with Pro", async () => {
    const free = await setup();
    const made = await free.make();
    const taken = await free.start(made.id, "Ada");
    for (const path of ["results", `attempts/${taken.paper!.attemptId}`]) {
      const res = await free.send("GET", `/${made.id}/${path}`, undefined, "teacher");
      expect(await codeOf(res)).toBe("pro_required");
    }

    const { get, make, rightAnswers, send, start } = await setup({ people: 50 });
    const { id } = await make();
    const { paper } = await start(id, '=HYPERLINK("x")');
    const right = await rightAnswers(id, paper!);
    await send("POST", `/${id}/attempts/${paper!.attemptId}/submit`, {
      key: paper!.key,
      answers: [...right.slice(0, 4), null],
      away: { times: 2, seconds: 90 },
    });
    await start(id, "Bola");
    const csv = await (
      await send("GET", `/${id}/results?tz=Africa/Lagos`, undefined, "teacher")
    ).text();
    const [, ada, bola] = csv.split("\r\n");
    // A name can't become a formula in the organiser's spreadsheet.
    expect(ada).toMatch(/^"'=HYPERLINK\(""x""\)",4,5,80,/);
    expect(ada).toMatch(/,2,1\.5,,?Right/);
    expect(ada!.match(/Right/g)).toHaveLength(4);
    expect(bola).toMatch(/^Bola,,5,,.*Still answering/);

    const { review } = await get<{ review: TestReviewItem[] }>(
      `/${id}/attempts/${paper!.attemptId}`,
    );
    expect(review.filter((r) => r.correct)).toHaveLength(4);
    expect(review.filter((r) => r.picked === null)).toHaveLength(1);
  });
});
