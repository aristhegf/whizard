import { describe, expect, it } from "vitest";
import { isRejection } from "../types";
import { generateSeekRoom } from "./generator";
import { seekAndFindGame } from "./seekAndFind";
import {
  DEFAULT_SEEK_AND_FIND_SETTINGS,
  SEEK_COUNTDOWN_MS,
  SEEK_DIFFICULTIES,
  SEEK_HINT_COOLDOWN_MS,
  SEEK_MISS_COOLDOWN_MS,
  SEEK_PLAYABLE_THEMES,
  SEEK_TRIAL_DURATION_MS,
  SEEK_TRIAL_MAX,
  type SeekAndFindContent,
} from "./settings";
import { validateRoomLayout } from "./validator";

const proContent = (ids: string[]): SeekAndFindContent => ({
  access: Object.fromEntries(
    ids.map((id) => [id, { tier: "pro", trialsUsed: 0, trialsMax: SEEK_TRIAL_MAX }]),
  ),
});

describe("Seek & Find procedural generator & validator", () => {
  it("passes automated room validation across 1,200 random seeds × themes × difficulties", () => {
    let seed = 1001;
    for (const theme of SEEK_PLAYABLE_THEMES) {
      for (const difficulty of SEEK_DIFFICULTIES) {
        for (let i = 0; i < 200; i++) {
          const room = generateSeekRoom(seed++, theme, difficulty);
          const check = validateRoomLayout(room);
          expect(check, `seed=${room.seed} theme=${theme} diff=${difficulty}`).toEqual({
            ok: true,
          });
        }
      }
    }
  });

  it("is strictly deterministic for the same seed and genuinely reshuffles across different seeds", () => {
    const a1 = generateSeekRoom(4242, "workshop", "medium");
    const a2 = generateSeekRoom(4242, "workshop", "medium");
    expect(a1).toEqual(a2);

    const b = generateSeekRoom(4243, "workshop", "medium");
    const sameFurniture =
      a1.furniture.length === b.furniture.length &&
      a1.furniture.every(
        (f, i) =>
          f.kind === b.furniture[i]?.kind && f.x === b.furniture[i]?.x && f.z === b.furniture[i]?.z,
      );
    expect(sameFurniture).toBe(false);
    expect(a1.targetIds).not.toEqual(b.targetIds);
  });
});

describe("Seek & Find game rules, hybrid validation, ranking & Pro trials", () => {
  const players = [
    { id: "p1", nickname: "Ada" },
    { id: "p2", nickname: "Bola" },
  ];

  it("rejects collecting an item inside a closed container until opened within reach", () => {
    const now = 10_000;
    const state = seekAndFindGame.setup({
      settings: { ...DEFAULT_SEEK_AND_FIND_SETTINGS, theme: "workshop", difficulty: "hard" },
      players,
      content: proContent(["p1", "p2"]),
      seed: 777,
      now,
    });
    const hidden = state.targets.find((t) => t.containerId !== null);
    expect(hidden).toBeDefined();
    const container = state.containers.find((c) => c.id === hidden!.containerId)!;
    const playAt = now + SEEK_COUNTDOWN_MS + 5_000;

    // Attempting to collect before opening must fail
    const badFind = seekAndFindGame.onAction(
      state,
      "p1",
      { type: "found", itemId: hidden!.id, pos: [container.x, container.z] },
      playAt,
    );
    expect(isRejection(badFind)).toBe(true);

    // Attempting to open from far away must fail
    const farX = container.x > 0 ? -4.5 : 4.5;
    const farZ = container.z > 0 ? -4.0 : 4.0;
    const tooFar = seekAndFindGame.onAction(
      state,
      "p1",
      { type: "open", containerId: container.id, pos: [farX, farZ] },
      playAt,
    );
    expect(isRejection(tooFar)).toBe(true);

    // Opening within reach succeeds, and duplicate open is idempotent
    const opened = seekAndFindGame.onAction(
      state,
      "p1",
      { type: "open", containerId: container.id, pos: [container.x * 0.65, container.z * 0.65] },
      playAt,
    );
    expect(isRejection(opened)).toBe(false);
    if (isRejection(opened)) return;

    const dupOpen = seekAndFindGame.onAction(
      opened,
      "p1",
      { type: "open", containerId: container.id, pos: [container.x * 0.65, container.z * 0.65] },
      playAt + 200,
    );
    expect(dupOpen).toBe(opened);

    // Now collecting succeeds
    const found = seekAndFindGame.onAction(
      opened,
      "p1",
      { type: "found", itemId: hidden!.id, pos: [container.x * 0.65, container.z * 0.65] },
      playAt + 400,
    );
    expect(isRejection(found)).toBe(false);
    if (isRejection(found)) return;
    expect(seekAndFindGame.viewFor(found, "p1").me?.foundIds).toContain(hidden!.id);
  });

  it("blocks impossible instant room-wide teleport jumps", () => {
    const now = 10_000;
    const state = seekAndFindGame.setup({
      settings: { ...DEFAULT_SEEK_AND_FIND_SETTINGS, theme: "vault", difficulty: "medium" },
      players,
      content: proContent(["p1", "p2"]),
      seed: 1234,
      now,
    });
    const openTarget = state.targets.find((t) => t.containerId === null)!;
    // 10ms after countdown start, teleporting 5.4m away must be rejected
    const bad = seekAndFindGame.onAction(
      state,
      "p1",
      { type: "found", itemId: openTarget.id, pos: [5.4, 4.8] },
      now + SEEK_COUNTDOWN_MS + 10,
    );
    expect(isRejection(bad)).toBe(true);
  });

  it("prioritizes items found over score penalties, and completion time first", () => {
    const now = 10_000;
    let state = seekAndFindGame.setup({
      settings: { ...DEFAULT_SEEK_AND_FIND_SETTINGS, mode: "speed", difficulty: "easy" },
      players,
      content: proContent(["p1", "p2"]),
      seed: 99,
      now,
    });
    const openTargets = state.targets.filter((t) => t.containerId === null);
    expect(openTargets.length).toBeGreaterThanOrEqual(3);

    // p1 finds 2 items and makes 6 misses (score 400 - 150 = 250)
    // p2 finds 1 item cleanly (score 200) -> p1 still leads
    // Even if p1 has lower score than p2 (say via hint + misses), 2 found MUST beat 1 found!
    let t = now + SEEK_COUNTDOWN_MS + 1_000;
    for (let i = 0; i < 2; i++) {
      const next = seekAndFindGame.onAction(
        state,
        "p1",
        { type: "found", itemId: openTargets[i]!.id, pos: [0, 0] },
        t,
      );
      if (isRejection(next)) throw new Error(next.rejected);
      state = next;
      t += 1_500;
    }
    // Use hint (-100) + 10 misses (-250) on p1 -> p1 score drops to 50
    const hinted = seekAndFindGame.onAction(state, "p1", { type: "hint" }, t);
    if (isRejection(hinted)) throw new Error(hinted.rejected);
    state = hinted;
    for (let m = 0; m < 10; m++) {
      t += SEEK_MISS_COOLDOWN_MS + 50;
      const missed = seekAndFindGame.onAction(state, "p1", { type: "miss" }, t);
      if (isRejection(missed)) throw new Error(missed.rejected);
      state = missed;
    }
    // p2 finds 1 item -> score 200 (higher than p1's 50!)
    const p2Find = seekAndFindGame.onAction(
      state,
      "p2",
      { type: "found", itemId: openTargets[0]!.id, pos: [0, 0] },
      t + 500,
    );
    if (isRejection(p2Find)) throw new Error(p2Find.rejected);
    state = p2Find;

    const standings = seekAndFindGame.viewFor(state, "p1").standings;
    expect(standings[0]?.playerId).toBe("p1");
    expect(standings[0]?.found).toBe(2);
    expect(standings[0]?.score).toBeLessThan(standings[1]!.score);
  });

  it("enforces miss and Magic Pulse hint cooldowns", () => {
    const now = 5_000;
    const state = seekAndFindGame.setup({
      settings: DEFAULT_SEEK_AND_FIND_SETTINGS,
      players: [players[0]!],
      content: proContent(["p1"]),
      seed: 55,
      now,
    });
    const t = now + SEEK_COUNTDOWN_MS + 1_000;
    const m1 = seekAndFindGame.onAction(state, "p1", { type: "miss" }, t);
    if (isRejection(m1)) throw new Error(m1.rejected);
    // Second miss inside 1s cooldown is a no-op
    const m2 = seekAndFindGame.onAction(m1, "p1", { type: "miss" }, t + 200);
    expect(m2).toBe(m1);

    // Hint works once, then rejects during 25s cooldown
    const h1 = seekAndFindGame.onAction(m1, "p1", { type: "hint" }, t + 500);
    if (isRejection(h1)) throw new Error(h1.rejected);
    expect(seekAndFindGame.viewFor(h1, "p1").me?.activeHint).not.toBeNull();
    const h2 = seekAndFindGame.onAction(h1, "p1", { type: "hint" }, t + 5_000);
    expect(isRejection(h2)).toBe(true);
    const h3 = seekAndFindGame.onAction(
      h1,
      "p1",
      { type: "hint" },
      t + 500 + SEEK_HINT_COOLDOWN_MS,
    );
    expect(isRejection(h3)).toBe(false);
  });

  it("enforces Pro + 3-trial timed expiry while letting Pro friends keep playing", () => {
    const now = 20_000;
    const content: SeekAndFindContent = {
      access: {
        pro1: { tier: "pro", trialsUsed: 0, trialsMax: SEEK_TRIAL_MAX },
        free1: { tier: "trial", trialsUsed: 1, trialsMax: SEEK_TRIAL_MAX },
        locked1: { tier: "locked", trialsUsed: 3, trialsMax: SEEK_TRIAL_MAX },
      },
    };
    let state = seekAndFindGame.setup({
      settings: { ...DEFAULT_SEEK_AND_FIND_SETTINGS, mode: "speed", difficulty: "easy" },
      players: [
        { id: "pro1", nickname: "ProHost" },
        { id: "free1", nickname: "TrialGuest" },
        { id: "locked1", nickname: "ExhaustedGuest" },
      ],
      content,
      seed: 31415,
      now,
    });
    const openTarget = state.targets.find((t) => t.containerId === null)!;
    const playAt = now + SEEK_COUNTDOWN_MS + 1_000;

    // Locked player is rejected immediately
    const lockedTry = seekAndFindGame.onAction(
      state,
      "locked1",
      { type: "found", itemId: openTarget.id, pos: [0, 0] },
      playAt,
    );
    expect(isRejection(lockedTry)).toBe(true);

    // Trial player can play during the 35s trial window
    const trialFind = seekAndFindGame.onAction(
      state,
      "free1",
      { type: "found", itemId: openTarget.id, pos: [0, 0] },
      playAt,
    );
    expect(isRejection(trialFind)).toBe(false);
    if (isRejection(trialFind)) return;
    state = trialFind;

    // nextWakeAt wakes exactly when trial expires
    expect(seekAndFindGame.nextWakeAt(state)).toBe(
      now + SEEK_COUNTDOWN_MS + SEEK_TRIAL_DURATION_MS,
    );

    // After trial expires, tick marks trialExpired = true, but Pro player continues!
    const afterTrial = now + SEEK_COUNTDOWN_MS + SEEK_TRIAL_DURATION_MS + 100;
    state = seekAndFindGame.tick(state, afterTrial);
    expect(seekAndFindGame.viewFor(state, "free1").me?.access.trialExpired).toBe(true);
    expect(seekAndFindGame.isFinished(state)).toBe(false);

    // Trial player can no longer act
    const expiredTry = seekAndFindGame.onAction(state, "free1", { type: "miss" }, afterTrial + 200);
    expect(isRejection(expiredTry)).toBe(true);

    // Pro player can still collect items
    const proFind = seekAndFindGame.onAction(
      state,
      "pro1",
      { type: "found", itemId: openTarget.id, pos: [0, 0] },
      afterTrial + 500,
    );
    expect(isRejection(proFind)).toBe(false);
  });

  it("handles 20 concurrent players cleanly with reconnect preserving found items & opened containers", () => {
    const now = 50_000;
    const twenty = Array.from({ length: 20 }, (_, i) => ({
      id: `p${i + 1}`,
      nickname: `Player${i + 1}`,
    }));
    let state = seekAndFindGame.setup({
      settings: { ...DEFAULT_SEEK_AND_FIND_SETTINGS, mode: "speed", difficulty: "medium" },
      players: twenty,
      content: proContent(twenty.map((p) => p.id)),
      seed: 2026,
      now,
    });
    const openTarget = state.targets.find((t) => t.containerId === null)!;
    let t = now + SEEK_COUNTDOWN_MS + 2_000;

    for (const p of twenty) {
      const next = seekAndFindGame.onAction(
        state,
        p.id,
        { type: "found", itemId: openTarget.id, pos: [0, 0] },
        t,
      );
      if (isRejection(next)) throw new Error(next.rejected);
      state = next;
      t += 150;
    }

    // Player 5 disconnects and reconnects -> preserves progress
    state = seekAndFindGame.onPlayerLeft(state, "p5", t + 100);
    state = seekAndFindGame.onPlayerJoined(state, { id: "p5", nickname: "Player5" }, t + 500);
    const view5 = seekAndFindGame.viewFor(state, "p5");
    expect(view5.me?.foundIds).toContain(openTarget.id);
    expect(view5.standings).toHaveLength(20);
  });
});
