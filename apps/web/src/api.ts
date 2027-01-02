import type { GameId, QuizCategory, QuizDifficulty, WhoseEyesDifficulty } from "@whizard/game-core";
import type {
  ActivityItem,
  AdminAnalytics,
  AdminGames,
  AdminModeration,
  AdminGoals,
  FollowerPlatform,
  GoalMetric,
  GoalTargets,
  GoalTask,
  AdminPayments,
  PaymentMethod,
  AdminSettings,
  AdminStaff,
  StaffInviteSent,
  AdminType,
  NameAction,
  SiteSettings,
  AdminOverview,
  AdminQuestionDetail,
  AdminQuestionList,
  AdminQuestionsSummary,
  NewQuestionInput,
  QuestionFilter,
  QuestionImportResult,
  QuestionInput,
  QuestionSort,
  AdminRooms,
  AdminUsers,
  CommunityStats,
  ReportAction,
  ReportedQuestion,
  ReportReason,
  SiteStats,
  StatsRange,
  UserAction,
  UserSort,
} from "@whizard/protocol";
import { pickedCountry } from "./country";
import { guestId } from "./storage";

/** The server said no and said why, e.g. "New rooms are paused for a little while." */
export class ServerRefusal extends Error {}

/** Makes a room, optionally with game settings already chosen (such as a topic). */
/** Makes a room for `game` (the quiz if not given), optionally with some of its settings. */
export async function createRoom(
  settings?: Record<string, unknown>,
  game?: GameId,
  options?: { isPublic?: boolean },
): Promise<string> {
  const response = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(settings && { settings }),
      ...(game && { game }),
      ...(options?.isPublic ? { isPublic: true } : {}),
      ...(pickedCountry() && { country: pickedCountry() }),
    }),
  });
  if (!response.ok) {
    const refusal = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    if (response.status !== 429 && refusal?.error?.message) {
      throw new ServerRefusal(refusal.error.message);
    }
    throw new Error(`Could not create a room (${response.status})`);
  }
  const body = (await response.json()) as { code: string };
  return body.code;
}

/**
 * Sends the host's cropped jigsaw photo to their room, which makes it the picture. Returns the
 * photo's ID. `sessionToken` is the host's token for the room.
 */
export async function uploadRoomPhoto(
  code: string,
  sessionToken: string,
  photo: Blob,
  /** Width over height: 1 for a square, or a photo's own shape for Insane. */
  aspect = 1,
): Promise<string> {
  const shape = aspect === 1 ? "" : `?aspect=${aspect.toFixed(4)}`;
  const response = await fetch(`/api/rooms/${encodeURIComponent(code)}/photo${shape}`, {
    method: "POST",
    headers: { "Content-Type": photo.type, Authorization: `Bearer ${sessionToken}` },
    body: photo,
  });
  const body = (await response.json().catch(() => null)) as {
    id?: string;
    error?: { message?: string };
  } | null;
  if (!response.ok || !body?.id) {
    throw new ServerRefusal(body?.error?.message ?? "That photo didn’t upload. Try again.");
  }
  return body.id;
}

export interface RoomStatus {
  code: string;
  phase: "lobby" | "playing" | "finished";
  /** Everyone in the room, offline players included. */
  players: number;
  online: number;
  /** No room for anyone new. */
  full: boolean;
}

/** The open room a signed-in player is in, whichever device they joined it on. */
export interface MyRoom extends RoomStatus {
  /** Whether they're connected to it right now, on some device. */
  here: boolean;
}

export async function fetchMyRoom(): Promise<MyRoom | null> {
  const response = await fetch("/api/me/room");
  if (!response.ok) throw new Error(`Could not check for a room (${response.status})`);
  return ((await response.json()) as { room: MyRoom | null }).room;
}

export interface PublicRoomListing {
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

export async function fetchPublicRooms(): Promise<PublicRoomListing[]> {
  const response = await fetch("/api/rooms/public");
  if (!response.ok) throw new Error(`Could not load open rooms (${response.status})`);
  const body = (await response.json()) as { rooms: PublicRoomListing[] };
  return body.rooms ?? [];
}

/** A room's status, or null if it no longer exists. */
export async function fetchRoomStatus(code: string): Promise<RoomStatus | null> {
  const response = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not check the room (${response.status})`);
  return (await response.json()) as RoomStatus;
}

export function roomSocketUrl(code: string): string {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${location.host}/api/rooms/${encodeURIComponent(code)}/ws`;
}

export async function fetchSiteStats(range: StatsRange): Promise<SiteStats> {
  const response = await fetch(`/api/stats?range=${range}`);
  if (!response.ok) throw new Error(`Could not load stats (${response.status})`);
  return (await response.json()) as SiteStats;
}

export async function fetchCommunityStats(): Promise<CommunityStats> {
  const response = await fetch("/api/community");
  if (!response.ok) throw new Error(`Could not load stats (${response.status})`);
  return (await response.json()) as CommunityStats;
}

/** Reports a question. Signed-in players are known by their account; guests by their browser ID. */
export async function reportQuestion(questionId: string, reason: ReportReason): Promise<void> {
  const response = await fetch(`/api/questions/${encodeURIComponent(questionId)}/report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reason, guestId: guestId() }),
  });
  if (!response.ok) throw new Error(`Could not send the report (${response.status})`);
}

async function adminGet<T>(path: string): Promise<T> {
  const response = await fetch(`/api/admin/${path}`);
  if (!response.ok) throw new Error(`Could not load (${response.status})`);
  return (await response.json()) as T;
}

export const fetchAdminOverview = (range: StatsRange) =>
  adminGet<AdminOverview>(`overview?range=${range}`);
export const fetchAdminActivity = () =>
  adminGet<{ items: ActivityItem[] }>("activity").then((r) => r.items);
export const fetchAdminReports = () =>
  adminGet<{ questions: ReportedQuestion[] }>("reports").then((r) => r.questions);

export const fetchAdminUsers = (q: string, sort: UserSort, offset: number) =>
  adminGet<AdminUsers>(
    `users?${new URLSearchParams({ q, sort, offset: String(offset) }).toString()}`,
  );
export const fetchAdminRooms = () => adminGet<AdminRooms>("rooms");
export const fetchAdminAnalytics = (range: StatsRange) =>
  adminGet<AdminAnalytics>(`analytics?range=${range}`);

export const fetchQuestionsSummary = () => adminGet<AdminQuestionsSummary>("questions/summary");
export const fetchAdminQuestions = (query: {
  category: string;
  difficulty: string;
  country: string;
  q: string;
  filter: QuestionFilter;
  sort: QuestionSort;
  offset: number;
}) =>
  adminGet<AdminQuestionList>(
    `questions?${new URLSearchParams({ ...query, offset: String(query.offset) }).toString()}`,
  );
export const fetchAdminQuestion = (id: string) =>
  adminGet<AdminQuestionDetail>(`questions/${encodeURIComponent(id)}`);

/** An admin action; throws with the server's message when it's refused. */
async function adminPost<T = unknown>(path: string, body: unknown, method = "POST"): Promise<T> {
  const response = await fetch(`/api/admin/${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? `Could not save that (${response.status})`);
  }
  // A 204 (a delete) has no body to parse.
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const decideReport = (questionId: string, action: ReportAction) =>
  adminPost(`reports/${encodeURIComponent(questionId)}`, { action });
export const manageUser = (userId: string, action: UserAction) =>
  adminPost(`users/${encodeURIComponent(userId)}`, { action });
export const closeRoom = (code: string) => adminPost(`rooms/${encodeURIComponent(code)}/close`, {});
export const saveQuestion = (id: string, input: QuestionInput) =>
  adminPost<{ id: string }>(`questions/${encodeURIComponent(id)}`, input, "PATCH");
export const addQuestion = (input: NewQuestionInput) =>
  adminPost<{ id: string }>("questions", input);
/** Sends a JSON or CSV file of questions for the server to check and add, row by row. */
export const importQuestions = (filename: string, text: string) =>
  adminPost<QuestionImportResult>("questions/import", { filename, text });
export const fetchModeration = () => adminGet<AdminModeration>("moderation");
export const addBlockedWord = (word: string, anywhere: boolean) =>
  adminPost("moderation/words", { word, anywhere });
export const removeBlockedWord = (word: string) =>
  adminPost(`moderation/words/${encodeURIComponent(word)}`, undefined, "DELETE");
export const actOnName = (id: number, action: NameAction) =>
  adminPost(`moderation/names/${id}`, { action });

export const fetchAdminSettings = () => adminGet<AdminSettings>("settings");
export const fetchAdminGames = () => adminGet<AdminGames>("games");
export const fetchAdminGoals = (year: number | null) =>
  adminGet<AdminGoals>(year ? `goals?year=${year}` : "goals");
export const saveGoal = (year: number, metric: GoalMetric, targets: GoalTargets) =>
  adminPost(`goals/${year}/${metric}`, { targets }, "PUT");
export const removeGoal = (year: number, metric: GoalMetric) =>
  adminPost(`goals/${year}/${metric}`, undefined, "DELETE");
export const addGoalTask = (task: Pick<GoalTask, "metric" | "title" | "every">) =>
  adminPost("goals/tasks", task);
export const removeGoalTask = (id: number) => adminPost(`goals/tasks/${id}`, undefined, "DELETE");
export const markGoalTask = (id: number, done: boolean) =>
  adminPost(`goals/tasks/${id}/done`, { done }, "PUT");
export const recordFollowers = (platform: FollowerPlatform, count: number) =>
  adminPost("goals/followers", { platform, count });
export const fetchAdminPayments = () => adminGet<AdminPayments>("payments");
export const recordPayment = (payment: {
  username: string;
  amount: number;
  months: number;
  people: number;
  method: PaymentMethod;
  note: string | null;
}) => adminPost("payments", payment);
export const giveProFree = (username: string, months: number, people?: number) =>
  adminPost("pro", { username, months, people });
export const endPro = (userId: string) =>
  adminPost(`pro/${encodeURIComponent(userId)}`, undefined, "DELETE");
export const updateSettings = (update: Partial<SiteSettings>) =>
  adminPost("settings", update, "PATCH");
/** The admins and the photos they added, counted by this device's days. */
export const fetchAdminStaff = () =>
  adminGet<AdminStaff>(
    `staff?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`,
  );
export const addStaff = (username: string, type: AdminType) =>
  adminPost("staff", { username, type });
/** Makes a link that turns whoever opens it into a game master, and emails it if Whizard can. */
export const inviteStaff = (email: string) =>
  adminPost<StaffInviteSent>("staff/invites", { email });
export const setStaffType = (id: string, type: AdminType) =>
  adminPost(`staff/${encodeURIComponent(id)}`, { type }, "PATCH");
export const cancelStaffInvite = (id: string) =>
  adminPost(`staff/invites/${encodeURIComponent(id)}`, undefined, "DELETE");
export const removeStaff = (id: string) =>
  adminPost(`staff/${encodeURIComponent(id)}`, undefined, "DELETE");

/** What every page needs to know, such as an announcement. */
export async function fetchSite(): Promise<SiteSettings> {
  const response = await fetch("/api/site");
  if (!response.ok) throw new Error(`Could not load (${response.status})`);
  return (await response.json()) as SiteSettings;
}

export const revertQuestion = (id: string) =>
  adminPost(`questions/${encodeURIComponent(id)}`, undefined, "DELETE");

export interface QuizCategoryInfo {
  id: QuizCategory;
  name: string;
  tagline: string;
  colors: [string, string];
  art: string;
  questions: Record<QuizDifficulty, number>;
}

export async function fetchQuizCategories(): Promise<QuizCategoryInfo[]> {
  const response = await fetch("/api/quiz/categories");
  if (!response.ok) throw new Error(`Could not load categories (${response.status})`);
  const body = (await response.json()) as { categories: QuizCategoryInfo[] };
  return body.categories;
}

/** One topic as the admin list serves it: the public fields, plus the switches the admin owns. */
export interface AdminTopicInfo {
  id: string;
  name: string;
  tagline: string;
  colors: [string, string];
  sortOrder: number;
  art: string;
  artVersion: number;
  off: boolean;
  questionCount: number;
}

/** What an edit can change; a topic's id never moves. */
export interface TopicChanges {
  name?: string;
  tagline?: string;
  colors?: [string, string];
}

export const fetchAdminTopics = () =>
  adminGet<{ topics: AdminTopicInfo[] }>("topics").then((body) => body.topics);

export const createTopic = (input: { name: string; tagline?: string; colors?: [string, string] }) =>
  adminPost<{ topic: AdminTopicInfo }>("topics", input).then((body) => body.topic);

export const updateTopic = (id: string, changes: TopicChanges) =>
  adminPost<{ topic: AdminTopicInfo }>(`topics/${encodeURIComponent(id)}`, changes, "PATCH").then(
    (body) => body.topic,
  );

/** Only a topic with no questions anywhere can go; the server answers 409 with why not. */
export const deleteTopic = (id: string) =>
  adminPost<void>(`topics/${encodeURIComponent(id)}`, undefined, "DELETE");

/** Replaces a topic's picture with a WebP the server checks; the new version number comes back. */
export const uploadTopicArt = async (id: string, picture: Blob): Promise<number> => {
  const response = await fetch(`/api/admin/topics/${encodeURIComponent(id)}/art`, {
    method: "PUT",
    headers: { "Content-Type": "image/webp" },
    body: picture,
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? `Could not save that picture (${response.status})`);
  }
  const body = (await response.json()) as { version: number };
  return body.version;
};

/** A famous person in Whose Eyes?, as the admin page lists them. */
export interface AdminWhoseEyesPerson {
  id: string;
  topic: string;
  /** Left out until someone sets it. */
  difficulty?: WhoseEyesDifficulty;
  /** Where they're known; left out for General. "general" beside some is both. */
  countries?: string[];
  name: string;
  answers: string[];
  eyes: string;
  photo: string;
  credit: { author: string; license: string; licenseUrl: string; source: string };
  /** In the starter set that ships with the code: shown, but not changed here. */
  starter: boolean;
  /** Photos added to them since; a game picks from these and their own. */
  photos: WhoseEyesExtraPhoto[];
}

/** A Whose Eyes? category: one that ships with the game, or one added since (`custom`). */
export interface WhoseEyesCategory {
  id: string;
  name: string;
  custom: boolean;
}

/** A category as a host picks it. */
export interface WhoseEyesCategoryInfo {
  id: string;
  name: string;
  /** The only countries it has people for, when nobody in it is General. */
  countries?: string[];
}

export async function fetchWhoseEyesCategories(): Promise<WhoseEyesCategoryInfo[]> {
  const response = await fetch("/api/whose-eyes/categories");
  if (!response.ok) throw new Error(`Couldn’t load the categories (${response.status})`);
  return ((await response.json()) as { categories: WhoseEyesCategoryInfo[] }).categories;
}

/** Whose photo is whose, for the ones whose licence asks for it. */
export interface WhoseEyesPhotoCredit {
  name: string;
  author: string;
  license: string;
  licenseUrl: string;
  source: string;
}

export async function fetchWhoseEyesCredits(): Promise<WhoseEyesPhotoCredit[]> {
  const response = await fetch("/api/whose-eyes/credits");
  if (!response.ok) throw new Error(`Couldn’t load the credits (${response.status})`);
  return ((await response.json()) as { credits: WhoseEyesPhotoCredit[] }).credits;
}

export const addWhoseEyesCategory = (name: string) =>
  adminPost<WhoseEyesCategory>("whose-eyes/categories", { name });
export const renameWhoseEyesCategory = (id: string, name: string) =>
  adminPost<WhoseEyesCategory>(
    `whose-eyes/categories/${encodeURIComponent(id)}`,
    { name },
    "PATCH",
  );
export const deleteWhoseEyesCategory = (id: string) =>
  adminPost<void>(`whose-eyes/categories/${encodeURIComponent(id)}`, undefined, "DELETE");

export interface WhoseEyesUpload {
  topic: string;
  name: string;
  also: string[];
  difficulty?: WhoseEyesDifficulty;
  countries?: string[];
  /** Base64 of the cropped pictures, JPEG or WebP. */
  eyes: string;
  photo: string;
}

export const fetchAdminWhoseEyes = () =>
  adminGet<{ topics: WhoseEyesCategory[]; people: AdminWhoseEyesPerson[] }>("whose-eyes");

/**
 * Adds someone new, or, when the name is someone already in the topic, adds the photo to them
 * (with any new names of theirs): `added` says which.
 */
export const addWhoseEyesPerson = (input: WhoseEyesUpload) =>
  adminPost<{ added: "person" | "photo"; person: AdminWhoseEyesPerson }>("whose-eyes", input);

/** An uploaded person's display name and/or other names, replacing the ones before. */
export const updateWhoseEyesNames = (id: string, input: { name?: string; also?: string[] }) =>
  adminPost<AdminWhoseEyesPerson>(`whose-eyes/${encodeURIComponent(id)}`, input, "PATCH");

/** How hard someone is, for the starter set and uploads alike; null clears it. */
export const setWhoseEyesDifficulty = (id: string, difficulty: WhoseEyesDifficulty | null) =>
  adminPost<{ difficulty: WhoseEyesDifficulty | null }>(
    `whose-eyes/${encodeURIComponent(id)}/difficulty`,
    { difficulty },
    "PATCH",
  );

/** Where someone is known, for the starter set and uploads alike; none is General. */
export const setWhoseEyesCountries = (id: string, countries: string[]) =>
  adminPost<{ countries: string[] }>(
    `whose-eyes/${encodeURIComponent(id)}/countries`,
    { countries },
    "PATCH",
  );

/** Moves someone to another category, with all their photos. */
export const moveWhoseEyesPerson = (id: string, topic: string) =>
  adminPost<{ topic: string }>(`whose-eyes/${encodeURIComponent(id)}/category`, { topic }, "PATCH");

export const deleteWhoseEyesPerson = (id: string) =>
  adminPost<void>(`whose-eyes/${encodeURIComponent(id)}`, undefined, "DELETE");

/** A photo added to a Whose Eyes? person after they were. */
export interface WhoseEyesExtraPhoto {
  id: string;
  eyes: string;
  photo: string;
}

/** Another photo of someone already in Whose Eyes?: a game picks from all of theirs. */
export const addWhoseEyesPhoto = (personId: string, pictures: { eyes: string; photo: string }) =>
  adminPost<WhoseEyesExtraPhoto>(`whose-eyes/${encodeURIComponent(personId)}/photos`, pictures);

/** Replaces the cropped eyes (and optionally reveal photo) of someone's first photo. */
export const updateWhoseEyesPrimaryPhoto = (
  personId: string,
  pictures: { eyes: string; photo?: string },
) =>
  adminPost<{ eyes: string; photo: string }>(
    `whose-eyes/${encodeURIComponent(personId)}/photo`,
    pictures,
    "PATCH",
  );

/** Replaces the cropped eyes (and optionally reveal photo) of an added extra photo. */
export const updateWhoseEyesExtraPhoto = (id: string, pictures: { eyes: string; photo?: string }) =>
  adminPost<WhoseEyesExtraPhoto>(`whose-eyes/photos/${encodeURIComponent(id)}`, pictures, "PATCH");

export const deleteWhoseEyesPhoto = (id: string) =>
  adminPost<void>(`whose-eyes/photos/${encodeURIComponent(id)}`, undefined, "DELETE");
