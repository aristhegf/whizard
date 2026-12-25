import { phaseOf, roomSettings, type ConnectedIds, type RoomState } from "@whizard/game-core";
import type { LiveRoom } from "@whizard/protocol";
import type { Env } from "./env";

export interface LiveRoomRecord extends Omit<LiveRoom, "updatedAt"> {
  isPublic: boolean;
  maxPlayers: number;
  lateJoin: boolean;
}

export interface PublicRoom {
  code: string;
  game: string;
  topic: string | null;
  phase: "lobby" | "playing" | "finished";
  players: number;
  online: number;
  maxPlayers: number;
  host: string | null;
  createdAt: number;
}

/** What the admin Rooms page and Open Rooms directory store about a room. */
export function liveRoomOf(state: RoomState, connected: ConnectedIds): LiveRoomRecord {
  const settings = (state.game.settings ?? {}) as Record<string, unknown>;
  const rs = roomSettings(state);
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  return {
    code: state.code,
    game: state.game.id,
    topic: text(settings.category),
    difficulty: text(settings.difficulty),
    questions: typeof settings.count === "number" ? settings.count : null,
    phase: phaseOf(state),
    players: state.players.length,
    online: state.players.filter((p) => connected.has(p.id)).length,
    host: state.players.find((p) => p.id === state.hostId)?.nickname ?? null,
    nicknames: state.players.map((p) => p.nickname),
    createdAt: state.createdAt,
    isPublic: rs.isPublic,
    maxPlayers: rs.maxPlayers,
    lateJoin: rs.lateJoin,
  };
}

export async function saveLiveRoom(env: Env, room: LiveRoomRecord, now: number) {
  await env.DB.prepare(
    `INSERT INTO live_rooms (code, game, topic, difficulty, questions, phase, players, online,
                             host, nicknames, created_at, updated_at, is_public, max_players, late_join)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (code) DO UPDATE SET
       game = excluded.game, topic = excluded.topic, difficulty = excluded.difficulty,
       questions = excluded.questions, phase = excluded.phase, players = excluded.players,
       online = excluded.online, host = excluded.host, nicknames = excluded.nicknames,
       updated_at = excluded.updated_at, is_public = excluded.is_public,
       max_players = excluded.max_players, late_join = excluded.late_join`,
  )
    .bind(
      room.code,
      room.game,
      room.topic,
      room.difficulty,
      room.questions,
      room.phase,
      room.players,
      room.online,
      room.host,
      JSON.stringify(room.nicknames),
      room.createdAt,
      now,
      room.isPublic ? 1 : 0,
      room.maxPlayers,
      room.lateJoin ? 1 : 0,
    )
    .run();
}

const PUBLIC_ROOM_FRESH_MS = 15 * 60_000;

/** Active public rooms that have open spots and can be joined right now. */
export async function listPublicRooms(env: Env, now = Date.now()): Promise<PublicRoom[]> {
  const cutoff = now - PUBLIC_ROOM_FRESH_MS;
  const { results } = await env.DB.prepare(
    `SELECT code, game, topic, phase, players, online, max_players, host, created_at
     FROM live_rooms
     WHERE is_public = 1
       AND online > 0
       AND updated_at >= ?
       AND players < max_players
       AND (phase = 'lobby' OR late_join = 1)
     ORDER BY online DESC, updated_at DESC
     LIMIT 30`,
  )
    .bind(cutoff)
    .all<{
      code: string;
      game: string;
      topic: string | null;
      phase: "lobby" | "playing" | "finished";
      players: number;
      online: number;
      max_players: number;
      host: string | null;
      created_at: number;
    }>();

  return results.map((r) => ({
    code: r.code,
    game: r.game,
    topic: r.topic,
    phase: r.phase,
    players: r.players,
    online: r.online,
    maxPlayers: r.max_players,
    host: r.host,
    createdAt: r.created_at,
  }));
}

export async function removeLiveRoom(env: Env, code: string) {
  await env.DB.prepare("DELETE FROM live_rooms WHERE code = ?").bind(code).run();
  await env.DB.prepare("DELETE FROM account_rooms WHERE code = ?").bind(code).run();
}

/** Notes the room a signed-in player is in, so any device they sign in on can offer it. */
export async function saveRoomOf(env: Env, userId: string, code: string, now = Date.now()) {
  await env.DB.prepare(
    `INSERT INTO account_rooms (user_id, code, joined_at) VALUES (?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET code = excluded.code, joined_at = excluded.joined_at`,
  )
    .bind(userId, code, now)
    .run();
}

/** They left the room for good. If they've been in another since, that one stays. */
export async function forgetRoomOf(env: Env, userId: string, code: string) {
  await env.DB.prepare("DELETE FROM account_rooms WHERE user_id = ? AND code = ?")
    .bind(userId, code)
    .run();
}

export async function roomOf(env: Env, userId: string): Promise<string | null> {
  const row = await env.DB.prepare("SELECT code FROM account_rooms WHERE user_id = ?")
    .bind(userId)
    .first<{ code: string }>();
  return row?.code ?? null;
}
