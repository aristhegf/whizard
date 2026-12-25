import {
  CloseCode,
  ErrorCode,
  FINAL_CLOSE_CODES,
  PROTOCOL_VERSION,
  encode,
  parseServerMessage,
  type ClientMessage,
  type ReactionEmoji,
  type ServerMessage,
} from "@whizard/protocol";
import type { ScreenView } from "@whizard/game-core";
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

export type RoomSnapshot = Extract<ServerMessage, { type: "room" }>["room"];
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
  private attempts = 0;
  private stopped = true;
  private release: (() => void) | null = null;
  private pendingNickname: string | null = null;
  private readonly rejectionListeners = new Set<(message: string) => void>();
  private readonly reactionListeners = new Set<(reaction: RoomReaction) => void>();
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

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.release?.();
    this.release = null;
    clearInterval(this.pingTimer);
    clearTimeout(this.reconnectTimer);
    this.socket?.close(1000);
    this.socket = null;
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
    this.send({ type: "answerClaim", id, accept });
  }

  /** Changes this player's nickname or avatar, between games. */
  updateProfile(nickname: string, avatar: string): void {
    saveAvatar(avatar);
    this.update({ notice: null });
    this.send({ type: "profile", nickname, avatar });
  }

  /** The server’s clock, estimated from ping round trips. Game deadlines use server time. */
  readonly serverNow = (): number => Date.now() + this.clockOffset;

  /** Host only: who can join, late join, and whether the room is listed publicly. */
  configureRoom(settings: { maxPlayers?: number; lateJoin?: boolean; isPublic?: boolean }): void {
    this.update({ notice: null });
    this.send({ type: "roomSettings", settings });
  }

  /** Host only: which game the room plays next. */
  chooseGame(game: string): void {
    this.update({ notice: null });
    this.send({ type: "chooseGame", game });
  }

  configure(settings: unknown): void {
    this.update({ notice: null });
    this.send({ type: "configure", settings });
  }

  startGame(): void {
    this.update({ notice: null });
    this.send({ type: "start" });
  }

  act(action: unknown): void {
    this.send({ type: "action", action });
  }

  backToLobby(): void {
    this.send({ type: "backToLobby" });
  }

  /** Quits the running game but stays in the room, for the next one. */
  quitGame(): void {
    this.send({ type: "quitGame" });
  }

  /** Goes back into the running game after quitting it, with the score kept. */
  rejoinGame(): void {
    this.send({ type: "rejoinGame" });
  }

  /** Sends a live emoji reaction to everyone in the room. */
  react(emoji: ReactionEmoji): void {
    this.send({ type: "react", emoji });
  }

  /** Sends a text message to the room chat. */
  sendChat(text: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.send({ type: "chat", text: trimmed });
  }

  /** Host only: set the Game Night playlist queue. */
  setPlaylist(games: string[]): void {
    this.send({ type: "setPlaylist", games });
  }

  /** Host only: advance to the next game in the playlist. */
  nextPlaylistGame(): void {
    this.send({ type: "nextPlaylistGame" });
  }

  /** Host only: make another player the host. */
  transferHost(playerId: string): void {
    this.update({ notice: null });
    this.send({ type: "transferHost", playerId });
  }

  /** Host only: these rows of tonight's standings are one person. */
  combineScores(playerIds: string[]): void {
    this.update({ notice: null });
    this.send({ type: "combineScores", playerIds });
  }

  /** Host only: end the room for everybody. */
  endRoom(): void {
    this.send({ type: "endRoom" });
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
    const socket = new WebSocket(roomSocketUrl(this.code));
    this.socket = socket;

    socket.addEventListener("open", () => {
      if (this.socket !== socket) return;
      this.attempts = 0;
      this.update({ connection: "open" });
      this.ping();
      for (const delay of STARTUP_PINGS_MS) setTimeout(() => this.ping(), delay);
      this.pingTimer = setInterval(() => this.ping(), PING_INTERVAL_MS);
      this.sendJoin();
    });

    socket.addEventListener("message", (event) => {
      if (this.socket !== socket) return;
      const message = parseServerMessage(event.data);
      if (message) this.handle(message);
      else console.warn("Ignored a message from the server that couldn’t be read");
    });

    socket.addEventListener("close", (event) => {
      if (this.socket !== socket) return;
      clearInterval(this.pingTimer);
      if (this.stopped) return;

      if (FINAL_CLOSE_CODES.has(event.code)) {
        if (event.code !== CloseCode.Replaced && !this.screen) clearSession(this.code);
        this.release?.();
        this.release = null;
        this.update({
          connection: "closed",
          fatal: this.state.fatal ?? this.finalMessage(event.code),
        });
        return;
      }

      this.update({ connection: "reconnecting" });
      const delay = Math.min(MAX_RECONNECT_DELAY_MS, 500 * 2 ** this.attempts++);
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    });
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
          room: message.room,
          joining: false,
          claiming: false,
        });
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
          room: message.room,
          ...(message.room.phase === "lobby" ? { game: null } : {}),
        });
        return;
      }
      case "game":
        this.update({ game: message.view });
        return;
      case "screen":
        if (this.clockSamples.length === 0) this.clockOffset = message.serverTime - Date.now();
        this.update({ room: message.room, screen: message.view as ScreenView | null });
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
        if (room.chat.some((m) => m.id === message.message.id)) return;
        this.update({
          room: { ...room, chat: [...room.chat, message.message].slice(-50) },
        });
        return;
      }
      case "error":
        if (message.code === ErrorCode.BadAction) {
          for (const listener of this.rejectionListeners) listener(message.message);
        }
        if (QUIET_ERRORS.has(message.code)) return;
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
    this.send({ type: "ping", t: performance.now() });
  }

  private send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(encode(message));
  }

  private update(patch: Partial<RoomClientState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }
}
