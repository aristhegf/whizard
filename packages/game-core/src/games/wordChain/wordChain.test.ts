import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setWordChainDictionary } from "./dictionary";
import {
  WORD_CHAIN_COUNTDOWN_MS,
  WORD_CHAIN_LIVES,
  WORD_CHAIN_WIN_POINTS,
  wordChainGame,
  wordChainTurnMs,
  type WordChainState,
  type WordChainView,
} from "./wordChain";
import { DEFAULT_WORD_CHAIN_SETTINGS, type WordChainSettings } from "./settings";

const T0 = 1_000_000;
const START = T0 + WORD_CHAIN_COUNTDOWN_MS;
const WORDS = [
  "cat",
  "tiger",
  "rabbit",
  "turtle",
  "eagle",
  "elephant",
  "tea",
  "apple",
  "ant",
  "axe",
];

beforeAll(() => setWordChainDictionary(new Set(WORDS)));
afterAll(() => setWordChainDictionary(null));

function setup(
  ids: string[],
  settings: Partial<WordChainSettings> = {},
  answers: { answer: string; aliases: string[] }[] = [],
): WordChainState {
  const s = wordChainGame.setup({
    settings: { ...DEFAULT_WORD_CHAIN_SETTINGS, ...settings },
    players: ids.map((id) => ({ id, nickname: id.toUpperCase() })),
    content: [{ id: "x", starter: "cat", answers }],
    seed: 3,
    now: T0,
  });
  return wordChainGame.tick(s, START);
}

function play(state: WordChainState, text: string, now = state.turnStartsAt + 1000) {
  const result = wordChainGame.onAction(
    state,
    state.current!,
    { type: "word", turn: state.turn, text },
    now,
  );
  if ("rejected" in result) throw new Error(result.rejected);
  return result;
}

const viewOf = (s: WordChainState, id: string) => wordChainGame.viewFor(s, id) as WordChainView;

describe("word chain", () => {
  it("starts from the starter word, asking for its last letter", () => {
    const s = setup(["ada", "bo"]);
    const stage = viewOf(s, "ada").stage;
    expect(stage.kind === "turn" && stage.letter).toBe("t");
    expect(viewOf(s, "ada").chain.map((l) => l.word)).toEqual(["cat"]);
  });

  it("adds a real word, scores it, and passes the turn on", () => {
    let s = setup(["ada", "bo"]);
    const first = s.current!;
    s = play(s, "Tiger");
    expect(s.chain.map((l) => l.word)).toEqual(["cat", "tiger"]);
    expect(s.current).not.toBe(first);
    expect(s.players.find((p) => p.id === first)!.score).toBe(50 + 50);
    const stage = viewOf(s, "ada").stage;
    expect(stage.kind === "turn" && stage.letter).toBe("r");
  });

  it("refuses without cost: the wrong letter, too short, a repeat", () => {
    let s = setup(["ada", "bo"], { minLength: 4 });
    expect(() => play(s, "rabbit")).toThrow("Start with T");
    expect(() => play(s, "tea")).toThrow("At least 4");
    s = play(s, "turtle");
    s = play(s, "eagle");
    s = play(s, "elephant");
    expect(() => play(s, "tiger")).not.toThrow();
    s = play(s, "tiger");
    // ...rabbit, then a repeat of turtle is refused.
    s = play(s, "rabbit");
    expect(() => play(s, "turtle")).toThrow("already in the chain");
    expect(s.players.every((p) => p.lives === WORD_CHAIN_LIVES)).toBe(true);
  });

  it("takes a life for a word that isn't real, and passes the turn", () => {
    let s = setup(["ada", "bo"]);
    const first = s.current!;
    s = play(s, "tzzzz");
    expect(s.players.find((p) => p.id === first)!.lives).toBe(WORD_CHAIN_LIVES - 1);
    expect(s.current).not.toBe(first);
    expect(s.event).toMatchObject({ kind: "invalid", playerId: first });
    // The chain still needs a T.
    const stage = viewOf(s, "ada").stage;
    expect(stage.kind === "turn" && stage.letter).toBe("t");
  });

  it("takes a life when the clock runs out, and the clock gets shorter as the chain grows", () => {
    let s = setup(["ada", "bo"]);
    expect(s.turnEndsAt - s.turnStartsAt).toBe(wordChainTurnMs(s.settings, 0));
    const first = s.current!;
    s = wordChainGame.tick(s, s.turnEndsAt);
    expect(s.players.find((p) => p.id === first)!.lives).toBe(WORD_CHAIN_LIVES - 1);
    expect(s.event).toMatchObject({ kind: "timeout" });
    s = play(s, "tiger");
    expect(s.turnEndsAt - s.turnStartsAt).toBe(wordChainTurnMs(s.settings, 1));
    expect(wordChainTurnMs(s.settings, 1)).toBeLessThan(wordChainTurnMs(s.settings, 0));
  });

  it("ends when one player is left standing, who wins", () => {
    let s = setup(["ada", "bo"]);
    const loser = s.current!;
    // The loser times out each turn; the other plays a word in between.
    for (const word of ["tiger", "rabbit", null]) {
      s = wordChainGame.tick(s, s.turnEndsAt);
      if (word) s = play(s, word);
    }
    expect(wordChainGame.isFinished(s)).toBe(true);
    const view = viewOf(s, "ada");
    const winner = ["ada", "bo"].find((id) => id !== loser)!;
    expect(view.stage).toEqual({ kind: "done", winner });
    expect(view.standings[0]!.playerId).toBe(winner);
    expect(view.standings[0]!.score).toBeGreaterThanOrEqual(WORD_CHAIN_WIN_POINTS);
  });

  it("solo: one clock for the whole chain", () => {
    let s = setup(["ada"], { soloSeconds: 60 });
    expect(s.solo).toBe(true);
    expect(s.turnEndsAt).toBe(START + 60_000);
    s = play(s, "tiger");
    expect(s.current).toBe("ada");
    expect(s.turnEndsAt).toBe(START + 60_000);
    s = wordChainGame.tick(s, START + 60_000);
    expect(wordChainGame.isFinished(s)).toBe(true);
    expect(wordChainGame.summarize(s).players[0]).toMatchObject({ correct: 1 });
  });

  it("hard letters bans the easy endings", () => {
    const s = setup(["ada", "bo"], { hardLetters: true });
    expect(() => play(s, "tiger")).toThrow("Hard letters");
  });

  it("Category Chain: only the category's answers count, generously matched", () => {
    const answers = [
      { answer: "Tanzania", aliases: [] },
      { answer: "Algeria", aliases: [] },
      { answer: "Togo", aliases: [] },
      { answer: "Oman", aliases: [] },
    ];
    let s = setup(["ada", "bo"], { mode: "category" }, answers);
    const first = s.current!;
    s = play(s, "tanzanai");
    expect(s.chain.at(-1)!.word).toBe("Tanzania");
    expect(s.players.find((p) => p.id === first)!.lives).toBe(WORD_CHAIN_LIVES);
    // "apple" is a word, but not a country.
    s = play(s, "apple");
    expect(s.event).toMatchObject({ kind: "invalid" });
  });

  it("Category Chain: any letter will do once the category has none left for it", () => {
    const answers = [
      { answer: "Togo", aliases: [] },
      { answer: "Mali", aliases: [] },
    ];
    let s = setup(["ada", "bo"], { mode: "category" }, answers);
    s = play(s, "togo");
    const stage = viewOf(s, "ada").stage;
    expect(stage.kind === "turn" && stage.letter).toBeNull();
    s = play(s, "mali");
    expect(s.chain.at(-1)!.word).toBe("Mali");
  });

  it("refuses a word out of turn", () => {
    const s = setup(["ada", "bo"]);
    const other = ["ada", "bo"].find((id) => id !== s.current)!;
    const result = wordChainGame.onAction(
      s,
      other,
      { type: "word", turn: s.turn, text: "tea" },
      START,
    );
    expect(result).toHaveProperty("rejected");
  });

  it("leaving passes your turn on with no life lost, and coming back puts you back in", () => {
    let s = setup(["ada", "bo", "cy"]);
    const first = s.current!;
    s = wordChainGame.onPlayerLeft(s, first, START + 10);
    expect(s.current).not.toBe(first);
    expect(s.players.find((p) => p.id === first)!.lives).toBe(WORD_CHAIN_LIVES);
    s = wordChainGame.onPlayerJoined(s, { id: first, nickname: "X" }, START + 20);
    expect(s.players.find((p) => p.id === first)!.left).toBe(false);
    // Someone new watches.
    s = wordChainGame.onPlayerJoined(s, { id: "new", nickname: "NEW" }, START + 30);
    expect(viewOf(s, "new").watching).toBe(true);
  });

  it("refuses words until the word list is loaded", () => {
    setWordChainDictionary(null);
    const s = setup(["ada", "bo"]);
    expect(() => play(s, "tiger")).toThrow("Still loading");
    setWordChainDictionary(new Set(WORDS));
  });

  it("passes typed words to the blocked-words check", () => {
    expect(wordChainGame.typedText?.({ type: "word", turn: 0, text: " hey " })).toBe("hey");
  });
});
