import { z } from "zod";

// Shapes shared by the account HTTP API and the web app.

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
/** How long after changing a username before it can change again. */
export const USERNAME_CHANGE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * What can be opened in the admin pages to people who aren't full admins, each named after its
 * page. Everything else there is for full admins only.
 */
export const STAFF_PERMISSIONS = [
  "whose-eyes:photos",
  "whose-eyes:categories",
  "whose-eyes:rename",
  "whose-eyes:difficulty",
  "whose-eyes:country",
  "whose-eyes:move",
  "whose-eyes:names",
  "whose-eyes:remove",
  "analytics",
  "dashboard",
  "rooms",
  "goals",
  "games",
  "topics",
  "content",
  "questions",
  "reports",
  "team",
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

/** The types a full admin picks from. */
export const ADMIN_TYPES = ["admin", "game-master"] as const;
export type AdminType = (typeof ADMIN_TYPES)[number];

/** A game master runs every game. Only a full admin deletes, which is the one thing missing. */
export const GAME_MASTER_CAN: readonly StaffPermission[] = STAFF_PERMISSIONS.filter(
  (p) => p !== "whose-eyes:remove",
);

/** What someone put on the staff before there were types can do, if nothing else was ticked. */
export const NEW_STAFF_CAN: readonly StaffPermission[] = [
  "whose-eyes:photos",
  "whose-eyes:categories",
  "analytics",
];

const USERNAME_PATTERN = /^[a-z][a-z0-9_]*$/;

const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "admin",
  "administrator",
  "api",
  "help",
  "me",
  "moderator",
  "null",
  "root",
  "staff",
  "support",
  "system",
  "undefined",
  "whizard",
]);

/** The ready-made avatars players can choose from. New ones are only ever added to the end. */
export const AVATAR_IDS = [
  "a01",
  "a02",
  "a03",
  "a04",
  "a05",
  "a06",
  "a07",
  "a08",
  "a09",
  "a10",
  "a11",
  "a12",
  "a13",
  "a14",
  "a15",
  "a16",
  "a17",
  "a18",
] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];

/**
 * The parts of a Whizard creature made in the avatar creator, in the order its code lists them. A
 * code is "w2" and then one short id per part, joined with dots: "w2.cat.2.stripes.big…". New parts
 * are only ever added to the end, so older codes stay valid and simply leave the new parts at their
 * default. The server only checks the shape; the web app knows the parts, and draws anything it
 * doesn't know as the default.
 */
export const CREATURE_FIELDS = [
  "kind",
  "colour",
  "pattern",
  "cheeks",
  "eyes",
  "eyeColour",
  "brows",
  "mouth",
  "glasses",
  "hat",
  "hatColour",
  "outfit",
  "outfitColour",
  "background",
  "shape",
] as const;
export type CreatureField = (typeof CREATURE_FIELDS)[number];

/**
 * The parts of a human avatar, from before the creatures. Its code starts with "w1". They can't be
 * made any more, but people who made one keep it.
 */
export const AVATAR_FIELDS = [
  "face",
  "skin",
  "hair",
  "hairColour",
  "eyes",
  "brows",
  "mouth",
  "facialHair",
  "glasses",
  "earrings",
  "headwear",
  "headwearColour",
  "top",
  "topColour",
  "jacket",
  "jacketColour",
  "headAccessory",
  "faceAccessory",
  "neckAccessory",
  "background",
  "pose",
  "expression",
  "eyeColour",
  "lashes",
  "eyeGap",
] as const;
export type AvatarField = (typeof AVATAR_FIELDS)[number];

const PART_ID_MAX_LENGTH = 16;
/** Room for parts added later, without the server having to change. */
const MAX_AVATAR_PARTS = 32;
export const CUSTOM_AVATAR_MAX_LENGTH = 2 + MAX_AVATAR_PARTS * (PART_ID_MAX_LENGTH + 1);
const CUSTOM_AVATAR_PATTERN = new RegExp(
  `^w[12](\\.[a-z0-9-]{1,${PART_ID_MAX_LENGTH}}){1,${MAX_AVATAR_PARTS}}$`,
);

export type HumanAvatar = `w1.${string}`;
export type CreatureAvatar = `w2.${string}`;
export type CustomAvatar = HumanAvatar | CreatureAvatar;
/** One of the built-in pictures, or an avatar from the avatar creator. */
export type Avatar = AvatarId | CustomAvatar;

export function isCustomAvatar(value: unknown): value is CustomAvatar {
  return (
    typeof value === "string" &&
    value.length <= CUSTOM_AVATAR_MAX_LENGTH &&
    CUSTOM_AVATAR_PATTERN.test(value)
  );
}

export function isCreatureAvatar(value: unknown): value is CreatureAvatar {
  return isCustomAvatar(value) && value.startsWith("w2.");
}

export function isAvatarValue(value: unknown): value is Avatar {
  return (AVATAR_IDS as readonly unknown[]).includes(value) || isCustomAvatar(value);
}

export const avatarSchema = z.custom<Avatar>(isAvatarValue, { message: "Not an avatar" });

export type UsernameProblem = "length" | "characters" | "reserved";

/** Usernames are lowercase handles: a letter, then letters, digits or underscores. */
export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@/, "").toLowerCase();
}

export const USERNAME_PROBLEMS: Record<UsernameProblem, string> = {
  length: "Usernames are 3 to 20 characters.",
  characters: "Use lowercase letters, numbers and underscores, starting with a letter.",
  reserved: "That username isn’t available.",
};

/** When a username last changed at `changedAt` can next change, or null if it can now. */
export function nextUsernameChange(changedAt: number | null, now: number): number | null {
  if (changedAt === null) return null;
  const next = changedAt + USERNAME_CHANGE_INTERVAL_MS;
  return next > now ? next : null;
}

export function usernameProblem(username: string): UsernameProblem | null {
  if (username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
    return "length";
  }
  if (!USERNAME_PATTERN.test(username)) return "characters";
  if (RESERVED_USERNAMES.has(username)) return "reserved";
  return null;
}

/** A username from someone's name: lowercase letters, digits and underscores, from a letter. */
export function usernameBase(name: string | null): string {
  const base = (name ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .slice(0, USERNAME_MAX_LENGTH - 5)
    .replace(/_+$/, "");
  return usernameProblem(base) === "length" || base.length === 0 ? "player" : base;
}

/** Candidates for a username: the name itself, then with a number on the end. */
export function* usernameCandidates(base: string): Generator<string> {
  yield base;
  for (let n = 2; n <= 9; n++) yield `${base}${n}`;
  for (let i = 0; i < 20; i++) yield `${base}${10 + Math.floor(Math.random() * 99_990)}`;
}

export interface AccountUser {
  id: string;
  /** Unique, and how friends find you. Changes at most once every 7 days. */
  username: string;
  /** Shown in games and on leaderboards. Anything, emojis included, and not unique. */
  displayName: string;
  /** When the username last changed, if ever. */
  usernameChangedAt: number | null;
  avatar: Avatar | null;
  /**
   * In solo games, explain each answer straight after it. Otherwise, and always in games with
   * friends, the explanations wait for the results.
   */
  showExplanations: boolean;
  /** After answering a quiz question, wait 3 seconds before the next one instead of 1. */
  pauseAfterAnswer: boolean;
  /** Whether friends can ping this account at all. */
  pings: boolean;
  /** No pings between these times, in minutes after midnight in `timeZone`. */
  quietHours: QuietHours | null;
  /** Chose to be listed by name on the public leaderboard (`/leaderboard` and the stats page). */
  publicLeaderboard: boolean;
  createdAt: number;
  /** Can open the admin dashboard. */
  admin: boolean;
  /** On the staff: can open the admin pages, for what `can` allows and nothing else. */
  staff: boolean;
  /** What they may do in the admin pages: everything here for an admin, nothing for a player. */
  can: StaffPermission[];
  /** Active Whizard Pro subscriber (unlimited banks, document/CSV import, solo stats). */
  isPro?: boolean;
  /** When Pro expires, or null if lifetime/unending. */
  proUntil?: number | null;
  /** How many people one of their tests may have: 20 on Free, 50 or more on Pro. */
  people?: number;
}

export interface QuietHours {
  start: number;
  end: number;
}

export interface AccountPasskey {
  id: string;
  name: string | null;
  createdAt: number;
  lastUsedAt: number | null;
}

/** The Google account linked to a Whizard account, as a way to sign in. */
export interface GoogleLink {
  /** Shown so the player knows which Google account it is. Never used to find the account. */
  email: string | null;
  linkedAt: number;
}

export const signUpRequestSchema = z.object({
  username: z.string().max(40),
  displayName: z.string().max(100),
  /** Confirms they are 13 or older and accept the privacy policy. */
  agreed: z.literal(true),
});

const minuteOfDay = z
  .number()
  .int()
  .min(0)
  .max(24 * 60 - 1);

export const accountUpdateSchema = z
  .object({
    displayName: z.string().max(100),
    avatar: avatarSchema,
    showExplanations: z.boolean(),
    pauseAfterAnswer: z.boolean(),
    pings: z.boolean(),
    quietHours: z.object({ start: minuteOfDay, end: minuteOfDay }).nullable(),
    /** IANA time zone for quiet hours, e.g. "Africa/Lagos". */
    timeZone: z.string().max(64),
    publicLeaderboard: z.boolean(),
  })
  .partial();

export const pushSubscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2048),
  keys: z.object({ p256dh: z.string().max(256), auth: z.string().max(64) }),
});

export const pingRequestSchema = z.object({ room: z.string().max(16) });

/** What pinging a friend came to. */
export interface PingResult {
  /** Whether it went to them at all; their settings can hold it back. */
  sent: boolean;
  /** Whether it also went out as a notification, to a device they turned pings on in. */
  notified: boolean;
}

/** A friend asking you to join their room, shown on whichever Whizard page you have open. */
export interface WaitingPing {
  /** The friend's username. */
  from: string;
  displayName: string;
  room: string;
  /** When they pinged, in ms since the epoch. */
  at: number;
}

export type AccountUpdate = z.infer<typeof accountUpdateSchema>;

export interface MatchPlayer {
  nickname: string;
  avatar: Avatar | null;
  /** Set for players with an account. */
  username: string | null;
  placing: number;
  score: number;
  isMe: boolean;
}

export interface MatchRecord {
  id: string;
  game: string;
  category: string | null;
  difficulty: string | null;
  mode: string | null;
  rounds: number;
  startedAt: number;
  finishedAt: number;
  /** Your own correct answers. Nobody else's are shown. */
  myCorrect: number | null;
  /** Your own fastest single tap in Reaction, for the history row. Null for other games. */
  myBestMs?: number | null;
  players: MatchPlayer[];
}

export interface CategoryStat {
  category: string;
  games: number;
  /** Share of questions answered correctly, 0 to 1. */
  accuracy: number;
}

/**
 * A player's best at one game. `accuracy` is a share of questions right (0 to 1) in the quiz
 * topic `category`; `time` is the fastest solo solve in ms at `difficulty`, or, for Reaction, the
 * fastest single tap; `score` is the most points in one game.
 */
export interface GameBest {
  kind: "accuracy" | "time" | "score";
  value: number;
  category?: string;
  difficulty?: string;
}

export interface GameStat {
  game: string;
  played: number;
  /** First place in games with at least one other player. */
  wins: number;
  best: GameBest | null;
}

export interface PlayerStats {
  played: number;
  /** Games with at least one other player. */
  groupGames: number;
  wins: number;
  categories: CategoryStat[];
  /** Each game played, the most played first. */
  games: GameStat[];
  /** Days in a row with a finished game, up to today or yesterday, and the longest run. */
  streak: { current: number; best: number };
}

export interface PublicUser {
  username: string;
  displayName: string;
  avatar: Avatar | null;
}

export type Relation = "self" | "friend" | "incoming" | "outgoing" | "none";

export interface Friend extends PublicUser {
  since: number;
  /** Games you both finished, and how often each of you placed higher. */
  record: { games: number; wins: number; losses: number };
  muted: boolean;
}

/** A game two friends both finished, from the viewer's side. */
export interface SharedMatch {
  id: string;
  game: string;
  category: string | null;
  difficulty: string | null;
  mode: string | null;
  finishedAt: number;
  playerCount: number;
  myPlacing: number;
  theirPlacing: number;
}

/**
 * Someone's profile page. Anyone signed in sees who they are and how you're connected; the rest
 * is only for their friends.
 */
export interface PlayerProfile {
  user: PublicUser;
  relation: Relation;
  friend: {
    since: number;
    muted: boolean;
    record: { games: number; wins: number; losses: number };
    stats: { played: number; wins: number; topGame: string | null };
    /** The latest games you both finished, newest first. */
    together: SharedMatch[];
  } | null;
}

export interface FriendsList {
  friends: Friend[];
  /** People asking to be your friend. */
  incoming: PublicUser[];
  /** Requests you've sent that are still waiting. */
  outgoing: PublicUser[];
}

export const GROUP_NAME_MAX_LENGTH = 30;
export const GROUP_MAX_MEMBERS = 16;

export interface FriendGroup {
  id: string;
  name: string;
  owner: string;
  members: PublicUser[];
}

export interface GroupStanding extends PublicUser {
  /** Games at least two members finished together. */
  games: number;
  /** How many of those this member placed highest in. */
  wins: number;
}

export interface AssignmentCompletion {
  score: number;
  totalQuestions: number;
  accuracyPercent: number;
  attemptsCount: number;
  completedAt: number;
}

export interface AssignmentCompletionWithUser extends AssignmentCompletion {
  user: PublicUser;
}

export interface GroupAssignment {
  id: string;
  groupId: string;
  bankId: string;
  bankName: string;
  exam: string | null;
  subject: string | null;
  questionCount: number;
  assignedBy: PublicUser;
  targetScore: number | null;
  dueAt: number | null;
  notes: string | null;
  createdAt: number;
  myCompletion: AssignmentCompletion | null;
  completions: AssignmentCompletionWithUser[];
}

export const createAssignmentSchema = z.object({
  bankId: z.string().min(1),
  targetScore: z.number().int().min(1).max(100).nullable().optional(),
  dueAt: z.number().int().positive().nullable().optional(),
  notes: z.string().max(300).nullable().optional(),
});

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

export const completeAssignmentSchema = z.object({
  score: z.number().int().min(0),
  totalQuestions: z.number().int().min(1),
});

export type CompleteAssignmentInput = z.infer<typeof completeAssignmentSchema>;

export const groupRequestSchema = z.object({
  name: z.string().max(100),
  /** Usernames, not counting the owner. They must all be the owner's friends. */
  members: z.array(z.string().max(40)).max(GROUP_MAX_MEMBERS),
});

export const usernameChangeSchema = z.object({ username: z.string().max(40) });

/** Whether a username could be taken, for the live check as someone types. */
export interface UsernameCheck {
  available: boolean;
  /** Why not, when it isn't. */
  reason?: string;
}

export const friendRequestSchema = z.object({ username: z.string().max(40) });

export const friendUpdateSchema = z.object({ muted: z.boolean() });

export interface ApiErrorBody {
  error: { code: string; message: string };
}
