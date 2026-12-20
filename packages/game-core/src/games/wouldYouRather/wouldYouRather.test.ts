import { describe, expect, it } from "vitest";
import { isRejection } from "../types";
import {
  DEFAULT_WOULD_YOU_RATHER_SETTINGS,
  type WouldYouRatherPrompt,
  type WouldYouRatherSettings,
} from "./settings";
import {
  WOULD_YOU_RATHER_COUNTDOWN_MS,
  WOULD_YOU_RATHER_MAJORITY_POINTS,
  WOULD_YOU_RATHER_REVEAL_MS,
  WOULD_YOU_RATHER_SPLIT_POINTS,
  wouldYouRatherGame,
} from "./wouldYouRather";

const T0 = 10_000;
const PROMPTS: WouldYouRatherPrompt[] = [
  {
    id: "wyr-classic-001",
    pack: "classic",
    a: "Always speak in rhymes",
    b: "Always sing instead of talking",
  },
  {
    id: "wyr-classic-002",
    pack: "classic",
    a: "Never use a phone again",
    b: "Never watch TV or movies again",
  },
  { id: "wyr-classic-003", pack: "classic", a: "Fly at walking speed", b: "Run at 100 km/h" },
];

const PLAYERS = [
  { id: "p1", nickname: "Ada" },
  { id: "p2", nickname: "Tolu" },
  { id: "p3", nickname: "Zainab" },
];

const settings: WouldYouRatherSettings = {
  ...DEFAULT_WOULD_YOU_RATHER_SETTINGS,
  rounds: 5,
  voteSeconds: 15,
};

describe("wouldYouRatherGame", () => {
  it("runs countdown, closes vote early when all vote, scores majority, and finishes", () => {
    let state = wouldYouRatherGame.setup({
      settings,
      content: PROMPTS.slice(0, 2),
      players: PLAYERS,
      seed: 1,
      now: T0,
    });
    expect(wouldYouRatherGame.viewFor(state, "p1").stage.kind).toBe("countdown");

    // Advance into round 1 vote.
    const tVote1 = T0 + WOULD_YOU_RATHER_COUNTDOWN_MS;
    state = wouldYouRatherGame.tick(state, tVote1);
    const v1 = wouldYouRatherGame.viewFor(state, "p1");
    expect(v1.stage.kind).toBe("vote");
    expect(v1.canVote).toBe(true);

    // 2 vote A, 1 votes B -> closes immediately into reveal.
    let res = wouldYouRatherGame.onAction(state, "p1", { type: "vote", side: "a" }, tVote1 + 100);
    expect(isRejection(res)).toBe(false);
    state = res as typeof state;
    res = wouldYouRatherGame.onAction(state, "p2", { type: "vote", side: "a" }, tVote1 + 200);
    state = res as typeof state;
    res = wouldYouRatherGame.onAction(state, "p3", { type: "vote", side: "b" }, tVote1 + 300);
    state = res as typeof state;

    const rev1 = wouldYouRatherGame.viewFor(state, "p1");
    expect(rev1.stage.kind).toBe("reveal");
    if (rev1.stage.kind === "reveal") {
      expect(rev1.stage.majority).toBe("a");
      expect(rev1.stage.countA).toBe(2);
      expect(rev1.stage.countB).toBe(1);
      expect(rev1.stage.percentA).toBe(67);
      expect(rev1.stage.votersA).toEqual(["p1", "p2"]);
      expect(rev1.stage.votersB).toEqual(["p3"]);
    }
    expect(rev1.myPoints).toBe(WOULD_YOU_RATHER_MAJORITY_POINTS);
    expect(wouldYouRatherGame.viewFor(state, "p3").myPoints).toBe(0);

    // Move to round 2 and play to completion.
    const tVote2 = tVote1 + 300 + WOULD_YOU_RATHER_REVEAL_MS;
    state = wouldYouRatherGame.tick(state, tVote2);
    expect(wouldYouRatherGame.viewFor(state, "p1").stage.kind).toBe("vote");

    state = wouldYouRatherGame.onAction(
      state,
      "p1",
      { type: "vote", side: "b" },
      tVote2 + 100,
    ) as typeof state;
    state = wouldYouRatherGame.onAction(
      state,
      "p2",
      { type: "vote", side: "b" },
      tVote2 + 200,
    ) as typeof state;
    state = wouldYouRatherGame.onAction(
      state,
      "p3",
      { type: "vote", side: "b" },
      tVote2 + 300,
    ) as typeof state;
    expect(wouldYouRatherGame.viewFor(state, "p1").stage.kind).toBe("reveal");

    state = wouldYouRatherGame.tick(state, tVote2 + 300 + WOULD_YOU_RATHER_REVEAL_MS);
    expect(wouldYouRatherGame.isFinished(state)).toBe(true);
    const done = wouldYouRatherGame.viewFor(state, "p1");
    expect(done.stage.kind).toBe("done");
    expect(done.history).toHaveLength(2);
    expect(done.standings[0]!.points).toBe(200);
    expect(done.standings[1]!.rank).toBe(1); // p1 & p2 tied for 1st
    expect(done.standings[2]!.rank).toBe(3); // p3 in 3rd
  });

  it("awards Split Mind bonus on an exact 50/50 tie and respects anonymousVotes", () => {
    const anon: WouldYouRatherSettings = { ...settings, anonymousVotes: true };
    let state = wouldYouRatherGame.setup({
      settings: anon,
      content: PROMPTS.slice(0, 1),
      players: PLAYERS.slice(0, 2),
      seed: 1,
      now: T0,
    });
    const tVote = T0 + WOULD_YOU_RATHER_COUNTDOWN_MS;
    state = wouldYouRatherGame.tick(state, tVote);
    state = wouldYouRatherGame.onAction(
      state,
      "p1",
      { type: "vote", side: "a" },
      tVote + 100,
    ) as typeof state;
    state = wouldYouRatherGame.onAction(
      state,
      "p2",
      { type: "vote", side: "b" },
      tVote + 200,
    ) as typeof state;

    const rev = wouldYouRatherGame.viewFor(state, "p1");
    expect(rev.stage.kind).toBe("reveal");
    if (rev.stage.kind === "reveal") {
      expect(rev.stage.majority).toBe("tie");
      expect(rev.stage.percentA).toBe(50);
      expect(rev.stage.percentB).toBe(50);
      expect(rev.stage.votersA).toBeNull();
      expect(rev.stage.votersB).toBeNull();
      expect(rev.stage.pointsAwarded).toBe(WOULD_YOU_RATHER_SPLIT_POINTS);
    }
    expect(rev.myPoints).toBe(WOULD_YOU_RATHER_SPLIT_POINTS);
  });

  it("queues late joiners until the next round", () => {
    let state = wouldYouRatherGame.setup({
      settings,
      content: PROMPTS.slice(0, 2),
      players: PLAYERS.slice(0, 2),
      seed: 1,
      now: T0,
    });
    const tVote = T0 + WOULD_YOU_RATHER_COUNTDOWN_MS;
    state = wouldYouRatherGame.tick(state, tVote);
    state = wouldYouRatherGame.onPlayerJoined(state, { id: "p3", nickname: "Zainab" }, tVote + 50);

    const lateView = wouldYouRatherGame.viewFor(state, "p3");
    expect(lateView.status).toBe("queued");
    expect(lateView.canVote).toBe(false);
    expect(
      isRejection(
        wouldYouRatherGame.onAction(state, "p3", { type: "vote", side: "a" }, tVote + 60),
      ),
    ).toBe(true);
  });
});
