import { describe, expect, it } from "vitest";
import { checkDailyGuess, dailyPuzzlesFor, dayNumberFor, getDaily, todayKey } from "./daily";
import type { RequestContext } from "./http";

function ctx(path: string, init?: RequestInit): RequestContext {
  return {
    request: new Request(`https://whizard.test${path}`, init),
    env: {} as RequestContext["env"],
    ctx: {} as ExecutionContext,
    url: new URL(`https://whizard.test${path}`),
    params: [],
  };
}

describe("Daily Challenge API", () => {
  it("returns 5 deterministic puzzles for today without leaking answers", async () => {
    const res = await getDaily();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      date: string;
      dayNumber: number;
      puzzles: { index: number; emojis: string; shape: string; answer?: string }[];
    };
    expect(body.date).toBe(todayKey());
    expect(body.dayNumber).toBe(dayNumberFor(body.date));
    expect(body.puzzles).toHaveLength(5);
    for (const p of body.puzzles) {
      expect(p.emojis.length).toBeGreaterThan(0);
      expect(p.shape.length).toBeGreaterThan(0);
      expect(p.answer).toBeUndefined();
    }
  });

  it("checks guesses generously and only reveals the answer when solved or out of tries", async () => {
    const date = todayKey();
    const target = dailyPuzzlesFor(date)[2]!;

    // Wrong first try: does not reveal answer yet.
    const wrong1 = await checkDailyGuess(
      ctx("/api/daily/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, index: 2, guess: "zzzznotright", attempt: 1 }),
      }),
    );
    expect(wrong1.status).toBe(200);
    const w1 = (await wrong1.json()) as { correct: boolean; done: boolean; answer?: string };
    expect(w1).toEqual({ correct: false, done: false });

    // Correct second try: reveals answer + explanation.
    const right = await checkDailyGuess(
      ctx("/api/daily/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          index: 2,
          guess: target.answer.toLowerCase(),
          attempt: 2,
        }),
      }),
    );
    expect(right.status).toBe(200);
    const r = (await right.json()) as {
      correct: boolean;
      done: boolean;
      answer: string;
      explain: string;
    };
    expect(r.correct).toBe(true);
    expect(r.done).toBe(true);
    expect(r.answer).toBe(target.answer);
    expect(r.explain.length).toBeGreaterThan(0);
  });

  it("rejects future dates so players cannot peek ahead", async () => {
    const res = await checkDailyGuess(
      ctx("/api/daily/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: "2099-01-01", index: 0, guess: "test", attempt: 1 }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
