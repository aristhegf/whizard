import { describe, expect, it } from "vitest";
import { gameModule, isGameId } from "../registry";
import { editDistance, nameMatches, normalizeName } from "./answers";
import {
  DEFAULT_WHOSE_EYES_SETTINGS,
  whoseEyesSettingsSchema,
  type WhoseEyesPerson,
  type WhoseEyesSettings,
} from "./settings";
import {
  WHOSE_EYES_INTRO_MS,
  WHOSE_EYES_MAX_TRIES,
  WHOSE_EYES_POINTS_MAX,
  WHOSE_EYES_POINTS_MIN,
  WHOSE_EYES_REVEAL_MS,
  whoseEyesGame,
  whoseEyesPoints,
  type WhoseEyesState,
  type WhoseEyesView,
} from "./whoseEyes";

const T0 = 1_000_000;
const CLASSIC: WhoseEyesSettings = {
  mode: "classic",
  topic: "nigerian-music",
  rounds: 5,
  answerSeconds: 10,
};
const SPEED: WhoseEyesSettings = { ...CLASSIC, mode: "speed" };
const ANSWER_MS = CLASSIC.answerSeconds * 1000;

const NAMES = [
  ["Burna Boy", "Burna", "Damini Ogulu"],
  ["Wizkid", "Ayodeji Balogun", "Starboy"],
  ["Davido", "David Adeleke", "OBO"],
  ["Tiwa Savage"],
  ["Yemi Alade"],
  ["Asake"],
];

const PEOPLE: WhoseEyesPerson[] = NAMES.map((answers, i) => ({
  id: `whose-eyes-${i}`,
  topic: "nigerian-music",
  name: answers[0]!,
  answers,
  eyes: `/eyes/${i}.webp`,
  photo: `/photo/${i}.webp`,
  credit: { author: "Someone", license: "CC BY 4.0", licenseUrl: "", source: "https://x" },
}));

function setup(ids = ["ada", "bo", "cy"], settings = CLASSIC): WhoseEyesState {
  return whoseEyesGame.setup({
    settings,
    players: ids.map((id) => ({ id, nickname: id.toUpperCase() })),
    content: PEOPLE,
    seed: 1,
    now: T0,
  });
}

const tick = (state: WhoseEyesState, now: number) => whoseEyesGame.tick(state, now);

/** A guess as the room runs it: a tick, then the action, throwing on a rejection. */
function guess(
  state: WhoseEyesState,
  playerId: string,
  text: string,
  now = state.answerStartsAt + 1000,
): WhoseEyesState {
  const result = whoseEyesGame.onAction(
    tick(state, now),
    playerId,
    { type: "guess", text, clientElapsedMs: now - state.answerStartsAt },
    now,
  );
  if ("rejected" in result) throw new Error(result.rejected);
  return result;
}

function rejection(state: WhoseEyesState, playerId: string, text: string, now: number) {
  const result = whoseEyesGame.onAction(
    tick(state, now),
    playerId,
    { type: "guess", text, clientElapsedMs: 0 },
    now,
  );
  return "rejected" in result ? result.rejected : "accepted";
}

const viewOf = (state: WhoseEyesState, playerId: string) =>
  whoseEyesGame.viewFor(state, playerId) as WhoseEyesView;

describe("name matching", () => {
  it("ignores case, accents, spaces and punctuation", () => {
    expect(normalizeName("  Kylian Mbappé! ")).toBe("kylianmbappe");
    expect(nameMatches("wiz kid", ["Wizkid"])).toBe(true);
    expect(nameMatches("BURNA-BOY", ["Burna Boy"])).toBe(true);
    expect(nameMatches("mbappe", ["Mbappé"])).toBe(true);
  });

  it("accepts any listed name: stage names, real names and nicknames", () => {
    expect(nameMatches("Damini Ogulu", NAMES[0]!)).toBe(true);
    expect(nameMatches("starboy", NAMES[1]!)).toBe(true);
  });

  it("lets small typos through in longer names, never in short ones", () => {
    expect(nameMatches("Davdio", ["Davido"])).toBe(true); // swapped letters
    expect(nameMatches("Tiwa Savag", ["Tiwa Savage"])).toBe(true);
    expect(nameMatches("Tiwa Svge", ["Tiwa Savage"])).toBe(true); // two typos, long name
    expect(nameMatches("Tiwa Sv", ["Tiwa Savage"])).toBe(false);
    expect(nameMatches("Obe", ["Obi"])).toBe(false);
    expect(nameMatches("OBO", ["OBO"])).toBe(true);
    expect(nameMatches("Davido", ["Burna Boy"])).toBe(false);
  });

  it("never matches an empty guess", () => {
    expect(nameMatches("!!!", ["Asake"])).toBe(false);
  });

  it("measures edits with neighbouring swaps as one", () => {
    expect(editDistance("abcd", "abdc")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("a", "abcdef", 2)).toBe(3);
  });
});

describe("whose eyes", () => {
  it("is registered, solo-friendly, and its default settings are valid", () => {
    expect(isGameId("whose-eyes")).toBe(true);
    expect(gameModule("whose-eyes").minPlayers).toBe(1);
    expect(whoseEyesSettingsSchema.parse(DEFAULT_WHOSE_EYES_SETTINGS)).toEqual(
      DEFAULT_WHOSE_EYES_SETTINGS,
    );
    expect(whoseEyesGame.contentNeeded(CLASSIC, 3)).toEqual({
      kind: "whose-eyes-people",
      topic: "nigerian-music",
      count: 5,
    });
  });

  it("opens with a get-ready, then the eyes, never the name or photo", () => {
    const state = setup();
    const intro = viewOf(state, "ada");
    expect(intro.stage.kind).toBe("intro");
    expect(rejection(state, "ada", "Burna Boy", T0 + 100)).toBe("Answers aren't open.");
    const open = tick(state, T0 + WHOSE_EYES_INTRO_MS);
    const view = viewOf(open, "ada");
    expect(view.stage).toMatchObject({ kind: "answer", eyes: "/eyes/0.webp" });
    const sent = JSON.stringify(view);
    expect(sent).not.toContain("Burna");
    expect(sent).not.toContain("/photo/0.webp");
  });

  it("scores by speed in Classic, everyone who names them", () => {
    let state = tick(setup(), T0 + WHOSE_EYES_INTRO_MS);
    state = guess(state, "ada", "burna boy", state.answerStartsAt);
    state = guess(state, "bo", "Damini Ogulu", state.answerStartsAt + ANSWER_MS / 2);
    // The round waits for cy.
    expect(state.phase).toBe("answer");
    expect(viewOf(state, "cy").stage).toMatchObject({ solved: ["ada", "bo"] });
    state = tick(state, state.answerEndsAt);
    expect(state.phase).toBe("reveal");
    const reveal = viewOf(state, "cy").stage;
    expect(reveal).toMatchObject({
      kind: "reveal",
      name: "Burna Boy",
      photo: "/photo/0.webp",
      firstId: "ada",
    });
    const points = Object.fromEntries(
      (reveal.kind === "reveal" ? reveal.results : []).map((r) => [r.playerId, r.points]),
    );
    expect(points).toEqual({ ada: WHOSE_EYES_POINTS_MAX, bo: 750, cy: 0 });
  });

  it("ends a Classic round early once everyone has it", () => {
    let state = tick(setup(["ada", "bo"]), T0 + WHOSE_EYES_INTRO_MS);
    state = guess(state, "ada", "Burna");
    state = guess(state, "bo", "Burna");
    expect(state.phase).toBe("reveal");
  });

  it("gives a Speed round to the first right answer and ends it there", () => {
    let state = tick(setup(["ada", "bo", "cy"], SPEED), T0 + WHOSE_EYES_INTRO_MS);
    state = guess(state, "ada", "Wizkid"); // wrong
    expect(state.phase).toBe("answer");
    state = guess(state, "bo", "Burna Boy", state.answerStartsAt + 2000);
    expect(state.phase).toBe("reveal");
    const reveal = viewOf(state, "ada").stage;
    expect(reveal.kind === "reveal" && reveal.firstId).toBe("bo");
    const me = viewOf(state, "bo").me!;
    expect(me.points).toBe(whoseEyesPoints(2000, ANSWER_MS));
    expect(me.firsts).toBe(1);
    expect(viewOf(state, "ada").me!.points).toBe(0);
  });

  it("allows a few wrong tries, then the player is out of the round", () => {
    let state = tick(setup(["ada", "bo"]), T0 + WHOSE_EYES_INTRO_MS);
    for (let i = 0; i < WHOSE_EYES_MAX_TRIES; i++) state = guess(state, "ada", `Nope ${i}`);
    expect(viewOf(state, "ada").mine).toMatchObject({ misses: ["Nope 0", "Nope 1", "Nope 2"] });
    expect(rejection(state, "ada", "Burna", state.answerStartsAt + 2000)).toBe(
      "You're out of tries for this one.",
    );
    expect(viewOf(state, "bo").stage).toMatchObject({ out: ["ada"] });
    // Bo still playing: the round goes on until bo is done.
    expect(state.phase).toBe("answer");
    state = guess(state, "bo", "Burna");
    expect(state.phase).toBe("reveal");
  });

  it("never sends a player's guesses to anyone else", () => {
    let state = tick(setup(["ada", "bo"]), T0 + WHOSE_EYES_INTRO_MS);
    state = guess(state, "ada", "Secret Wrong Name");
    expect(JSON.stringify(viewOf(state, "bo"))).not.toContain("Secret Wrong Name");
  });

  it("refuses a second answer once named", () => {
    let state = tick(setup(["ada", "bo"]), T0 + WHOSE_EYES_INTRO_MS);
    state = guess(state, "ada", "Burna");
    expect(rejection(state, "ada", "Burna", state.answerStartsAt + 2000)).toBe(
      "You've already got this one.",
    );
  });

  it("plays every round, then finishes with standings", () => {
    let state = setup(["ada"], { ...CLASSIC, rounds: 5 });
    for (let round = 0; round < 5; round++) {
      state = tick(state, state.answerStartsAt);
      state = guess(state, "ada", NAMES[round]![0]!, state.answerStartsAt + 500);
      expect(state.phase).toBe("reveal");
      state = tick(state, state.revealEndsAt!);
    }
    expect(whoseEyesGame.isFinished(state)).toBe(true);
    expect(viewOf(state, "ada").stage.kind).toBe("done");
    const summary = whoseEyesGame.summarize(state);
    expect(summary).toMatchObject({ category: "nigerian-music", mode: "classic", rounds: 5 });
    expect(summary.players[0]).toMatchObject({ playerId: "ada", correct: 5, bestMs: 500 });
  });

  it("reveals for the set time, and times out a round nobody names", () => {
    let state = tick(setup(), T0 + WHOSE_EYES_INTRO_MS);
    state = tick(state, state.answerEndsAt);
    expect(state.revealEndsAt).toBe(state.answerEndsAt + WHOSE_EYES_REVEAL_MS);
    const reveal = viewOf(state, "ada").stage;
    expect(reveal.kind === "reveal" && reveal.firstId).toBeNull();
    expect(viewOf(state, "ada").me!.points).toBe(0);
  });

  it("brings late joiners in from the next round", () => {
    let state = tick(setup(["ada"]), T0 + WHOSE_EYES_INTRO_MS);
    state = whoseEyesGame.onPlayerJoined(state, { id: "bo", nickname: "BO" }, state.answerStartsAt);
    expect(viewOf(state, "bo").stage).toMatchObject({ role: "spectator" });
    expect(rejection(state, "bo", "Burna", state.answerStartsAt + 1000)).toBe(
      "You're in from the next round.",
    );
    state = guess(state, "ada", "Burna");
    state = tick(state, state.revealEndsAt!);
    expect(viewOf(state, "bo").stage).toMatchObject({ role: "player" });
  });

  it("ends a round when the last player still guessing leaves", () => {
    let state = tick(setup(["ada", "bo"]), T0 + WHOSE_EYES_INTRO_MS);
    state = guess(state, "ada", "Burna");
    state = whoseEyesGame.onPlayerLeft(state, "bo", state.answerStartsAt + 2000);
    expect(state.phase).toBe("reveal");
    state = whoseEyesGame.onPlayerLeft(state, "ada", state.answerStartsAt + 3000);
    expect(whoseEyesGame.isFinished(state)).toBe(true);
  });

  it("scores between the floor and the top", () => {
    expect(whoseEyesPoints(0, ANSWER_MS)).toBe(WHOSE_EYES_POINTS_MAX);
    expect(whoseEyesPoints(ANSWER_MS, ANSWER_MS)).toBe(WHOSE_EYES_POINTS_MIN);
    expect(whoseEyesPoints(ANSWER_MS * 2, ANSWER_MS)).toBe(WHOSE_EYES_POINTS_MIN);
  });
});
