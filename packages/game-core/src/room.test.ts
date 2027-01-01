import { describe, expect, it } from "vitest";
import { DEFAULT_QUIZ_SETTINGS } from "./games/quiz/settings";
import {
  DISCONNECTED_PLAYER_TTL_MS,
  HANDLED_LIMIT,
  HOST_GRACE_MS,
  MAX_PLAYERS,
  MAX_ROOM_PEOPLE,
  ROOM_IDLE_TTL_MS,
  ROOM_CHAT_LIMIT,
  addChatMessage,
  reactToChatMessage,
  combineScores,
  configureRoom,
  createRoomState,
  isExpired,
  joinRoom,
  leaveRoom,
  markDisconnected,
  markHandled,
  nextDeadline,
  raiseLimit,
  recordNightScores,
  roomCapacity,
  roomLimit,
  placeOf,
  removePlayer,
  returnToPlace,
  advancePlaylist,
  setPlaylist,
  settle,
  toSnapshot,
  transferHost,
  updatePlayer,
  wasHandled,
  type ConnectedIds,
  type JoinRequest,
  type RoomState,
} from "./room";

const T0 = 1_000_000;

function ids() {
  let n = 0;
  return () => {
    n++;
    return { id: `p${n}`, sessionToken: `token${n}` };
  };
}

/** Joins each nickname in order, all staying connected. */
function roomWith(...nicknames: string[]): { state: RoomState; connected: Set<string> } {
  const newIds = ids();
  let state = createRoomState("ABCDEF", T0);
  const connected = new Set<string>();
  nicknames.forEach((nickname, i) => {
    const result = joinRoom(state, { nickname }, connected, T0 + i, newIds);
    if (!result.ok) throw new Error(result.error);
    state = result.state;
    connected.add(result.player.id);
  });
  return { state, connected };
}

function join(state: RoomState, nickname: string, connected: ConnectedIds = new Set()) {
  return joinRoom(state, { nickname }, connected, T0, () => ({ id: "new", sessionToken: "new" }));
}

describe("joinRoom", () => {
  it("makes the first player the host", () => {
    const { state } = roomWith("Ada");
    expect(state.hostId).toBe("p1");
    expect(state.players.map((p) => p.nickname)).toEqual(["Ada"]);
  });

  it("keeps the first player as host when others join", () => {
    const { state } = roomWith("Ada", "Tolu", "Sarah");
    expect(state.hostId).toBe("p1");
    expect(state.players).toHaveLength(3);
  });

  it("tidies nicknames", () => {
    const { state } = roomWith("  Ada \n  Lovelace ");
    expect(state.players[0]?.nickname).toBe("Ada Lovelace");
  });

  it("rejects empty and over-long nicknames", () => {
    const { state } = roomWith();
    expect(join(state, "   ")).toEqual({ ok: false, error: "nickname_invalid" });
    expect(join(state, "x".repeat(21))).toEqual({ ok: false, error: "nickname_invalid" });
  });

  it("counts emoji as single characters", () => {
    const { state } = roomWith();
    expect(join(state, "🦉".repeat(20)).ok).toBe(true);
  });

  it("rejects a nickname already in the room, ignoring case", () => {
    const { state, connected } = roomWith("Ada");
    expect(join(state, "ada", connected)).toEqual({ ok: false, error: "nickname_taken" });
  });

  it("rejects players once the room is full", () => {
    const names = Array.from({ length: MAX_PLAYERS }, (_, i) => `Player ${i}`);
    const { state, connected } = roomWith(...names);
    expect(join(state, "One more", connected)).toEqual({ ok: false, error: "room_full" });
  });

  it("restores the same player when rejoining with a session token", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    connected.delete("p2");
    const result = joinRoom(
      state,
      { nickname: "ignored", sessionToken: "token2" },
      connected,
      T0 + 50,
      ids(),
    );
    expect(result.ok && result.rejoined).toBe(true);
    if (!result.ok) return;
    expect(result.player.id).toBe("p2");
    expect(result.player.nickname).toBe("Tolu");
    expect(result.state.players).toHaveLength(2);
  });

  it("treats an unknown session token as a new player", () => {
    const { state, connected } = roomWith("Ada");
    const result = joinRoom(
      state,
      { nickname: "Tolu", sessionToken: "stale" },
      connected,
      T0,
      ids(),
    );
    expect(result.ok && !result.rejoined).toBe(true);
  });
});

describe("leaveRoom", () => {
  it("hands the host role to the longest-connected player", () => {
    const { state, connected } = roomWith("Ada", "Tolu", "Sarah");
    const next = leaveRoom(state, "p1", connected, T0 + 100);
    expect(next.players.map((p) => p.id)).toEqual(["p2", "p3"]);
    expect(next.hostId).toBe("p2");
  });

  it("skips disconnected players when choosing a new host", () => {
    const { state, connected } = roomWith("Ada", "Tolu", "Sarah");
    connected.delete("p2");
    expect(leaveRoom(state, "p1", connected, T0 + 100).hostId).toBe("p3");
  });

  it("leaves the room without a host when the last player leaves", () => {
    const { state, connected } = roomWith("Ada");
    expect(leaveRoom(state, "p1", connected, T0 + 100).hostId).toBeNull();
  });
});

describe("host handover after a disconnect", () => {
  it("keeps the host during the grace period", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    const next = markDisconnected(state, "p1", connected, T0 + 1000);
    connected.delete("p1");
    expect(settle(next, connected, T0 + 1000 + HOST_GRACE_MS - 1).hostId).toBe("p1");
  });

  it("hands over once the grace period ends", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    const next = markDisconnected(state, "p1", connected, T0 + 1000);
    connected.delete("p1");
    expect(settle(next, connected, T0 + 1000 + HOST_GRACE_MS).hostId).toBe("p2");
  });

  it("keeps an absent host when nobody else is connected", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    let next = markDisconnected(state, "p2", connected, T0 + 1000);
    connected.delete("p2");
    next = markDisconnected(next, "p1", connected, T0 + 1000);
    connected.delete("p1");
    expect(settle(next, connected, T0 + 1000 + HOST_GRACE_MS * 2).hostId).toBe("p1");
  });
});

describe("the host coming back", () => {
  /** A room whose players are each known by their browser, as real ones are. */
  function guests(...nicknames: string[]) {
    const newIds = ids();
    const connected = new Set<string>();
    let state = createRoomState("ABCDEF", T0);
    const enter = (nickname: string, more: Partial<JoinRequest> = {}) => {
      const request = { nickname, guestId: `browser-${nickname}`, ...more };
      const result = joinRoom(state, request, connected, T0, newIds);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
      connected.add(result.player.id);
      return result.player.id;
    };
    const exit = (id: string) => {
      state = leaveRoom(state, id, connected, T0);
      connected.delete(id);
    };
    nicknames.forEach((n) => enter(n));
    return {
      enter,
      exit,
      connected,
      get state() {
        return state;
      },
      set state(next: RoomState) {
        state = next;
      },
    };
  }

  it("gives the role back after they leave the room and rejoin", () => {
    const room = guests("Ada", "Tolu", "Sarah");
    room.exit("p1");
    expect(room.state.hostId).toBe("p2");
    const back = room.enter("Ada");
    expect(back).toBe("p1");
    expect(room.state.hostId).toBe(back);
    // And again.
    room.exit(back);
    expect(room.state.hostId).toBe("p2");
    expect(room.enter("Ada")).toBe(room.state.hostId);
  });

  it("knows them by their account on another device", () => {
    const account = { userId: "u1", username: "ada" };
    const room = guests();
    room.enter("Ada", { account });
    room.enter("Tolu");
    room.exit("p1");
    const back = room.enter("Ada", { account, guestId: "another-browser" });
    expect(room.state.hostId).toBe(back);

    // Also when the first device only went quiet, and its player is still in the room.
    room.state = markDisconnected(room.state, back, room.connected, T0);
    room.connected.delete(back);
    const other = room.enter("Ada 2", { account, guestId: "a-third-browser" });
    expect(room.state.hostId).toBe(other);
  });

  it("gives the role back after a long disconnect, even once they've been dropped", () => {
    for (const away of [HOST_GRACE_MS, DISCONNECTED_PLAYER_TTL_MS]) {
      const room = guests("Ada", "Tolu");
      room.state = markDisconnected(room.state, "p1", room.connected, T0);
      room.connected.delete("p1");
      room.state = settle(room.state, room.connected, T0 + away);
      expect(room.state.hostId).toBe("p2");
      const back = room.enter("Ada", { sessionToken: "token1" });
      expect(room.state.hostId).toBe(back);
    }
  });

  it("doesn't give it to anyone else who joins or comes back", () => {
    const room = guests("Ada", "Tolu", "Sarah");
    room.exit("p1");
    room.enter("Kemi");
    room.exit("p3");
    room.enter("Sarah");
    expect(room.state.hostId).toBe("p2");
  });

  it("takes the host of a room saved without an owner to be its owner", () => {
    const room = guests("Ada", "Tolu");
    room.state = { ...room.state };
    delete room.state.owner;
    room.exit("p1");
    expect(room.enter("Ada")).toBe(room.state.hostId);
  });

  it("keeps a handed-over role with the new host when the old one rejoins", () => {
    const room = guests("Ada", "Tolu", "Sarah");
    const moved = transferHost(room.state, "p1", "p3", room.connected);
    if (!moved.ok) throw new Error(moved.error);
    room.state = moved.state;
    expect(room.state.hostId).toBe("p3");
    room.exit("p1");
    room.enter("Ada");
    expect(room.state.hostId).toBe("p3");
    // The new host is the one who gets it back now.
    room.exit("p3");
    expect(room.state.hostId).toBe("p2");
    expect(room.enter("Sarah")).toBe(room.state.hostId);
  });

  it("lets a stand-in pass it on without taking it from the owner", () => {
    const room = guests("Ada", "Tolu", "Sarah");
    room.exit("p1");
    const moved = transferHost(room.state, "p2", "p3", room.connected);
    if (!moved.ok) throw new Error(moved.error);
    room.state = moved.state;
    expect(room.state.hostId).toBe("p3");
    expect(room.enter("Ada")).toBe(room.state.hostId);
  });

  it("only lets the host hand it over, to someone who is here", () => {
    const { state, connected } = guests("Ada", "Tolu", "Sarah");
    connected.delete("p3");
    const notHost = { ok: false, error: "not_host" };
    const notHere = { ok: false, error: "bad_settings" };
    expect(transferHost(state, "p2", "p2", connected)).toEqual(notHost);
    expect(transferHost(state, "p1", "p3", connected)).toEqual(notHere);
    expect(transferHost(state, "p1", "ghost", connected)).toEqual(notHere);
  });

  it("doesn't give it back to someone an admin removed", () => {
    const room = guests("Ada", "Tolu");
    room.state = removePlayer(room.state, "p1", room.connected, T0);
    room.connected.delete("p1");
    room.enter("Ada");
    expect(room.state.hostId).toBe("p2");
  });
});

describe("coming back to your place", () => {
  const T1 = T0 + 1000;

  function roomOf(...players: JoinRequest[]) {
    const connected = new Set<string>();
    const newIds = ids();
    let state = createRoomState("ABCDEF", T0);
    for (const request of players) {
      const result = joinRoom(state, request, connected, T0, newIds);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
      connected.add(result.player.id);
    }
    const back = (request: JoinRequest) => joinRoom(state, request, connected, T1, newIds);
    return { state, connected, back };
  }
  const ada = { nickname: "Ada", guestId: "ada-browser" };
  const tolu = { nickname: "Tolu", guestId: "tolu-browser" };
  const account = { userId: "u2", username: "tolu" };

  it("knows a browser that lost its token, even before the old connection has dropped", () => {
    const room = roomOf(ada, tolu);
    expect(room.back(tolu)).toMatchObject({ ok: true, rejoined: true, player: { id: "p2" } });
    room.connected.delete("p2");
    const result = room.back(tolu);
    expect(result).toMatchObject({ ok: true, rejoined: true, player: { id: "p2" } });
    expect(result.ok && result.state.players).toHaveLength(2);
  });

  it("knows an account on another device", () => {
    const room = roomOf(ada, { ...tolu, account });
    const elsewhere = { nickname: "Tolu", guestId: "laptop", account };
    expect(room.back(elsewhere)).toMatchObject({ ok: true, player: { id: "p2" } });
    // Playing on both at once, under two names, stays possible.
    const second = { ...elsewhere, nickname: "Tolu 2" };
    expect(room.back(second)).toMatchObject({ ok: true, rejoined: false });
    room.connected.delete("p2");
    expect(room.back(second)).toMatchObject({ ok: true, player: { id: "p2", nickname: "Tolu" } });
  });

  it("doesn't give an offline player's place to someone who only knows the name", () => {
    const room = roomOf(ada, { ...tolu, account });
    room.connected.delete("p2");
    const taken = { ok: false, error: "nickname_taken" };
    expect(room.back({ nickname: "Tolu", guestId: "stranger" })).toEqual(taken);
    // A shared browser, signed in to a different account.
    const other = { userId: "u9", username: "kemi" };
    expect(room.back({ ...tolu, account: other })).toEqual(taken);
  });

  it("gives it to them once the room has said it's them, and knows them from then on", () => {
    const room = roomOf(ada, tolu);
    room.connected.delete("p2");
    const request = { nickname: "Tolu", guestId: "new-browser" };
    const place = room.state.players[1]!;
    const { state, player } = returnToPlace(room.state, place, request, room.connected, T1);
    expect(player).toMatchObject({ id: "p2", nickname: "Tolu" });
    expect(placeOf(state, request, new Set())?.id).toBe("p2");
  });

  it("keeps tonight's wins with someone who left, or was dropped, and came back", () => {
    const wins = { p2: { playerId: "p2", nickname: "Tolu", wins: 3, games: 4 } };
    const room = roomOf(ada, tolu);
    const left = leaveRoom({ ...room.state, nightScores: wins }, "p2", room.connected, T1);
    const away = markDisconnected(room.state, "p2", room.connected, T0);
    const dropped = settle(away, new Set(["p1"]), T0 + DISCONNECTED_PLAYER_TTL_MS);
    for (const state of [left, dropped]) {
      expect(state.players).toHaveLength(1);
      const result = joinRoom(state, tolu, new Set(["p1"]), T1, ids());
      expect(result).toMatchObject({ ok: true, rejoined: true, player: { id: "p2" } });
    }
  });

  it("treats someone an admin removed as new", () => {
    const room = roomOf(ada, tolu);
    const state = removePlayer(room.state, "p2", room.connected, T1);
    const result = joinRoom(state, tolu, new Set(["p1"]), T1, () => ({
      id: "p9",
      sessionToken: "t9",
    }));
    expect(result).toMatchObject({ ok: true, rejoined: false, player: { id: "p9" } });
  });
});

describe("removing players who don't come back", () => {
  it("keeps a disconnected player until the time limit", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    const next = markDisconnected(state, "p2", connected, T0 + 1000);
    connected.delete("p2");
    const later = settle(next, connected, T0 + 1000 + DISCONNECTED_PLAYER_TTL_MS - 1);
    expect(later.players).toHaveLength(2);
    const expired = settle(next, connected, T0 + 1000 + DISCONNECTED_PLAYER_TTL_MS);
    expect(expired.players.map((p) => p.id)).toEqual(["p1"]);
  });
});

describe("nextDeadline", () => {
  it("is null while everyone is connected", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    expect(nextDeadline(state, connected)).toBeNull();
  });

  it("is the host grace period when the host drops", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    const next = markDisconnected(state, "p1", connected, T0 + 1000);
    connected.delete("p1");
    expect(nextDeadline(next, connected)).toBe(T0 + 1000 + HOST_GRACE_MS);
  });

  it("is the room expiry once nobody is connected", () => {
    const { state, connected } = roomWith("Ada");
    const next = markDisconnected(state, "p1", connected, T0 + 1000);
    expect(nextDeadline(next, new Set())).toBe(T0 + 1000 + DISCONNECTED_PLAYER_TTL_MS);
    const empty = leaveRoom(state, "p1", connected, T0 + 1000);
    expect(nextDeadline(empty, new Set())).toBe(T0 + 1000 + ROOM_IDLE_TTL_MS);
  });
});

describe("isExpired", () => {
  it("expires an empty room after the idle time", () => {
    const state = createRoomState("ABCDEF", T0);
    expect(isExpired(state, new Set(), T0 + ROOM_IDLE_TTL_MS - 1)).toBe(false);
    expect(isExpired(state, new Set(), T0 + ROOM_IDLE_TTL_MS)).toBe(true);
  });

  it("never expires while someone is connected", () => {
    const { state, connected } = roomWith("Ada");
    expect(isExpired(state, connected, T0 + ROOM_IDLE_TTL_MS * 10)).toBe(false);
  });
});

describe("toSnapshot", () => {
  it("includes presence but never session tokens", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    connected.delete("p2");
    const snapshot = toSnapshot(state, connected);
    expect(snapshot).toEqual({
      code: "ABCDEF",
      hostId: "p1",
      players: [
        {
          id: "p1",
          nickname: "Ada",
          connected: true,
          username: null,
          avatar: null,
          mustSignIn: false,
        },
        {
          id: "p2",
          nickname: "Tolu",
          connected: false,
          username: null,
          avatar: null,
          mustSignIn: false,
        },
      ],
      phase: "lobby",
      game: { id: "quiz", settings: DEFAULT_QUIZ_SETTINGS },
      settings: { maxPlayers: MAX_PLAYERS, lateJoin: true, isPublic: false },
      limit: MAX_PLAYERS,
      sittingOut: [],
      playlist: [],
      nightScores: [],
      chat: [],
    });
    expect(JSON.stringify(snapshot)).not.toContain("token");
  });

  it("lets only the host set a playlist and tallies nightScores across multiplayer wins", () => {
    const { state, connected } = roomWith("Ada", "Tolu");
    expect(setPlaylist(state, "p2", ["impostor"])).toEqual({ ok: false, error: "not_host" });
    const queued = setPlaylist(state, "p1", ["impostor", "most-likely-to"]);
    if (!queued.ok) throw new Error(queued.error);
    const tallied = recordNightScores(queued.state, {
      category: null,
      difficulty: null,
      mode: "classic",
      rounds: 5,
      players: [
        { playerId: "p2", placing: 1, score: 500, correct: null },
        { playerId: "p1", placing: 2, score: 300, correct: null },
      ],
    });
    const snap = toSnapshot(tallied, connected);
    expect(snap.playlist).toEqual(["impostor", "most-likely-to"]);
    expect(snap.nightScores).toEqual([
      { playerId: "p2", nickname: "Tolu", wins: 1, games: 1, beaten: 1 },
      { playerId: "p1", nickname: "Ada", wins: 0, games: 1, beaten: 0 },
    ]);
  });

  it("moves the host on to the next queued game, once per tap", () => {
    const { state } = roomWith("Ada", "Tolu");
    const queued = setPlaylist(state, "p1", ["impostor", "memory", "quiz"]);
    if (!queued.ok) throw new Error(queued.error);
    const all = () => true;
    expect(advancePlaylist(queued.state, "p2", "impostor", all)).toEqual({
      ok: false,
      error: "not_host",
    });
    const moved = advancePlaylist(queued.state, "p1", "impostor", all);
    if (!moved.ok) throw new Error(moved.error);
    expect(moved.next).toBe("impostor");
    expect(moved.state.playlist).toEqual(["memory", "quiz"]);
    // A second tap of the same button changes nothing.
    expect(advancePlaylist(moved.state, "p1", "impostor", all)).toEqual({
      ok: true,
      state: moved.state,
      next: null,
    });
    // A game turned off since is passed over.
    const past = advancePlaylist(moved.state, "p1", "memory", (game) => game !== "memory");
    expect(past).toMatchObject({ ok: true, next: "quiz", state: { playlist: [] } });
  });

  it("separates people level on wins by who they finished ahead of", () => {
    const { state, connected } = roomWith("Ada", "Tolu", "Zee");
    const tallied = recordNightScores(state, {
      category: null,
      difficulty: null,
      mode: null,
      rounds: 5,
      players: ["p3", "p2", "p1"].map((playerId, i) => ({
        playerId,
        placing: i + 1,
        score: 100 - i,
        correct: null,
      })),
    });
    expect(toSnapshot(tallied, connected).nightScores.map((s) => s.nickname)).toEqual([
      "Zee",
      "Tolu",
      "Ada",
    ]);
  });
});

describe("one person on several rows of the standings", () => {
  const result = (...playerIds: string[]) => ({
    category: null,
    difficulty: null,
    mode: null,
    rounds: 5,
    players: playerIds.map((playerId, i) => ({
      playerId,
      placing: i + 1,
      score: 9 - i,
      correct: null,
    })),
  });
  /** Ada (p1) hosts; Tolu played as p2, then p3 under another name, and is in the room as p4. */
  function room() {
    const { state } = roomWith("Ada", "Tolu", "Tolu B", "Tolu C");
    const connected = new Set(["p1", "p4"]);
    let next = recordNightScores(state, result("p2", "p1"));
    next = recordNightScores(next, result("p3", "p1"));
    next = recordNightScores(next, result("p2", "p1"));
    next = recordNightScores(next, result("p1", "p4"));
    return { state: next, connected };
  }

  it("adds the rows up under the player they are now, and keeps counting there", () => {
    const { state, connected } = room();
    const done = combineScores(state, "p1", ["p2", "p3", "p4"], connected);
    if (!done.ok) throw new Error(done.error);
    // Only the player who's here is left in the room.
    const players = done.state.players.filter((p) => connected.has(p.id));
    const now = { ...done.state, players };
    expect(toSnapshot(now, connected).nightScores).toEqual([
      { playerId: "p4", nickname: "Tolu C", wins: 3, games: 4, beaten: 3 },
      { playerId: "p1", nickname: "Ada", wins: 1, games: 4, beaten: 1 },
    ]);
    // Under any of their players.
    let later = recordNightScores(now, result("p4", "p1"));
    later = recordNightScores(later, result("p3", "p1"));
    expect(toSnapshot(later, connected).nightScores[0]).toMatchObject({ wins: 5, games: 6 });
    expect(toSnapshot(later, connected).nightScores).toHaveLength(2);
  });

  it("is the host's to do, and never joins two people who are both here", () => {
    const { state, connected } = room();
    const no = { ok: false, error: "bad_settings" };
    expect(combineScores(state, "p4", ["p2", "p3"], connected)).toMatchObject({
      error: "not_host",
    });
    expect(combineScores(state, "p1", ["p1", "p4"], connected)).toEqual(no);
    expect(combineScores(state, "p1", ["p2"], connected)).toEqual(no);
    expect(combineScores(state, "p1", ["p2", "ghost"], connected)).toEqual(no);
  });
});

describe("accounts", () => {
  const ada = { userId: "user-ada", username: "ada" };

  it("records who is signed in and shows only their username", () => {
    const state = createRoomState("ABCDEF", T0);
    const result = joinRoom(
      state,
      { nickname: "Ada", account: ada, guestId: "guest-1" },
      new Set(),
      T0,
      () => ({ id: "p1", sessionToken: "token1" }),
    );
    if (!result.ok) throw new Error(result.error);
    expect(result.player.account).toEqual(ada);
    expect(result.player.guestId).toBe("guest-1");

    const snapshot = JSON.stringify(toSnapshot(result.state, new Set(["p1"])));
    expect(snapshot).toContain('"username":"ada"');
    expect(snapshot).not.toContain("user-ada");
    expect(snapshot).not.toContain("guest-1");
  });

  it("keeps the account on a signed-out reconnect and adds one after signing in", () => {
    const { state } = roomWith("Ada");
    const signedIn = joinRoom(
      state,
      { nickname: "Ada", sessionToken: "token1", account: ada },
      new Set(),
      T0,
      ids(),
    );
    if (!signedIn.ok) throw new Error(signedIn.error);
    expect(signedIn.player.account).toEqual(ada);

    const again = joinRoom(
      signedIn.state,
      { nickname: "Ada", sessionToken: "token1" },
      new Set(),
      T0,
      ids(),
    );
    if (!again.ok) throw new Error(again.error);
    expect(again.player.account).toEqual(ada);
  });
});

describe("room settings", () => {
  it("lets only the host change them, within limits", () => {
    const { state } = roomWith("Ada", "Tolu");
    expect(configureRoom(state, "p2", { maxPlayers: 4 })).toEqual({ ok: false, error: "not_host" });
    expect(configureRoom(state, "p1", { maxPlayers: 1 })).toEqual({
      ok: false,
      error: "bad_settings",
    });
    expect(configureRoom(state, "p1", { maxPlayers: MAX_PLAYERS + 1 })).toMatchObject({
      ok: false,
    });
    const result = configureRoom(state, "p1", { maxPlayers: 2, lateJoin: true, isPublic: true });
    if (!result.ok) throw new Error(result.error);
    expect(toSnapshot(result.state, new Set()).settings).toEqual({
      maxPlayers: 2,
      lateJoin: true,
      isPublic: true,
    });
  });

  it("appends room chat messages, trims text, and caps history", () => {
    const { state } = roomWith("Ada", "Tolu");
    expect(addChatMessage(state, "ghost", "hi", "m0", T0)).toEqual({ ok: false });
    expect(addChatMessage(state, "p1", "   ", "m0", T0)).toEqual({ ok: false });
    const sent = addChatMessage(state, "p1", "  let's   go!  ", "m1", T0 + 10);
    if (!sent.ok) throw new Error("expected chat message to succeed");
    expect(sent.message).toMatchObject({
      id: "m1",
      playerId: "p1",
      nickname: "Ada",
      text: "let's go!",
      at: T0 + 10,
    });
    expect(toSnapshot(sent.state, new Set()).chat).toEqual([sent.message]);
  });

  it("quotes the chat message being answered, and forgets only the oldest", () => {
    let { state } = roomWith("Ada", "Tolu");
    const say = (player: string, text: string, id: string, replyTo?: string) => {
      const sent = addChatMessage(state, player, text, id, T0, replyTo);
      if (!sent.ok) throw new Error("expected chat message to succeed");
      state = sent.state;
      return sent.message;
    };
    say("p1", "Ready?", "m1");
    const quote = { id: "m1", playerId: "p1", nickname: "Ada", text: "Ready?" };
    expect(say("p2", "Yes", "m2", "m1").replyTo).toEqual(quote);
    expect(say("p2", "Yes", "m3", "gone")).not.toHaveProperty("replyTo");
    for (let i = 4; i <= ROOM_CHAT_LIMIT + 1; i++) say("p1", "hi", `m${i}`);
    expect(state.chat).toHaveLength(ROOM_CHAT_LIMIT);
    // The answer still says what it answered.
    expect(state.chat![0]).toMatchObject({ id: "m2", replyTo: quote });
  });

  it("keeps one reaction to a chat message from each player", () => {
    const { state } = roomWith("Ada", "Tolu");
    const sent = addChatMessage(state, "p1", "gg", "m1", T0);
    if (!sent.ok) throw new Error("expected chat message to succeed");
    const react = (from: RoomState, player: string, emoji: string | null) => {
      const result = reactToChatMessage(from, player, "m1", emoji);
      if (!result.ok) throw new Error("expected the reaction to be taken");
      return result.state;
    };
    const both = react(react(sent.state, "p1", "🔥"), "p2", "😂");
    const changed = react(both, "p1", "👍");
    expect(changed.chat![0]!.reactions).toEqual([
      { playerId: "p2", nickname: "Tolu", emoji: "😂" },
      { playerId: "p1", nickname: "Ada", emoji: "👍" },
    ]);
    expect(react(react(changed, "p1", null), "p2", null).chat![0]!.reactions).toEqual([]);
    expect(reactToChatMessage(state, "p1", "m1", "🔥")).toEqual({ ok: false });
    expect(reactToChatMessage(sent.state, "ghost", "m1", "🔥")).toEqual({ ok: false });
  });

  it("lets late joiners into a running game by default, until the host turns it off", () => {
    const { state } = roomWith("Ada");
    expect(toSnapshot(state, new Set()).settings.lateJoin).toBe(true);

    const off = configureRoom(state, "p1", { lateJoin: false });
    if (!off.ok) throw new Error(off.error);
    expect(toSnapshot(off.state, new Set()).settings.lateJoin).toBe(false);
  });

  it("stops new players at the room's capacity", () => {
    const { state } = roomWith("Ada", "Tolu");
    const result = configureRoom(state, "p1", { maxPlayers: 2 });
    if (!result.ok) throw new Error(result.error);
    expect(join(result.state, "Kemi")).toEqual({ ok: false, error: "room_full" });
  });

  it("keeps the avatar a player picked", () => {
    const state = createRoomState("ABCDEF", T0);
    const result = joinRoom(state, { nickname: "Ada", avatar: "a03" }, new Set(), T0, ids());
    if (!result.ok) throw new Error(result.error);
    expect(toSnapshot(result.state, new Set()).players[0]?.avatar).toBe("a03");
  });

  it("lets a player change their nickname and avatar between games", () => {
    const { state } = roomWith("Ada", "Tolu");
    const result = updatePlayer(state, "p1", { nickname: "  Ada   L ", avatar: "a05" }, T0 + 5);
    if (!result.ok) throw new Error(result.error);
    expect(result.renamed).toBe(true);
    expect(toSnapshot(result.state, new Set()).players[0]).toMatchObject({
      nickname: "Ada L",
      avatar: "a05",
    });

    const same = updatePlayer(result.state, "p1", { nickname: "ada l" }, T0 + 6);
    if (!same.ok) throw new Error(same.error);
    expect(same.renamed).toBe(true);
    expect(same.player.avatar).toBe("a05");
  });

  it("won't take another player's nickname, an empty one, or a new one mid-game", () => {
    const { state } = roomWith("Ada", "Tolu");
    expect(updatePlayer(state, "p1", { nickname: "TOLU" }, T0)).toEqual({
      ok: false,
      error: "nickname_taken",
    });
    expect(updatePlayer(state, "p1", { nickname: "  " }, T0)).toEqual({
      ok: false,
      error: "nickname_invalid",
    });
    const playing = { ...state, session: { finished: false } } as RoomState;
    expect(updatePlayer(playing, "p1", { nickname: "Ada L" }, T0)).toEqual({
      ok: false,
      error: "game_in_progress",
    });
  });
});

describe("messages sent again after a dropped connection", () => {
  it("remembers the latest from each player, and forgets those who have left", () => {
    let { state } = roomWith("Ada", "Tolu");
    state = markHandled(state, "p1", "a1");
    expect(wasHandled(state, "p1", "a1")).toBe(true);
    expect(wasHandled(state, "p2", "a1")).toBe(false);
    expect(wasHandled(state, "p1", undefined)).toBe(false);
    for (let i = 2; i <= HANDLED_LIMIT + 1; i++) state = markHandled(state, "p1", `a${i}`);
    expect(wasHandled(state, "p1", "a1")).toBe(false);
    expect(state.handled!.p1).toHaveLength(HANDLED_LIMIT);

    state = leaveRoom(state, "p1", new Set(["p2"]), T0);
    state = markHandled(state, "p2", "b1");
    expect(Object.keys(state.handled!)).toEqual(["p2"]);
  });
});

describe("bigger rooms", () => {
  const guests = (n: number) => Array.from({ length: n }, (_, i) => `Guest ${i + 1}`);

  it("holds as many people as the host's plan covers", () => {
    const { state } = roomWith("Ada");
    const raised = raiseLimit(state, 50);
    expect(roomLimit(raised)).toBe(50);
    expect(roomCapacity(raised)).toBe(50);
    let full = raised;
    for (const name of guests(49)) {
      const result = joinRoom(full, { nickname: name }, new Set(), T0, () => ({
        id: name,
        sessionToken: name,
      }));
      if (!result.ok) throw new Error(result.error);
      full = result.state;
    }
    expect(join(full, "One more")).toEqual({ ok: false, error: "room_full" });
  });

  it("keeps a size the host chose, and lets them choose up to the limit", () => {
    const { state } = roomWith("Ada");
    const small = configureRoom(state, "p1", { maxPlayers: 8 });
    if (!small.ok) throw new Error(small.error);
    const raised = raiseLimit(small.state, 100);
    expect(roomCapacity(raised)).toBe(8);
    expect(configureRoom(raised, "p1", { maxPlayers: 100 })).toMatchObject({ ok: true });
    expect(configureRoom(raised, "p1", { maxPlayers: 101 })).toMatchObject({ ok: false });
  });

  it("never shrinks, and stops at the biggest size there is", () => {
    const raised = raiseLimit(roomWith("Ada").state, 100);
    expect(raiseLimit(raised, 20)).toBe(raised);
    expect(roomLimit(raiseLimit(raised, 500))).toBe(MAX_ROOM_PEOPLE);
  });
});
