import { z } from "zod";
import {
  playersMoved,
  type GameModule,
  type GamePlayer,
  type GameSummary,
  type Rejection,
} from "../types";
import { generateSeekRoom, resolveSeekTheme } from "./generator";
import {
  DEFAULT_SEEK_AND_FIND_SETTINGS,
  SEEK_CLASSIC_LIMIT_MS,
  SEEK_COUNTDOWN_MS,
  SEEK_DIFFICULTY_SPECS,
  SEEK_HINT_COOLDOWN_MS,
  SEEK_HINT_VISIBLE_MS,
  SEEK_MISS_COOLDOWN_MS,
  SEEK_REACH_SERVER_M,
  SEEK_SERVER_SPEED_ALLOWANCE_MPS,
  SEEK_TELEPORT_BUFFER_M,
  SEEK_TRIAL_DURATION_MS,
  SEEK_TRIAL_MAX,
  seekAndFindSettingsSchema,
  type PlayerAccessGrant,
  type SeekAndFindContent,
  type SeekAndFindSettings,
  type SeekDifficulty,
  type SeekMode,
  type SeekPlayableTheme,
} from "./settings";

const EARLY_TOLERANCE_MS = 1_000;
const POINTS_PER_FIND = 200;
const POINTS_COMPLETION_MAX_BONUS = 500;
const POINTS_MISS_PENALTY = 25;
const POINTS_HINT_PENALTY = 100;

export const seekAndFindActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("open"),
    containerId: z.string().min(1).max(64),
    pos: z.tuple([z.number().finite(), z.number().finite()]),
  }),
  z.object({
    type: z.literal("found"),
    itemId: z.string().min(1).max(64),
    pos: z.tuple([z.number().finite(), z.number().finite()]),
  }),
  z.object({ type: z.literal("miss") }),
  z.object({ type: z.literal("hint") }),
]);

export type SeekAndFindAction = z.infer<typeof seekAndFindActionSchema>;

interface TargetMeta {
  id: string;
  label: string;
  clue: string;
  icon: string;
  color: string;
  containerId: string | null;
  x: number;
  z: number;
}

interface ContainerMeta {
  id: string;
  x: number;
  z: number;
}

interface ActiveHint {
  itemId: string;
  containerId: string | null;
  expiresAt: number;
}

interface SeekPlayer {
  id: string;
  nickname: string;
  left: boolean;
  spectator: boolean;
  access: PlayerAccessGrant;
  trialEndsAt: number | null;
  trialExpired: boolean;
  foundIds: string[];
  openedContainers: string[];
  score: number;
  misses: number;
  hintsUsed: number;
  lastFoundAt: number | null;
  finishedAt: number | null;
  outOfTime: boolean;
  missCooldownUntil: number;
  hintCooldownUntil: number;
  activeHint: ActiveHint | null;
  lastPos: [number, number];
  lastMoveAt: number;
}

export interface SeekAndFindState {
  settings: SeekAndFindSettings;
  mode: SeekMode;
  theme: SeekPlayableTheme;
  difficulty: SeekDifficulty;
  seed: number;
  bounds: { width: number; depth: number };
  spawn: [number, number];
  targets: TargetMeta[];
  containers: ContainerMeta[];
  players: SeekPlayer[];
  startsAt: number;
  endsAt: number;
  winnerId: string | null;
  finishedAt: number | null;
}

export interface SeekStanding {
  playerId: string;
  nickname: string;
  rank: number;
  found: number;
  total: number;
  score: number;
  timeMs: number | null;
  finished: boolean;
  outOfTime: boolean;
  trialExpired: boolean;
  locked: boolean;
  left: boolean;
}

export interface SeekChecklistItem {
  id: string;
  label: string;
  clue: string;
  icon: string;
  color: string;
  found: boolean;
}

export interface SeekAndFindView {
  game: "seek-and-find";
  mode: SeekMode;
  theme: SeekPlayableTheme;
  difficulty: SeekDifficulty;
  seed: number;
  startsAt: number;
  endsAt: number;
  deadline: number | null;
  totalTargets: number;
  checklist: SeekChecklistItem[];
  me: {
    foundIds: string[];
    openedContainers: string[];
    score: number;
    misses: number;
    hintsUsed: number;
    finished: boolean;
    timeMs: number | null;
    outOfTime: boolean;
    missCooldownUntil: number;
    hintCooldownUntil: number;
    activeHint: ActiveHint | null;
    spectator: boolean;
    access: {
      tier: PlayerAccessGrant["tier"];
      trialsUsed: number;
      trialsMax: number;
      trialEndsAt: number | null;
      trialExpired: boolean;
    };
  } | null;
  standings: SeekStanding[];
  winnerId: string | null;
  final: boolean;
}

function isPlayerDone(p: SeekPlayer): boolean {
  return (
    p.left ||
    p.spectator ||
    p.finishedAt !== null ||
    p.outOfTime ||
    p.trialExpired ||
    p.access.tier === "locked"
  );
}

/**
 * Explicit ranking priority:
 * 1. Completed players first, fastest completion time wins.
 * 2. Most items found (an 8-item player always beats a 7-item player regardless of misses).
 * 3. Higher score (accuracy & speed tie-breaker).
 * 4. Earlier lastFoundAt (reached that item count faster).
 */
function comparePlayers(a: SeekPlayer, b: SeekPlayer): number {
  const aActive = !a.spectator && a.access.tier !== "locked";
  const bActive = !b.spectator && b.access.tier !== "locked";
  if (aActive !== bActive) return aActive ? -1 : 1;

  const aFin = a.finishedAt !== null;
  const bFin = b.finishedAt !== null;
  if (aFin !== bFin) return aFin ? -1 : 1;
  if (aFin && bFin) {
    return a.finishedAt! - b.finishedAt! || b.score - a.score;
  }

  if (a.foundIds.length !== b.foundIds.length) {
    return b.foundIds.length - a.foundIds.length;
  }
  if (a.score !== b.score) {
    return b.score - a.score;
  }
  const aLast = a.lastFoundAt ?? Number.MAX_SAFE_INTEGER;
  const bLast = b.lastFoundAt ?? Number.MAX_SAFE_INTEGER;
  if (aLast !== bLast) return aLast - bLast;
  if (a.left !== b.left) return a.left ? 1 : -1;
  return a.nickname.localeCompare(b.nickname);
}

function standingsOf(state: SeekAndFindState): SeekStanding[] {
  const ordered = [...state.players].filter((p) => !p.spectator).sort(comparePlayers);
  return ordered.map((p, index) => ({
    playerId: p.id,
    nickname: p.nickname,
    rank: index + 1,
    found: p.foundIds.length,
    total: state.targets.length,
    score: p.score,
    timeMs: p.finishedAt !== null ? Math.max(0, p.finishedAt - state.startsAt) : null,
    finished: p.finishedAt !== null,
    outOfTime: p.outOfTime,
    trialExpired: p.trialExpired,
    locked: p.access.tier === "locked",
    left: p.left,
  }));
}

function insideRoom(bounds: { width: number; depth: number }, pos: [number, number]): boolean {
  const halfW = bounds.width / 2 + 0.5;
  const halfD = bounds.depth / 2 + 0.5;
  return Math.abs(pos[0]) <= halfW && Math.abs(pos[1]) <= halfD;
}

function plausibleMove(
  from: [number, number],
  to: [number, number],
  lastMoveAt: number,
  now: number,
): boolean {
  const dtSec = Math.max(0, (now - lastMoveAt) / 1000);
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const maxDist = SEEK_SERVER_SPEED_ALLOWANCE_MPS * dtSec + SEEK_TELEPORT_BUFFER_M;
  return dist <= maxDist;
}

function finishGame(state: SeekAndFindState, now: number): SeekAndFindState {
  if (state.finishedAt !== null) return state;
  const players = state.players.map((p) => {
    if (
      !p.spectator &&
      !p.left &&
      p.finishedAt === null &&
      !p.trialExpired &&
      p.access.tier !== "locked"
    ) {
      return { ...p, outOfTime: now >= state.endsAt };
    }
    return p;
  });
  const next: SeekAndFindState = { ...state, players, finishedAt: now };
  const standings = standingsOf(next);
  const winner = standings.find((s) => !s.locked && (s.finished || s.found > 0)) ?? standings[0];
  return { ...next, winnerId: winner && !winner.locked ? winner.playerId : null };
}

function completionBonus(state: SeekAndFindState, now: number): number {
  const elapsed = Math.max(0, now - state.startsAt);
  if (state.mode === "speed") {
    const total = Math.max(1, state.endsAt - state.startsAt);
    const remaining = Math.max(0, state.endsAt - now);
    return Math.round((remaining / total) * POINTS_COMPLETION_MAX_BONUS);
  }
  return Math.max(0, POINTS_COMPLETION_MAX_BONUS - Math.floor((elapsed / 1000) * 2));
}

export const seekAndFindGame: GameModule<
  SeekAndFindSettings,
  SeekAndFindContent[] | SeekAndFindContent | null,
  SeekAndFindState,
  SeekAndFindAction,
  SeekAndFindView
> = {
  id: "seek-and-find",
  name: "Seek & Find",
  minPlayers: 1,
  maxPlayers: 20,
  settingsSchema: seekAndFindSettingsSchema,
  defaultSettings: DEFAULT_SEEK_AND_FIND_SETTINGS,
  actionSchema: seekAndFindActionSchema,

  movedOn: playersMoved,

  contentNeeded: () => ({ kind: "seek-and-find-access" }),

  setup({ settings, players, content, seed, now }) {
    const resolvedContent = Array.isArray(content) ? (content[0] ?? null) : content;
    const theme = resolveSeekTheme(settings.theme, seed);
    const room = generateSeekRoom(seed, theme, settings.difficulty);
    const startsAt = now + SEEK_COUNTDOWN_MS;
    const limitMs =
      settings.mode === "speed"
        ? (settings.timeLimitSeconds ||
            SEEK_DIFFICULTY_SPECS[settings.difficulty].defaultSpeedSeconds) * 1000
        : SEEK_CLASSIC_LIMIT_MS;
    const endsAt = startsAt + limitMs;

    const targets: TargetMeta[] = room.props
      .filter((p) => p.isTarget)
      .map((p) => ({
        id: p.id,
        label: p.label,
        clue: p.clue,
        icon: p.icon,
        color: p.color,
        containerId: p.containerId,
        x: p.pos.x,
        z: p.pos.z,
      }));

    const containers: ContainerMeta[] = room.containers.map((c) => ({
      id: c.id,
      x: c.anchor.x,
      z: c.anchor.z,
    }));

    const spawn: [number, number] = [room.spawn.x, room.spawn.z];
    const seekPlayers: SeekPlayer[] = players.map((p) => {
      const grant: PlayerAccessGrant = resolvedContent?.access?.[p.id] ?? {
        tier: "pro",
        trialsUsed: 0,
        trialsMax: SEEK_TRIAL_MAX,
      };
      const isTrial = grant.tier === "trial";
      const isLocked = grant.tier === "locked";
      return {
        id: p.id,
        nickname: p.nickname,
        left: false,
        spectator: false,
        access: grant,
        trialEndsAt: isTrial ? startsAt + SEEK_TRIAL_DURATION_MS : null,
        trialExpired: isLocked,
        foundIds: [],
        openedContainers: [],
        score: 0,
        misses: 0,
        hintsUsed: 0,
        lastFoundAt: null,
        finishedAt: null,
        outOfTime: false,
        missCooldownUntil: 0,
        hintCooldownUntil: startsAt,
        activeHint: null,
        lastPos: spawn,
        lastMoveAt: startsAt,
      };
    });

    const initial: SeekAndFindState = {
      settings,
      mode: settings.mode,
      theme: room.theme,
      difficulty: settings.difficulty,
      seed,
      bounds: { width: room.bounds.width, depth: room.bounds.depth },
      spawn,
      targets,
      containers,
      players: seekPlayers,
      startsAt,
      endsAt,
      winnerId: null,
      finishedAt: null,
    };

    // If everyone in the room has exhausted all free trials, finish immediately so the Pro lock shows cleanly.
    if (seekPlayers.length > 0 && seekPlayers.every(isPlayerDone)) {
      return finishGame(initial, now);
    }
    return initial;
  },

  onAction(state, playerId, action, now): SeekAndFindState | Rejection {
    if (state.finishedAt !== null) return { rejected: "This hunt has already ended." };
    const idx = state.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return { rejected: "You’re not in this hunt." };
    const player = state.players[idx]!;
    if (player.spectator || player.left) return { rejected: "You’re watching this round." };
    if (player.access.tier === "locked" || player.trialExpired) {
      return { rejected: "Your free trial has ended. Subscribe to Pro to keep playing." };
    }
    if (player.finishedAt !== null || player.outOfTime) {
      return { rejected: "You’ve already finished this hunt." };
    }
    if (now < state.startsAt - EARLY_TOLERANCE_MS) {
      return { rejected: "Wait for the countdown." };
    }
    if (player.trialEndsAt !== null && now >= player.trialEndsAt) {
      return { rejected: "Your free trial has ended. Subscribe to Pro to keep playing." };
    }

    const updatePlayer = (updated: SeekPlayer): SeekAndFindState => {
      const players = state.players.slice();
      players[idx] = updated;
      const next: SeekAndFindState = { ...state, players };
      // Classic ends as soon as the first player finds every item; Speed ends once everyone is done.
      if (updated.finishedAt !== null && state.mode === "classic") {
        return finishGame(next, now);
      }
      if (players.every(isPlayerDone)) {
        return finishGame(next, now);
      }
      return next;
    };

    if (action.type === "open") {
      const container = state.containers.find((c) => c.id === action.containerId);
      if (!container) return { rejected: "That container doesn’t exist." };
      // Idempotent no-op protects Durable Object storage writes on double taps.
      if (player.openedContainers.includes(container.id)) return state;
      if (!insideRoom(state.bounds, action.pos)) return { rejected: "Out of bounds." };
      const dist = Math.hypot(action.pos[0] - container.x, action.pos[1] - container.z);
      if (dist > SEEK_REACH_SERVER_M) {
        return { rejected: "Move closer to open that." };
      }
      if (!plausibleMove(player.lastPos, action.pos, player.lastMoveAt, now)) {
        return { rejected: "Move invalid." };
      }
      return updatePlayer({
        ...player,
        openedContainers: [...player.openedContainers, container.id],
        lastPos: action.pos,
        lastMoveAt: Math.max(player.lastMoveAt, now),
      });
    }

    if (action.type === "found") {
      const target = state.targets.find((t) => t.id === action.itemId);
      if (!target) return { rejected: "That’s not on your list." };
      // Idempotent no-op for duplicate taps / retries
      if (player.foundIds.includes(target.id)) return state;
      if (target.containerId !== null && !player.openedContainers.includes(target.containerId)) {
        return { rejected: "Open the container first." };
      }
      if (!insideRoom(state.bounds, action.pos)) return { rejected: "Out of bounds." };
      if (!plausibleMove(player.lastPos, action.pos, player.lastMoveAt, now)) {
        return { rejected: "Move invalid." };
      }
      const foundIds = [...player.foundIds, target.id];
      const allFound = foundIds.length >= state.targets.length;
      const bonus = allFound ? completionBonus(state, now) : 0;
      const activeHint =
        player.activeHint && player.activeHint.itemId === target.id ? null : player.activeHint;
      return updatePlayer({
        ...player,
        foundIds,
        score: player.score + POINTS_PER_FIND + bonus,
        lastFoundAt: now,
        finishedAt: allFound ? now : null,
        activeHint,
        lastPos: action.pos,
        lastMoveAt: Math.max(player.lastMoveAt, now),
      });
    }

    if (action.type === "miss") {
      if (now < player.missCooldownUntil) return state;
      return updatePlayer({
        ...player,
        misses: player.misses + 1,
        score: Math.max(0, player.score - POINTS_MISS_PENALTY),
        missCooldownUntil: now + SEEK_MISS_COOLDOWN_MS,
      });
    }

    if (action.type === "hint") {
      if (now < player.hintCooldownUntil) {
        return { rejected: "Magic Pulse is still recharging." };
      }
      const remaining = state.targets.find((t) => !player.foundIds.includes(t.id));
      if (!remaining) return state;
      return updatePlayer({
        ...player,
        hintsUsed: player.hintsUsed + 1,
        score: Math.max(0, player.score - POINTS_HINT_PENALTY),
        hintCooldownUntil: now + SEEK_HINT_COOLDOWN_MS,
        activeHint: {
          itemId: remaining.id,
          containerId: remaining.containerId,
          expiresAt: now + SEEK_HINT_VISIBLE_MS,
        },
      });
    }

    return state;
  },

  onPlayerLeft(state, playerId, now) {
    if (state.finishedAt !== null) return state;
    const players = state.players.map((p) => (p.id === playerId ? { ...p, left: true } : p));
    const next: SeekAndFindState = { ...state, players };
    if (players.every(isPlayerDone)) return finishGame(next, now);
    return next;
  },

  onPlayerJoined(state, player: GamePlayer) {
    const existing = state.players.find((p) => p.id === player.id);
    if (existing) {
      return {
        ...state,
        players: state.players.map((p) =>
          p.id === player.id ? { ...p, left: false, nickname: player.nickname } : p,
        ),
      };
    }
    // Late joiners spectate the live standings until the next match.
    const spectator: SeekPlayer = {
      id: player.id,
      nickname: player.nickname,
      left: false,
      spectator: true,
      access: { tier: "pro", trialsUsed: 0, trialsMax: SEEK_TRIAL_MAX },
      trialEndsAt: null,
      trialExpired: false,
      foundIds: [],
      openedContainers: [],
      score: 0,
      misses: 0,
      hintsUsed: 0,
      lastFoundAt: null,
      finishedAt: null,
      outOfTime: false,
      missCooldownUntil: 0,
      hintCooldownUntil: 0,
      activeHint: null,
      lastPos: state.spawn,
      lastMoveAt: state.startsAt,
    };
    return { ...state, players: [...state.players, spectator] };
  },

  tick(state, now) {
    if (state.finishedAt !== null) return state;
    let changed = false;
    const players = state.players.map((p) => {
      if (p.left || p.spectator || p.finishedAt !== null) return p;
      let nextP = p;
      if (p.trialEndsAt !== null && !p.trialExpired && now >= p.trialEndsAt) {
        nextP = { ...nextP, trialExpired: true, activeHint: null };
        changed = true;
      }
      if (nextP.activeHint && now >= nextP.activeHint.expiresAt) {
        nextP = { ...nextP, activeHint: null };
        changed = true;
      }
      return nextP;
    });
    const next: SeekAndFindState = changed ? { ...state, players } : state;
    if (now >= state.endsAt || next.players.every(isPlayerDone)) {
      return finishGame(next, now);
    }
    return next;
  },

  nextWakeAt(state) {
    if (state.finishedAt !== null) return null;
    let earliest = state.endsAt;
    for (const p of state.players) {
      if (p.left || p.spectator || p.finishedAt !== null) continue;
      if (p.trialEndsAt !== null && !p.trialExpired && p.trialEndsAt < earliest) {
        earliest = p.trialEndsAt;
      }
    }
    return earliest;
  },

  isFinished(state) {
    return state.finishedAt !== null;
  },

  summarize(state): GameSummary {
    const standings = standingsOf(state).filter((s) => !s.locked);
    return {
      category: state.theme,
      difficulty: state.difficulty,
      mode: state.mode,
      rounds: state.targets.length,
      players: standings.map((s) => ({
        playerId: s.playerId,
        placing: s.rank,
        score: s.score,
        correct: s.found,
        ...(s.timeMs !== null ? { bestMs: s.timeMs } : {}),
      })),
    };
  },

  viewFor(state, playerId): SeekAndFindView {
    const player = state.players.find((p) => p.id === playerId) ?? null;
    const foundSet = new Set(player?.foundIds ?? []);
    const checklist: SeekChecklistItem[] = state.targets.map((t) => ({
      id: t.id,
      label: t.label,
      clue: t.clue,
      icon: t.icon,
      color: t.color,
      found: foundSet.has(t.id),
    }));

    return {
      game: "seek-and-find",
      mode: state.mode,
      theme: state.theme,
      difficulty: state.difficulty,
      seed: state.seed,
      startsAt: state.startsAt,
      endsAt: state.endsAt,
      deadline: state.mode === "speed" ? state.endsAt : null,
      totalTargets: state.targets.length,
      checklist,
      me: player
        ? {
            foundIds: player.foundIds,
            openedContainers: player.openedContainers,
            score: player.score,
            misses: player.misses,
            hintsUsed: player.hintsUsed,
            finished: player.finishedAt !== null,
            timeMs:
              player.finishedAt !== null ? Math.max(0, player.finishedAt - state.startsAt) : null,
            outOfTime: player.outOfTime,
            missCooldownUntil: player.missCooldownUntil,
            hintCooldownUntil: player.hintCooldownUntil,
            activeHint: player.activeHint,
            spectator: player.spectator,
            access: {
              tier: player.access.tier,
              trialsUsed: player.access.trialsUsed,
              trialsMax: player.access.trialsMax,
              trialEndsAt: player.trialEndsAt,
              trialExpired: player.trialExpired,
            },
          }
        : null,
      standings: standingsOf(state),
      winnerId: state.winnerId,
      final: state.finishedAt !== null,
    };
  },
};
