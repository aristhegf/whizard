import { describe, expect, it } from "vitest";
import { ROUNDS_COUNTDOWN_MS } from "../rounds/rounds";
import {
  EMOJI_DECODER_MAX_MISSES,
  emojiDecoderGame,
  wordLengths,
  type EmojiDecoderSpeedState,
  type EmojiDecoderSpeedView,
} from "./emojiDecoder";
import type { EmojiDecoderSettings, EmojiPuzzle } from "./settings";

const T0 = 1_000_000;
const SETTINGS: EmojiDecoderSettings = {
  mode: "speed",
  level: "auto",
  rounds: 5,
  timeLimitSeconds: 30,
  theme: "movies",
};

const puzzle = (level: EmojiPuzzle["level"], n: number): EmojiPuzzle => ({
  id: `p${n}`,
  category: "movies",
  level,
  emojis: "🦁👑",
  answer: n === 0 ? "The Lion King" : `Answer ${n}`,
  aliases: n === 0 ? ["lion king"] : [],
  how: "Lion + crown = The Lion King",
  decoys: ["Frozen", "Toy Story", "Up"],
});

function setup(levels: EmojiPuzzle["level"][]): EmojiDecoderSpeedState {
  return emojiDecoderGame.setup({
    settings: SETTINGS,
    players: [{ id: "ada", nickname: "ADA" }],
    content: levels.map((level, i) => puzzle(level, i)),
    seed: 2,
    now: T0,
  }) as EmojiDecoderSpeedState;
}

const START = T0 + ROUNDS_COUNTDOWN_MS;

function guess(state: EmojiDecoderSpeedState, text: string, now = START + 1000) {
  return emojiDecoderGame.onAction(
    state,
    "ada",
    { type: "guess", index: 0, guess: text, clientElapsedMs: now - START },
    now,
  );
}

const stageOf = (state: unknown) =>
  (emojiDecoderGame.viewFor(state as EmojiDecoderSpeedState, "ada") as EmojiDecoderSpeedView).stage;

describe("emoji decoder", () => {
  it("shows Easy as four choices, Medium with the letter count, Hard with nothing", () => {
    const easy = stageOf(setup(["easy"]));
    expect(easy.kind === "puzzle" && easy.puzzle.help).toBe("choices");
    if (easy.kind === "puzzle" && easy.puzzle.help === "choices") {
      expect([...easy.puzzle.choices].sort()).toEqual(
        ["Frozen", "The Lion King", "Toy Story", "Up"].sort(),
      );
    }
    const medium = stageOf(setup(["medium"]));
    expect(
      medium.kind === "puzzle" && medium.puzzle.help === "letters" && medium.puzzle.words,
    ).toEqual([3, 4, 4]);
    const hard = stageOf(setup(["hard"]));
    expect(hard.kind === "puzzle" && hard.puzzle.help).toBe("none");
  });

  it("shows a saying as dashes at every level, never as choices", () => {
    for (const level of ["easy", "medium", "hard"] as const) {
      const state = emojiDecoderGame.setup({
        settings: { ...SETTINGS, theme: "sayings" },
        players: [{ id: "ada", nickname: "ADA" }],
        content: [
          {
            ...puzzle(level, 1),
            category: "sayings",
            answer: "Piece of cake",
            emojis: "🧩🍰",
          },
        ],
        seed: 2,
        now: T0,
      });
      const stage = stageOf(state);
      expect(stage.kind === "puzzle" && stage.puzzle.help, level).toBe("letters");
      expect(
        stage.kind === "puzzle" && stage.puzzle.help === "letters" && stage.puzzle.words,
      ).toEqual([5, 2, 4]);
      // Typed, not picked: any answer may be tried.
      expect("rejected" in guess(state as EmojiDecoderSpeedState, "Easy peasy", START + 1000)).toBe(
        false,
      );
    }
  });

  it("never sends the answer while the puzzle is open", () => {
    const text = JSON.stringify(emojiDecoderGame.viewFor(setup(["hard"]), "ada"));
    expect(text).not.toContain("Lion King");
  });

  it("accepts the answer generously, then reveals it with how to read it", () => {
    const solved = guess(setup(["hard"]), "lion kng") as EmojiDecoderSpeedState;
    expect(solved.players[0]!.results[0]!.outcome).toBe("solved");
    const stage = stageOf(solved);
    expect(stage.kind === "result" && stage.reveal).toMatchObject({
      answer: "The Lion King",
      how: "Lion + crown = The Lion King",
    });
  });

  it("counts wrong tries, ignores the same one twice, and ends the round at the cap", () => {
    let s = guess(setup(["hard"]), "Frozen") as EmojiDecoderSpeedState;
    expect(s.players[0]!.tried).toEqual(["frozen"]);
    expect(guess(s, "  FROZEN!")).toHaveProperty("rejected");
    for (let i = 1; i < EMOJI_DECODER_MAX_MISSES; i++) {
      s = guess(s, `wrong ${i}`) as EmojiDecoderSpeedState;
    }
    expect(s.players[0]!.results[0]!.outcome).toBe("missed");
  });

  it("only takes Easy's answers from its choices", () => {
    expect(guess(setup(["easy"]), "Shrek")).toHaveProperty("rejected");
    const s = guess(setup(["easy"]), "Toy Story") as EmojiDecoderSpeedState;
    expect(s.players[0]!.tried).toEqual(["toy story"]);
  });

  it("passes typed answers to the blocked-words check", () => {
    expect(
      emojiDecoderGame.typedText?.({ type: "guess", index: 0, guess: " hi ", clientElapsedMs: 0 }),
    ).toBe("hi");
    expect(emojiDecoderGame.typedText?.({ type: "next" })).toBeNull();
  });

  it("asks for one puzzle per round from the category", () => {
    expect(emojiDecoderGame.contentNeeded({ ...SETTINGS, level: "easy" }, 1)).toEqual({
      kind: "emoji-puzzles",
      category: "movies",
      levels: ["easy", "easy", "easy", "easy", "easy"],
    });
    expect(emojiDecoderGame.playersNeeded?.({ ...SETTINGS, mode: "elimination" })?.min).toBe(3);
  });

  it("counts letters by word", () => {
    expect(wordLengths("Fast & Furious")).toEqual([4, 7]);
    expect(wordLengths("E.T.")).toEqual([2]);
    expect(wordLengths("Puff-puff")).toEqual([4, 4]);
  });
});
