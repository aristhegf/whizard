import {
  CloseCode,
  ErrorCode,
  FINAL_CLOSE_CODES,
  PROTOCOL_VERSION,
  encode,
  parseServerMessage,
  type ChatMessage,
  type ClientMessage,
  type ReactionEmoji,
  type ServerMessage,
} from "@whizard/protocol";
import { ROOM_CHAT_LIMIT, type ScreenView } from "@whizard/game-core";
import { roomSocketUrl } from "./api";
import { holdRoom } from "./openRoom";
import {
  clearSession,
  guestId,
  hideRoom,
  loadAvatar,
  loadSession,
  saveAvatar,
  saveNickname,
  saveSession,
} from "./storage";

const PING_INTERVAL_MS = 5000;
/** Extra pings right after connecting, for a good clock estimate before the first question. */
const STARTUP_PINGS_MS = [150, 400, 800];
const CLOCK_SAMPLES = 8;
const MAX_RECONNECT_DELAY_MS = 10_000;
/**
 * A phone that slept or changed network can hold a socket that still says it's open but carries
 * nothing. Once this long passes with no word back, it's replaced.
 */
const SILENCE_MS = 4000;
/** The same, on coming back to the page, when a dead socket is most likely. */
const WAKE_SILENCE_MS = 2000;
/** How long a new connection gets to open before another is tried. */
const CONNECT_TIMEOUT_MS = 8000;
/** A lobby button pressed this long before the connection came back isn't sent any more. */
const COMMAND_TTL_MS = 20_000;
/** How long a press waits for the server before the page says it's still sending. */
const SLOW_SEND_MS = 600;

interface Outgoing {
  message: ClientMessage & { msgId: string };
  /** For a game move, the moment of the game it was made in: it means nothing in the next. */
  moment: string | null;
  at: number;
  /** A chat message the room has shown everyone, or refused, though its `ack` isn't here yet. */
  settled?: boolean;
}

/** A chat message of this player's that's on its way to the room. */
export interface SendingChat {
  id: string;
  text: string;
  replyTo: ChatMessage["replyTo"];
}

/** Names the round, question or turn a game is on, whichever of those the game has. */
export function momentOf(view: unknown): string {
  type Fields = Record<string, unknown>;
  const game = (view ?? {}) as Fields;
  const stage = (game.stage ?? {}) as Fields;
  const round = game.round as Fields | null | undefined;
  return JSON.stringify([
    game.game,
    game.startsAt,
    round?.index,
    stage.kind,
    stage.round,
    stage.index,
    stage.turn,
    stage.turnIndex,
    stage.startsAt,
  ]);
}

type SentSnapshot = Extract<ServerMessage, { type: "room" }>["room"];
/** The room, with the chat so far, which the server only sends in full on joining. */
export type RoomSnapshot = Omit<SentSnapshot, "chat"> & { chat: ChatMessage[] };
export type RoomReaction = Extract<ServerMessage, { type: "reaction" }>;

export interface RoomClientState {
  connection: "connecting" | "open" | "reconnecting" | "closed";
  latencyMs: number | null;
  playerId: string | null;
  room: RoomSnapshot | null;
  joining: boolean;
  joinError: string | null;
  /** The nickname is an offline player's, who might be this person: they can ask to be let in. */
  nameAway: boolean;
  /** Waiting for the room to say that offline player is them. */
  claiming: boolean;
  /** This player’s view of the current game, straight from the server. */
  game: unknown;
  /** On a television, the view of the game everyone shares. */
  screen: ScreenView | null;
  /** A problem with the last host action, e.g. not enough questions for the settings. */
  notice: string | null;
  /** Something the player pressed is taking a while to reach the room. */
  sending: boolean;
  /** This player's chat messages that the room doesn't have yet, oldest first. */
  sendingChat: SendingChat[];
  /** They tried to start another game without an account: the page asks them to sign in. */
  askingSignIn: boolean;
  /** Set when the room can’t be used any more; the UI shows it instead of the room. */
  fatal: string | null;
}

const FINAL_CLOSE_MESSAGES: Record<number, string> = {
  [CloseCode.OutdatedClient]: "Whizard has been updated. Refresh the page to keep playing.",
  [CloseCode.RoomNotFound]: "This room doesn’t exist or has expired.",
  [CloseCode.Replaced]: "You opened this room in another tab or device.",
  [CloseCode.RoomExpired]: "This room has closed because nobody was in it.",
  [CloseCode.RoomClosed]: "This room was closed by Whizard.",
  [CloseCode.RoomEnded]: "This room was ended by its host.",
  [CloseCode.Removed]: "You were removed from this room by Whizard.",
};

const QUIET_ERRORS = new Set<string>([ErrorCode.BadAction, ErrorCode.BadMessage]);

const JOIN_ERRORS = new Set<string>([
  ErrorCode.NicknameInvalid,
  ErrorCode.NicknameTaken,
  ErrorCode.RoomFull,
]);

/** Owns one room’s WebSocket: joins, rejoins after drops, and exposes state for React. */
export class RoomClient {
  private state: RoomClientState;
  private readonly listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private silenceTimer: ReturnType<typeof setTimeout> | undefined;
  private slowTimer: ReturnType<typeof setTimeout> | undefined;
  private attempts = 0;
  /** What the player did that the server hasn't confirmed, oldest first. */
  private outbox: Outgoing[] = [];
  private readonly idPrefix = Math.random().toString(36).slice(2, 10);
  private lastId = 0;
  /** This connection has joined the room, so it takes what the player does. */
  private joined = false;
  /** The game's state has arrived on this connection, so held moves can be checked against it. */
  private caughtUp = false;
  private stopped = true;
  private release: (() => void) | null = null;
  private pendingNickname: string | null = null;
  private readonly rejectionListeners = new Set<(message: string) => void>();
  private readonly reactionListeners = new Set<(reaction: RoomReaction) => void>();
  private readonly chatRefusedListeners = new Set<(why: string, text: string) => void>();
  private clockSamples: { rtt: number; offset: number }[] = [];
  private clockOffset = 0;

  /** With `screen`, it only watches the room, for a television, and never joins it. */
  constructor(
    private readonly code: string,
    private readonly screen = false,
  ) {
    this.state = {
      connection: "connecting",
      latencyMs: null,
      playerId: null,
      room: null,
      joining: !screen && loadSession(code) !== null,
      joinError: null,
      nameAway: false,
      claiming: false,
      game: null,
      screen: null,
      notice: null,
      sending: false,
      sendingChat: [],
      askingSignIn: false,
      fatal: null,
    };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): RoomClientState => this.state;

  /**
   * Hears why the server turned down a game action, for a game that says so on screen (an
   * Impostor clue that's a repeat or a blocked word). Other games leave these quiet.
   */
  readonly onRejected = (listener: (message: string) => void): (() => void) => {
    this.rejectionListeners.add(listener);
    return () => this.rejectionListeners.delete(listener);
  };

  /** Fires whenever anyone in the room throws a live emoji reaction. */
  readonly onReaction = (listener: (reaction: RoomReaction) => void): (() => void) => {
    this.reactionListeners.add(listener);
    return () => this.reactionListeners.delete(listener);
  };

  /** Hears why the room wouldn't take a chat message, with the message, to be tried again. */
  readonly onChatRefused = (listener: (why: string, text: string) => void): (() => void) => {
    this.chatRefusedListeners.add(listener);
    return () => this.chatRefusedListeners.delete(listener);
  };

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    document.addEventListener("visibilitychange", this.wake);
    window.addEventListener("pageshow", this.wake);
    window.addEventListener("online", this.wake);
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    document.removeEventListener("visibilitychange", this.wake);
    window.removeEventListener("pageshow", this.wake);
    window.removeEventListener("online", this.wake);
    this.release?.();
    this.release = null;
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.slowTimer);
    this.outbox = [];
    this.dropSocket();
  }

  join(nickname: string, avatar?: string): void {
    this.pendingNickname = nickname;
    if (avatar) saveAvatar(avatar);
    this.update({ joining: true, joinError: null, nameAway: false, claiming: false });
    this.sendJoin();
  }

  /** Says the offline player with this nickname is them, and asks the room to let them back in. */
  claim(nickname: string): void {
    this.pendingNickname = nickname;
    this.update({ claiming: true, joinError: null, nameAway: false });
    this.sendJoin();
  }

  /** Stops asking, to join under another name instead. */
  cancelClaim(): void {
    this.send({ type: "leave" });
    this.pendingNickname = null;
    this.update({ claiming: false });
  }

  /** Tells the room whether someone asking for an offline player's place is that player. */
  answerClaim(id: string, accept: boolean): void {
    this.deliver({ type: "answerClaim", id, accept });
  }

  /** Changes this player's nickname or avatar, between games. */
  updateProfile(nickname: string, avatar: string): void {
    saveAvatar(avatar);
    this.update({ notice: null });
    this.deliver({ type: "profile", nickname, avatar });
  }

  /** The server’s clock, estimated from ping round trips. Game deadlines use server time. */
  readonly serverNow = (): number => Date.now() + this.clockOffset;

  /** Host only: who can join, late join, and whether the room is listed publicly. */
  configureRoom(settings: {
    maxPlayers?: number;
    lateJoin?: boolean;
    isPublic?: boolean;
    countries?: string[];
  }): void {
    this.update({ notice: null });
    this.deliver({ type: "roomSettings", settings });
  }

  /** Host only: which game the room plays next. */
  chooseGame(game: string): void {
    this.update({ notice: null });
    this.deliver({ type: "chooseGame", game });
  }

  configure(settings: unknown): void {
    this.update({ notice: null });
    this.deliver({ type: "configure", settings });
  }

  startGame(): void {
    const { room, playerId } = this.state;
    if (room?.players.some((p) => p.id === playerId && p.mustSignIn)) return this.askSignIn(true);
    this.update({ notice: null });
    this.deliver({ type: "start" });
  }

  /** Opens the sign-in prompt, or puts it away. */
  askSignIn(on: boolean): void {
    this.update({ askingSignIn: on });
  }

  /**
   * Comes back into the room as the account just signed in to. The server reads the sign-in when
   * a connection opens, so it takes a new one; the player, their name and scores stay the same.
   */
  refreshAccount(): void {
    if (this.stopped) return;
    this.dropSocket();
    this.connect();
  }

  act(action: unknown): void {
    this.deliver({ type: "action", action });
  }

  backToLobby(): void {
    this.deliver({ type: "backToLobby" });
  }

  /** Quits the running game but stays in the room, for the next one. */
  quitGame(): void {
    this.deliver({ type: "quitGame" });
  }

  /** Goes back into the running game after quitting it, with the score kept. */
  rejoinGame(): void {
    this.deliver({ type: "rejoinGame" });
  }

  /** Sends a live emoji reaction to everyone in the room. */
  react(emoji: ReactionEmoji): void {
    this.send({ type: "react", emoji });
  }

  /** Sends a text message to the room chat, as an answer to another with `replyTo`. */
  sendChat(text: string, replyTo?: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.deliver({ type: "chat", text: trimmed, ...(replyTo ? { replyTo } : {}) });
  }

  /** Reacts to a chat message, in place of any reaction already on it; null takes it off. */
  reactToChat(messageId: string, emoji: string | null): void {
    this.deliver({ type: "chatReact", messageId, emoji });
  }

  /** Host only: set the Game Night playlist queue. */
  setPlaylist(games: string[]): void {
    this.deliver({ type: "setPlaylist", games });
  }

  /** Host only: advance to the next game in the playlist. */
  nextPlaylistGame(game: string): void {
    this.deliver({ type: "nextPlaylistGame", game });
  }

  /** Host only: make another player the host. */
  transferHost(playerId: string): void {
    this.update({ notice: null });
    this.deliver({ type: "transferHost", playerId });
  }

  /** Host only: these rows of tonight's standings are one person. */
  combineScores(playerIds: string[]): void {
    this.update({ notice: null });
    this.deliver({ type: "combineScores", playerIds });
  }

  /** Host only: end the room for everybody. */
  endRoom(): void {
    this.deliver({ type: "endRoom" });
  }

  leave(): void {
    this.send({ type: "leave" });
    clearSession(this.code);
    // Offline, the room doesn't hear it: don't bring them back to a room they chose to leave.
    hideRoom(this.code);
    this.stop();
  }

  /** Why a final close ended things; to the host who ended the room, it reads as their own doing. */
  private finalMessage(code: number): string {
    const host = this.state.playerId !== null && this.state.room?.hostId === this.state.playerId;
    if (code === CloseCode.RoomEnded && host) return "You ended this room for everyone.";
    return FINAL_CLOSE_MESSAGES[code] ?? "This room is unavailable.";
  }

  private connect(): void {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    const socket = new WebSocket(roomSocketUrl(this.code));
    this.socket = socket;
    this.connectTimer = setTimeout(() => this.replaceSocket(), CONNECT_TIMEOUT_MS);

    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      clearTimeout(this.connectTimer);
      this.attempts = 0;
      this.update({ connection: "open" });
      this.ping();
      for (const delay of STARTUP_PINGS_MS) setTimeout(() => this.ping(), delay);
      this.pingTimer = setInterval(() => this.ping(), PING_INTERVAL_MS);
      this.sendJoin();
    });

    socket.addEventListener("message", (event) => {
      if (this.socket !== socket) return;
      clearTimeout(this.silenceTimer);
      this.silenceTimer = undefined;
      const message = parseServerMessage(event.data);
      if (message) this.handle(message);
      else console.warn("Ignored a message from the server that couldn’t be read");
    });

    socket.addEventListener("close", (event) => {
      if (this.socket !== socket) return;
      this.dropSocket();
      if (this.stopped) return;

      if (FINAL_CLOSE_CODES.has(event.code)) {
        if (event.code !== CloseCode.Replaced && !this.screen) clearSession(this.code);
        this.stop();
        this.update({
          connection: "closed",
          sending: false,
          fatal: this.state.fatal ?? this.finalMessage(event.code),
        });
        return;
      }

      this.update({ connection: "reconnecting" });
      const delay = Math.min(MAX_RECONNECT_DELAY_MS, 500 * 2 ** this.attempts++);
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    });
  }

  /** Lets go of the current socket, whatever state it's in. Its events are ignored from here. */
  private dropSocket(): void {
    clearInterval(this.pingTimer);
    clearTimeout(this.connectTimer);
    clearTimeout(this.silenceTimer);
    this.silenceTimer = undefined;
    this.joined = false;
    this.caughtUp = false;
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000);
  }

  /** The socket has gone quiet or never opened: start again on a new one at once. */
  private replaceSocket(): void {
    if (this.stopped) return;
    this.dropSocket();
    this.update({ connection: "reconnecting" });
    this.connect();
  }

  /** Expects to hear something back by `ms` from now, and gives up on the socket if not. */
  private expectReply(ms = SILENCE_MS): void {
    this.silenceTimer ??= setTimeout(() => this.replaceSocket(), ms);
  }

  /** Back on the page, or back online: check the connection now rather than in its own time. */
  private readonly wake = (): void => {
    if (this.stopped || document.hidden) return;
    if (this.reconnectTimer !== undefined) {
      this.connect();
    } else if (this.socket?.readyState === WebSocket.OPEN) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = undefined;
      this.expectReply(WAKE_SILENCE_MS);
      this.ping();
    }
  };

  /**
   * Sends something the player did, and keeps it until the server says it has it. With the
   * connection down it goes as soon as it's back, so a press is never quietly lost.
   */
  private deliver(message: ClientMessage): void {
    if (this.stopped) return;
    const item: Outgoing = {
      message: { ...message, msgId: `${this.idPrefix}${++this.lastId}` },
      moment: message.type === "action" ? momentOf(this.state.game) : null,
      at: Date.now(),
    };
    this.outbox.push(item);
    this.watchOutbox();
    if (item.moment === null ? this.joined : this.caughtUp) {
      if (this.send(item.message)) this.expectReply();
    } else if (this.reconnectTimer !== undefined) {
      this.connect();
    }
  }

  /** Sends again what the last connection may have lost, once this one has caught up. */
  private resend(actions: boolean): void {
    const now = Date.now();
    const moment = momentOf(this.state.game);
    this.outbox = this.outbox.filter((item) => {
      if ((item.moment !== null) !== actions) return true;
      if (actions) return item.moment === moment;
      // A late chat message is still worth sending; a late press of a button isn't.
      return item.message.type === "chat" || now - item.at < COMMAND_TTL_MS;
    });
    for (const item of this.outbox) {
      if ((item.moment !== null) === actions) this.send(item.message);
    }
    this.watchOutbox();
  }

  /** Says "sending" while the oldest unconfirmed press has waited long enough to wonder about. */
  private watchOutbox(): void {
    clearTimeout(this.slowTimer);
    const oldest = this.outbox[0];
    const wait = oldest ? oldest.at + SLOW_SEND_MS - Date.now() : Infinity;
    const sending = wait <= 0;
    if (sending !== this.state.sending) this.update({ sending });
    this.updateSendingChat();
    if (oldest && !sending) this.slowTimer = setTimeout(() => this.watchOutbox(), wait);
  }

  private updateSendingChat(): void {
    const chat = this.state.room?.chat ?? [];
    const sending = this.outbox.flatMap(({ message, settled }) =>
      message.type === "chat" && !settled
        ? [
            {
              id: message.msgId,
              text: message.text,
              replyTo: chat.find((m) => m.id === message.replyTo),
            },
          ]
        : [],
    );
    if (sending.length > 0 || this.state.sendingChat.length > 0) {
      this.update({ sendingChat: sending });
    }
  }

  /** This player's oldest chat message on its way has been dealt with. Returns its text. */
  private settleChat(): string | null {
    const item = this.outbox.find((i) => i.message.type === "chat" && !i.settled);
    if (item?.message.type !== "chat") return null;
    item.settled = true;
    this.updateSendingChat();
    return item.message.text;
  }

  private handle(message: ServerMessage): void {
    switch (message.type) {
      case "welcome": {
        const me = message.room.players.find((p) => p.id === message.playerId);
        if (me) {
          saveSession(this.code, { sessionToken: message.sessionToken, nickname: me.nickname });
          saveNickname(me.nickname);
        }
        this.pendingNickname = null;
        this.release ??= holdRoom(this.code);
        if (this.clockSamples.length === 0) this.clockOffset = message.serverTime - Date.now();
        this.update({
          playerId: message.playerId,
          room: { ...message.room, chat: message.room.chat ?? [] },
          joining: false,
          claiming: false,
        });
        this.joined = true;
        this.resend(false);
        // No game follows in the lobby: moves from the one that was on are over with.
        if (message.room.phase === "lobby") {
          this.outbox = this.outbox.filter((item) => item.moment === null);
          this.watchOutbox();
        }
        return;
      }
      case "room": {
        // A new name is remembered for this room and the next one.
        const id = this.state.playerId;
        const before = this.state.room?.players.find((p) => p.id === id);
        const me = message.room.players.find((p) => p.id === id);
        const session = loadSession(this.code);
        if (me && before && me.nickname !== before.nickname) {
          saveNickname(me.nickname);
          if (session) saveSession(this.code, { ...session, nickname: me.nickname });
        }
        this.update({
          room: { ...message.room, chat: message.room.chat ?? this.state.room?.chat ?? [] },
          ...(message.room.phase === "lobby" ? { game: null } : {}),
        });
        return;
      }
      case "game":
        this.update({ game: message.view });
        if (!this.caughtUp) {
          this.caughtUp = true;
          this.resend(true);
        }
        return;
      case "ack":
        this.outbox = this.outbox.filter((item) => item.message.msgId !== message.id);
        this.watchOutbox();
        return;
      case "screen":
        if (this.clockSamples.length === 0) this.clockOffset = message.serverTime - Date.now();
        this.update({
          room: { ...message.room, chat: [] },
          screen: message.view as ScreenView | null,
        });
        return;
      case "pong": {
        const rtt = performance.now() - message.t;
        this.recordClockSample(rtt, message.serverTime + rtt / 2 - Date.now());
        this.update({ latencyMs: Math.round(rtt) });
        return;
      }
      case "reaction":
        for (const listener of this.reactionListeners) listener(message);
        return;
      case "chat": {
        const room = this.state.room;
        if (!room) return;
        const said = message.message;
        // One already here has changed: someone reacted to it.
        const known = room.chat.some((m) => m.id === said.id);
        const chat = known
          ? room.chat.map((m) => (m.id === said.id ? said : m))
          : [...room.chat, said].slice(-ROOM_CHAT_LIMIT);
        this.update({ room: { ...room, chat } });
        if (!known && said.playerId === this.state.playerId) this.settleChat();
        return;
      }
      case "error":
        if (message.code === ErrorCode.BadAction) {
          for (const listener of this.rejectionListeners) listener(message.message);
        }
        if (message.code === ErrorCode.ChatRefused) {
          const text = this.settleChat() ?? "";
          for (const listener of this.chatRefusedListeners) listener(message.message, text);
          return;
        }
        if (QUIET_ERRORS.has(message.code)) return;
        if (message.code === ErrorCode.SignInRequired) return this.askSignIn(true);
        // Turned away from showing the room: nothing to retry.
        if (this.screen) {
          this.stop();
          this.update({ connection: "closed", fatal: message.message });
          return;
        }
        // Once in, a refused name change is a notice like any other.
        if (JOIN_ERRORS.has(message.code) && this.state.playerId === null) {
          this.update({
            joining: false,
            claiming: false,
            joinError: message.message,
            nameAway: message.away === true,
          });
        } else if (
          message.code === ErrorCode.RoomNotFound ||
          message.code === ErrorCode.OutdatedClient
        ) {
          this.update({ fatal: message.message });
        } else {
          this.update({ notice: message.message });
        }
        return;
    }
  }

  /** Keeps the offset from the fastest recent round trip, which has the least uncertainty. */
  private recordClockSample(rtt: number, offset: number): void {
    this.clockSamples = [...this.clockSamples, { rtt, offset }].slice(-CLOCK_SAMPLES);
    const best = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
    this.clockOffset = best.offset;
  }

  private sendJoin(): void {
    if (this.screen) {
      this.send({ type: "watch", protocolVersion: PROTOCOL_VERSION });
      return;
    }
    const session = loadSession(this.code);
    const nickname = this.pendingNickname ?? session?.nickname;
    if (nickname === undefined) return;
    this.send({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      nickname,
      guestId: guestId(),
      ...(loadAvatar() ? { avatar: loadAvatar()! } : {}),
      ...(session ? { sessionToken: session.sessionToken } : {}),
      ...(this.state.claiming ? { claim: true } : {}),
    });
  }

  private ping(): void {
    if (this.send({ type: "ping", t: performance.now() })) this.expectReply();
  }

  private send(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(encode(message));
    return true;
  }

  private update(patch: Partial<RoomClientState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
}
