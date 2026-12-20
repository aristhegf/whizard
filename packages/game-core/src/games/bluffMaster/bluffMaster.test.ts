import { describe, expect, it } from "vitest";
import { isRejection } from "../types";
import {
  BLUFF_COUNTDOWN_MS,
  BLUFF_FOOLED_POINTS,
  BLUFF_POINTS_MIN,
  bluffMasterGame as game,
  type BluffAction,
  type BluffState as State,
} from "./bluffMaster";
import { DEFAULT_BLUFF_SETTINGS, type BluffSet, type BluffSettings } from "./settings";

const T0 = 1_000_000;
const sets: BluffSet[] = Array.from({ length: 10 }, (_, i) => ({
  id: `bluff-body-${String(i + 1).padStart(3, "0")}`,
  topic: "body",
  truths: [
    { text: `Truth A ${i}.`, note: "Why A." },
    { text: `Truth B ${i}.`, note: "Why B." },
  ],
  lie: { text: `Lie ${i}.`, note: "What's really so." },
  source: "Test",
}));

function setup(players: string[], settings: Partial<BluffSettings> = {}): State {
  return game.setup({
    settings: { ...DEFAULT_BLUFF_SETTINGS, rounds: 5, ...settings },
    players: players.map((id) => ({ id, nickname: id.toUpperCase() })),
    content: sets.slice(0, 5),
    seed: 4,
    now: T0,
  });
}

function act(s: State, id: string, action: BluffAction, at: number): State {
  const result = game.onAction(game.tick(s, at), id, action, at);
  if (isRejection(result)) throw new Error(`${id}: ${result.rejected}`);
  return result;
}

const pick = (s: State, choice: number): BluffAction => ({
  type: "pick",
  round: s.round,
  choice,
  clientElapsedMs: 1000,
});
const lieOf = (s: State) => s.rounds[s.round]!.lie;
const truthOf = (s: State) => (lieOf(s) + 1) % 3;

describe("Bluff Master, Classic", () => {
  it("never shows the lie or the notes before the reveal", () => {
    const s = setup(["ada", "bola"]);
    const view = game.viewFor(s, "ada");
    expect(view.stage.kind).toBe("pick");
    expect(view.stage).not.toHaveProperty("lie");
    expect(view.stage).not.toHaveProperty("notes");
    expect(JSON.stringify(view)).not.toContain("What's really so");
    expect(view.stage.kind === "pick" && view.stage.myLie).toBeNull();
  });

  it("shuffles each set, so the lie isn't always in the same place", () => {
    const s = game.setup({
      settings: { ...DEFAULT_BLUFF_SETTINGS, rounds: 10 },
      players: [{ id: "ada", nickname: "ADA" }],
      content: sets,
      seed: 4,
      now: T0,
    });
    expect(new Set(s.rounds.map((r) => r.lie)).size).toBeGreaterThan(1);
    for (const r of s.rounds) expect(r.statements![r.lie]).toMatch(/^Lie/);
  });

  it("works alone: a right pick scores by speed, then the reveal explains every statement", () => {
    let s = setup(["ada"]);
    const start = T0 + BLUFF_COUNTDOWN_MS;
    expect(isRejection(game.onAction(s, "ada", pick(s, 0), T0))).toBe(true);
    s = act(s, "ada", pick(s, lieOf(s)), start + 1000);
    const view = game.viewFor(s, "ada");
    expect(view.stage).toMatchObject({ kind: "reveal", lie: lieOf(s), source: "Test" });
    expect(view.stage.kind === "reveal" && view.stage.notes).toHaveLength(3);
    expect(view.myPick!.points).toBeGreaterThan(BLUFF_POINTS_MIN);
    s = game.tick(s, s.revealEndsAt!);
    expect(s.round).toBe(1);
    // Run out the rest without picking.
    for (let r = 1; r < 5; r++) {
      s = game.tick(s, s.deadline);
      s = game.tick(s, s.revealEndsAt!);
    }
    expect(game.isFinished(s)).toBe(true);
    expect(game.summarize(s).players[0]).toMatchObject({ playerId: "ada", correct: 1 });
  });

  it("closes once everyone has picked, and refuses a second pick", () => {
    let s = setup(["ada", "bola"]);
    const at = T0 + BLUFF_COUNTDOWN_MS + 500;
    s = act(s, "ada", pick(s, truthOf(s)), at);
    expect(isRejection(game.onAction(s, "ada", pick(s, lieOf(s)), at))).toBe(true);
    expect(game.viewFor(s, "bola").stage).toMatchObject({ kind: "pick", picked: ["ada"] });
    s = act(s, "bola", pick(s, lieOf(s)), at);
    const reveal = game.viewFor(s, "ada").stage;
    expect(reveal.kind === "reveal" && reveal.votes.map((v) => v.correct)).toEqual([false, true]);
  });
});

describe("Bluff Master, Your Own", () => {
  const own = { mode: "own" as const, turnsEach: 1 as const };
  const write = (s: State): BluffAction => ({
    type: "write",
    round: s.round,
    truths: ["I have been to Kano.", "I can swim."],
    lie: "I once met the President.",
  });

  it("needs three players, and asks the bank for nothing", () => {
    expect(game.playersNeeded?.({ ...DEFAULT_BLUFF_SETTINGS, ...own })?.min).toBe(3);
    expect(game.contentNeeded({ ...DEFAULT_BLUFF_SETTINGS, ...own }, 3)).toBeNull();
  });

  it("checks the bluffer's typed text, and only the bluffer writes", () => {
    let s = setup(["ada", "bola", "chidi"], own);
    expect(game.typedText?.(write(s))).toContain("I once met the President.");
    expect(game.typedText?.(pick(s, 0))).toBeNull();
    const bluffer = s.rounds[0]!.blufferId!;
    const other = ["ada", "bola", "chidi"].find((id) => id !== bluffer)!;
    const at = T0 + BLUFF_COUNTDOWN_MS + 100;
    expect(isRejection(game.onAction(game.tick(s, at), other, write(s), at))).toBe(true);
    const same: BluffAction = { ...write(s), lie: "I can swim." } as BluffAction;
    expect(isRejection(game.onAction(game.tick(s, at), bluffer, same, at))).toBe(true);
    const tooLong = game.actionSchema.safeParse({ ...write(s), lie: "x".repeat(200) });
    expect(tooLong.success).toBe(false);
    s = act(s, bluffer, write(s), at);
    // The bluffer sees where their lie went; nobody else does.
    const mine = game.viewFor(s, bluffer).stage;
    expect(mine.kind === "pick" && mine.statements[mine.myLie!]).toBe("I once met the President.");
    expect(game.viewFor(s, other).stage).toMatchObject({ kind: "pick", myLie: null });
    expect(isRejection(game.onAction(s, bluffer, pick(s, 0), at + 10))).toBe(true);
  });

  it("scores the bluffer for everyone fooled, and voters for spotting the lie", () => {
    let s = setup(["ada", "bola", "chidi"], own);
    const bluffer = s.rounds[0]!.blufferId!;
    const [a, b] = ["ada", "bola", "chidi"].filter((id) => id !== bluffer);
    const at = T0 + BLUFF_COUNTDOWN_MS + 100;
    s = act(s, bluffer, write(s), at);
    s = act(s, a!, pick(s, truthOf(s)), at + 500);
    s = act(s, b!, pick(s, lieOf(s)), at + 500);
    const reveal = game.viewFor(s, a!).stage;
    expect(reveal).toMatchObject({ kind: "reveal", blufferPoints: BLUFF_FOOLED_POINTS });
    const standings = game.viewFor(s, a!).standings;
    expect(standings.find((r) => r.playerId === bluffer)).toMatchObject({
      points: BLUFF_FOOLED_POINTS,
      fooled: 1,
    });
    expect(standings.find((r) => r.playerId === b)!.spotted).toBe(1);
  });

  it("voids a turn the bluffer doesn't write in time, or leaves, and moves on", () => {
    let s = setup(["ada", "bola", "chidi"], own);
    s = game.tick(s, s.deadline);
    expect(game.viewFor(s, "ada").stage.kind).toBe("void");
    s = game.tick(s, s.revealEndsAt!);
    expect(s.round).toBe(1);
    const bluffer = s.rounds[1]!.blufferId!;
    s = game.onPlayerLeft(s, bluffer, s.startsAt + 10);
    expect(game.viewFor(s, s.players.find((p) => !p.left)!.id).stage.kind).toBe("void");
  });

  it("ends when fewer than two are left", () => {
    let s = setup(["ada", "bola", "chidi"], own);
    s = game.onPlayerLeft(s, "ada", T0);
    expect(game.isFinished(s)).toBe(false);
    s = game.onPlayerLeft(s, "bola", T0);
    expect(game.isFinished(s)).toBe(true);
  });

  it("gives everyone a turn, in an order from the seed", () => {
    const s = setup(["ada", "bola", "chidi"], { mode: "own", turnsEach: 2 });
    expect(s.rounds).toHaveLength(6);
    expect(new Set(s.rounds.slice(0, 3).map((r) => r.blufferId)).size).toBe(3);
  });
});
