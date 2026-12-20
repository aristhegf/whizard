import { describe, expect, it } from "vitest";
import { isRejection } from "../types";
import {
  HIGHER_LOWER_COUNTDOWN_MS,
  HIGHER_LOWER_NEXT_MS,
  HIGHER_LOWER_POINTS_MAX,
  HIGHER_LOWER_POINTS_MIN,
  HIGHER_LOWER_REVEAL_MS,
  HIGHER_LOWER_STREAK_STEP,
  higherLowerGame as game,
  type HigherLowerAction,
  type HigherLowerState as State,
} from "./higherLower";
import {
  DEFAULT_HIGHER_LOWER_SETTINGS,
  formatHigherLowerValue,
  type HigherLowerCard,
  type HigherLowerRound,
  type HigherLowerSettings,
} from "./settings";

const T0 = 1_000_000;
const metric = {
  id: "test",
  label: "Population",
  prefix: "",
  suffix: "people",
  higher: "More",
  lower: "Fewer",
  years: false,
};
const card = (i: number, value: number): HigherLowerCard => ({
  id: `c${i}`,
  name: `Card ${i}`,
  detail: null,
  emoji: "🌍",
  value,
  year: 2024,
  source: "Test source",
});
/** A chain: 100, 200 (higher), 50 (lower), 400 (higher), 300 (lower)… */
const VALUES = [100, 200, 50, 400, 300, 600, 10, 900, 20, 800, 30, 700, 40, 500, 60, 1000];
const chain: HigherLowerRound[] = VALUES.slice(1).map((v, i) => ({
  id: `c${i + 1}`,
  metric,
  a: card(i, VALUES[i]!),
  b: card(i + 1, v),
}));
const answer = (s: State) =>
  s.rounds[s.round]!.b.value > s.rounds[s.round]!.a.value ? "higher" : "lower";
const wrong = (s: State) => (answer(s) === "higher" ? "lower" : "higher");

function setup(players: string[], settings: Partial<HigherLowerSettings> = {}): State {
  return game.setup({
    settings: { ...DEFAULT_HIGHER_LOWER_SETTINGS, ...settings },
    players: players.map((id) => ({ id, nickname: id.toUpperCase() })),
    content: chain.slice(0, settings.rounds ?? 10),
    seed: 1,
    now: T0,
  });
}

function act(s: State, id: string, pick: "higher" | "lower", at: number, ms = 1000): State {
  const action: HigherLowerAction = { type: "pick", round: s.round, pick, clientElapsedMs: ms };
  const result = game.onAction(game.tick(s, at), id, action, at);
  if (isRejection(result)) throw new Error(`${id}: ${result.rejected}`);
  return result;
}

/** Closes the reveal and opens the next round's picks. */
function next(s: State): State {
  const after = game.tick(s, s.revealEndsAt!);
  return after;
}

describe("Higher or Lower", () => {
  it("never sends the hidden value or its source before the reveal", () => {
    const s = setup(["ada", "bola"]);
    const view = game.viewFor(s, "ada");
    expect(view.stage.kind).toBe("pick");
    const json = JSON.stringify(view);
    expect(json).not.toContain('"value":200');
    expect(view.stage.kind === "pick" && view.stage.b).not.toHaveProperty("value");
    expect(view.stage.kind === "pick" && view.stage.b).not.toHaveProperty("source");
    expect(view.stage.kind === "pick" && view.stage.a.value).toBe(100);
  });

  it("in a deck of years, keeps the hidden card's year back too, since it is the answer", () => {
    const years = { ...metric, years: true };
    const dated = (i: number, y: number): HigherLowerCard => ({ ...card(i, y), year: y });
    const s = game.setup({
      settings: DEFAULT_HIGHER_LOWER_SETTINGS,
      players: [{ id: "ada", nickname: "ADA" }],
      content: [{ id: "c1", metric: years, a: dated(0, 1999), b: dated(1, 2016) }],
      seed: 1,
      now: T0,
    });
    const view = game.viewFor(s, "ada");
    expect(view.stage.kind).toBe("pick");
    expect(JSON.stringify(view)).not.toContain("2016");
    expect(view.stage.kind === "pick" && view.stage.b.year).toBeNull();
    // Elsewhere the hidden card keeps its year, which dates the figure.
    const other = game.viewFor(setup(["ada"]), "ada");
    expect(other.stage.kind === "pick" && other.stage.b.year).toBe(2024);
  });

  it("refuses picks before the clock, twice, or for another round", () => {
    let s = setup(["ada", "bola"]);
    const early = game.onAction(
      s,
      "ada",
      { type: "pick", round: 0, pick: "higher", clientElapsedMs: 0 },
      T0,
    );
    expect(isRejection(early)).toBe(true);
    const start = T0 + HIGHER_LOWER_COUNTDOWN_MS;
    s = act(s, "ada", "higher", start + 500);
    expect(
      isRejection(
        game.onAction(
          s,
          "ada",
          { type: "pick", round: 0, pick: "lower", clientElapsedMs: 1 },
          start + 600,
        ),
      ),
    ).toBe(true);
    expect(
      isRejection(
        game.onAction(
          s,
          "bola",
          { type: "pick", round: 3, pick: "lower", clientElapsedMs: 1 },
          start + 600,
        ),
      ),
    ).toBe(true);
  });

  it("scores a right pick by speed, reveals once everyone has picked, and chains the cards", () => {
    let s = setup(["ada", "bola"]);
    const start = T0 + HIGHER_LOWER_COUNTDOWN_MS;
    s = act(s, "ada", answer(s), start + 1000, 0);
    expect(s.phase).toBe("pick");
    s = act(s, "bola", wrong(s), start + 2000, 2000);
    expect(s.phase).toBe("reveal");
    const view = game.viewFor(s, "bola");
    expect(view.stage).toMatchObject({ kind: "reveal", answer: "higher", b: { value: 200 } });
    const picks = view.stage.kind === "reveal" ? view.stage.picks : [];
    expect(picks.find((p) => p.playerId === "ada")).toMatchObject({ correct: true });
    // Ada's tap was credited at the server's time less the network allowance, not 0ms.
    const ada = picks.find((p) => p.playerId === "ada")!;
    expect(ada.points).toBeGreaterThan(HIGHER_LOWER_POINTS_MIN);
    expect(ada.points).toBeLessThanOrEqual(HIGHER_LOWER_POINTS_MAX);
    expect(picks.find((p) => p.playerId === "bola")).toMatchObject({ correct: false, points: 0 });

    s = next(s);
    expect(s.round).toBe(1);
    const nextView = game.viewFor(s, "ada");
    expect(nextView.stage).toMatchObject({
      kind: "pick",
      a: { id: "c1", value: 200 },
      fresh: false,
    });
    expect(nextView.stage.kind === "pick" && nextView.stage.startsAt).toBe(s.startsAt);
  });

  it("closes the picks at the deadline, a missed pick counting as wrong", () => {
    let s = setup(["ada", "bola"]);
    s = act(s, "ada", answer(s), T0 + HIGHER_LOWER_COUNTDOWN_MS + 500);
    s = game.tick(s, game.nextWakeAt(s)!);
    expect(s.phase).toBe("reveal");
    expect(game.viewFor(s, "bola").myPick).toMatchObject({ pick: null, correct: false });
    expect(game.nextWakeAt(s)).toBe(s.revealEndsAt);
  });

  it("pays a streak bonus with friends from the third right pick in a row, and a wrong pick breaks it", () => {
    let s = setup(["ada", "bola"]);
    const bonuses: number[] = [];
    for (let r = 0; r < 4; r++) {
      const at = s.startsAt + 500;
      s = act(s, "ada", answer(s), at);
      s = act(s, "bola", r === 3 ? wrong(s) : answer(s), at);
      bonuses.push(game.viewFor(s, "ada").myPick!.bonus);
      s = next(s);
    }
    expect(bonuses).toEqual([0, 0, HIGHER_LOWER_STREAK_STEP, 2 * HIGHER_LOWER_STREAK_STEP]);
    const bola = game.viewFor(s, "bola").me!;
    expect(bola).toMatchObject({ streak: 0, bestStreak: 3, out: false });
    // Classic with friends: still in.
    expect(game.viewFor(s, "bola").stage.kind).toBe("pick");
  });

  it("alone, plays one life: the first wrong pick ends the game", () => {
    let s = setup(["ada"], { rounds: 10 });
    expect(game.viewFor(s, "ada")).toMatchObject({ solo: true, oneLife: true, rounds: null });
    for (let r = 0; r < 3; r++) {
      s = act(s, "ada", answer(s), s.startsAt + 300);
      expect(game.viewFor(s, "ada").myPick?.bonus).toBe(0);
      s = next(s);
    }
    s = act(s, "ada", wrong(s), s.startsAt + 300);
    expect(game.viewFor(s, "ada").stage).toMatchObject({ kind: "reveal", picks: [{ out: true }] });
    s = next(s);
    expect(game.isFinished(s)).toBe(true);
    const summary = game.summarize(s);
    expect(summary).toMatchObject({ mode: "solo", players: [{ playerId: "ada", correct: 3 }] });
    expect(game.viewFor(s, "ada").me?.bestStreak).toBe(3);
  });

  it("Elimination puts out wrong picks, keeps everyone when nobody is right, and ends with one left", () => {
    expect(
      game.playersNeeded?.({ ...DEFAULT_HIGHER_LOWER_SETTINGS, mode: "elimination" })?.min,
    ).toBe(2);
    let s = setup(["ada", "bola", "chidi"], { mode: "elimination" });
    // Nobody right: nobody out.
    let at = s.startsAt + 300;
    for (const id of ["ada", "bola", "chidi"]) s = act(s, id, wrong(s), at);
    expect(s.players.every((p) => p.outAt === null)).toBe(true);
    s = next(s);
    at = s.startsAt + 300;
    s = act(s, "ada", answer(s), at);
    s = act(s, "bola", answer(s), at);
    s = act(s, "chidi", wrong(s), at);
    s = next(s);
    expect(game.viewFor(s, "chidi").stage).toEqual({ kind: "watching", out: true });
    expect(
      isRejection(
        game.onAction(
          s,
          "chidi",
          { type: "pick", round: s.round, pick: "higher", clientElapsedMs: 1 },
          s.startsAt + 100,
        ),
      ),
    ).toBe(true);
    at = s.startsAt + 300;
    s = act(s, "ada", answer(s), at);
    s = act(s, "bola", wrong(s), at);
    s = next(s);
    expect(game.isFinished(s)).toBe(true);
    expect(game.summarize(s).players.map((p) => p.playerId)).toEqual(["ada", "bola", "chidi"]);
  });

  it("a newcomer to Elimination waits for the next game; one to Classic joins next round", () => {
    let s = setup(["ada", "bola"], { mode: "elimination" });
    s = game.onPlayerJoined(s, { id: "dayo", nickname: "DAYO" }, T0 + 5000);
    expect(game.viewFor(s, "dayo").stage).toEqual({ kind: "watching", out: false });
    expect(game.viewFor(s, "ada").standings.map((r) => r.playerId)).not.toContain("dayo");

    let c = setup(["ada", "bola"]);
    c = game.onPlayerJoined(c, { id: "dayo", nickname: "DAYO" }, c.startsAt + 100);
    expect(game.viewFor(c, "dayo").stage).toEqual({ kind: "queued" });
    c = act(c, "ada", answer(c), c.startsAt + 200);
    c = act(c, "bola", answer(c), c.startsAt + 200);
    c = next(c);
    expect(game.viewFor(c, "dayo").stage.kind).toBe("pick");
  });

  it("leaving closes the round on the others' picks, and the last one leaving ends it", () => {
    let s = setup(["ada", "bola"]);
    s = act(s, "ada", answer(s), s.startsAt + 200);
    s = game.onPlayerLeft(s, "bola", s.startsAt + 300);
    expect(s.phase).toBe("reveal");
    s = game.onPlayerJoined(s, { id: "bola", nickname: "BOLA" }, s.startsAt + 400);
    s = next(s);
    expect(game.viewFor(s, "bola").stage.kind).toBe("pick");
    s = game.onPlayerLeft(s, "ada", s.startsAt);
    s = game.onPlayerLeft(s, "bola", s.startsAt);
    expect(game.isFinished(s)).toBe(true);
  });

  it("the last rival leaving Elimination ends it", () => {
    let s = setup(["ada", "bola"], { mode: "elimination" });
    s = game.onPlayerLeft(s, "bola", s.startsAt);
    expect(game.isFinished(s)).toBe(true);
  });

  it("plays a set number of rounds with friends in Classic", () => {
    let s = setup(["ada", "bola"], { rounds: 10 });
    expect(game.viewFor(s, "ada").rounds).toBe(10);
    for (let r = 0; r < 10; r++) {
      s = game.tick(s, s.deadline);
      s = next(s);
    }
    expect(game.isFinished(s)).toBe(true);
    expect(HIGHER_LOWER_REVEAL_MS + HIGHER_LOWER_NEXT_MS).toBeGreaterThan(0);
  });

  it("asks the bank for a long chain when the game has no set length", () => {
    expect(game.contentNeeded(DEFAULT_HIGHER_LOWER_SETTINGS, 1)).toMatchObject({ count: 50 });
    expect(game.contentNeeded(DEFAULT_HIGHER_LOWER_SETTINGS, 3)).toMatchObject({ count: 10 });
  });

  it("formats values", () => {
    expect(formatHigherLowerValue(233_000_000, metric)).toBe("233 million");
    expect(formatHigherLowerValue(1_451_000_000, metric)).toBe("1.45 billion");
    expect(formatHigherLowerValue(34_000_000, metric)).toBe("34 million");
    expect(formatHigherLowerValue(100_000_000, metric)).toBe("100 million");
    expect(formatHigherLowerValue(8849, metric)).toBe("8,849");
    expect(formatHigherLowerValue(1992, { years: true })).toBe("1992");
  });
});
