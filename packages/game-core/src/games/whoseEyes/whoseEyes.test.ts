import { describe, expect, it } from "vitest";
import { gameModule, isGameId } from "../registry";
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
  matchesWhoseEyesAnswer,
  whoseEyesGame,
  whoseEyesPoints,
  type WhoseEyesState,
  type WhoseEyesView,
} from "./whoseEyes";

const T0 = 1_000_000;
const CLASSIC: WhoseEyesSettings = {
  mode: "classic",
  categories: ["nigerian-music"],
  difficulty: "auto",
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

describe("typed names", () => {
  it("ignores case, accents, spaces and punctuation", () => {
    expect(matchesWhoseEyesAnswer("wiz kid", ["Wizkid"])).toBe(true);
    expect(matchesWhoseEyesAnswer("BURNA-BOY", ["Burna Boy"])).toBe(true);
    expect(matchesWhoseEyesAnswer("mbappe", ["Mbappé"])).toBe(true);
  });

  it("accepts any listed name: stage names, real names and nicknames", () => {
    expect(matchesWhoseEyesAnswer("Damini Ogulu", NAMES[0]!)).toBe(true);
    expect(matchesWhoseEyesAnswer("starboy", NAMES[1]!)).toBe(true);
  });

  it("never matches an empty guess", () => {
    expect(matchesWhoseEyesAnswer("!!!", ["Asake"])).toBe(false);
  });

  it("accepts any substantive name included in a person's name or nicknames", () => {
    const diddy = ["P Diddy", "Sean Combs III", "Diddy"];
    expect(matchesWhoseEyesAnswer("Combs", diddy)).toBe(true);
    expect(matchesWhoseEyesAnswer("Diddy", diddy)).toBe(true);
    expect(matchesWhoseEyesAnswer("Sean", diddy)).toBe(true);
    expect(matchesWhoseEyesAnswer("Sean Combs", diddy)).toBe(true);
    expect(matchesWhoseEyesAnswer("seancombs", diddy)).toBe(true);
    expect(matchesWhoseEyesAnswer("Ogulu", NAMES[0]!)).toBe(true); // Burna Boy -> Damini Ogulu
    expect(matchesWhoseEyesAnswer("Balogun", NAMES[1]!)).toBe(true); // Wizkid -> Ayodeji Balogun
    expect(matchesWhoseEyesAnswer("Savage", NAMES[3]!)).toBe(true); // Tiwa Savage
    expect(matchesWhoseEyesAnswer("Tiwa", NAMES[3]!)).toBe(true);
    // Still works even if "Diddy" is only inside "P Diddy".
    expect(matchesWhoseEyesAnswer("Diddy", ["P Diddy", "Sean Combs III"])).toBe(true);
    // Refuses bare initials, titles, Roman numerals, generic filler words, and wrong names.
    expect(matchesWhoseEyesAnswer("P", diddy)).toBe(false);
    expect(matchesWhoseEyesAnswer("III", diddy)).toBe(false);
    expect(matchesWhoseEyesAnswer("Boy", ["Burna Boy"])).toBe(false);
    expect(matchesWhoseEyesAnswer("Mr", ["Asake", "Mr Money"])).toBe(false);
    expect(matchesWhoseEyesAnswer("Money", ["Asake", "Mr Money"])).toBe(true);
    expect(matchesWhoseEyesAnswer("Sean Williams", diddy)).toBe(false);
    expect(matchesWhoseEyesAnswer("Tiwa Sv", ["Tiwa Savage"])).toBe(false);
    expect(matchesWhoseEyesAnswer("mb", diddy)).toBe(false);
  });

  it("forgives no spelling mistakes, only capitals, accents, punctuation and spaces", () => {
    const durant = ["Kevin Durant", "Kevin", "KD"];
    expect(matchesWhoseEyesAnswer("Devin", durant)).toBe(false);
    expect(matchesWhoseEyesAnswer("Kevn Durant", durant)).toBe(false);
    expect(matchesWhoseEyesAnswer("Kevin Durnat", durant)).toBe(false);
    expect(matchesWhoseEyesAnswer("kevindurent", durant)).toBe(false);
    expect(matchesWhoseEyesAnswer("Combz", ["Sean Combs"])).toBe(false);
    expect(matchesWhoseEyesAnswer(" KEVIN  durant!", durant)).toBe(true);
    expect(matchesWhoseEyesAnswer("kd", durant)).toBe(true);
    expect(matchesWhoseEyesAnswer("kevindurant", durant)).toBe(true);
    expect(matchesWhoseEyesAnswer("durant", durant)).toBe(true);
    expect(matchesWhoseEyesAnswer("mbappe", ["Kylian Mbappé"])).toBe(true);
    expect(matchesWhoseEyesAnswer("!!!", durant)).toBe(false);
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
      categories: ["nigerian-music"],
      difficulty: "auto",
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
    state = guess(state, "bo", "Ogulu");
    expect(state.phase).toBe("reveal");
    expect(viewOf(state, "bo").me!.correct).toBe(1);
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

  it("moves on from the reveal once everyone still here has skipped it", () => {
    let state = tick(setup(["ada", "bo", "cy"]), T0 + WHOSE_EYES_INTRO_MS);
    state = tick(state, state.answerEndsAt);
    const at = state.answerEndsAt + 1000;
    const skip = (id: string, round = 0) => {
      const result = whoseEyesGame.onAction(state, id, { type: "skip", round }, at);
      if ("rejected" in result) throw new Error(result.rejected);
      state = result;
    };
    skip("ada");
    skip("ada");
    expect(viewOf(state, "bo").stage).toMatchObject({ kind: "reveal", skipped: ["ada"] });
    state = whoseEyesGame.onPlayerLeft(state, "cy", at);
    expect(state.phase).toBe("reveal");
    skip("bo");
    expect(viewOf(state, "ada").stage).toMatchObject({ kind: "answer", round: 1, startsAt: at });
    // A late one for the round before does nothing, now or at the next reveal.
    skip("ada", 0);
    state = tick(state, state.answerEndsAt);
    skip("ada", 0);
    expect(viewOf(state, "ada").stage).toMatchObject({ kind: "reveal", round: 1, skipped: [] });
  });

  it("moves on when the only one who hasn't skipped leaves, and to the results after the last", () => {
    let state = tick(setup(["ada", "bo"], { ...CLASSIC, rounds: 5 }), T0 + WHOSE_EYES_INTRO_MS);
    for (let round = 0; round < 5; round++) {
      state = tick(state, state.answerEndsAt);
      state = whoseEyesGame.onAction(
        state,
        "ada",
        { type: "skip", round },
        state.answerEndsAt + 10,
      ) as WhoseEyesState;
      if (round === 0) {
        state = whoseEyesGame.onPlayerLeft(state, "bo", state.answerEndsAt + 20);
        expect(state.phase).toBe("answer");
      }
    }
    expect(whoseEyesGame.isFinished(state)).toBe(true);
  });

  it("shows every face, and how each went, once the game is over", () => {
    let state = setup(["ada"], { ...CLASSIC, rounds: 5 });
    for (let round = 0; round < 5; round++) {
      state = tick(state, state.answerStartsAt);
      if (round % 2 === 0)
        state = guess(state, "ada", NAMES[round]![0]!, state.answerStartsAt + 500);
      else state = tick(state, state.answerEndsAt);
      state = tick(state, state.revealEndsAt!);
    }
    expect(whoseEyesGame.isFinished(state)).toBe(true);
    const { recap } = viewOf(state, "ada");
    expect(recap).toHaveLength(5);
    expect(recap![0]).toMatchObject({ name: "Burna Boy", photo: "/photo/0.webp" });
    expect(recap!.map((r) => r.mine?.correct)).toEqual([true, false, true, false, true]);
    // Nothing until then.
    expect(viewOf(setup(), "ada").recap).toBeNull();
  });

  it("drops the old choice of when to show the faces from rooms that saved one", () => {
    const saved = { ...DEFAULT_WHOSE_EYES_SETTINGS, reveal: "end" };
    expect(whoseEyesSettingsSchema.parse(saved)).toEqual(DEFAULT_WHOSE_EYES_SETTINGS);
  });

  it("is on Auto unless categories are picked, each only once", () => {
    expect(DEFAULT_WHOSE_EYES_SETTINGS.categories).toEqual([]);
    const picked = { ...CLASSIC, categories: ["football", "gospel-stars", "football"] };
    expect(whoseEyesSettingsSchema.parse(picked).categories).toEqual(["football", "gospel-stars"]);
    expect(whoseEyesSettingsSchema.safeParse({ ...CLASSIC, categories: ["No!"] }).success).toBe(
      false,
    );
    const mixed = tick(setup(["ada"], picked), T0 + WHOSE_EYES_INTRO_MS);
    expect(whoseEyesGame.summarize(mixed).category).toBe("mixed");
    // The hint is the category of whoever is showing.
    expect(viewOf(mixed, "ada").stage).toMatchObject({ category: "nigerian-music" });
  });

  it("carries on with the one topic of a room set up before there could be several", () => {
    const { categories, difficulty, ...rest } = CLASSIC;
    void [categories, difficulty];
    const older = { ...rest, topic: "football" };
    expect(whoseEyesSettingsSchema.parse(older).categories).toEqual(["football"]);
    // Nor were there difficulties, so it plays as Auto.
    expect(whoseEyesSettingsSchema.parse(older).difficulty).toBe("auto");
    expect(whoseEyesGame.contentNeeded(older as unknown as WhoseEyesSettings, 1)).toMatchObject({
      categories: ["football"],
      difficulty: "auto",
    });
  });

  it("scores between the floor and the top", () => {
    expect(whoseEyesPoints(0, ANSWER_MS)).toBe(WHOSE_EYES_POINTS_MAX);
    expect(whoseEyesPoints(ANSWER_MS, ANSWER_MS)).toBe(WHOSE_EYES_POINTS_MIN);
    expect(whoseEyesPoints(ANSWER_MS * 2, ANSWER_MS)).toBe(WHOSE_EYES_POINTS_MIN);
  });
});
