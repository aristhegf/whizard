import { configureRoom, createRoomState, joinRoom, type RoomState } from "@whizard/game-core";
import { describe, expect, it } from "vitest";
import {
  forgetRoomOf,
  listPublicRooms,
  liveRoomOf,
  removeLiveRoom,
  roomOf,
  saveLiveRoom,
  saveRoomOf,
} from "./liveRooms";
import { testDb } from "./testDb";

const T0 = 1_700_000_000_000;

function join(state: RoomState, nickname: string, id: string): RoomState {
  const result = joinRoom(state, { nickname }, new Set(), T0, () => ({
    id,
    sessionToken: `token-${id}`,
  }));
  if (!result.ok) throw new Error(result.error);
  return result.state;
}

describe("the admin rooms list", () => {
  it("shows the game, who's in and who's connected", () => {
    const room = join(join(createRoomState("ABC234", T0), "Ada", "p1"), "Tolu", "p2");
    expect(liveRoomOf(room, new Set(["p2"]))).toEqual({
      code: "ABC234",
      game: "quiz",
      topic: "bible",
      difficulty: "easy",
      questions: 10,
      phase: "lobby",
      players: 2,
      online: 1,
      host: "Ada",
      nicknames: ["Ada", "Tolu"],
      createdAt: T0,
      isPublic: false,
      maxPlayers: 20,
      lateJoin: true,
    });
  });

  it("lists only open, non-full public rooms in listPublicRooms", async () => {
    const db = await testDb();
    const env = { DB: db } as Parameters<typeof saveLiveRoom>[0];

    const pub = configureRoom(join(createRoomState("PUB111", T0), "Ada", "p1"), "p1", {
      isPublic: true,
      maxPlayers: 6,
    });
    if (!pub.ok) throw new Error(pub.error);

    const priv = join(createRoomState("PRV222", T0), "Tolu", "p1");

    const full = configureRoom(
      join(join(createRoomState("FUL333", T0), "Kemi", "p1"), "Zoe", "p2"),
      "p1",
      { isPublic: true, maxPlayers: 2 },
    );
    if (!full.ok) throw new Error(full.error);

    await saveLiveRoom(env, liveRoomOf(pub.state, new Set(["p1"])), T0);
    await saveLiveRoom(env, liveRoomOf(priv, new Set(["p1"])), T0);
    await saveLiveRoom(env, liveRoomOf(full.state, new Set(["p1", "p2"])), T0);

    const open = await listPublicRooms(env, T0 + 1_000);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({
      code: "PUB111",
      game: "quiz",
      host: "Ada",
      players: 1,
      online: 1,
      maxPlayers: 6,
    });
  });
});

describe("the room an account is in", () => {
  it("is the last one they joined, until they leave it or it closes", async () => {
    const db = await testDb();
    const env = { DB: db } as Parameters<typeof saveLiveRoom>[0];
    await db
      .prepare("INSERT INTO users (id, username, display_name, created_at) VALUES (?, ?, ?, ?)")
      .bind("u1", "ada", "Ada", T0)
      .run();

    expect(await roomOf(env, "u1")).toBeNull();
    await saveRoomOf(env, "u1", "AAA111");
    await saveRoomOf(env, "u1", "BBB222");
    expect(await roomOf(env, "u1")).toBe("BBB222");
    // Leaving the earlier one late changes nothing.
    await forgetRoomOf(env, "u1", "AAA111");
    expect(await roomOf(env, "u1")).toBe("BBB222");
    await forgetRoomOf(env, "u1", "BBB222");
    expect(await roomOf(env, "u1")).toBeNull();

    await saveRoomOf(env, "u1", "CCC333");
    await removeLiveRoom(env, "CCC333");
    expect(await roomOf(env, "u1")).toBeNull();
  });
});
