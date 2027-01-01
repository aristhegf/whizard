import { gameModule, type GameId } from "./games/registry";
import { isRejection, type ContentRequest, type GameSummary } from "./games/types";
import {
  MAX_ROOM_PEOPLE,
  mustSignIn,
  type AccountIdentity,
  type ConnectedIds,
  type Player,
  type RoomState,
} from "./room";

export type RoomPhase = "lobby" | "playing" | "finished";

export interface GameConfig {
  id: GameId;
  settings: unknown;
}

/** Who played, captured at the start so results can be saved even after someone leaves. */
export interface RosterEntry {
  playerId: string;
  nickname: string;
  account: AccountIdentity | null;
  guestId: string | null;
}

export interface GameSession {
  gameId: GameId;
  state: unknown;
  finished: boolean;
  startedAt: number;
  roster: RosterEntry[];
  /** Set once the result has been saved to match history. */
  recorded: boolean;
  /**
   * Players who quit this game but stayed in the room. They wait in the lobby for the next
   * one. Missing in rooms saved before players could quit a game.
   */
  quit?: string[];
}

export interface FinishedGame {
  gameId: GameId;
  startedAt: number;
  summary: GameSummary;
  roster: RosterEntry[];
}

export type GameError =
  | "not_host"
  | "bad_settings"
  | "not_enough_players"
  | "sign_in_required"
  | "game_in_progress"
  | "no_game"
  | "no_content"
  | "bad_action";

export type GameResult =
  { ok: true; state: RoomState } | { ok: false; error: GameError; message?: string };

/** What a room has already used, so the next game can pick something else. */
export interface ContentHistory {
  /** Content IDs this room used, newest first. */
  recent: readonly string[];
}

/** Draws content for a game, e.g. questions from the bank. Returns fewer items if it runs short. */
export type ContentSource = (
  request: ContentRequest,
  seed: number,
  history: ContentHistory,
) => unknown[];

/** How many used items a room remembers: several long games' worth. */
const RECENT_CONTENT_LIMIT = 300;

function contentIds(content: unknown[]): string[] {
  return content.flatMap((item) => {
    const id = (item as { id?: unknown } | null)?.id;
    return typeof id === "string" ? [id] : [];
  });
}

/**
 * How many people the game can take with these settings. Any more in the room watch it, or wait
 * for the next one.
 */
export function mostPlayers({ id, settings }: GameConfig): number {
  const module = gameModule(id);
  return module.crowd?.(settings) ? MAX_ROOM_PEOPLE : module.maxPlayers;
}

/**
 * Whose own screen changed between two states of the room, or null when it may be everybody's:
 * a game started, ended or was put away, or it's one that everyone plays together.
 */
export function screensChanged(before: RoomState | null, after: RoomState): string[] | null {
  const [was, now] = [before?.session, after.session];
  if (!now) return was ? null : [];
  if (!was || was.startedAt !== now.startedAt || was.finished !== now.finished) return null;
  if (was.state === now.state) return [];
  const module = gameModule(now.gameId);
  const moved = module.crowd?.(after.game.settings) && module.movedOn;
  return moved ? moved(was.state, now.state) : now.roster.map((r) => r.playerId);
}

export function defaultGameConfig(id: GameId = "quiz"): GameConfig {
  return { id, settings: gameModule(id).defaultSettings };
}

export function phaseOf(state: RoomState): RoomPhase {
  if (!state.session) return "lobby";
  return state.session.finished ? "finished" : "playing";
}

const fail = (error: GameError, message?: string): GameResult =>
  message === undefined ? { ok: false, error } : { ok: false, error, message };

/**
 * The host changes the game's settings: in the lobby, or once a game has finished, which
 * brings everyone back to the lobby.
 */
export function configureGame(state: RoomState, playerId: string, settings: unknown): GameResult {
  if (state.hostId !== playerId) return fail("not_host");
  if (phaseOf(state) === "playing") return fail("game_in_progress");
  const parsed = gameModule(state.game.id).settingsSchema.safeParse(settings);
  if (!parsed.success) return fail("bad_settings");
  return {
    ok: true,
    state: { ...state, session: null, game: { ...state.game, settings: parsed.data } },
  };
}

/**
 * The host picks which game the room plays next, with that game's default settings. Like
 * changing settings, it works in the lobby or once a game has finished.
 */
export function chooseGame(state: RoomState, playerId: string, id: GameId): GameResult {
  if (state.hostId !== playerId) return fail("not_host");
  if (phaseOf(state) === "playing") return fail("game_in_progress");
  if (state.game.id === id && !state.session) return { ok: true, state };
  return { ok: true, state: { ...state, session: null, game: defaultGameConfig(id) } };
}

/**
 * A player quits the running game but stays in the room: the game carries on without them,
 * and they wait in the lobby for the next one. If nobody is left playing, the game ends.
 */
export function quitGame(state: RoomState, playerId: string, now: number): GameResult {
  if (phaseOf(state) !== "playing") return fail("no_game");
  if (!state.players.some((p) => p.id === playerId)) return fail("no_game");
  const session = state.session!;
  const quit = session.quit ?? [];
  if (quit.includes(playerId)) return { ok: true, state };
  const marked = { ...state, session: { ...session, quit: [...quit, playerId] } };
  return { ok: true, state: gamePlayerLeft(marked, playerId, now) };
}

/**
 * A player who quit the running game but stayed in the room goes back into it, with their score
 * and progress. Only for someone who was in it: a newcomer waits, unless the room allows late joins.
 */
export function rejoinGame(state: RoomState, playerId: string, now: number): GameResult {
  if (phaseOf(state) !== "playing") return fail("no_game");
  if (!state.players.some((p) => p.id === playerId)) return fail("no_game");
  if (!(state.session!.roster ?? []).some((r) => r.playerId === playerId)) return fail("no_game");
  return { ok: true, state: gamePlayerReturned(state, playerId, now) };
}

/** Who quit the current game and is waiting for the next one. */
export function sittingOut(state: RoomState): string[] {
  return state.session?.quit ?? [];
}

/** Who a game started now would have in it: everyone here who doesn't have to sign in first. */
export function readyPlayers(state: RoomState, connected: ConnectedIds): Player[] {
  return state.players.filter((p) => connected.has(p.id) && !mustSignIn(state, p));
}

export function startGame(
  state: RoomState,
  playerId: string,
  connected: ConnectedIds,
  now: number,
  seed: number,
  drawContent: ContentSource,
): GameResult {
  if (state.hostId !== playerId) return fail("not_host");
  if (phaseOf(state) === "playing") return fail("game_in_progress");
  const host = state.players.find((p) => p.id === playerId);
  if (host && mustSignIn(state, host)) return fail("sign_in_required");

  const module = gameModule(state.game.id);
  const playing = readyPlayers(state, connected).slice(0, mostPlayers(state.game));
  const players = playing.map((p) => ({ id: p.id, nickname: p.nickname }));
  const waiting = state.players.some((p) => connected.has(p.id) && mustSignIn(state, p));
  const needed = module.playersNeeded?.(state.game.settings);
  if (waiting && players.length < Math.max(module.minPlayers, needed?.min ?? 0)) {
    return fail("not_enough_players", "Not enough players yet: someone still has to sign in.");
  }
  if (players.length < module.minPlayers) return fail("not_enough_players");
  if (needed && players.length < needed.min) return fail("not_enough_players", needed.message);

  const recent = state.recentContent ?? [];
  const request = module.contentNeeded(state.game.settings, players.length);
  const content = request ? drawContent(request, seed, { recent }) : [];
  if (request && content.length === 0) return fail("no_content");

  const gameState = module.setup({ settings: state.game.settings, players, content, seed, now });
  return {
    ok: true,
    state: {
      ...state,
      lastActivityAt: now,
      recentContent: [...contentIds(content), ...recent].slice(0, RECENT_CONTENT_LIMIT),
      session: {
        gameId: state.game.id,
        state: gameState,
        finished: module.isFinished(gameState),
        startedAt: now,
        roster: playing.map(rosterEntry),
        recorded: false,
        quit: [],
      },
    },
  };
}

export function applyGameAction(
  state: RoomState,
  playerId: string,
  action: unknown,
  now: number,
): GameResult {
  if (phaseOf(state) !== "playing") return fail("no_game");
  const session = state.session!;
  const module = gameModule(session.gameId);
  const parsed = module.actionSchema.safeParse(action);
  if (!parsed.success) return fail("bad_action");

  const result = module.onAction(module.tick(session.state, now), playerId, parsed.data, now);
  if (isRejection(result)) return fail("bad_action", result.rejected);
  return { ok: true, state: withGameState(state, result, now) };
}

/**
 * What the player typed in this action for the running game, for the room to check against the
 * blocked words before applying it. Null when the game takes no free text or the action isn't one.
 */
export function typedTextOf(state: RoomState, action: unknown): string | null {
  if (phaseOf(state) !== "playing") return null;
  const module = gameModule(state.session!.gameId);
  if (!module.typedText) return null;
  const parsed = module.actionSchema.safeParse(action);
  return parsed.success ? module.typedText(parsed.data) : null;
}

export function returnToLobby(state: RoomState, playerId: string): GameResult {
  if (state.hostId !== playerId) return fail("not_host");
  return { ok: true, state: { ...state, session: null } };
}

/** Advances the game clock: timeouts, reveals, next rounds. */
export function tickGame(state: RoomState, now: number): RoomState {
  if (phaseOf(state) !== "playing") return state;
  return withGameState(
    state,
    gameModule(state.session!.gameId).tick(state.session!.state, now),
    now,
  );
}

function rosterEntry(p: Player): RosterEntry {
  return { playerId: p.id, nickname: p.nickname, account: p.account, guestId: p.guestId };
}

/** Brings a player who arrived mid-game into it. Only called when the room allows late joins. */
export function gamePlayerJoined(state: RoomState, player: Player, now: number): RoomState {
  if (phaseOf(state) !== "playing") return state;
  const session = state.session!;
  const module = gameModule(session.gameId);
  const roster = session.roster ?? [];
  if (roster.length >= mostPlayers(state.game) || roster.some((r) => r.playerId === player.id)) {
    return state;
  }
  const gameState = module.onPlayerJoined(
    session.state,
    { id: player.id, nickname: player.nickname },
    now,
  );
  return withGameState(
    { ...state, session: { ...session, roster: [...roster, rosterEntry(player)] } },
    gameState,
    now,
  );
}

/**
 * Someone who was in the running game comes back to it: after quitting it, leaving the room or
 * losing their connection. The game picks them up where they were, whatever the late-join setting.
 */
export function gamePlayerReturned(state: RoomState, playerId: string, now: number): RoomState {
  if (phaseOf(state) !== "playing") return state;
  const session = state.session!;
  const entry = (session.roster ?? []).find((r) => r.playerId === playerId);
  if (!entry) return state;
  const gameState = gameModule(session.gameId).onPlayerJoined(
    session.state,
    { id: playerId, nickname: entry.nickname },
    now,
  );
  const quit = (session.quit ?? []).filter((id) => id !== playerId);
  return withGameState({ ...state, session: { ...session, quit } }, gameState, now);
}

/** The roster entry of someone who was in the running game and is no longer in the room, or null. */
export function returningEntry(
  state: RoomState,
  who: { account: AccountIdentity | null; guestId: string | null },
): RosterEntry | null {
  if (phaseOf(state) !== "playing") return null;
  const here = new Set(state.players.map((p) => p.id));
  return (
    (state.session!.roster ?? []).find(
      (r) =>
        !here.has(r.playerId) &&
        ((who.account !== null && r.account?.userId === who.account.userId) ||
          (who.guestId !== null && r.guestId === who.guestId)),
    ) ?? null
  );
}

export function gamePlayerLeft(state: RoomState, playerId: string, now: number): RoomState {
  if (phaseOf(state) !== "playing") return state;
  const module = gameModule(state.session!.gameId);
  return withGameState(state, module.onPlayerLeft(state.session!.state, playerId, now), now);
}

export function gameWakeAt(state: RoomState): number | null {
  if (phaseOf(state) !== "playing") return null;
  return gameModule(state.session!.gameId).nextWakeAt(state.session!.state);
}

/** A finished game whose result hasn't been saved yet, or null. */
export function unrecordedResult(state: RoomState): FinishedGame | null {
  const session = state.session;
  if (!session?.finished || session.recorded) return null;
  return {
    gameId: session.gameId,
    startedAt: session.startedAt,
    summary: gameModule(session.gameId).summarize(session.state),
    // Rooms saved before results were recorded have no roster.
    roster: session.roster ?? [],
  };
}

export function markRecorded(state: RoomState): RoomState {
  if (!state.session) return state;
  return { ...state, session: { ...state.session, recorded: true } };
}

export function gameViewFor(state: RoomState, playerId: string): unknown {
  if (!state.session) return null;
  return gameModule(state.session.gameId).viewFor(state.session.state, playerId);
}

function withGameState(state: RoomState, gameState: unknown, now: number): RoomState {
  const session = state.session!;
  const finished = gameModule(session.gameId).isFinished(gameState);
  return { ...state, lastActivityAt: now, session: { ...session, state: gameState, finished } };
}
