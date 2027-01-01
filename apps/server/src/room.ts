import { DurableObject } from "cloudflare:workers";
import {
  extraPhotos,
  starterPeople,
  uploadedPeople,
  withDifficulty,
  withPersonCountries,
  withPictures,
} from "./whoseEyes";
import { drawContent, drawWhoseEyes, loadEnglishWords } from "@whizard/content";
import {
  addChatMessage,
  reactToChatMessage,
  applyGameAction,
  chooseGame,
  combineScores,
  configureGame,
  configureRoom,
  createRoomState,
  defaultGameConfig,
  gameModule,
  gameViewFor,
  isExpired,
  isGameId,
  joinRoom,
  leaveRoom,
  markDisconnected,
  markFreeGames,
  markHandled,
  markRecorded,
  MAX_PLAYERS,
  raiseLimit,
  roomCapacity,
  screensChanged,
  normalizeNickname,
  phaseOf,
  quitGame,
  rejoinGame,
  nextDeadline,
  photoPicture,
  placeOf,
  randomSeed,
  randomToken,
  readyPlayers,
  recordNightScores,
  removePlayer,
  returnToLobby,
  returnToPlace,
  screenViewOf,
  roomSettings,
  seededRng,
  shuffled,
  typedTextOf,
  sameNickname,
  advancePlaylist,
  setPlaylist,
  settle,
  setWordChainDictionary,
  startGame,
  tickGame,
  toSnapshot,
  transferHost,
  unrecordedResult,
  updatePlayer,
  usesCustomRounds,
  wasHandled,
  type AccountIdentity,
  type ConnectedIds,
  type ContentRequest,
  type GameError,
  type GameId,
  type GameResult,
  type JoinError,
  type JoinResult,
  type Player,
  type ProfileError,
  type RoomChatMessage,
  type RoomSnapshot,
  type RoomState,
} from "@whizard/game-core";
import {
  CloseCode,
  ErrorCode,
  PROTOCOL_VERSION,
  encode,
  isAvatarValue,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from "@whizard/protocol";
import type { Env } from "./env";
import { count, logActivity, recordPlayerDays, sizeBucket } from "./analytics";
import { loadCategoryBank, recordQuestionStats } from "./bank";
import { canChangeBank } from "./banks";
import {
  blockedTypedText,
  GAME_OFF_MESSAGE,
  newRoomSettings,
  TEXT_BLOCKED_MESSAGE,
  TOPIC_OFF_MESSAGE,
  TOPIC_UNAVAILABLE_MESSAGE,
  topicOf,
} from "./gameRules";
import { browsersWithFreeGame, recordFreeGames } from "./freeGames";
import { forgetRoomOf, liveRoomOf, removeLiveRoom, saveLiveRoom, saveRoomOf } from "./liveRooms";
import { recordMatch } from "./matches";
import { blockedWords, NAME_BLOCKED_MESSAGE, recordName, refusedName } from "./moderation";
import { isActive, isProUser, loadPro, peopleFor } from "./pro";
import { retiredQuestions } from "./reports";
import { loadSeen, recordSeen, viewerKey } from "./seen";
import { siteSettings } from "./settings";
import { getTopics, settingsTopicProblems } from "./topics";

const STATE_KEY = "room";
const CHAT_KEY = "chat";
/** At most this many chat messages from one player in this long. */
const CHAT_WINDOW_MESSAGES = 6;
const CHAT_WINDOW_MS = 6000;
/** The host's jigsaw photo, if they've brought one. Deleted with the room. */
const PHOTO_KEY = "photo";

interface StoredPhoto {
  id: string;
  type: string;
  data: ArrayBuffer;
}

export type PhotoResult =
  { ok: true; id: string } | { ok: false; status: number; error: string; message: string };
const OPEN = 1;
/** How many televisions can show one room at once. */
const MAX_SCREENS = 10;

/** Set by the Worker after it checks the sign-in cookie. Never taken from the client. */
export const ACCOUNT_HEADER = "X-Whizard-Account";

interface SocketAttachment {
  /** null until the socket joins as a player. */
  playerId: string | null;
  account: AccountIdentity | null;
  /** A television showing the room: it gets the shared view and can't do anything. */
  screen?: boolean;
  /** Waiting for the room to say that an offline player's place is theirs. */
  claim?: Claim;
  /** The room said it wasn't: this connection can't ask again. */
  refused?: boolean;
}

interface Claim {
  id: string;
  /** The place they're asking for. */
  playerId: string;
  guestId: string | null;
}

/**
 * Pages ping every 5 seconds. A phone that has locked or lost its signal can look connected long
 * after it stopped, so past this the player may be asked for from another browser.
 */
const QUIET_AFTER_MS = 20_000;

const JOIN_ERROR_MESSAGES: Record<JoinError, string> = {
  nickname_invalid: "Pick a nickname between 1 and 20 characters.",
  nickname_taken: "Someone in this room already has that nickname.",
  room_full: "This room is full.",
};

const PROFILE_ERROR_MESSAGES: Record<ProfileError, string> = {
  nickname_invalid: JOIN_ERROR_MESSAGES.nickname_invalid,
  nickname_taken: JOIN_ERROR_MESSAGES.nickname_taken,
  game_in_progress: "You can change your name once this game is over.",
};

const GAME_ERROR_MESSAGES: Record<GameError, string> = {
  not_host: "Only the host can do that.",
  bad_settings: "Those settings aren’t available.",
  not_enough_players: "You need more players to start this game.",
  sign_in_required: "Sign in to play the next game.",
  game_in_progress: "A game is already running.",
  no_game: "There’s no game running.",
  no_content: "There aren’t any questions for those settings yet.",
  bad_action: "That move isn’t allowed right now.",
};

/**
 * When a Pro host asks for more rounds than a bank holds (up to 500), keep the first pass untouched
 * and append reshuffled passes so the game runs the full requested count without crashing.
 */
function expandToCount<T>(items: T[], target: number, seed: number): T[] {
  if (items.length === 0 || items.length >= target) return items;
  const rng = seededRng(seed ^ 0x51a7);
  const out = [...items];
  while (out.length < target) {
    for (const item of shuffled(items, rng)) {
      out.push(item);
      if (out.length >= target) break;
    }
  }
  return out;
}

/** What a player's history of seen content is kept under: the quiz topic, or the game. */
function historyCategory(request: ContentRequest): string {
  if (request.kind === "quiz-questions") return request.category;
  if (request.kind === "most-likely-to-prompts") return "most-likely-to";
  if (request.kind === "impostor-words") return "impostor";
  if (request.kind === "how-well-questions") return "how-well";
  if (request.kind === "bluff-sets") return "bluff-master";
  if (request.kind === "higher-lower-rounds") return "higher-lower";
  if (request.kind === "whose-eyes-people") return "whose-eyes";
  if (request.kind === "emoji-puzzles") return "emoji-decoder";
  if (request.kind === "say-what-puzzles") return "say-what";
  if (request.kind === "mind-reader-secrets") return "mind-reader";
  if (request.kind === "word-chain") return "word-chain";
  if (request.kind === "category-clash") return "category-clash";
  if (request.kind === "would-you-rather-prompts") return "would-you-rather";
  if (request.kind === "predict-me-prompts") return "predict-me";
  return request.kind === "connections-puzzle" ? "connections" : "word-rush";
}

/**
 * One instance per room code, holding the authoritative room state. Uses the WebSocket
 * hibernation API so rooms aren’t billed while they wait for messages.
 */
export class Room extends DurableObject<Env> {
  private cached: RoomState | null | undefined;
  /** What was last written to the admin rooms list, so unchanged rooms aren't rewritten. */
  private listed: string | undefined;
  /** When each player's page last sent anything. */
  private readonly lastHeard = new Map<string, number>();
  private readonly startedAt = Date.now();
  /** Per-player reaction cooldown (ms timestamp) so rapid taps don't flood the room. */
  private readonly lastReaction = new Map<string, number>();
  /** When each player last sent chat messages, so nobody can flood the room. */
  private readonly recentChat = new Map<string, number[]>();
  /** In a big room: the next time everyone is told what has changed. */
  private flushing: ReturnType<typeof setTimeout> | undefined;
  /** The same for news of the room itself, held back while a game is on. */
  private newsWaiting: ReturnType<typeof setTimeout> | undefined;
  /** The room message everyone last got, and when: in a big room it's only sent again if it's new. */
  private told: { room: string; at: number } | undefined;
  /** The state the players' game screens were last brought up to. */
  private shown: RoomState | null = null;
  /** The chat as it was last written, so it's only written again when it changes. */
  private savedChat: RoomState["chat"];

  /**
   * Claims this room for a newly generated code, for a game, optionally with settings picked
   * before the room existed (such as a topic). Returns false if the code is already in use.
   */
  async create(
    code: string,
    gameSettings?: unknown,
    gameId: GameId = "quiz",
    isPublic = false,
    people = MAX_PLAYERS,
    countries: string[] = [],
  ): Promise<boolean> {
    if (await this.load()) return false;
    const base = raiseLimit(createRoomState(code, Date.now()), people);
    const state: RoomState = {
      ...base,
      game: defaultGameConfig(gameId),
      settings: { ...roomSettings(base), isPublic, countries },
    };
    const [site, rows] = await Promise.all([siteSettings(this.env), getTopics(this.env)]);
    const settings = newRoomSettings(
      state,
      site,
      gameSettings,
      rows.map((row) => row.id),
    );
    await this.save({ ...state, game: { ...state.game, settings } });
    return true;
  }

  /**
   * Whether the room still exists, for the "return to your room" bar, and whether there's no
   * getting in, for the room code box: an offline player's place may be the asker's own. With an
   * account, also whether it's connected right now.
   */
  async status(userId?: string): Promise<{
    phase: "lobby" | "playing" | "finished";
    players: number;
    online: number;
    full: boolean;
    here: boolean;
  } | null> {
    const state = await this.current(Date.now());
    if (!state) return null;
    const connected = this.connectedIds();
    return {
      phase: phaseOf(state),
      players: state.players.length,
      online: connected.size,
      full:
        state.players.length >= roomCapacity(state) &&
        state.players.every((p) => connected.has(p.id)),
      here:
        userId !== undefined &&
        state.players.some((p) => p.account?.userId === userId && connected.has(p.id)),
    };
  }

  /**
   * The host's own photo for a jigsaw: kept with the room, and chosen as the picture. Only the
   * host can set it, between games, and only while the room is playing Jigsaw.
   */
  async setPhoto(
    sessionToken: string,
    type: string,
    data: ArrayBuffer,
    aspect = 1,
  ): Promise<PhotoResult> {
    const state = await this.current(Date.now());
    if (!state) {
      return { ok: false, status: 404, error: "room_not_found", message: "This room has closed." };
    }
    const host = state.players.find((p) => p.id === state.hostId);
    if (!host || host.sessionToken !== sessionToken) {
      return { ok: false, status: 403, error: "not_host", message: "Only the host can do that." };
    }
    if (phaseOf(state) === "playing") {
      return {
        ok: false,
        status: 409,
        error: "game_in_progress",
        message: "Choose a photo between games.",
      };
    }
    if (state.game.id !== "jigsaw") {
      return { ok: false, status: 409, error: "bad_settings", message: "Photos are for Jigsaw." };
    }
    const id = [...crypto.getRandomValues(new Uint8Array(12))]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    await this.ctx.storage.put(PHOTO_KEY, { id, type, data } satisfies StoredPhoto);
    const settings: Record<string, unknown> = {
      ...(state.game.settings as object),
      picture: "photo",
      photo: id,
    };
    // A square photo needs no shape; one in its own shape (for Insane) keeps it.
    if (aspect === 1) delete settings.photoAspect;
    else settings.photoAspect = aspect;
    const result = configureGame(state, state.hostId!, settings);
    if (!result.ok) {
      return { ok: false, status: 400, error: "bad_settings", message: "That photo didn’t work." };
    }
    await this.commit(result.state);
    return { ok: true, id };
  }

  /** The room's photo, if it has this one. */
  async photo(id: string): Promise<{ type: string; data: ArrayBuffer } | null> {
    const photo = await this.ctx.storage.get<StoredPhoto>(PHOTO_KEY);
    return photo && photo.id === id ? { type: photo.type, data: photo.data } : null;
  }

  override async fetch(request: Request): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      playerId: null,
      account: parseAccount(request.headers.get(ACCOUNT_HEADER)),
    } satisfies SocketAttachment);
    if (!(await this.load())) this.rejectMissingRoom(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const message = parseClientMessage(data);
    if (!message) {
      sendError(ws, ErrorCode.BadMessage, "Message was not understood.");
      return;
    }
    await this.receive(ws, message);
    if (message.msgId !== undefined && ws.readyState === OPEN) {
      send(ws, { type: "ack", id: message.msgId });
    }
  }

  private async receive(ws: WebSocket, message: ClientMessage): Promise<void> {
    const heardFrom = attachmentOf(ws)?.playerId;
    if (heardFrom) this.lastHeard.set(heardFrom, Date.now());

    switch (message.type) {
      case "ping":
        send(ws, { type: "pong", t: message.t, serverTime: Date.now() });
        return;
      case "join":
        await this.handleJoin(ws, message);
        return;
      case "answerClaim":
        await this.handleAnswerClaim(ws, message);
        return;
      case "watch":
        await this.handleWatch(ws, message);
        return;
      case "leave":
        await this.handleLeave(ws);
        return;
      case "transferHost":
        await this.handleGame(ws, message.msgId, (state, playerId) => {
          const result = transferHost(state, playerId, message.playerId, this.connectedIds());
          return result.ok || result.error === "not_host"
            ? result
            : { ...result, message: "They’re not in the room right now." };
        });
        await this.fitPlan();
        return;
      case "combineScores":
        await this.handleGame(ws, message.msgId, (state, playerId) => {
          const result = combineScores(state, playerId, message.playerIds, this.connectedIds());
          return result.ok || result.error === "not_host"
            ? result
            : { ...result, message: "Those can’t be one person: more than one is here now." };
        });
        return;
      case "endRoom":
        await this.handleEndRoom(ws);
        return;
      case "profile":
        await this.handleProfile(ws, message);
        return;
      case "roomSettings":
        await this.handleGame(ws, message.msgId, (state, playerId) => {
          const result = configureRoom(state, playerId, withoutUndefined(message.settings));
          return result.ok ? result : { ok: false, error: result.error };
        });
        return;
      case "chooseGame": {
        const [site, rows] = await Promise.all([siteSettings(this.env), getTopics(this.env)]);
        const game = message.game;
        if (!isGameId(game) || site.gamesOff.includes(game)) {
          sendError(ws, ErrorCode.BadSettings, GAME_OFF_MESSAGE);
          return;
        }
        await this.handleGame(ws, message.msgId, (state, playerId) => {
          const result = chooseGame(state, playerId, game);
          if (!result.ok || result.state === state) return result;
          // Admins' defaults and topics that are off apply here too, as for a new room.
          const settings = newRoomSettings(
            result.state,
            site,
            null,
            rows.map((row) => row.id),
          );
          return { ok: true, state: { ...result.state, game: { id: game, settings } } };
        });
        return;
      }
      case "configure": {
        const before = await this.load();
        const current = before?.game.settings;
        const playerId = attachmentOf(ws)?.playerId;
        const customNeeded = before !== null && usesCustomRounds(before.game.id, message.settings);
        const host = before?.players.find((p) => p.id === playerId);
        const [site, problems, bankAllowed, hostIsPro] = await Promise.all([
          siteSettings(this.env),
          settingsTopicProblems(this.env, message.settings),
          canChangeBank(this.env, current, message.settings),
          customNeeded && host?.account
            ? isProUser(this.env.DB, host.account.userId).catch(() => false)
            : Promise.resolve(!customNeeded),
        ]);
        const topic = topicOf(message.settings);
        const off = topic !== null && site.topicsOff.includes(topic);
        await this.handleGame(ws, message.msgId, (state, actorId) =>
          customNeeded && !hostIsPro
            ? {
                ok: false,
                error: "bad_settings",
                message:
                  "Custom rounds are a Whizard Pro feature. Go Pro to unlock up to 500 rounds.",
              }
            : problems.length > 0 || !bankAllowed
              ? { ok: false, error: "bad_settings", message: TOPIC_UNAVAILABLE_MESSAGE }
              : off
                ? { ok: false, error: "bad_settings", message: TOPIC_OFF_MESSAGE }
                : configureGame(state, actorId, message.settings),
        );
        return;
      }
      case "start":
        // Word Chain's word list loads while the countdown runs, not on the first word.
        if ((await this.load())?.game.id === "word-chain") {
          setWordChainDictionary(await loadEnglishWords());
        }
        await this.handleStart(ws, message.msgId);
        return;
      case "action":
        if (await this.refusedText(ws, message.action)) return;
        // Word Chain checks words against a big word list, loaded the first time it's needed.
        if ((await this.load())?.session?.gameId === "word-chain") {
          setWordChainDictionary(await loadEnglishWords());
        }
        await this.handleGame(
          ws,
          message.msgId,
          (state, playerId, now) => applyGameAction(state, playerId, message.action, now),
          true,
        );
        return;
      case "backToLobby":
        await this.handleGame(ws, message.msgId, (state, playerId) =>
          returnToLobby(state, playerId),
        );
        return;
      case "quitGame":
        await this.handleGame(ws, message.msgId, (state, playerId, now) =>
          quitGame(state, playerId, now),
        );
        return;
      case "rejoinGame":
        await this.handleGame(ws, message.msgId, (state, playerId, now) =>
          rejoinGame(state, playerId, now),
        );
        return;
      case "react":
        await this.handleReact(ws, message.emoji);
        return;
      case "chat":
        await this.handleChat(ws, message);
        return;
      case "chatReact":
        await this.handleChatReact(ws, message);
        return;
      case "setPlaylist": {
        const site = await siteSettings(this.env);
        const valid = message.games.filter((g) => isGameId(g) && !site.gamesOff.includes(g));
        await this.handleGame(ws, message.msgId, (state, playerId) =>
          setPlaylist(state, playerId, valid),
        );
        return;
      }
      case "nextPlaylistGame": {
        const [site, rows] = await Promise.all([siteSettings(this.env), getTopics(this.env)]);
        await this.handleGame(ws, message.msgId, (state, playerId) => {
          const moved = advancePlaylist(
            state,
            playerId,
            message.game,
            (game) => isGameId(game) && !site.gamesOff.includes(game),
          );
          if (!moved.ok) return moved;
          const nextId = moved.next;
          if (nextId === null || !isGameId(nextId)) return { ok: true, state };
          const switched = chooseGame(moved.state, playerId, nextId);
          if (!switched.ok) return switched;
          const settings = newRoomSettings(
            switched.state,
            site,
            null,
            rows.map((row) => row.id),
          );
          return { ok: true, state: { ...switched.state, game: { id: nextId, settings } } };
        });
        return;
      }
    }
  }

  private async handleReact(
    ws: WebSocket,
    emoji: Extract<ClientMessage, { type: "react" }>["emoji"],
  ): Promise<void> {
    const playerId = attachmentOf(ws)?.playerId;
    if (!playerId) return;
    const now = Date.now();
    const prev = this.lastReaction.get(playerId) ?? 0;
    if (now - prev < 500) return;
    const state = await this.load();
    const player = state?.players.find((p) => p.id === playerId);
    if (!player) return;
    this.lastReaction.set(playerId, now);
    const payload: ServerMessage = {
      type: "reaction",
      id: randomToken(6),
      playerId,
      nickname: player.nickname,
      emoji,
      at: now,
    };
    const raw = encode(payload);
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = attachmentOf(socket);
      if (attachment?.playerId || attachment?.screen) {
        try {
          socket.send(raw);
        } catch {
          // Closing sockets will be cleaned up on close.
        }
      }
    }
  }

  private async handleChat(
    ws: WebSocket,
    { text, replyTo, msgId }: Extract<ClientMessage, { type: "chat" }>,
  ): Promise<void> {
    const playerId = attachmentOf(ws)?.playerId;
    if (!playerId) {
      sendError(ws, ErrorCode.NotJoined, "You haven’t joined this room.");
      return;
    }
    // One sent again after a dropped connection isn't new, so it's neither counted nor refused.
    const before = await this.load();
    if (!before || wasHandled(before, playerId, msgId)) return;
    const now = Date.now();
    const recent = (this.recentChat.get(playerId) ?? []).filter((at) => now - at < CHAT_WINDOW_MS);
    if (recent.length >= CHAT_WINDOW_MESSAGES) {
      sendError(ws, ErrorCode.ChatRefused, "That’s a lot at once. Wait a moment, then send it.");
      return;
    }
    this.recentChat.set(playerId, [...recent, now]);
    if (await refusedName(this.env, text)) {
      sendError(ws, ErrorCode.ChatRefused, TEXT_BLOCKED_MESSAGE);
      return;
    }
    // The state as it is, not `current`: that would move a running game on without telling anyone.
    const state = await this.load();
    if (!state || wasHandled(state, playerId, msgId)) return;
    const added = addChatMessage(state, playerId, text, randomToken(6), now, replyTo);
    if (!added.ok) return;
    await this.save(markHandled(added.state, playerId, msgId));
    this.sendChat(added.message);
  }

  private async handleChatReact(
    ws: WebSocket,
    { messageId, emoji, msgId }: Extract<ClientMessage, { type: "chatReact" }>,
  ): Promise<void> {
    const playerId = attachmentOf(ws)?.playerId;
    const state = await this.load();
    if (!playerId || !state || wasHandled(state, playerId, msgId)) return;
    const reacted = reactToChatMessage(state, playerId, messageId, emoji);
    if (!reacted.ok) return;
    await this.save(markHandled(reacted.state, playerId, msgId));
    this.sendChat(reacted.message);
  }

  /** A new or changed chat message, to every player. */
  private sendChat(message: RoomChatMessage) {
    const raw = encode({ type: "chat", message });
    for (const socket of this.ctx.getWebSockets()) {
      if (attachmentOf(socket)?.playerId && socket.readyState === OPEN) socket.send(raw);
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleDisconnect(ws);
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    const state = await this.current(now);
    if (!state) return;
    const connected = this.connectedIds();

    if (isExpired(state, connected, now)) {
      for (const ws of this.ctx.getWebSockets()) ws.close(CloseCode.RoomExpired, "Room expired");
      await this.remove(state);
      return;
    }

    await this.commit(settle(state, connected, now), { gently: true });
  }

  private async handleJoin(ws: WebSocket, message: Extract<ClientMessage, { type: "join" }>) {
    if (message.protocolVersion !== PROTOCOL_VERSION) {
      sendError(
        ws,
        ErrorCode.OutdatedClient,
        "Whizard has been updated. Refresh the page to keep playing.",
      );
      ws.close(CloseCode.OutdatedClient, "Outdated client");
      return;
    }
    const before = await this.current(Date.now());
    if (!before) {
      this.rejectMissingRoom(ws);
      return;
    }
    const attachment = attachmentOf(ws);
    if (attachment?.playerId || attachment?.screen) return;
    const account = attachment?.account ?? null;

    const avatar = isAvatarValue(message.avatar) ? message.avatar : undefined;
    const request = { ...message, avatar, account };
    // A new player's nickname is checked against the blocked words; a returning one keeps theirs.
    if (
      !placeOf(before, request, this.connectedIds()) &&
      (await refusedName(this.env, message.nickname))
    ) {
      sendError(ws, ErrorCode.NicknameInvalid, NAME_BLOCKED_MESSAGE);
      return;
    }
    const [used, { signupsPaused }] = await Promise.all([
      account || !message.guestId
        ? new Set<string>()
        : browsersWithFreeGame(this.env, [message.guestId]),
      siteSettings(this.env),
    ]);
    // Read again: others may have played while the name was being checked, and saving the room
    // as it was before would undo their answers.
    const now = Date.now();
    const state = await this.current(now);
    if (!state) {
      this.rejectMissingRoom(ws);
      return;
    }
    if (attachmentOf(ws)?.playerId) return;

    const result = joinRoom(
      { ...state, signupsPaused },
      { ...request, freeGameUsed: used.size > 0 },
      this.connectedIds(),
      now,
      () => ({ id: randomToken(9), sessionToken: randomToken(24) }),
    );
    if (!result.ok) {
      const nickname = normalizeNickname(message.nickname);
      const holder =
        result.error === "nickname_taken" && nickname && !attachment?.refused
          ? state.players.find((p) => sameNickname(p.nickname, nickname) && this.away(p.id, now))
          : undefined;
      if (holder && message.claim) {
        ws.serializeAttachment({
          playerId: null,
          account,
          claim: { id: randomToken(6), playerId: holder.id, guestId: message.guestId ?? null },
        } satisfies SocketAttachment);
        this.sendToPlayers(this.snapshot(state));
        return;
      }
      if (attachment?.claim) this.dropClaim(ws, state);
      if (holder) {
        send(ws, {
          type: "error",
          code: ErrorCode.NicknameTaken,
          message: `${holder.nickname} is in this room but offline.`,
          away: true,
        });
      } else {
        sendError(ws, result.error, JOIN_ERROR_MESSAGES[result.error]);
      }
      return;
    }
    await this.seat(ws, result, account);
  }

  /** Whether a player is offline, or looks connected but hasn't been heard from for a while. */
  private away(playerId: string, now: number): boolean {
    const heard = this.lastHeard.get(playerId) ?? this.startedAt;
    return !this.connectedIds().has(playerId) || now - heard >= QUIET_AFTER_MS;
  }

  /** Gives a connection its player's place, taking it over from any other they had open. */
  private async seat(
    ws: WebSocket,
    result: Extract<JoinResult, { ok: true }>,
    account: AccountIdentity | null,
  ) {
    for (const other of this.socketsFor(result.player.id)) {
      other.serializeAttachment(null);
      other.close(CloseCode.Replaced, "Opened somewhere else");
    }
    ws.serializeAttachment({ playerId: result.player.id, account } satisfies SocketAttachment);
    this.lastHeard.set(result.player.id, Date.now());
    await this.commit(result.state, { joined: { ws, player: result.player }, gently: true });
    if (account) {
      await this.noteAccount(() => saveRoomOf(this.env, account.userId, result.state.code));
      if (result.state.hostId === result.player.id) await this.fitPlan();
    }
    if (!result.rejoined) {
      // The second person in is what makes it a shared room rather than a solo one.
      const shared = result.state.players.length === 2;
      await count(this.env, { room_joins: 1, ...(shared ? { rooms_shared: 1 } : {}) });
      await logActivity(this.env, "player_joined", { room: result.state.code });
      await recordName(this.env, {
        name: result.player.nickname,
        kind: "nickname",
        target: result.state.code,
        detail: result.state.code,
      });
    }
  }

  /**
   * Opens the room up to as many people as the host's plan covers, if that's more than now. With
   * Pro, it also lets everyone in it keep playing without an account.
   */
  private async fitPlan() {
    const before = await this.load();
    const host = before?.players.find((p) => p.id === before.hostId);
    if (!host?.account) return;
    let people: number;
    let pro: boolean;
    try {
      const plan = await loadPro(this.env.DB, host.account.userId);
      people = peopleFor(plan, Date.now());
      pro = isActive(plan, Date.now());
    } catch (error) {
      console.error("Couldn’t look up the host’s plan", error);
      return;
    }
    // Read again: the room may have moved on during the look-up.
    const state = await this.current(Date.now());
    if (!state || state.hostId !== host.id) return;
    const limited = raiseLimit(state, people);
    const raised = pro && !limited.proHost ? { ...limited, proHost: true } : limited;
    if (raised !== state) await this.commit(raised);
  }

  /**
   * Before a game starts: who has had their free game, some of them perhaps in another room since
   * they came in here, and whether that matters in this one.
   */
  private async checkFreeGames() {
    const before = await this.load();
    const guests = (before?.players ?? []).filter((p) => !p.account);
    if (!before || guests.length === 0) return;
    // The host may have gone Pro since they came in.
    if (!before.proHost) await this.fitPlan();
    const [used, { signupsPaused }] = await Promise.all([
      browsersWithFreeGame(
        this.env,
        guests.flatMap((p) => p.guestId ?? []),
      ),
      siteSettings(this.env),
    ]);
    // Read again: the room may have moved on during the look-ups.
    const state = await this.current(Date.now());
    if (!state) return;
    const marked = markFreeGames(
      state,
      state.players.flatMap((p) => (p.guestId && used.has(p.guestId) ? p.id : [])),
    );
    if (marked !== state || !!state.signupsPaused !== signupsPaused) {
      await this.commit({ ...marked, signupsPaused });
    }
  }

  /** Finding a way back from another device is a nice-to-have: it must never break the room. */
  private async noteAccount(write: () => Promise<void>) {
    try {
      await write();
    } catch (error) {
      console.error("Couldn’t note which room an account is in", error);
    }
  }

  /**
   * The room says whether someone asking for an offline player's place is that player. The host
   * decides; while the host is away (it may be them asking), anyone here can.
   */
  private async handleAnswerClaim(
    ws: WebSocket,
    message: Extract<ClientMessage, { type: "answerClaim" }>,
  ) {
    const playerId = attachmentOf(ws)?.playerId;
    const now = Date.now();
    const state = await this.current(now);
    if (!playerId || !state) {
      sendError(ws, ErrorCode.NotJoined, "You haven’t joined this room.");
      return;
    }
    if (state.hostId !== playerId && state.hostId && !this.away(state.hostId, now)) {
      sendError(ws, ErrorCode.NotHost, "Only the host can do that.");
      return;
    }
    const asking = this.claims().find((c) => c.claim.id === message.id);
    // Already answered, or they gave up.
    if (!asking) return;
    const account = attachmentOf(asking.ws)?.account ?? null;
    const place = state.players.find((p) => p.id === asking.claim.playerId);
    if (!message.accept || !place || !this.away(place.id, now)) {
      asking.ws.serializeAttachment({
        playerId: null,
        account,
        refused: !message.accept,
      } satisfies SocketAttachment);
      sendError(
        asking.ws,
        ErrorCode.NicknameTaken,
        message.accept
          ? JOIN_ERROR_MESSAGES.nickname_taken
          : "They said that isn’t you. Pick another nickname to join.",
      );
      this.sendToPlayers(this.snapshot(state));
      return;
    }
    const request = {
      nickname: place.nickname,
      guestId: asking.claim.guestId ?? undefined,
      account,
    };
    await this.seat(
      asking.ws,
      returnToPlace(state, place, request, this.connectedIds(), now),
      account,
    );
  }

  /** Connections waiting for the room to say an offline player's place is theirs. */
  private claims(): { ws: WebSocket; claim: Claim }[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const claim = attachmentOf(ws)?.claim;
      return claim && ws.readyState === OPEN ? [{ ws, claim }] : [];
    });
  }

  private dropClaim(ws: WebSocket, state: RoomState) {
    const account = attachmentOf(ws)?.account ?? null;
    ws.serializeAttachment({ playerId: null, account } satisfies SocketAttachment);
    this.sendToPlayers(this.snapshot(state));
  }

  /** Tells anyone asking for a place that it has gone: its player came back, or timed out. */
  private settleClaims(state: RoomState, now: number) {
    for (const { ws, claim } of this.claims()) {
      const place = state.players.some((p) => p.id === claim.playerId);
      if (place && this.away(claim.playerId, now)) continue;
      const account = attachmentOf(ws)?.account ?? null;
      ws.serializeAttachment({ playerId: null, account } satisfies SocketAttachment);
      sendError(
        ws,
        ErrorCode.NicknameTaken,
        place
          ? JOIN_ERROR_MESSAGES.nickname_taken
          : "That nickname is free again. Tap Join to come in.",
      );
    }
  }

  /**
   * A television showing the room. It takes no place in it: it isn't a player, doesn't count
   * towards how many can join, and doesn't keep the room open once everybody has gone.
   */
  private async handleWatch(ws: WebSocket, message: Extract<ClientMessage, { type: "watch" }>) {
    if (message.protocolVersion !== PROTOCOL_VERSION) {
      sendError(ws, ErrorCode.OutdatedClient, "Whizard has been updated. Refresh the page.");
      ws.close(CloseCode.OutdatedClient, "Outdated client");
      return;
    }
    const state = await this.current(Date.now());
    if (!state) {
      this.rejectMissingRoom(ws);
      return;
    }
    const attachment = attachmentOf(ws);
    if (attachment?.playerId || attachment?.screen) return;
    if (this.screens().length >= MAX_SCREENS) {
      sendError(ws, ErrorCode.RoomFull, "This room is already on as many screens as it can be.");
      return;
    }
    ws.serializeAttachment({
      playerId: null,
      account: null,
      screen: true,
    } satisfies SocketAttachment);
    const snapshot = this.snapshot(state);
    send(ws, screenMessage(state, snapshot));
    this.sendToPlayers(snapshot);
  }

  private async handleProfile(ws: WebSocket, message: Extract<ClientMessage, { type: "profile" }>) {
    const playerId = attachmentOf(ws)?.playerId;
    const before = (await this.current(Date.now()))?.players.find((p) => p.id === playerId);
    // A new name is checked against the blocked words, as it is when joining.
    if (
      before &&
      normalizeNickname(message.nickname) !== before.nickname &&
      (await refusedName(this.env, message.nickname))
    ) {
      sendError(ws, ErrorCode.NicknameInvalid, NAME_BLOCKED_MESSAGE);
      return;
    }
    // Read after the check, so nothing others did in the meantime is undone.
    const now = Date.now();
    const state = await this.current(now);
    if (!playerId || !state) {
      sendError(ws, ErrorCode.NotJoined, "You haven’t joined this room.");
      return;
    }
    const avatar = isAvatarValue(message.avatar) ? message.avatar : undefined;
    const result = updatePlayer(state, playerId, { nickname: message.nickname, avatar }, now);
    if (!result.ok) {
      sendError(ws, result.error, PROFILE_ERROR_MESSAGES[result.error]);
      return;
    }
    await this.commit(result.state);
    if (result.renamed) {
      await recordName(this.env, {
        name: result.player.nickname,
        kind: "nickname",
        target: result.state.code,
        detail: result.state.code,
      });
    }
  }

  /**
   * The host ends the room for everybody: everyone is sent away with the reason and the room
   * is deleted at once, rather than being left to close player by player. Only the host's own
   * message counts, so nobody else can close the room over them.
   */
  private async handleEndRoom(ws: WebSocket) {
    const playerId = attachmentOf(ws)?.playerId;
    const state = await this.load();
    if (!playerId || !state) {
      sendError(ws, ErrorCode.NotJoined, "You haven’t joined this room.");
      return;
    }
    if (state.hostId !== playerId) {
      sendError(ws, ErrorCode.NotHost, "Only the host can do that.");
      return;
    }
    for (const socket of this.ctx.getWebSockets()) {
      socket.serializeAttachment(null);
      socket.close(CloseCode.RoomEnded, "The host ended the room");
    }
    await this.remove(state);
  }

  private async handleLeave(ws: WebSocket) {
    const attachment = attachmentOf(ws);
    const playerId = attachment?.playerId;
    const now = Date.now();
    const state = await this.current(now);
    if (attachment?.claim && state) {
      // Not in the room yet: they've stopped asking for an offline player's place.
      this.dropClaim(ws, state);
      return;
    }
    if (!playerId || !state) {
      sendError(ws, ErrorCode.NotJoined, "You haven’t joined this room.");
      return;
    }
    ws.serializeAttachment(null);
    const next = leaveRoom(state, playerId, this.connectedIds(), now);
    ws.close(1000, "Left the room");
    const userId = state.players.find((p) => p.id === playerId)?.account?.userId;
    if (userId) await this.noteAccount(() => forgetRoomOf(this.env, userId, state.code));
    // The last one out closes the room, rather than leaving it open for half an hour.
    if (next.players.length === 0) {
      await this.remove(next);
      return;
    }
    await this.commit(next, { gently: true });
  }

  private async handleDisconnect(ws: WebSocket) {
    const attachment = attachmentOf(ws);
    const playerId = attachment?.playerId;
    const now = Date.now();
    const state = await this.current(now);
    if (attachment?.screen) {
      ws.serializeAttachment(null);
      if (state) this.sendToPlayers(this.snapshot(state));
      return;
    }
    if (attachment?.claim && state) {
      ws.serializeAttachment(null);
      this.sendToPlayers(this.snapshot(state));
      return;
    }
    if (!playerId || !state) return;
    ws.serializeAttachment(null);
    await this.commit(markDisconnected(state, playerId, this.connectedIds(), now), {
      gently: true,
    });
  }

  /**
   * Starts a game with questions the players haven't seen, as far as the bank allows: the
   * room's own history comes with its state, and each player's comes from the database.
   */
  private async handleStart(ws: WebSocket, id?: string) {
    await this.checkFreeGames();
    const before = await this.current(Date.now());
    // Admins can turn a game or a topic off after a room picked it.
    const site = await siteSettings(this.env);
    if (before && site.gamesOff.includes(before.game.id)) {
      sendError(ws, ErrorCode.BadSettings, GAME_OFF_MESSAGE);
      return;
    }
    const topic = before ? topicOf(before.game.settings) : null;
    // Belt and braces: a room can hold a topic the catalogue has since lost.
    const problems = before ? await settingsTopicProblems(this.env, before.game.settings) : [];
    if (problems.length > 0) {
      sendError(ws, ErrorCode.BadSettings, TOPIC_UNAVAILABLE_MESSAGE);
      return;
    }
    if (topic && site.topicsOff.includes(topic)) {
      sendError(ws, ErrorCode.BadSettings, TOPIC_OFF_MESSAGE);
      return;
    }
    const ready = before ? readyPlayers(before, this.connectedIds()) : [];
    const playing = ready.length;
    const needed =
      before && gameModule(before.game.id).contentNeeded(before.game.settings, playing);
    // Questions, words, Connections puzzles and prompts are tracked per player as seen; pictures
    // aren't.
    const request = needed && needed.kind !== "jigsaw-picture" ? needed : null;
    const viewers = ready.flatMap((p) => viewerKey(p) ?? []);
    const isStandardQuiz = request?.kind === "quiz-questions" && !request.bankId;
    const bank = isStandardQuiz ? await loadCategoryBank(this.env, request.category) : null;
    const history =
      request &&
      (request.kind === "quiz-questions" && request.bankId
        ? `bank:${request.bankId}`
        : historyCategory(request));
    const [seen, retired] = await Promise.all([
      history ? loadSeen(this.env, viewers, history) : new Map(),
      isStandardQuiz && bank
        ? retiredQuestions(this.env, request.category, bank)
        : new Set<string>(),
    ]);

    let bankQuestions = bank?.questions ?? [];
    if (request?.kind === "quiz-questions" && request.bankId) {
      const { results } = await this.env.DB.prepare(
        "SELECT id, prompt, choices, explanation, reference FROM user_bank_questions WHERE bank_id = ? ORDER BY position",
      )
        .bind(request.bankId)
        .all<{
          id: string;
          prompt: string;
          choices: string;
          explanation: string;
          reference: string | null;
        }>();
      if (results.length > 0) {
        bankQuestions = results.map((r) => ({
          id: r.id,
          category: request.category,
          topic: request.category,
          difficulty: "easy",
          prompt: r.prompt,
          choices: JSON.parse(r.choices) as string[],
          explanation: r.explanation,
          ...(r.reference ? { reference: r.reference } : {}),
        }));
      } else {
        bankQuestions = [];
      }
    }

    const countries = before && roomSettings(before).countries;
    // Whose Eyes? draws from the starter set and the people added to the categories since.
    // Each comes with one of their photos, picked at random from their own and any added since.
    // With countries set, any category may have to make up the numbers, so all are loaded.
    const from = request?.kind === "whose-eyes-people" && !countries ? request.categories : [];
    const [famous, extras] =
      request?.kind === "whose-eyes-people"
        ? await Promise.all([
            Promise.all([starterPeople(this.env), uploadedPeople(this.env, from)]).then(
              async ([starters, uploaded]) =>
                withPersonCountries(
                  this.env,
                  await withDifficulty(this.env, [...starters, ...uploaded]),
                ),
            ),
            extraPhotos(this.env, { topics: from }),
          ])
        : [[], new Map()];

    const options = (recent: readonly string[] | undefined) => ({
      ...(recent && { recent }),
      seen,
      retired,
      ...(countries && { countries }),
    });
    let drawn: string[] = [];
    const started = await this.handleGame(ws, id, (state, playerId, now) =>
      startGame(state, playerId, this.connectedIds(), now, randomSeed(), (req, seed, room) => {
        // The host's own photo is served by this room, so the room fills it in.
        if (req.kind === "jigsaw-picture" && req.picture === "photo" && req.photo) {
          const picture = photoPicture(state.code, req.photo, req.photoAspect);
          drawn = [];
          return [{ id: `jigsaw:photo:${req.photo}`, picture }];
        }
        if (req.kind === "whose-eyes-people") {
          const people = expandToCount(
            drawWhoseEyes(
              req.categories,
              req.count,
              seed,
              options(room.recent),
              famous,
              req.difficulty,
            ),
            req.count,
            seed,
          );
          drawn = people.map((p) => p.id);
          return withPictures(people, extras, seed);
        }
        const raw = drawContent(req, seed, options(room.recent), bankQuestions);
        const isCustomBank = req.kind === "quiz-questions" && Boolean(req.bankId);
        const wanted =
          "count" in req && typeof req.count === "number"
            ? req.count
            : "levels" in req
              ? req.levels.length
              : "rounds" in req && typeof req.rounds === "number"
                ? req.rounds
                : null;
        const content = !isCustomBank && wanted !== null ? expandToCount(raw, wanted, seed) : raw;
        drawn = content.map((q) => (q as { id: string }).id);
        return content;
      }),
    );
    if (!started) return;
    // A game in a room that has already had one is a rematch.
    await count(this.env, { games_started: 1, ...(before?.session ? { rematches: 1 } : {}) });
    const roster = (await this.load())?.session?.roster ?? [];
    await recordPlayerDays(
      this.env,
      roster.flatMap((p) => viewerKey(p) ?? []),
    );
    if (history) {
      await recordSeen(
        this.env,
        roster.flatMap((p) => viewerKey(p) ?? []),
        history,
        drawn,
        Date.now(),
      );
    }
  }

  /**
   * Text typed in a game (an Impostor clue) is checked against the blocked words, as nicknames
   * are, before the game sees it. Returns whether it was refused.
   */
  private async refusedText(ws: WebSocket, action: unknown): Promise<boolean> {
    const state = await this.load();
    // Only games that take typed text pay for loading the word list.
    if (!state || typedTextOf(state, action) === null) return false;
    if (!blockedTypedText(state, action, await blockedWords(this.env))) return false;
    sendError(ws, ErrorCode.BadAction, TEXT_BLOCKED_MESSAGE);
    return true;
  }

  /**
   * Applies a game change from a player. Returns whether it was accepted; one already done, sent
   * again after a dropped connection, is not.
   */
  private async handleGame(
    ws: WebSocket,
    id: string | undefined,
    apply: (state: RoomState, playerId: string, now: number) => GameResult,
    gently = false,
  ): Promise<boolean> {
    const playerId = attachmentOf(ws)?.playerId;
    const now = Date.now();
    const state = await this.current(now);
    if (!playerId || !state) {
      sendError(ws, ErrorCode.NotJoined, "You haven’t joined this room.");
      return false;
    }
    if (wasHandled(state, playerId, id)) return false;
    const result = apply(state, playerId, now);
    if (!result.ok) {
      sendError(ws, result.error, result.message ?? GAME_ERROR_MESSAGES[result.error]);
      return false;
    }
    await this.commit(markHandled(result.state, playerId, id), { gently });
    return true;
  }

  /**
   * Saves the state, reschedules the alarm, then sends everyone the room snapshot and their
   * own view of the game. A newly joined player gets their welcome first. A game that has just
   * finished is saved to match history once everyone has their results.
   *
   * A room of hundreds would send hundreds of messages to each of them for every tap. So there, a
   * change made `gently` (a move, someone coming or going) reaches at once only the players whose
   * own screen it changes; the rest get the new scores together, a moment later (`flush`).
   */
  private async commit(
    next: RoomState,
    {
      joined,
      gently = false,
    }: { joined?: { ws: WebSocket; player: Player }; gently?: boolean } = {},
  ) {
    const result = unrecordedResult(next);
    // Whoever played to the end without an account has now had their free game.
    const finishers = new Set(result?.summary.players.map((p) => p.playerId));
    const state = result
      ? markFreeGames(recordNightScores(markRecorded(next), result.summary), finishers)
      : next;
    await this.save(state);
    this.settleClaims(state, Date.now());
    if (joined) {
      send(joined.ws, {
        type: "welcome",
        playerId: joined.player.id,
        sessionToken: joined.player.sessionToken,
        room: this.snapshot(state),
        serverTime: Date.now(),
      });
    }

    const changed =
      gently && state.players.length > MAX_PLAYERS ? screensChanged(this.shown, state) : null;
    if (changed === null) {
      await this.tellEveryone(state, joined?.ws);
    } else {
      const now = new Set(changed);
      if (joined) now.add(joined.player.id);
      if (state.session && now.size > 0) {
        for (const ws of this.ctx.getWebSockets()) {
          const playerId = attachmentOf(ws)?.playerId;
          if (!playerId || !now.has(playerId) || ws.readyState !== OPEN) continue;
          send(ws, { type: "game", view: gameViewFor(state, playerId) });
        }
      }
      this.shown = state;
      this.flushing ??= setTimeout(() => void this.flush(), flushAfter(state.players.length));
    }

    if (result) {
      const { summary } = result;
      await recordFreeGames(
        this.env,
        result.roster.flatMap((p) =>
          !p.account && p.guestId && finishers.has(p.playerId) ? p.guestId : [],
        ),
        Date.now(),
      );
      // Topics are quiz categories; other games use `category` for their own things.
      const topic = result.gameId === "quiz" ? summary.category : null;
      await count(this.env, {
        games_finished: 1,
        game_players: summary.players.length,
        [`game_size:${sizeBucket(summary.players.length)}`]: 1,
        [`game:${result.gameId}`]: 1,
        ...(topic ? { [`topic:${topic}`]: 1 } : {}),
        ...(summary.mode ? { [`mode:${summary.mode}`]: 1 } : {}),
      });
      await logActivity(this.env, "game_finished", {
        game: result.gameId,
        topic,
        players: summary.players.length,
      });
      await recordQuestionStats(this.env, summary.items ?? []);
      try {
        await recordMatch(this.env, result, Date.now());
      } catch (error) {
        // History is a nice-to-have: a failed write must never break the room.
        console.error("Couldn’t record match", error);
      }
    }
  }

  private stopTimers() {
    if (this.flushing !== undefined) clearTimeout(this.flushing);
    if (this.newsWaiting !== undefined) clearTimeout(this.newsWaiting);
    this.flushing = undefined;
    this.newsWaiting = undefined;
  }

  /** In a big room: tells everyone what has changed since they last heard. */
  private async flush() {
    const state = await this.load();
    if (state) await this.tellEveryone(state, undefined, true);
  }

  /**
   * Sends every player the room and their own view of the game, and the televisions theirs.
   * `onlyNews` leaves out the room if it's as they last heard: it lists everyone in it, so it's
   * long. While a game is on, phones dropping in and out change it all the time and nobody is
   * looking at it, so then it waits.
   */
  private async tellEveryone(state: RoomState, except?: WebSocket, onlyNews = false) {
    this.stopTimers();
    const now = Date.now();
    const snapshot = this.snapshot(state);
    const roomMessage = encode({ type: "room", room: withoutChat(snapshot) });
    const news = !onlyNews || roomMessage !== this.told?.room;
    const wait =
      news && onlyNews && this.told && phaseOf(state) === "playing"
        ? this.told.at + ROOM_NEWS_PLAYING_MS - now
        : 0;
    const sendRoom = news && wait <= 0;
    for (const ws of this.ctx.getWebSockets()) {
      const playerId = attachmentOf(ws)?.playerId;
      if (!playerId || ws.readyState !== OPEN) continue;
      if (sendRoom && ws !== except) ws.send(roomMessage);
      if (state.session) send(ws, { type: "game", view: gameViewFor(state, playerId) });
    }
    if (sendRoom) this.told = { room: roomMessage, at: now };
    else if (wait > 0) this.newsWaiting = setTimeout(() => void this.flush(), wait);
    this.shown = state;
    const screens = this.screens();
    if (screens.length > 0) {
      const screen = encode(screenMessage(state, snapshot));
      for (const ws of screens) ws.send(screen);
    }
    await this.list(state);
  }

  /** `Close room` on the admin Rooms page: everyone is sent away and the room is deleted. */
  async closeByAdmin(): Promise<boolean> {
    const state = await this.load();
    if (!state) return false;
    for (const ws of this.ctx.getWebSockets()) {
      ws.serializeAttachment(null);
      ws.close(CloseCode.RoomClosed, "Room closed");
    }
    await this.remove(state);
    return true;
  }

  /**
   * `Remove` on the admin Moderation page: the player with this nickname is sent away and
   * leaves the room. Returns whether they were in it.
   */
  async removeByAdmin(nickname: string): Promise<boolean> {
    const now = Date.now();
    const state = await this.current(now);
    const player = state?.players.find((p) => sameNickname(p.nickname, nickname));
    if (!state || !player) return false;
    for (const ws of this.socketsFor(player.id)) {
      ws.serializeAttachment(null);
      ws.close(CloseCode.Removed, "Removed from the room");
    }
    await this.commit(removePlayer(state, player.id, this.connectedIds(), now));
    return true;
  }

  private async remove(state: RoomState) {
    // Whoever was playing has already been sent away; a television may still be showing the room.
    for (const ws of this.screens()) {
      ws.serializeAttachment(null);
      ws.close(CloseCode.RoomExpired, "Room closed");
    }
    for (const { ws } of this.claims()) this.rejectMissingRoom(ws);
    this.cached = null;
    this.stopTimers();
    this.told = undefined;
    this.shown = null;
    this.savedChat = undefined;
    this.listed = undefined;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    try {
      await removeLiveRoom(this.env, state.code);
    } catch (error) {
      console.error("Couldn’t remove the room from the admin list", error);
    }
  }

  /** Keeps the admin rooms list up to date, writing only when something shown there changed. */
  private async list(state: RoomState) {
    const room = liveRoomOf(state, this.connectedIds());
    const signature = JSON.stringify(room);
    if (signature === this.listed) return;
    this.listed = signature;
    try {
      await saveLiveRoom(this.env, room, Date.now());
    } catch (error) {
      this.listed = undefined;
      console.error("Couldn’t update the admin rooms list", error);
    }
  }

  /** The room state with the game clock brought up to date. */
  private async current(now: number): Promise<RoomState | null> {
    const state = await this.load();
    return state && tickGame(state, now);
  }

  private async load(): Promise<RoomState | null> {
    if (this.cached === undefined) {
      const state = (await this.ctx.storage.get<RoomState>(STATE_KEY)) ?? null;
      this.savedChat = await this.ctx.storage.get<RoomState["chat"]>(CHAT_KEY);
      // Rooms saved before the chat was kept on its own have it in their state.
      this.cached = state && { ...state, chat: this.savedChat ?? state.chat ?? [] };
    }
    return this.cached;
  }

  private async save(state: RoomState) {
    this.cached = state;
    // The chat is kept on its own: a game saves the room on every move, and the chat is long.
    const { chat, ...rest } = state;
    if (chat && chat !== this.savedChat) {
      this.savedChat = chat;
      await this.ctx.storage.put({ [STATE_KEY]: rest, [CHAT_KEY]: chat });
    } else {
      await this.ctx.storage.put(STATE_KEY, rest);
    }
    const deadline = nextDeadline(state, this.connectedIds());
    if (deadline === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(deadline);
  }

  private connectedIds(): ConnectedIds {
    const ids = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      const playerId = attachmentOf(ws)?.playerId;
      if (playerId && ws.readyState === OPEN) ids.add(playerId);
    }
    return ids;
  }

  /** The televisions showing this room. */
  private screens(): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws.readyState === OPEN && attachmentOf(ws)?.screen === true);
  }

  private snapshot(state: RoomState): FullSnapshot {
    return {
      ...toSnapshot(state, this.connectedIds()),
      screens: this.screens().length,
      claims: this.claims().map(({ claim }) => ({ id: claim.id, playerId: claim.playerId })),
    };
  }

  /** Tells the players about the room when its state hasn't changed: a television, or someone asking. */
  private sendToPlayers(snapshot: FullSnapshot) {
    const message = encode({ type: "room", room: withoutChat(snapshot) });
    for (const ws of this.ctx.getWebSockets()) {
      if (attachmentOf(ws)?.playerId && ws.readyState === OPEN) ws.send(message);
    }
  }

  private socketsFor(playerId: string): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => attachmentOf(ws)?.playerId === playerId);
  }

  private rejectMissingRoom(ws: WebSocket) {
    sendError(ws, ErrorCode.RoomNotFound, "This room doesn’t exist or has expired.");
    ws.close(CloseCode.RoomNotFound, "Room not found");
  }
}

/** While a game is on in a big room, news of the room itself goes out at most this often. */
const ROOM_NEWS_PLAYING_MS = 10_000;

/** How long a big room gathers changes before telling everyone: half a second for 50 people. */
const flushAfter = (people: number) => Math.min(people * 10, 2000);

/** The room, with what's known only from its connections. */
type FullSnapshot = RoomSnapshot & {
  screens: number;
  claims: { id: string; playerId: string }[];
};

/** For everyone already in the room, who has the chat: it's long, and goes out with every move. */
function withoutChat(snapshot: FullSnapshot) {
  return { ...snapshot, chat: undefined };
}

/** What a television gets: the room without its chat or anyone's account, and the shared view. */
function screenMessage(state: RoomState, snapshot: FullSnapshot): ServerMessage {
  return {
    type: "screen",
    room: {
      ...snapshot,
      players: snapshot.players.map((p) => ({ ...p, username: null })),
      chat: [],
      claims: [],
    },
    view: screenViewOf(state),
    serverTime: Date.now(),
  };
}

function withoutUndefined<T extends object>(
  value: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

function parseAccount(header: string | null): AccountIdentity | null {
  if (!header) return null;
  try {
    const value = JSON.parse(header) as Partial<AccountIdentity>;
    return typeof value.userId === "string" && typeof value.username === "string"
      ? { userId: value.userId, username: value.username }
      : null;
  } catch {
    return null;
  }
}

function attachmentOf(ws: WebSocket): SocketAttachment | null {
  return (ws.deserializeAttachment() as SocketAttachment | null) ?? null;
}

function send(ws: WebSocket, message: ServerMessage): void {
  ws.send(encode(message));
}

function sendError(ws: WebSocket, code: ErrorCode, message: string): void {
  send(ws, { type: "error", code, message });
}
