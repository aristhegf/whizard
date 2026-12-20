import { describe, expect, it } from "vitest";
import { isRejection } from "../types";
import {
  PREDICT_ME_ACCEPTED_POINTS,
  PREDICT_ME_COUNTDOWN_MS,
  PREDICT_ME_EXACT_POINTS,
  PREDICT_ME_REVEAL_MS,
  PREDICT_ME_SUBJECT_BONUS,
  predictMeGame,
} from "./predictMe";
import { DEFAULT_PREDICT_ME_SETTINGS, type PredictMePrompt } from "./settings";

const T0 = 50_000;
const PROMPTS: PredictMePrompt[] = [
  {
    id: "pm-couples-001",
    pack: "couples",
    self: "What is your ultimate 3am comfort food?",
    others: "What is {name}'s ultimate 3am comfort food?",
  },
  {
    id: "pm-couples-002",
    pack: "couples",
    self: "What is your dream holiday destination?",
    others: "What is {name}'s dream holiday destination?",
  },
];
const PLAYERS = [
  { id: "p1", nickname: "Ada" },
  { id: "p2", nickname: "Tolu" },
  { id: "p3", nickname: "Zainab" },
];

describe("predictMeGame", () => {
  it("scores exact matches automatically and lets the hot-seat player accept close predictions", () => {
    let state = predictMeGame.setup({
      settings: { ...DEFAULT_PREDICT_ME_SETTINGS, rounds: 5 },
      content: PROMPTS,
      players: PLAYERS,
      seed: 1,
      now: T0,
    });
    const tAns = T0 + PREDICT_ME_COUNTDOWN_MS;
    state = predictMeGame.tick(state, tAns);
    expect(predictMeGame.viewFor(state, "p1").isSubject).toBe(true);

    // Subject (p1) answers "Jollof rice", p2 matches exactly, p3 writes "Smoky party jollof".
    state = predictMeGame.onAction(
      state,
      "p1",
      { type: "submit", text: "Jollof rice" },
      tAns + 100,
    ) as typeof state;
    state = predictMeGame.onAction(
      state,
      "p2",
      { type: "submit", text: "jollof rice" },
      tAns + 200,
    ) as typeof state;
    state = predictMeGame.onAction(
      state,
      "p3",
      { type: "submit", text: "Smoky party jollof" },
      tAns + 300,
    ) as typeof state;

    const rev = predictMeGame.viewFor(state, "p1");
    expect(rev.stage.kind).toBe("reveal");
    if (rev.stage.kind === "reveal") {
      expect(rev.stage.result.predictions.find((p) => p.playerId === "p2")?.status).toBe("exact");
      expect(rev.stage.result.predictions.find((p) => p.playerId === "p3")?.status).toBe("miss");
    }

    // Only hot-seat player can accept p3's close prediction.
    expect(
      isRejection(
        predictMeGame.onAction(state, "p2", { type: "accept", targetId: "p3" }, tAns + 400),
      ),
    ).toBe(true);
    state = predictMeGame.onAction(
      state,
      "p1",
      { type: "accept", targetId: "p3" },
      tAns + 500,
    ) as typeof state;

    const afterAccept = predictMeGame.viewFor(state, "p3");
    expect(afterAccept.me?.points).toBe(PREDICT_ME_ACCEPTED_POINTS);
    expect(predictMeGame.viewFor(state, "p2").me?.points).toBe(PREDICT_ME_EXACT_POINTS);
    expect(predictMeGame.viewFor(state, "p1").me?.points).toBe(PREDICT_ME_SUBJECT_BONUS * 2);

    // Advance to round 2 -> subject rotates to p2!
    state = predictMeGame.onAction(state, "p1", { type: "next" }, tAns + 600) as typeof state;
    expect(predictMeGame.viewFor(state, "p2").isSubject).toBe(true);

    // Finish round 2 via timeout + reveal timeout.
    const tEnd2 = tAns + 600 + DEFAULT_PREDICT_ME_SETTINGS.answerSeconds * 1000;
    state = predictMeGame.tick(state, tEnd2 + PREDICT_ME_REVEAL_MS);
    expect(predictMeGame.isFinished(state)).toBe(true);
  });
});
