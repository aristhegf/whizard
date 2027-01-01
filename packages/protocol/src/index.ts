import { z } from "zod";
import { CUSTOM_AVATAR_MAX_LENGTH } from "./accounts";
import { CHAT_MAX_LENGTH, chatEmojiSchema, chatMessageSchema } from "./chat";
import type { ActiveSeason } from "./moderation";

export const PROTOCOL_VERSION = 10;

export const YEAR_ROUND_REACTION_EMOJIS = ["🔥", "😂", "💀", "😱", "🧢", "👏", "❤️", "🤯"] as const;

/** Live emoji reactions players can throw in a room (including seasonal festive bursts). */
export const REACTION_EMOJIS = [...YEAR_ROUND_REACTION_EMOJIS, "🎄", "🎁", "✨", "🥂"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];
const reactionEmojiSchema = z.enum(REACTION_EMOJIS);

const HOLIDAY_REACTION_TRAY: readonly ReactionEmoji[] = [
  "🎄",
  "🎁",
  "✨",
  "🔥",
  "😂",
  "💀",
  "👏",
  "❤️",
];

const NEW_YEAR_REACTION_TRAY: readonly ReactionEmoji[] = [
  "🥂",
  "✨",
  "🔥",
  "😂",
  "💀",
  "😱",
  "👏",
  "❤️",
];

/** Returns the 8-emoji quick tray tailored to the active festive season (or year-round defaults). */
export function reactionsForSeason(season: ActiveSeason): readonly ReactionEmoji[] {
  if (season === "holiday") return HOLIDAY_REACTION_TRAY;
  if (season === "new_year") return NEW_YEAR_REACTION_TRAY;
  return YEAR_ROUND_REACTION_EMOJIS;
}

/** The most a player may send in one message. Server messages can be far bigger: a finished
 * game's review or a full lobby easily passes this, so they have their own, looser cap. */
export const MAX_MESSAGE_BYTES = 4096;
export const MAX_SERVER_MESSAGE_BYTES = 1024 * 1024;

/** WebSocket close codes the client treats as final: it shows a message instead of reconnecting. */
export const CloseCode = {
  OutdatedClient: 4400,
  RoomNotFound: 4404,
  Replaced: 4409,
  RoomExpired: 4410,
  /** Closed by a Whizard admin. */
  RoomClosed: 4403,
  /** Ended by the room's own host, for everybody in it. */
  RoomEnded: 4405,
  /** This player was removed from the room by a Whizard admin. */
  Removed: 4406,
} as const;

export const FINAL_CLOSE_CODES: ReadonlySet<number> = new Set(Object.values(CloseCode));

export const ErrorCode = {
  BadMessage: "bad_message",
  NotJoined: "not_joined",
  OutdatedClient: "outdated_client",
  RoomNotFound: "room_not_found",
  RoomFull: "room_full",
  NicknameInvalid: "nickname_invalid",
  NicknameTaken: "nickname_taken",
  NotHost: "not_host",
  BadSettings: "bad_settings",
  NotEnoughPlayers: "not_enough_players",
  /** The host has had their free game, and signs in before starting another. */
  SignInRequired: "sign_in_required",
  GameInProgress: "game_in_progress",
  NoGame: "no_game",
  NoContent: "no_content",
  BadAction: "bad_action",
  /** A chat message that wasn't posted: a blocked word, or too many at once. */
  ChatRefused: "chat_refused",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

const playerSnapshotSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  connected: z.boolean(),
  username: z.string().nullable(),
  avatar: z.string().nullable(),
  /** They've had their free game: they sign in before they play another. */
  mustSignIn: z.boolean().default(false),
});

export const nightScoreSchema = z.object({
  playerId: z.string(),
  nickname: z.string(),
  wins: z.number().int(),
  games: z.number().int(),
  /** Players finished ahead of, over all the games: what separates people level on wins. */
  beaten: z.number().int().default(0),
});

export const roomSnapshotSchema = z.object({
  code: z.string(),
  hostId: z.string().nullable(),
  players: z.array(playerSnapshotSchema),
  phase: z.enum(["lobby", "playing", "finished"]),
  // Game settings and views are validated by each game's own schema in game-core.
  game: z.object({ id: z.string(), settings: z.unknown() }),
  settings: z.object({
    maxPlayers: z.number().int(),
    lateJoin: z.boolean(),
    isPublic: z.boolean().default(false),
    /** The countries its questions lean to. A room from before countries has none set. */
    countries: z.array(z.string()).optional(),
  }),
  /** The most the host can set `maxPlayers` to: what their plan covers. */
  limit: z.number().int().default(20),
  /** Players who quit the current game and wait in the lobby for the next one. */
  sittingOut: z.array(z.string()),
  /** Queued games for Game Night Playlist mode. */
  playlist: z.array(z.string()).default([]),
  /** Cumulative wins across games played in this room. */
  nightScores: z.array(nightScoreSchema).default([]),
  /**
   * The room chat so far, sent on joining. Left out of later snapshots, where it hasn't changed:
   * each new or changed message comes on its own as a `chat`.
   */
  chat: z.array(chatMessageSchema).optional(),
  /** Televisions showing this room right now. They watch; they aren't players. */
  screens: z.number().int().default(0),
  /**
   * People asking for an offline player's place from a browser the room doesn't know. The host
   * (or anyone here, while the host is away) says whether it's them.
   */
  claims: z.array(z.object({ id: z.string(), playerId: z.string() })).default([]),
});

const clientMessageBody = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join"),
    protocolVersion: z.number().int(),
    nickname: z.string().max(100),
    sessionToken: z.string().max(100).optional(),
    guestId: z.string().max(64).optional(),
    avatar: z.string().max(CUSTOM_AVATAR_MAX_LENGTH).optional(),
    /** The nickname is an offline player's, and this is them: ask the room to let them back in. */
    claim: z.boolean().optional(),
  }),
  /** Answers someone asking for an offline player's place. */
  z.object({ type: z.literal("answerClaim"), id: z.string().max(64), accept: z.boolean() }),
  /** Show this room on a shared screen, such as a television: view only, never a player. */
  z.object({ type: z.literal("watch"), protocolVersion: z.number().int() }),
  z.object({ type: z.literal("leave") }),
  /** Host only: make another player in the room the host. */
  z.object({ type: z.literal("transferHost"), playerId: z.string().max(64) }),
  /** Host only: these rows of tonight's standings are one person, who joined more than once. */
  z.object({
    type: z.literal("combineScores"),
    playerIds: z.array(z.string().max(64)).min(2).max(50),
  }),
  /** Host only: end the room for everybody, closing it for everyone in it. */
  z.object({ type: z.literal("endRoom") }),
  /** Change your own nickname or avatar between games. */
  z.object({
    type: z.literal("profile"),
    nickname: z.string().max(100),
    avatar: z.string().max(CUSTOM_AVATAR_MAX_LENGTH).optional(),
  }),
  z.object({ type: z.literal("ping"), t: z.number() }),
  z.object({ type: z.literal("chooseGame"), game: z.string().max(32) }),
  z.object({ type: z.literal("configure"), settings: z.unknown() }),
  z.object({
    type: z.literal("roomSettings"),
    settings: z
      .object({
        // The room holds it to what its host's plan covers.
        maxPlayers: z.number().int().min(2).max(1000),
        lateJoin: z.boolean(),
        isPublic: z.boolean(),
        countries: z.array(z.string().max(2)).max(50),
      })
      .partial(),
  }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("action"), action: z.unknown() }),
  z.object({ type: z.literal("backToLobby") }),
  /** Quit the running game but stay in the room, for the next one. */
  z.object({ type: z.literal("quitGame") }),
  /** Go back into the running game after quitting it, with your score. */
  z.object({ type: z.literal("rejoinGame") }),
  /** Throw a live emoji reaction into the room. */
  z.object({ type: z.literal("react"), emoji: reactionEmojiSchema }),
  /** Send a message to the room chat, as an answer to another with `replyTo`. */
  z.object({
    type: z.literal("chat"),
    text: z.string().min(1).max(CHAT_MAX_LENGTH),
    replyTo: z.string().max(64).optional(),
  }),
  /** React to a chat message, in place of any reaction you had on it; null takes yours off. */
  z.object({
    type: z.literal("chatReact"),
    messageId: z.string().max(64),
    emoji: chatEmojiSchema.nullable(),
  }),
  /** Host only: set the Game Night playlist queue. */
  z.object({ type: z.literal("setPlaylist"), games: z.array(z.string().max(32)).max(8) }),
  /** Host only: advance to the next game in the playlist, `game` being the one they saw as next. */
  z.object({ type: z.literal("nextPlaylistGame"), game: z.string().max(32).optional() }),
]);

export const MESSAGE_ID_MAX_LENGTH = 24;

/**
 * Any message can carry a `msgId`. The server answers it with an `ack`, and does it once however
 * many times it arrives, so a client whose connection dropped can safely send it again.
 */
export const clientMessageSchema = z.intersection(
  z.object({ msgId: z.string().min(1).max(MESSAGE_ID_MAX_LENGTH).optional() }),
  clientMessageBody,
);

export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("welcome"),
    playerId: z.string(),
    sessionToken: z.string(),
    room: roomSnapshotSchema,
    serverTime: z.number(),
  }),
  z.object({ type: z.literal("room"), room: roomSnapshotSchema }),
  z.object({ type: z.literal("game"), view: z.unknown() }),
  /** Everything a shared screen shows. `view` is game-core's `ScreenView`, or null in the lobby. */
  z.object({
    type: z.literal("screen"),
    room: roomSnapshotSchema,
    view: z.unknown(),
    serverTime: z.number(),
  }),
  z.object({ type: z.literal("pong"), t: z.number(), serverTime: z.number() }),
  z.object({
    type: z.literal("reaction"),
    id: z.string(),
    playerId: z.string(),
    nickname: z.string(),
    emoji: reactionEmojiSchema,
    at: z.number(),
  }),
  /** A new chat message, or with the `id` of one already sent, how it is now. */
  z.object({
    type: z.literal("chat"),
    message: chatMessageSchema,
  }),
  /** The message with this `msgId` was dealt with: done, or turned down with an error. */
  z.object({ type: z.literal("ack"), id: z.string() }),
  z.object({
    type: z.literal("error"),
    code: z.enum(Object.values(ErrorCode) as [ErrorCode, ...ErrorCode[]]),
    message: z.string(),
    /** With `nickname_taken`: whoever has the name is offline, so this could be them. */
    away: z.boolean().optional(),
  }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ServerMessage = z.infer<typeof serverMessageSchema>;

function parse<T>(schema: z.ZodType<T>, raw: unknown, maxBytes: number): T | null {
  if (typeof raw !== "string" || raw.length > maxBytes) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = schema.safeParse(json);
  return result.success ? result.data : null;
}

export function parseClientMessage(raw: unknown): ClientMessage | null {
  return parse(clientMessageSchema, raw, MAX_MESSAGE_BYTES);
}

export function parseServerMessage(raw: unknown): ServerMessage | null {
  return parse(serverMessageSchema, raw, MAX_SERVER_MESSAGE_BYTES);
}

export function encode(message: ClientMessage | ServerMessage): string {
  return JSON.stringify(message);
}

export * from "./accounts";
export * from "./banks";
export * from "./chat";
export * from "./presence";
export * from "./stats";
export * from "./reports";
export * from "./admin";
export * from "./moderation";
export * from "./favourites";
export * from "./address";
export * from "./plans";
export * from "./tests";
export * from "./goals";
