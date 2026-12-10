import { describe, expect, it } from "vitest";
import {
  MIND_READER_CLUE_POINTS,
  MIND_READER_COUNTDOWN_MS,
  MIND_READER_FIRST_BONUS,
  MIND_READER_MAX_WRONG,
  MIND_READER_RESULT_MS,
  mindReaderGame,
  mindReaderPoints,
  type MindReaderAction,
  type MindReaderState,
  type MindReaderView,
} from "./mindReader";
import type { MindReaderSecret, MindReaderSettings } from "./settings";

const T0 = 1_000_000;
const SETTINGS: MindReaderSettings = { rounds: 5, clueSeconds: 6, topic: "mixed", level: "auto" };
const CLUE_MS = 6000;

const secret = (n: number): MindReaderSecret => ({
  id: `s${n}`,
  topic: "animals",
  level: "easy",
  answer: n === 0 ? "African grey parrot" : `Answer ${n}`,
  aliases: n === 0 ? ["grey parrot"] : [],
  clues: [1, 2, 3, 4, 5].map((c) => `Clue ${c} of secret ${n}`),
  fact: `A fun fact about secret ${n}.`,
});

function setup(ids = ["ada"], rounds = 3): MindReaderState {
  return mindReaderGame.setup({
    settings: SETTINGS,
    players: ids.map((id) => ({ id, nickname: id.toUpperCase() })),
    content: Array.from({ length: rounds }, (_, i) => secret(i)),
    seed: 1,
    now: T0,
  });
}

const tick = (s: MindReaderState, now: number) => mindReaderGame.tick(s, now);
const viewOf = (s: MindReaderState, id: string) => mindReaderGame.viewFor(s, id) as MindReaderView;

function guess(
  state: MindReaderState,
  playerId: string,
  text: string,
  now: number,
  clientMs = now - state.startsAt,
): MindReaderState {
  const action: MindReaderAction = {
    type: "guess",
    round: state.round,
    text,
    clientElapsedMs: Math.max(0, clientMs),
  };
  const result = mindReaderGame.onAction(tick(state, now), playerId, action, now);
  if ("rejected" in result) throw new Error(result.rejected);
  return result;
}

const toClues = (s: MindReaderState) => tick(s, s.startsAt);

describe("mind reader", () => {
  it("counts down, then reveals one clue at a time on the server's clock", () => {
    let s = setup();
    expect(viewOf(s, "ada").stage.kind).toBe("countdown");
    expect(mindReaderGame.nextWakeAt(s)).toBe(T0 + MIND_READER_COUNTDOWN_MS);
    s = toClues(s);
    let stage = viewOf(s, "ada").stage;
    expect(stage.kind === "clues" && stage.clues).toEqual(["Clue 1 of secret 0"]);
    expect(mindReaderGame.nextWakeAt(s)).toBe(s.startsAt + CLUE_MS);
    s = tick(s, s.startsAt + 2 * CLUE_MS + 10);
    stage = viewOf(s, "ada").stage;
    expect(stage.kind === "clues" && stage.clues).toHaveLength(3);
    s = tick(s, s.startsAt + 4 * CLUE_MS);
    stage = viewOf(s, "ada").stage;
    expect(stage.kind === "clues" && stage.nextClueAt).toBeNull();
    // The last clue stays up twice as long.
    expect(mindReaderGame.nextWakeAt(s)).toBe(s.startsAt + 6 * CLUE_MS);
  });

  it("never sends a later clue or the answer before it's revealed", () => {
    const s = tick(toClues(setup(["ada", "bo"])), T0 + MIND_READER_COUNTDOWN_MS + CLUE_MS);
    const text = JSON.stringify(viewOf(s, "ada"));
    expect(text).not.toContain("Clue 3");
    expect(text).not.toContain("parrot");
    expect(text).not.toContain("fun fact");
  });

  it("scores more for an earlier clue, and accepts aliases and typos", () => {
    let s = toClues(setup(["ada", "bo"]));
    s = guess(s, "ada", "the grey parot", s.startsAt + 500);
    s = guess(s, "bo", "African Grey Parrot", s.startsAt + 3 * CLUE_MS + 500);
    const ada = s.players[0]!.records[0]!;
    const bo = s.players[1]!.records[0]!;
    expect(ada.clue).toBe(1);
    expect(ada.first).toBe(true);
    expect(bo.clue).toBe(4);
    expect(bo.first).toBe(false);
    expect(ada.points).toBe(mindReaderPoints(1, 500, CLUE_MS, 0) + MIND_READER_FIRST_BONUS);
    expect(bo.points).toBe(mindReaderPoints(4, 500, CLUE_MS, 0));
    expect(ada.points).toBeGreaterThan(bo.points);
    // Everyone got it, so the round ends early with the answer and the fact.
    expect(s.phase).toBe("result");
    const stage = viewOf(s, "bo").stage;
    expect(stage.kind === "result" && stage.answer).toBe("African grey parrot");
    expect(stage.kind === "result" && stage.fact).toContain("fun fact");
  });

  it("gives no first bonus when playing alone", () => {
    let s = toClues(setup(["ada"]));
    s = guess(s, "ada", "grey parrot", s.startsAt + 100);
    expect(s.players[0]!.records[0]!.first).toBe(false);
    expect(s.players[0]!.records[0]!.points).toBeLessThanOrEqual(MIND_READER_CLUE_POINTS[0] + 100);
  });

  it("costs a little for wrong guesses and caps them", () => {
    let s = toClues(setup(["ada", "bo"]));
    s = guess(s, "ada", "cat", s.startsAt + 100);
    expect(() => guess(s, "ada", "The Cat", s.startsAt + 200)).toThrow("tried");
    s = guess(s, "ada", "dog", s.startsAt + 300);
    s = guess(s, "ada", "grey parrot", s.startsAt + 400);
    const record = s.players[0]!.records[0]!;
    expect(record.wrong).toEqual(["cat", "dog"]);
    expect(record.points).toBe(mindReaderPoints(1, 400, CLUE_MS, 2) + MIND_READER_FIRST_BONUS);

    for (let i = 0; i < MIND_READER_MAX_WRONG; i++)
      s = guess(s, "bo", `wrong ${i}`, s.startsAt + 500);
    expect(() => guess(s, "bo", "grey parrot", s.startsAt + 600)).toThrow();
    expect(s.phase).toBe("result");
    expect(s.players[1]!.records[0]!.points).toBe(0);
  });

  it("doesn't let a guess claim a clue earlier than the server allows", () => {
    let s = toClues(setup(["ada"]));
    // Sent on clue 3, claiming clue 1.
    s = guess(s, "ada", "grey parrot", s.startsAt + 2 * CLUE_MS + 3000, 10);
    expect(s.players[0]!.records[0]!.clue).toBe(3);
  });

  it("refuses guesses for another round, or between rounds", () => {
    let s = toClues(setup(["ada"]));
    const wrongRound = mindReaderGame.onAction(
      s,
      "ada",
      { type: "guess", round: 1, text: "x", clientElapsedMs: 0 },
      s.startsAt,
    );
    expect(wrongRound).toHaveProperty("rejected");
    s = tick(s, s.endsAt);
    expect(s.phase).toBe("result");
    expect(() => guess(s, "ada", "grey parrot", s.endsAt + 10)).toThrow();
  });

  it("plays through every round to the end, with a review", () => {
    let s = setup(["ada"], 2);
    s = toClues(s);
    s = guess(s, "ada", "grey parrot", s.startsAt + 100);
    s = tick(s, s.resultEndsAt!);
    expect(s.round).toBe(1);
    expect(s.phase).toBe("countdown");
    s = toClues(s);
    s = tick(s, s.endsAt);
    s = tick(s, s.endsAt + MIND_READER_RESULT_MS);
    expect(mindReaderGame.isFinished(s)).toBe(true);
    const stage = viewOf(s, "ada").stage;
    expect(stage.kind).toBe("done");
    if (stage.kind === "done") {
      expect(stage.review.map((r) => r.clue)).toEqual([1, null]);
    }
    const summary = mindReaderGame.summarize(s);
    expect(summary.players[0]).toMatchObject({ playerId: "ada", placing: 1, correct: 1 });
  });

  it("ranks by points, then fewer clues", () => {
    let s = toClues(setup(["ada", "bo"]));
    s = guess(s, "bo", "grey parrot", s.startsAt + 100);
    s = guess(s, "ada", "grey parrot", s.startsAt + 2 * CLUE_MS);
    expect(viewOf(s, "ada").standings.map((r) => r.playerId)).toEqual(["bo", "ada"]);
  });

  it("lets a newcomer in from the next round, and a returning player carry on", () => {
    let s = toClues(setup(["ada", "bo"]));
    s = mindReaderGame.onPlayerJoined(s, { id: "cy", nickname: "CY" }, s.startsAt + 10);
    expect(viewOf(s, "cy").stage.kind).toBe("queued");
    s = mindReaderGame.onPlayerLeft(s, "bo", s.startsAt + 20);
    expect(viewOf(s, "bo").stage.kind).toBe("watching");
    s = mindReaderGame.onPlayerJoined(s, { id: "bo", nickname: "BO" }, s.startsAt + 30);
    expect(viewOf(s, "bo").stage.kind).toBe("clues");
    // Ada alone solving doesn't end it while Bo is still guessing.
    s = guess(s, "ada", "grey parrot", s.startsAt + 100);
    expect(s.phase).toBe("clues");
    s = mindReaderGame.onPlayerLeft(s, "bo", s.startsAt + 200);
    expect(s.phase).toBe("result");
  });

  it("ends when everyone leaves", () => {
    const s = mindReaderGame.onPlayerLeft(toClues(setup(["ada"])), "ada", T0 + 5000);
    expect(mindReaderGame.isFinished(s)).toBe(true);
  });

  it("passes typed guesses to the blocked-words check", () => {
    expect(
      mindReaderGame.typedText?.({ type: "guess", round: 0, text: "  hello ", clientElapsedMs: 0 }),
    ).toBe("hello");
  });

  it("asks the content bank for one secret per round at the planned levels", () => {
    expect(mindReaderGame.contentNeeded({ ...SETTINGS, rounds: 5, level: "hard" }, 1)).toEqual({
      kind: "mind-reader-secrets",
      topic: "mixed",
      levels: ["hard", "hard", "hard", "hard", "hard"],
    });
  });
});
