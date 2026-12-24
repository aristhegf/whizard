import { drawContent } from "@whizard/content";
import {
  chooseGame,
  createRoomState,
  GAME_IDS,
  gameModule,
  joinRoom,
  nextDeadline,
  screenViewOf,
  startGame,
  tickGame,
  type RoomState,
} from "@whizard/game-core";
import { describe, expect, it } from "vitest";

const T0 = 1_000_000;
const NAMES = ["Ada", "Tolu", "Zee", "Kemi"];
const IDS = NAMES.map((_, i) => `p${i + 1}`);

const VIEW_KEYS = ["answered", "endsAt", "final", "game", "progress", "standings", "startsAt"];
const ROW_KEYS = ["nickname", "note", "playerId", "rank", "status", "unit", "value"];

function room(): RoomState {
  let state = createRoomState("ABCDEF", T0);
  NAMES.forEach((nickname, i) => {
    const joined = joinRoom(state, { nickname }, new Set(IDS), T0, () => ({
      id: IDS[i]!,
      sessionToken: `t${i}`,
    }));
    if (!joined.ok) throw new Error(joined.error);
    state = joined.state;
  });
  return state;
}

describe("the television's view", () => {
  it.each(GAME_IDS)("follows %s with everyone on the board and nothing else", (id) => {
    const connected = new Set(IDS);
    const chosen = chooseGame(room(), "p1", id);
    if (!chosen.ok) throw new Error(chosen.error);
    // Two-player games turn a full room away, or leave the others watching.
    const seats = Math.min(gameModule(id).maxPlayers, NAMES.length);
    const started = startGame(chosen.state, "p1", connected, T0, 7, (request, seed, history) =>
      drawContent(request, seed, { recent: history.recent, seen: new Map(), retired: new Set() }),
    );
    if (!started.ok) throw new Error(started.error);

    let state = started.state;
    for (let step = 0; step < 12; step++) {
      const view = screenViewOf(state)!;
      expect(Object.keys(view).sort()).toEqual(VIEW_KEYS);
      expect(view.standings).toHaveLength(seats);
      for (const row of view.standings) {
        expect(Object.keys(row).sort()).toEqual(ROW_KEYS);
        expect(row.value).not.toMatch(/undefined|NaN/);
      }
      expect(view.answered.every((p) => IDS.includes(p))).toBe(true);
      const next = nextDeadline(state, connected);
      if (next === null || view.final) break;
      state = tickGame(state, next);
    }
  });
});
