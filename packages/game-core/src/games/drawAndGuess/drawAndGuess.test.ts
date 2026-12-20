import { describe, expect, it } from "vitest";
import type { ImpostorWord } from "../impostor/settings";
import { isRejection } from "../types";
import { DRAW_COUNTDOWN_MS, DRAW_REVEAL_MS, drawAndGuessGame } from "./drawAndGuess";
import { DEFAULT_DRAW_AND_GUESS_SETTINGS } from "./settings";

const T0 = 100_000;
const WORDS: ImpostorWord[] = [
  { id: "w1", category: "food", word: "Pizza", decoys: [] },
  { id: "w2", category: "food", word: "Burger", decoys: [] },
  { id: "w3", category: "food", word: "Taco", decoys: [] },
  { id: "w4", category: "animals", word: "Penguin", decoys: [] },
  { id: "w5", category: "animals", word: "Elephant", decoys: [] },
  { id: "w6", category: "animals", word: "Shark", decoys: [] },
];
const PLAYERS = [
  { id: "p1", nickname: "Ada" },
  { id: "p2", nickname: "Tolu" },
];

describe("drawAndGuessGame", () => {
  it("runs pick -> draw -> live strokes -> fuzzy guess -> reveal -> done", () => {
    let state = drawAndGuessGame.setup({
      settings: DEFAULT_DRAW_AND_GUESS_SETTINGS,
      content: WORDS,
      players: PLAYERS,
      seed: 1,
      now: T0,
    });
    expect(drawAndGuessGame.viewFor(state, "p1").stage.kind).toBe("countdown");

    // Advance into turn 0 pick phase (Ada draws).
    const tPick = T0 + DRAW_COUNTDOWN_MS;
    state = drawAndGuessGame.tick(state, tPick);
    const vDrawer = drawAndGuessGame.viewFor(state, "p1");
    const vGuesser = drawAndGuessGame.viewFor(state, "p2");
    expect(vDrawer.stage.kind).toBe("pick");
    if (vDrawer.stage.kind === "pick")
      expect(vDrawer.stage.choices).toEqual(["Pizza", "Burger", "Taco"]);
    if (vGuesser.stage.kind === "pick") expect(vGuesser.stage.choices).toBeNull();

    // Non-drawer cannot pick.
    expect(
      isRejection(
        drawAndGuessGame.onAction(state, "p2", { type: "pickWord", index: 0 }, tPick + 100),
      ),
    ).toBe(true);

    // Drawer picks "Pizza".
    state = drawAndGuessGame.onAction(
      state,
      "p1",
      { type: "pickWord", index: 0 },
      tPick + 200,
    ) as typeof state;
    const drawGuesser = drawAndGuessGame.viewFor(state, "p2");
    expect(drawGuesser.stage.kind).toBe("draw");
    if (drawGuesser.stage.kind === "draw") {
      expect(drawGuesser.stage.word).toBeNull();
      expect(drawGuesser.stage.hint).toBe("_ _ _ _ _");
    }

    // Drawer sends a stroke and undoes/redoes.
    state = drawAndGuessGame.onAction(
      state,
      "p1",
      { type: "stroke", color: 0, size: 1, points: [10, 10, 50, 50] },
      tPick + 500,
    ) as typeof state;
    expect(state.strokes).toHaveLength(1);

    // Guesser sends a wrong guess, then a close guess, then the right guess!
    state = drawAndGuessGame.onAction(
      state,
      "p2",
      { type: "guess", text: "cat" },
      tPick + 1000,
    ) as typeof state;
    expect(state.guesses[0]?.kind).toBe("wrong");
    state = drawAndGuessGame.onAction(
      state,
      "p2",
      { type: "guess", text: "piz" },
      tPick + 1200,
    ) as typeof state;
    expect(state.guesses[1]?.kind).toBe("close");

    // Right guess ends the turn immediately into reveal and awards drawer + guesser points!
    state = drawAndGuessGame.onAction(
      state,
      "p2",
      { type: "guess", text: "pizza" },
      tPick + 2000,
    ) as typeof state;
    const rev = drawAndGuessGame.viewFor(state, "p1");
    expect(rev.stage.kind).toBe("reveal");
    if (rev.stage.kind === "reveal") {
      expect(rev.stage.word).toBe("Pizza");
      expect(rev.stage.drawerPoints).toBe(100);
      expect(rev.stage.solved).toHaveLength(1);
    }

    // Turn 2 (Tolu draws) -> pick -> guess -> finish!
    const tTurn2 = tPick + 2000 + DRAW_REVEAL_MS;
    state = drawAndGuessGame.tick(state, tTurn2);
    state = drawAndGuessGame.onAction(
      state,
      "p2",
      { type: "pickWord", index: 0 },
      tTurn2 + 100,
    ) as typeof state;
    state = drawAndGuessGame.onAction(
      state,
      "p1",
      { type: "guess", text: "penguin" },
      tTurn2 + 500,
    ) as typeof state;
    state = drawAndGuessGame.tick(state, tTurn2 + 500 + DRAW_REVEAL_MS);
    expect(drawAndGuessGame.isFinished(state)).toBe(true);
    expect(drawAndGuessGame.viewFor(state, "p1").stage.kind).toBe("done");
  });
});
