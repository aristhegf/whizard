import { isCountryList } from "./countries";
import type { GameSummary } from "./games/types";
import { normalizeNickname, sameNickname } from "./nickname";
import {
  defaultGameConfig,
  gamePlayerJoined,
  gamePlayerLeft,
  gamePlayerReturned,
  gameWakeAt,
  returningEntry,
  phaseOf,
  sittingOut,
  type GameConfig,
  type GameSession,
  type RoomPhase,
} from "./session";

/** People in a room, unless whoever hosts it has Pro for more. */
export const MAX_PLAYERS = 20;
/** The biggest room there is, whatever the host's plan: the largest size that has been tested. */
export const MAX_ROOM_PEOPLE = 200;
export const MIN_ROOM_CAPACITY = 2;
/** How long a disconnected host keeps the role, so a locked phone doesn't hand it over. */
export const HOST_GRACE_MS = 120_000;
export const DISCONNECTED_PLAYER_TTL_MS = 10 * 60_000;
/** A room with nobody connected is deleted after this long. */
export const ROOM_IDLE_TTL_MS = 30 * 60_000;

/** A signed-in account, verified by the server before the player reaches the room. */
export interface AccountIdentity {
  userId: string;
  username: string;
}

export interface Player {
  id: string;
  nickname: string;
  sessionToken: string;
  joinedAt: number;
  lastSeenAt: number;
  /** Set when the player is signed in. */
  account: AccountIdentity | null;
  /** A random ID the browser keeps, so a guest's games can follow them into a new account. */
  guestId: string | null;
  /** One of the avatar pictures, or null for the default. */
  avatar: string | null;
  /** They've had the one game anyone can play without an account (`mustSignIn`). */
  freeGameUsed?: boolean;
}

/** Chosen by the host in the lobby. */
export interface RoomSettings {
  /** How many people can be in the room. */
  maxPlayers: number;
  /**
   * Whether someone arriving mid-game joins it, or waits for the next one. On by default:
   * new rooms let late joiners straight into the running game until the host turns it off.
   */
  lateJoin: boolean;
  /** Whether the room appears on the Open Rooms page so anyone can join. */
  isPublic: boolean;
  /**
   * The countries the room's questions lean to, starting with the host's; none is General only.
   * Rooms from before countries have none set, and draw from everything.
   */
  countries?: string[];
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  maxPlayers: MAX_PLAYERS,
  lateJoin: true,
  isPublic: false,
};

export interface RoomChatMessage {
  id: string;
  playerId: string;
  nickname: string;
  avatar: string | null;
  text: string;
  at: number;
  /** The message this one answers, as it read then. */
  replyTo?: { id: string; playerId: string; nickname: string; text: string };
  /** One for each player who reacted, in the order they did. */
  reactions?: { playerId: string; nickname: string; emoji: string }[];
}

/** Enough for a long game night: the chat stays for as long as the room is open. */
export const ROOM_CHAT_LIMIT = 300;
export const ROOM_CHAT_MAX_LENGTH = 200;

export interface NightScore {
  playerId: string;
  nickname: string;
  wins: number;
  games: number;
  /**
   * Players finished ahead of, over all the games: what separates people level on wins. Missing
   * from rooms saved before it was counted.
   */
  beaten?: number;
}

/** Whose room it is, in enough detail to know them again if they leave and come back. */
export interface RoomOwner {
  playerId: string;
  userId: string | null;
  guestId: string | null;
}

/** Someone who left the room or was dropped, so they're the same player if they come back. */
export interface FormerPlayer extends RoomOwner {
  sessionToken: string;
}

/** How many former players a room remembers. */
const FORMER_PLAYERS_KEPT = 40;

export interface RoomState {
  code: string;
  createdAt: number;
  /** Who is hosting right now: the owner, or whoever is standing in while they're away. */
  hostId: string | null;
  /**
   * Who the host role belongs to: whoever opened the room, until they hand it over. If they
   * leave or drop off, someone stands in and they get it back on their return. Missing from
   * rooms saved before it was kept, where it's taken to be the host.
   */
  owner?: RoomOwner | null;
  /** In join order. */
  players: Player[];
  /** Newest first. Missing from rooms saved before it was kept. */
  former?: FormerPlayer[];
  lastActivityAt: number;
  /** The game picked in the lobby and its settings. */
  game: GameConfig;
  /** The game being played, or the one that just finished. */
  session: GameSession | null;
  /** Missing from rooms saved before room settings existed. */
  settings?: RoomSettings;
  /** How many people the host's plan allows here. Missing: `MAX_PLAYERS`. */
  limit?: number;
  /** The host has Pro (or had, when they came in): nobody here needs an account to keep playing. */
  proHost?: boolean;
  /** Whizard isn't taking new accounts just now, so nobody can be asked to make one. */
  signupsPaused?: boolean;
  /** IDs of content (such as questions) this room has used, newest first, so games don't repeat. */
  recentContent?: string[];
  /** Queued games for Game Night Playlist mode. */
  playlist?: string[];
  /** Running wins tally across games played in this room. */
  nightScores?: Record<string, NightScore>;
  /** Player IDs whose wins count for another row of the tally: one person, joined more than once. */
  sameAs?: Record<string, string>;
  /** The room chat, oldest first (the last ROOM_CHAT_LIMIT). Lasts as long as the room. */
  chat?: RoomChatMessage[];
  /**
   * IDs of the last messages done for each player, newest last. A phone that lost its connection
   * sends again what it never heard back about, and this keeps it from counting twice.
   */
  handled?: Record<string, string[]>;
}

/** How many messages are remembered for each player: far more than a dropped connection holds. */
export const HANDLED_LIMIT = 40;

export function wasHandled(state: RoomState, playerId: string, id: string | undefined): boolean {
  return id !== undefined && !!state.handled?.[playerId]?.includes(id);
}

export function markHandled(state: RoomState, playerId: string, id: string | undefined): RoomState {
  if (id === undefined) return state;
  const here = new Set(state.players.map((p) => p.id));
  const kept = Object.entries(state.handled ?? {}).filter(([player]) => here.has(player));
  const mine = [...(state.handled?.[playerId] ?? []), id].slice(-HANDLED_LIMIT);
  return { ...state, handled: { ...Object.fromEntries(kept), [playerId]: mine } };
}

export interface PlayerSnapshot {
  id: string;
  nickname: string;
  connected: boolean;
  /** Public account handle, so other players can add them as a friend. */
  username: string | null;
  avatar: string | null;
  /** They're waiting on signing in: they've had their free game, and aren't in this one. */
  mustSignIn: boolean;
}

export interface RoomSnapshot {
  code: string;
  hostId: string | null;
  players: PlayerSnapshot[];
  phase: RoomPhase;
  game: GameConfig;
  settings: RoomSettings;
  /** The most the host can set `maxPlayers` to. */
  limit: number;
  /** Players who quit the current game and are waiting in the lobby for the next one. */
  sittingOut: string[];
  playlist: string[];
  nightScores: Required<NightScore>[];
  chat: RoomChatMessage[];
}

/** IDs of players with an open connection right now. */
export type ConnectedIds = ReadonlySet<string>;

export interface JoinRequest {
  nickname: string;
  sessionToken?: string | undefined;
  guestId?: string | undefined;
  account?: AccountIdentity | null | undefined;
  /** Whether this browser has already had its free game, here or in any other room. */
  freeGameUsed?: boolean | undefined;
  avatar?: string | null | undefined;
}

export type JoinError = "nickname_invalid" | "nickname_taken" | "room_full";

export type JoinResult =
  | { ok: true; state: RoomState; player: Player; rejoined: boolean }
  | { ok: false; error: JoinError };

export function createRoomState(
  code: string,
  now: number,
  game: GameConfig = defaultGameConfig(),
): RoomState {
  return {
    code,
    createdAt: now,
    hostId: null,
    players: [],
    lastActivityAt: now,
    game,
    session: null,
    settings: DEFAULT_ROOM_SETTINGS,
  };
}

export function roomSettings(state: RoomState): RoomSettings {
  return { ...DEFAULT_ROOM_SETTINGS, ...state.settings };
}

/** How many people this room may hold. */
export const roomLimit = (state: RoomState): number => state.limit ?? MAX_PLAYERS;

/** How many people can be in it right now: what the host chose, within the limit. */
export const roomCapacity = (state: RoomState): number =>
  Math.min(roomSettings(state).maxPlayers, roomLimit(state));

/**
 * Makes room for as many people as the host's plan covers. It only ever goes up, so a room
 * doesn't shrink under the people in it when someone else hosts. A room still set to its old
 * limit opens up to the new one.
 */
export function raiseLimit(state: RoomState, people: number): RoomState {
  const before = roomLimit(state);
  const limit = Math.min(people, MAX_ROOM_PEOPLE);
  if (limit <= before) return state;
  const settings = roomSettings(state);
  return {
    ...state,
    limit,
    settings: settings.maxPlayers === before ? { ...settings, maxPlayers: limit } : settings,
  };
}

export type RoomSettingsError = "not_host" | "bad_settings";

/** The host changes who can join. Doesn't remove anyone already in the room. */
export function configureRoom(
  state: RoomState,
  playerId: string,
  patch: Partial<RoomSettings>,
): { ok: true; state: RoomState } | { ok: false; error: RoomSettingsError } {
  if (state.hostId !== playerId) return { ok: false, error: "not_host" };
  const next = { ...roomSettings(state), ...patch };
  if (
    !Number.isInteger(next.maxPlayers) ||
    next.maxPlayers < MIN_ROOM_CAPACITY ||
    next.maxPlayers > roomLimit(state) ||
    (next.countries !== undefined && !isCountryList(next.countries))
  ) {
    return { ok: false, error: "bad_settings" };
  }
  return { ok: true, state: { ...state, settings: next } };
}

/**
 * The place in the room that's already this person's, if they have one: by the token this
 * browser was given, else the browser itself, else their account. Someone playing on two devices
 * with one account keeps two places, unless they come in under the name they're already using.
 */
export function placeOf(
  state: RoomState,
  request: JoinRequest,
  connected: ConnectedIds,
): Player | null {
  const { sessionToken, guestId, account } = request;
  const otherAccount = (p: Player) =>
    !!account && !!p.account && p.account.userId !== account.userId;
  return (
    state.players.find((p) => sessionToken !== undefined && p.sessionToken === sessionToken) ??
    state.players.find((p) => !!guestId && p.guestId === guestId && !otherAccount(p)) ??
    state.players.find(
      (p) =>
        !!account &&
        p.account?.userId === account.userId &&
        (!connected.has(p.id) || sameNickname(p.nickname, request.nickname)),
    ) ??
    null
  );
}

/**
 * Puts someone back in a place in the room: the same player, with their score. For a place that
 * isn't provably theirs (`placeOf`), only once somebody in the room has said it's them.
 */
export function returnToPlace(
  state: RoomState,
  place: Player,
  request: JoinRequest,
  connected: ConnectedIds,
  now: number,
): Extract<JoinResult, { ok: true }> {
  // Signing in between visits upgrades the player; a signed-out reconnect keeps what they had.
  const player = {
    ...place,
    lastSeenAt: now,
    account: request.account ?? place.account,
    guestId: request.guestId ?? place.guestId,
    avatar: request.avatar ?? place.avatar ?? null,
    freeGameUsed: place.freeGameUsed || request.freeGameUsed || false,
  };
  const players = state.players.map((p) => (p.id === player.id ? player : p));
  let next = recogniseOwner({ ...state, players, lastActivityAt: now }, player, connected);
  // The game started without them while they signed in: now they can come into it.
  if (mustSignIn(state, place) && !mustSignIn(next, player) && roomSettings(state).lateJoin) {
    next = gamePlayerJoined(next, player, now);
  }
  return {
    ok: true,
    rejoined: true,
    player,
    state: settle(next, with_(connected, player.id), now),
  };
}

export function joinRoom(
  state: RoomState,
  request: JoinRequest,
  connected: ConnectedIds,
  now: number,
  newIds: () => { id: string; sessionToken: string },
): JoinResult {
  const place = placeOf(state, request, connected);
  if (place) return returnToPlace(state, place, request, connected, now);

  // Someone who was in the running game and left the room (or was dropped after a long time
  // offline) comes back as the same player, and picks the game up where they left it.
  const returning = returningEntry(state, {
    account: request.account ?? null,
    guestId: request.guestId ?? null,
  });
  // Between games they're the same player too, so tonight's wins stay with them.
  const formerId = returning?.playerId ?? formerPlayer(state, request)?.playerId;
  const taken = (name: string) => state.players.some((p) => sameNickname(p.nickname, name));
  const nickname =
    returning && !taken(returning.nickname)
      ? returning.nickname
      : normalizeNickname(request.nickname);
  if (!nickname) return { ok: false, error: "nickname_invalid" };
  // Checked before the room being full: an offline player's place may be this person's own.
  if (taken(nickname)) return { ok: false, error: "nickname_taken" };
  if (state.players.length >= roomCapacity(state)) {
    return { ok: false, error: "room_full" };
  }

  const fresh = newIds();
  const player: Player = {
    ...fresh,
    id: formerId ?? fresh.id,
    nickname,
    joinedAt: now,
    lastSeenAt: now,
    account: request.account ?? null,
    guestId: request.guestId ?? null,
    avatar: request.avatar ?? null,
    freeGameUsed: request.freeGameUsed ?? false,
  };
  let next: RoomState = recogniseOwner(
    {
      ...state,
      players: [...state.players, player],
      former: (state.former ?? []).filter((f) => f.playerId !== player.id),
      lastActivityAt: now,
    },
    player,
    connected,
  );
  if (returning) next = gamePlayerReturned(next, player.id, now);
  else if (roomSettings(state).lateJoin && !mustSignIn(next, player))
    next = gamePlayerJoined(next, player, now);
  return {
    ok: true,
    rejoined: formerId !== undefined,
    player,
    state: settle(next, with_(connected, player.id), now),
  };
}

/** The player this person was when they were last in the room, if it isn't in it now. */
function formerPlayer(state: RoomState, request: JoinRequest): FormerPlayer | undefined {
  const { sessionToken, guestId, account } = request;
  return (state.former ?? []).find(
    (f) =>
      !state.players.some((p) => p.id === f.playerId) &&
      (f.sessionToken === sessionToken ||
        (!!account && f.userId === account.userId) ||
        (!!guestId && f.guestId === guestId && !(account && f.userId))),
  );
}

function remember(state: RoomState, gone: readonly Player[]): FormerPlayer[] {
  const ids = new Set(gone.map((p) => p.id));
  return [
    ...gone.map((p) => ({ ...ownerFrom(p), sessionToken: p.sessionToken })),
    ...(state.former ?? []).filter((f) => !ids.has(f.playerId)),
  ].slice(0, FORMER_PLAYERS_KEPT);
}

export function leaveRoom(
  state: RoomState,
  playerId: string,
  connected: ConnectedIds,
  now: number,
): RoomState {
  const players = state.players.filter((p) => p.id !== playerId);
  const former = remember(
    state,
    state.players.filter((p) => p.id === playerId),
  );
  const next = gamePlayerLeft(
    { ...withOwner(state), players, former, lastActivityAt: now },
    playerId,
    now,
  );
  return settle(next, without(connected, playerId), now);
}

/**
 * A player is sent away by an admin. Unlike leaving, they don't get the host role back, and
 * they'd come back as someone new.
 */
export function removePlayer(
  state: RoomState,
  playerId: string,
  connected: ConnectedIds,
  now: number,
): RoomState {
  const after = leaveRoom(state, playerId, connected, now);
  const former = (after.former ?? []).filter((f) => f.playerId !== playerId);
  const left = { ...after, former };
  return left.owner?.playerId === playerId ? withOwner({ ...left, owner: null }) : left;
}

/**
 * The host hands the role to someone else in the room. From the owner it's for good: they don't
 * get it back by leaving and returning. Someone standing in only passes on the standing in.
 */
export function transferHost(
  state: RoomState,
  playerId: string,
  toId: string,
  connected: ConnectedIds,
): { ok: true; state: RoomState } | { ok: false; error: "not_host" | "bad_settings" } {
  if (state.hostId !== playerId) return { ok: false, error: "not_host" };
  const to = state.players.find((p) => p.id === toId);
  if (!to || !connected.has(toId)) return { ok: false, error: "bad_settings" };
  const { owner } = withOwner(state);
  return {
    ok: true,
    state: { ...state, hostId: toId, owner: owner?.playerId === playerId ? ownerFrom(to) : owner },
  };
}

export type ProfileError = "nickname_invalid" | "nickname_taken" | "game_in_progress";

export type ProfileResult =
  | { ok: true; state: RoomState; player: Player; renamed: boolean }
  | { ok: false; error: ProfileError };

/**
 * A player changes their nickname or avatar between games. Games keep the names they started
 * with, so it waits while one is running.
 */
export function updatePlayer(
  state: RoomState,
  playerId: string,
  change: { nickname: string; avatar?: string | null | undefined },
  now: number,
): ProfileResult {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: "nickname_invalid" };
  if (phaseOf(state) === "playing") return { ok: false, error: "game_in_progress" };
  const nickname = normalizeNickname(change.nickname);
  if (!nickname) return { ok: false, error: "nickname_invalid" };
  if (state.players.some((p) => p.id !== playerId && sameNickname(p.nickname, nickname))) {
    return { ok: false, error: "nickname_taken" };
  }
  const updated: Player = {
    ...player,
    nickname,
    avatar: change.avatar === undefined ? player.avatar : change.avatar,
    lastSeenAt: now,
  };
  const players = state.players.map((p) => (p.id === playerId ? updated : p));
  return {
    ok: true,
    state: { ...state, players, lastActivityAt: now },
    player: updated,
    renamed: updated.nickname !== player.nickname,
  };
}

export function markDisconnected(
  state: RoomState,
  playerId: string,
  connected: ConnectedIds,
  now: number,
): RoomState {
  const players = state.players.map((p) => (p.id === playerId ? { ...p, lastSeenAt: now } : p));
  return settle({ ...state, players, lastActivityAt: now }, without(connected, playerId), now);
}

function ownerFrom(player: Player): RoomOwner {
  return {
    playerId: player.id,
    userId: player.account?.userId ?? null,
    guestId: player.guestId,
  };
}

/** A room with no owner yet belongs to its host. */
function withOwner(state: RoomState): RoomState & { owner: RoomOwner | null } {
  if (state.owner) return { ...state, owner: state.owner };
  const host = state.players.find((p) => p.id === state.hostId);
  return { ...state, owner: host ? ownerFrom(host) : null };
}

/**
 * Notes when the player joining is the room's owner. Someone who left the room, or whose phone
 * died and who comes in on another, is a new player, so they're known by account or browser.
 */
function recogniseOwner(state: RoomState, player: Player, connected: ConnectedIds): RoomState {
  const { owner } = withOwner(state);
  if (!owner) return state;
  const away = !connected.has(owner.playerId);
  const same =
    (owner.userId !== null && owner.userId === player.account?.userId) ||
    (owner.guestId !== null && owner.guestId === player.guestId);
  return owner.playerId === player.id || (away && same)
    ? { ...state, owner: ownerFrom(player) }
    : { ...state, owner };
}

/** Applies anything that is due: removing long-gone players and handing over the host role. */
export function settle(before: RoomState, connected: ConnectedIds, now: number): RoomState {
  const state = withOwner(before);
  const gone = state.players.filter(
    (p) => !connected.has(p.id) && now - p.lastSeenAt >= DISCONNECTED_PLAYER_TTL_MS,
  );
  let pruned: RoomState = state;
  if (gone.length > 0) {
    pruned = {
      ...state,
      players: state.players.filter((p) => !gone.includes(p)),
      former: remember(state, gone),
    };
    // The game stops waiting for them. If they come back, they pick it up where they were.
    for (const p of gone) pruned = gamePlayerLeft(pruned, p.id, now);
  }
  // The first host of a new room owns it.
  return withOwner(resolveHost(pruned, connected, now));
}

function resolveHost(state: RoomState, connected: ConnectedIds, now: number): RoomState {
  // Whoever stood in while the owner was away gives the role back as soon as they return.
  const ownerId = state.owner?.playerId;
  if (ownerId && connected.has(ownerId) && state.players.some((p) => p.id === ownerId)) {
    return state.hostId === ownerId ? state : { ...state, hostId: ownerId };
  }

  const host = state.players.find((p) => p.id === state.hostId);
  if (host && (connected.has(host.id) || now - host.lastSeenAt < HOST_GRACE_MS)) return state;

  // The longest-connected player takes over. If nobody is connected, a departed
  // host is replaced by the earliest remaining player, and an absent one keeps the role.
  const successor = state.players.find((p) => connected.has(p.id)) ?? host ?? state.players[0];
  const hostId = successor?.id ?? null;
  return hostId === state.hostId ? state : { ...state, hostId };
}

/** When the room next needs to tick the game, call `settle` or check expiry, or null. */
export function nextDeadline(state: RoomState, connected: ConnectedIds): number | null {
  const deadlines: number[] = [];
  const gameWake = gameWakeAt(state);
  if (gameWake !== null) deadlines.push(gameWake);
  if (connected.size === 0) deadlines.push(state.lastActivityAt + ROOM_IDLE_TTL_MS);
  for (const player of state.players) {
    if (connected.has(player.id)) continue;
    deadlines.push(player.lastSeenAt + DISCONNECTED_PLAYER_TTL_MS);
    if (player.id === state.hostId && connected.size > 0) {
      deadlines.push(player.lastSeenAt + HOST_GRACE_MS);
    }
  }
  return deadlines.length > 0 ? Math.min(...deadlines) : null;
}

export function isExpired(state: RoomState, connected: ConnectedIds, now: number): boolean {
  return connected.size === 0 && now - state.lastActivityAt >= ROOM_IDLE_TTL_MS;
}

/**
 * Appends a chat message from a player in the room, dropping the oldest past ROOM_CHAT_LIMIT.
 * `replyTo` is the ID of the message it answers, if that one is still here.
 */
export function addChatMessage(
  state: RoomState,
  playerId: string,
  text: string,
  id: string,
  now: number,
  replyTo?: string,
): { ok: true; state: RoomState; message: RoomChatMessage } | { ok: false } {
  const player = state.players.find((p) => p.id === playerId);
  const cleaned = text.trim().replace(/\s+/g, " ");
  if (!player || !cleaned || cleaned.length > ROOM_CHAT_MAX_LENGTH) return { ok: false };
  const answered = state.chat?.find((m) => m.id === replyTo);
  const message: RoomChatMessage = {
    id,
    playerId: player.id,
    nickname: player.nickname,
    avatar: player.avatar ?? null,
    text: cleaned,
    at: now,
    ...(answered && {
      replyTo: {
        id: answered.id,
        playerId: answered.playerId,
        nickname: answered.nickname,
        text: answered.text,
      },
    }),
  };
  const chat = [...(state.chat ?? []), message].slice(-ROOM_CHAT_LIMIT);
  return { ok: true, state: { ...state, chat, lastActivityAt: now }, message };
}

/**
 * A player's reaction to a chat message, in place of any they had on it; null takes it off.
 * Each player has one reaction to a message.
 */
export function reactToChatMessage(
  state: RoomState,
  playerId: string,
  messageId: string,
  emoji: string | null,
): { ok: true; state: RoomState; message: RoomChatMessage } | { ok: false } {
  const player = state.players.find((p) => p.id === playerId);
  const before = state.chat?.find((m) => m.id === messageId);
  if (!player || !before) return { ok: false };
  const others = (before.reactions ?? []).filter((r) => r.playerId !== playerId);
  const reactions = emoji ? [...others, { playerId, nickname: player.nickname, emoji }] : others;
  const message = { ...before, reactions };
  const chat = state.chat!.map((m) => (m === before ? message : m));
  return { ok: true, state: { ...state, chat }, message };
}

/** Host sets the Game Night playlist queue (up to 8 upcoming games). */
export function setPlaylist(
  state: RoomState,
  playerId: string,
  games: readonly string[],
): { ok: true; state: RoomState } | { ok: false; error: "not_host" } {
  if (state.hostId !== playerId) return { ok: false, error: "not_host" };
  return { ok: true, state: { ...state, playlist: games.slice(0, 8) } };
}

/**
 * Host moves on to the next queued game: it comes off the queue and the finished game is put away,
 * ready for `next` to be chosen. Games that have been turned off since they were queued are passed
 * over. `expected` is the game the host saw as next, so a double tap doesn't skip one: when it
 * isn't next any more, `next` is null and nothing changes.
 */
export function advancePlaylist(
  state: RoomState,
  playerId: string,
  expected: string | undefined,
  available: (game: string) => boolean,
):
  | { ok: true; state: RoomState; next: string | null }
  | { ok: false; error: "not_host" | "game_in_progress" | "bad_settings" } {
  if (state.hostId !== playerId) return { ok: false, error: "not_host" };
  const queue = state.playlist ?? [];
  if (expected !== undefined && queue[0] !== expected) return { ok: true, state, next: null };
  if (phaseOf(state) === "playing") return { ok: false, error: "game_in_progress" };
  const at = queue.findIndex(available);
  if (at === -1) return { ok: false, error: "bad_settings" };
  return {
    ok: true,
    state: { ...state, session: null, playlist: queue.slice(at + 1) },
    next: queue[at]!,
  };
}

/** Adds a finished game's results to the room's running Game Night standings. */
export function recordNightScores(state: RoomState, summary: GameSummary): RoomState {
  if (summary.players.length < 2) return state;
  const scores: Record<string, NightScore> = { ...(state.nightScores ?? {}) };
  for (const p of summary.players) {
    const row = state.sameAs?.[p.playerId] ?? p.playerId;
    const nickname =
      state.players.find((pl) => pl.id === p.playerId)?.nickname ??
      scores[row]?.nickname ??
      "Player";
    const prev = scores[row] ?? {
      playerId: row,
      nickname,
      wins: 0,
      games: 0,
    };
    scores[row] = {
      playerId: row,
      nickname,
      wins: prev.wins + (p.placing === 1 ? 1 : 0),
      games: prev.games + 1,
      beaten: (prev.beaten ?? 0) + summary.players.filter((o) => o.placing > p.placing).length,
    };
  }
  return { ...state, nightScores: scores };
}

/**
 * The host says some rows of tonight's standings are one person, who joined more than once: they
 * become one row, with everything added up, and whatever they win from here on goes to it. Two
 * players who are both here now can't be one person.
 */
export function combineScores(
  state: RoomState,
  playerId: string,
  rows: readonly string[],
  connected: ConnectedIds,
): { ok: true; state: RoomState } | { ok: false; error: "not_host" | "bad_settings" } {
  if (state.hostId !== playerId) return { ok: false, error: "not_host" };
  const scores = { ...(state.nightScores ?? {}) };
  const sameAs = state.sameAs ?? {};
  const ids = [...new Set(rows.map((id) => sameAs[id] ?? id))];
  const combined = ids.flatMap((id) => scores[id] ?? []);
  const isOneOf = (id: string) => ids.includes(sameAs[id] ?? id);
  const here = state.players.filter((p) => isOneOf(p.id));
  if (
    combined.length < 2 ||
    combined.length !== ids.length ||
    here.filter((p) => connected.has(p.id)).length > 1
  ) {
    return { ok: false, error: "bad_settings" };
  }
  // Known by the name they have now, else the one they played most under.
  const present = here.find((p) => connected.has(p.id)) ?? here[0];
  const main = combined.reduce((a, b) => (b.games > a.games ? b : a));
  const sum = (of: (s: NightScore) => number) => combined.reduce((n, s) => n + of(s), 0);
  for (const id of ids) delete scores[id];
  scores[main.playerId] = {
    playerId: main.playerId,
    nickname: present?.nickname ?? main.nickname,
    wins: sum((s) => s.wins),
    games: sum((s) => s.games),
    beaten: sum((s) => s.beaten ?? 0),
  };
  const moved = [...ids, ...Object.keys(sameAs).filter(isOneOf)]
    .filter((id) => id !== main.playerId)
    .map((id) => [id, main.playerId]);
  return {
    ok: true,
    state: { ...state, nightScores: scores, sameAs: { ...sameAs, ...Object.fromEntries(moved) } },
  };
}

/**
 * Anyone can play one game without an account. After that they sign in to play another, unless
 * the room's host has Pro (a class or a church shouldn't need two hundred accounts).
 */
export function mustSignIn(state: RoomState, player: Player): boolean {
  return !player.account && !!player.freeGameUsed && !state.proHost && !state.signupsPaused;
}

/** Notes players who have had their free game, by player ID. The same state if nothing's new. */
export function markFreeGames(state: RoomState, playerIds: Iterable<string>): RoomState {
  const ids = new Set(playerIds);
  const had = (p: Player) => !p.account && !p.freeGameUsed && ids.has(p.id);
  if (!state.players.some(had)) return state;
  return {
    ...state,
    players: state.players.map((p) => (had(p) ? { ...p, freeGameUsed: true } : p)),
  };
}

/** The public view of a room. Never includes session tokens. */
export function toSnapshot(state: RoomState, connected: ConnectedIds): RoomSnapshot {
  const nightScores = Object.values(state.nightScores ?? {})
    .map((s) => ({
      ...s,
      // Someone who joined more than once is shown as the player they are now.
      playerId:
        state.players.find((p) => (state.sameAs?.[p.id] ?? p.id) === s.playerId)?.id ?? s.playerId,
      beaten: s.beaten ?? 0,
    }))
    .sort((a, b) => b.wins - a.wins || b.beaten - a.beaten || a.nickname.localeCompare(b.nickname));
  const playingNow = new Set(
    phaseOf(state) === "playing" ? (state.session?.roster ?? []).map((r) => r.playerId) : [],
  );
  return {
    code: state.code,
    hostId: state.hostId,
    players: state.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      connected: connected.has(p.id),
      username: p.account?.username ?? null,
      avatar: p.avatar ?? null,
      // Someone in the running game plays it to the end, even if another room used theirs up.
      mustSignIn: mustSignIn(state, p) && !playingNow.has(p.id),
    })),
    phase: phaseOf(state),
    game: state.game,
    settings: roomSettings(state),
    limit: roomLimit(state),
    sittingOut: sittingOut(state),
    playlist: state.playlist ?? [],
    nightScores,
    chat: state.chat ?? [],
  };
}

function with_(set: ConnectedIds, id: string): ConnectedIds {
  return new Set(set).add(id);
}

function without(set: ConnectedIds, id: string): ConnectedIds {
  const next = new Set(set);
  next.delete(id);
  return next;
}
