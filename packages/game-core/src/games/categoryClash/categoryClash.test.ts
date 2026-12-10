import { describe, expect, it } from "vitest";
import {
  CATEGORY_CLASH_COUNTDOWN_MS,
  CATEGORY_CLASH_POINTS,
  CATEGORY_CLASH_RARE_BONUS,
  CATEGORY_CLASH_REVEAL_MS,
  CATEGORY_CLASH_UNIQUE_BONUS,
  categoryClashGame,
  firstLetter,
  type CategoryClashAction,
  type CategoryClashState,
  type CategoryClashView,
} from "./categoryClash";
import type { CategoryClashRound } from "./settings";

const T0 = 1_000_000;
const SECONDS = 30;

const ROUND: CategoryClashRound = {
  id: "category-clash-animals",
  prompt: "An animal",
  categoryId: "animals",
  letter: "B",
  answers: [
    { answer: "Bear", aliases: [], rare: false },
    { answer: "Baboon", aliases: [], rare: false },
    { answer: "Bison", aliases: [], rare: true },
    { answer: "Butterfly", aliases: [], rare: false },
  ],
};

function setup(ids: string[], rounds = 2): CategoryClashState {
  const s = categoryClashGame.setup({
    settings: { rounds: 5, seconds: SECONDS, pack: "mixed" },
    players: ids.map((id) => ({ id, nickname: id.toUpperCase() })),
    content: Array.from({ length: rounds }, () => ROUND),
    seed: 1,
    now: T0,
  });
  return categoryClashGame.tick(s, T0 + CATEGORY_CLASH_COUNTDOWN_MS);
}

function act(s: CategoryClashState, id: string, action: CategoryClashAction, now = T0 + 5000) {
  const result = categoryClashGame.onAction(s, id, action, now);
  if ("rejected" in result) throw new Error(result.rejected);
  return result;
}

const answer = (s: CategoryClashState, id: string, text: string) =>
  act(s, id, { type: "answer", round: s.round, text });
const view = (s: CategoryClashState, id: string) =>
  categoryClashGame.viewFor(s, id) as CategoryClashView;
const endAnswers = (s: CategoryClashState) => categoryClashGame.tick(s, s.endsAt);

describe("category clash", () => {
  it("counts down, then opens answers on the server's clock", () => {
    const s = setup(["ada"]);
    expect(s.phase).toBe("answer");
    expect(s.endsAt - s.startsAt).toBe(SECONDS * 1000);
    const stage = view(s, "ada").stage;
    expect(stage.kind === "answer" && stage.prompt).toBe("An animal");
    expect(stage.kind === "answer" && stage.letter).toBe("B");
  });

  it("only takes answers that really start with the letter, once each", () => {
    let s = setup(["ada"]);
    expect(() => answer(s, "ada", "Cat")).toThrow("start with B");
    s = answer(s, "ada", "The Bear");
    expect(() => answer(s, "ada", "bear")).toThrow("got that one");
    expect(firstLetter("The Bear")).toBe("b");
  });

  it("keeps everyone's answers hidden until the reveal", () => {
    let s = setup(["ada", "bo"]);
    s = answer(s, "ada", "Bison");
    const seen = JSON.stringify(view(s, "bo"));
    expect(seen).not.toContain("Bison");
    expect(seen).not.toContain("Baboon");
    const stage = view(s, "bo").stage;
    expect(stage.kind === "answer" && stage.counts.find((c) => c.playerId === "ada")?.count).toBe(
      1,
    );
  });

  it("scores Scattergories-style: repeats nothing, unique a bonus, rare extra", () => {
    let s = setup(["ada", "bo"]);
    s = answer(s, "ada", "Bear");
    s = answer(s, "bo", "bear");
    s = answer(s, "ada", "Bison");
    s = answer(s, "bo", "Baboon");
    s = endAnswers(s);
    expect(s.phase).toBe("reveal");
    const stage = view(s, "ada").stage;
    if (stage.kind !== "reveal") throw new Error(stage.kind);
    const ada = stage.results.find((r) => r.playerId === "ada")!;
    const bo = stage.results.find((r) => r.playerId === "bo")!;
    expect(ada.answers.find((a) => a.text === "Bear")).toMatchObject({
      status: "repeat",
      points: 0,
    });
    expect(ada.answers.find((a) => a.text === "Bison")).toMatchObject({
      status: "valid",
      rare: true,
      points: CATEGORY_CLASH_POINTS + CATEGORY_CLASH_UNIQUE_BONUS + CATEGORY_CLASH_RARE_BONUS,
    });
    expect(bo.points).toBe(CATEGORY_CLASH_POINTS + CATEGORY_CLASH_UNIQUE_BONUS);
    expect(stage.examples).toContain("Butterfly");
  });

  it("puts unlisted answers to the others' vote", () => {
    let s = setup(["ada", "bo", "cy"]);
    s = answer(s, "ada", "Bushbaby");
    s = answer(s, "bo", "Blobfish");
    s = endAnswers(s);
    expect(s.phase).toBe("vote");
    const stage = view(s, "ada").stage;
    if (stage.kind !== "vote") throw new Error(stage.kind);
    expect(stage.challenges.map((c) => [c.text, c.yours])).toEqual([
      ["Bushbaby", true],
      ["Blobfish", false],
    ]);
    expect(() => act(s, "ada", { type: "vote", round: 0, key: "bushbaby", accept: true })).toThrow(
      "own answer",
    );
    // Bushbaby: accepted by both others. Blobfish: one yes, one no, so it's out.
    s = act(s, "bo", { type: "vote", round: 0, key: "bushbaby", accept: true });
    s = act(s, "cy", { type: "vote", round: 0, key: "bushbaby", accept: true });
    s = act(s, "ada", { type: "vote", round: 0, key: "blobfish", accept: true });
    s = act(s, "cy", { type: "vote", round: 0, key: "blobfish", accept: false });
    // Everyone voted, so the reveal comes straight away.
    expect(s.phase).toBe("reveal");
    const reveal = view(s, "ada").stage;
    if (reveal.kind !== "reveal") throw new Error(reveal.kind);
    const ada = reveal.results.find((r) => r.playerId === "ada")!.answers[0]!;
    const bo = reveal.results.find((r) => r.playerId === "bo")!.answers[0]!;
    expect(ada).toMatchObject({ status: "valid", voted: true });
    expect(bo).toMatchObject({ status: "rejected", points: 0 });
  });

  it("solo: unlisted answers simply don't count, with no vote", () => {
    let s = setup(["ada"]);
    s = answer(s, "ada", "Bushbaby");
    s = answer(s, "ada", "Bear");
    s = endAnswers(s);
    expect(s.phase).toBe("reveal");
    const stage = view(s, "ada").stage;
    if (stage.kind !== "reveal") throw new Error(stage.kind);
    expect(stage.results[0]!.points).toBe(CATEGORY_CLASH_POINTS);
  });

  it("ends the answers early once everyone's done, and moves through every round", () => {
    let s = setup(["ada", "bo"]);
    s = act(s, "ada", { type: "done", round: 0 });
    expect(s.phase).toBe("answer");
    s = act(s, "bo", { type: "done", round: 0 });
    expect(s.phase).toBe("reveal");
    s = categoryClashGame.tick(s, s.endsAt);
    expect(s.round).toBe(1);
    s = categoryClashGame.tick(s, s.endsAt);
    s = endAnswers(s);
    s = categoryClashGame.tick(s, s.endsAt);
    expect(categoryClashGame.isFinished(s)).toBe(true);
    expect(view(s, "ada").stage.kind).toBe("done");
    expect(s.endsAt - s.startsAt).toBe(CATEGORY_CLASH_REVEAL_MS);
  });

  it("lets someone remove an answer they typed by mistake", () => {
    let s = setup(["ada"]);
    s = answer(s, "ada", "Bear");
    s = answer(s, "ada", "Baboon");
    s = act(s, "ada", { type: "remove", round: 0, index: 0 });
    const stage = view(s, "ada").stage;
    expect(stage.kind === "answer" && stage.mine).toEqual(["Baboon"]);
  });

  it("brings newcomers in next round, and the round goes on when someone leaves", () => {
    let s = setup(["ada", "bo"]);
    s = categoryClashGame.onPlayerJoined(s, { id: "cy", nickname: "CY" }, T0 + 4000);
    expect(view(s, "cy").stage.kind).toBe("queued");
    s = act(s, "ada", { type: "done", round: 0 });
    s = categoryClashGame.onPlayerLeft(s, "bo", T0 + 6000);
    expect(s.phase).toBe("reveal");
  });

  it("passes typed answers to the blocked-words check", () => {
    expect(categoryClashGame.typedText?.({ type: "answer", round: 0, text: " Hi " })).toBe("Hi");
    expect(categoryClashGame.typedText?.({ type: "done", round: 0 })).toBeNull();
  });
});
