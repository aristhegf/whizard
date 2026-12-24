import { describe, expect, it } from "vitest";
import { DEFAULT_QUIZ_SETTINGS, type QuizQuestion } from "./games/quiz/settings";
import { createRoomState, joinRoom, type RoomState } from "./room";
import { screenViewOf } from "./screen";
import {
  applyGameAction,
  configureGame,
  startGame,
  tickGame,
  type ContentSource,
  type GameResult,
} from "./session";

const T0 = 1_000_000;

const bank: ContentSource = (request) =>
  Array.from(
    { length: request.kind === "quiz-questions" ? request.levels.length : 0 },
    (_, i): QuizQuestion => ({
      id: `q${i}`,
      prompt: `Prompt ${i}?`,
      choices: ["right", "w1", "w2", "w3"],
    }),
  );

function ok(result: GameResult): RoomState {
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

function playing(settings: object, ...nicknames: string[]): RoomState {
  let state = createRoomState("ABCDEF", T0);
  const connected = new Set<string>();
  nicknames.forEach((nickname, i) => {
    const joined = joinRoom(state, { nickname }, connected, T0, () => ({
      id: `p${i + 1}`,
      sessionToken: `t${i + 1}`,
    }));
    if (!joined.ok) throw new Error(joined.error);
    state = joined.state;
    connected.add(`p${i + 1}`);
  });
  const configured = ok(
    configureGame(state, "p1", { ...DEFAULT_QUIZ_SETTINGS, count: 10, ...settings }),
  );
  return ok(startGame(configured, "p1", connected, T0, 1, bank));
}

describe("screenViewOf", () => {
  it("has no game to show in the lobby", () => {
    expect(screenViewOf(createRoomState("ABCDEF", T0))).toBeNull();
  });

  it("shows how far each player has got when they go at their own pace", () => {
    let state = playing({}, "Ada", "Tolu");
    const at = T0 + 10_000;
    state = ok(
      applyGameAction(
        state,
        "p1",
        { type: "answer", index: 0, choice: 0, clientElapsedMs: 500 },
        at,
      ),
    );
    state = ok(applyGameAction(state, "p1", { type: "next" }, at + 100));
    const view = screenViewOf(state)!;
    expect(view.progress).toBe("Question 2 of 10");
    expect(view.standings.find((s) => s.playerId === "p1")?.note).toBe("Question 2");
    expect(view.standings.find((s) => s.playerId === "p2")?.note).toBe("Question 1");
  });

  it("never sends the question or its answers", () => {
    for (const variant of ["classic", "elimination"]) {
      const state = playing({ variant }, "Ada", "Tolu", "Zee", "Kemi");
      const view = JSON.stringify(screenViewOf(tickGame(state, T0 + 5000)));
      expect(view).not.toContain("Prompt");
      expect(view).not.toContain("right");
    }
  });

  it("shows the round, the question and its clock in Elimination", () => {
    const state = playing({ variant: "elimination" }, "Ada", "Tolu", "Zee", "Kemi");
    const view = screenViewOf(state)!;
    expect(view.progress).toMatch(/^Round 1 of \d+ · Question 1 of \d+$/);
    expect(view.endsAt).toBeGreaterThan(view.startsAt!);
    expect(view.standings).toHaveLength(4);
  });
});
