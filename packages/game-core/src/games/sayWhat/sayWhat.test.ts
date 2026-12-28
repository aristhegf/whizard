import { describe, expect, it } from "vitest";
import { ROUNDS_COUNTDOWN_MS, solvePoints } from "../rounds/rounds";
import { LEVEL_POINTS } from "../levels";
import {
  SAY_WHAT_HINT_PENALTY,
  SAY_WHAT_MAX_MISSES,
  sayWhatGame,
  type SayWhatEliminationState,
  type SayWhatEliminationView,
  type SayWhatSpeedState,
  type SayWhatSpeedView,
} from "./sayWhat";
import { sayWhatClueSummary, type SayWhatPuzzle, type SayWhatSettings } from "./settings";

const T0 = 1_000_000;
const SETTINGS: SayWhatSettings = {
  mode: "speed",
  level: "auto",
  rounds: 5,
  timeLimitSeconds: 30,
  theme: "mixed",
};

const gibberishPuzzle = (level: SayWhatPuzzle["level"], n: number): SayWhatPuzzle => ({
  id: `g${n}`,
  type: "gibberish",
  level,
  clue: n === 0 ? "Isle Of View" : `Clue ${n}`,
  answer: n === 0 ? "I love you" : `Answer ${n}`,
  aliases: [],
  how: "Isle + of + view → I love you",
  decoys: ["No mercy", "Santa Claus", "Ice cream cone"],
});

const rebusPuzzle = (level: SayWhatPuzzle["level"], n: number): SayWhatPuzzle => ({
  id: `r${n}`,
  type: "rebus",
  level,
  clue: { layout: "stack", items: [{ text: "I" }, { text: "STAND" }] },
  answer: n === 0 ? "I understand" : `Rebus ${n}`,
  aliases: [],
  how: "STAND is under I → I understand",
  decoys: ["Mind over matter", "Tricycle", "Touchdown"],
});

function setup(puzzles: SayWhatPuzzle[]): SayWhatSpeedState {
  return sayWhatGame.setup({
    settings: SETTINGS,
    players: [{ id: "ada", nickname: "ADA" }],
    content: puzzles,
    seed: 2,
    now: T0,
  }) as SayWhatSpeedState;
}

const START = T0 + ROUNDS_COUNTDOWN_MS;

function guess(state: SayWhatSpeedState, text: string, now = START + 1000) {
  return sayWhatGame.onAction(
    state,
    "ada",
    { type: "guess", index: 0, guess: text, clientElapsedMs: now - START },
    now,
  );
}

const stageOf = (state: unknown) =>
  (sayWhatGame.viewFor(state as SayWhatSpeedState, "ada") as SayWhatSpeedView).stage;

describe("say what?", () => {
  it("shows Easy as four choices, Medium with letter counts, and Hard with no help", () => {
    const easy = stageOf(setup([gibberishPuzzle("easy", 0)]));
    expect(easy.kind === "puzzle" && easy.puzzle.help).toBe("choices");
    expect(easy.kind === "puzzle" && easy.puzzle.canSayIt).toBe(true);

    const medium = stageOf(setup([rebusPuzzle("medium", 0)]));
    expect(
      medium.kind === "puzzle" && medium.puzzle.help === "letters" && medium.puzzle.words,
    ).toEqual([1, 10]);
    expect(medium.kind === "puzzle" && medium.puzzle.canSayIt).toBe(false);

    const hard = stageOf(setup([gibberishPuzzle("hard", 0)]));
    expect(hard.kind === "puzzle" && hard.puzzle.help).toBe("none");
    expect(hard.kind === "puzzle" && hard.puzzle.canSayIt).toBe(false);
  });

  it("never sends the answer while a typed puzzle is open", () => {
    const text = JSON.stringify(sayWhatGame.viewFor(setup([rebusPuzzle("hard", 0)]), "ada"));
    expect(text).not.toContain("understand");
  });

  it("accepts the answer generously and reveals it with how to read it", () => {
    const solved = guess(setup([rebusPuzzle("hard", 0)]), "i understnd") as SayWhatSpeedState;
    expect(solved.players[0]!.results[0]!.outcome).toBe("solved");
    const stage = stageOf(solved);
    expect(stage.kind === "result" && stage.reveal).toMatchObject({
      type: "rebus",
      answer: "I understand",
      how: "STAND is under I → I understand",
    });
  });

  it("applies the Say It audio hint penalty on Gibberish Easy & Medium, once per round", () => {
    const initial = setup([gibberishPuzzle("medium", 0)]);
    const hinted = sayWhatGame.onAction(
      initial,
      "ada",
      { type: "hint", index: 0 },
      START + 500,
    ) as SayWhatSpeedState;
    const stage = stageOf(hinted);
    expect(stage.kind === "puzzle" && stage.hintUsed).toBe(true);

    // Second hint tap is a no-op (replaying audio is free once paid).
    const hintedAgain = sayWhatGame.onAction(
      hinted,
      "ada",
      { type: "hint", index: 0 },
      START + 800,
    ) as SayWhatSpeedState;

    const solved = guess(hintedAgain, "I love you", START + 3000) as SayWhatSpeedState;
    const expected = solvePoints(
      LEVEL_POINTS.medium,
      3000,
      SETTINGS.timeLimitSeconds * 1000,
      0,
      SAY_WHAT_HINT_PENALTY,
    );
    expect(solved.players[0]!.results[0]!.points).toBe(expected);
  });

  it("rejects the Say It hint on Hard gibberish and on Rebus puzzles", () => {
    const hardGib = setup([gibberishPuzzle("hard", 0)]);
    expect(
      sayWhatGame.onAction(hardGib, "ada", { type: "hint", index: 0 }, START + 500),
    ).toHaveProperty("rejected");

    const easyRebus = setup([rebusPuzzle("easy", 0)]);
    expect(
      sayWhatGame.onAction(easyRebus, "ada", { type: "hint", index: 0 }, START + 500),
    ).toHaveProperty("rejected");
  });

  it("applies the Say It hint penalty in Elimination mode too", () => {
    const state = sayWhatGame.setup({
      settings: { ...SETTINGS, mode: "elimination", rounds: 5 },
      players: [
        { id: "ada", nickname: "ADA" },
        { id: "ben", nickname: "BEN" },
        { id: "chi", nickname: "CHI" },
      ],
      content: Array.from({ length: 15 }, (_, i) => gibberishPuzzle("medium", i)),
      seed: 2,
      now: T0,
    }) as SayWhatEliminationState;

    const hinted = sayWhatGame.onAction(
      state,
      "ada",
      { type: "hint", index: 0 },
      START + 500,
    ) as SayWhatEliminationState;
    const view = sayWhatGame.viewFor(hinted, "ada") as SayWhatEliminationView;
    expect(view.stage.kind === "question" && view.stage.hintUsed).toBe(true);

    const afterAda = sayWhatGame.onAction(
      hinted,
      "ada",
      { type: "guess", index: 0, guess: "I love you", clientElapsedMs: 3000 },
      START + 3000,
    ) as SayWhatEliminationState;
    const afterBen = sayWhatGame.onAction(
      afterAda,
      "ben",
      { type: "guess", index: 0, guess: "I love you", clientElapsedMs: 3000 },
      START + 3000,
    ) as SayWhatEliminationState;
    const adaScore = afterBen.players.find((p) => p.id === "ada")!.score;
    const benScore = afterBen.players.find((p) => p.id === "ben")!.score;
    expect(adaScore).toBeLessThan(benScore);
  });

  it("counts wrong tries, rejects duplicates, and ends the round at the cap", () => {
    let s = guess(setup([gibberishPuzzle("hard", 0)]), "Santa Claus") as SayWhatSpeedState;
    expect(s.players[0]!.tried).toEqual(["santa claus"]);
    expect(guess(s, "  SANTA CLAUS! ")).toHaveProperty("rejected");
    for (let i = 1; i < SAY_WHAT_MAX_MISSES; i++) {
      s = guess(s, `wrong ${i}`) as SayWhatSpeedState;
    }
    expect(s.players[0]!.results[0]!.outcome).toBe("missed");
  });

  it("summarises clues cleanly and sends typed guesses to blocked-words check", () => {
    expect(sayWhatClueSummary(gibberishPuzzle("easy", 0))).toBe("Isle Of View");
    expect(sayWhatClueSummary(rebusPuzzle("easy", 0))).toBe("I / STAND");
    expect(
      sayWhatGame.typedText?.({ type: "guess", index: 0, guess: " hi ", clientElapsedMs: 0 }),
    ).toBe("hi");
    expect(sayWhatGame.typedText?.({ type: "hint", index: 0 })).toBeNull();
  });

  it("asks for puzzles matching theme and levels", () => {
    expect(sayWhatGame.contentNeeded({ ...SETTINGS, theme: "rebus", level: "easy" }, 1)).toEqual({
      kind: "say-what-puzzles",
      type: "rebus",
      levels: ["easy", "easy", "easy", "easy", "easy"],
    });
    expect(sayWhatGame.playersNeeded?.({ ...SETTINGS, mode: "elimination" })?.min).toBe(3);
  });
});
