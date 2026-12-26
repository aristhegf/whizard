import type {
  TestAnswers,
  TestAttempt,
  TestAway,
  TestCreate,
  TestDetail,
  TestIntro,
  TestPaper,
  TestResult,
  TestResume,
  TestReviewItem,
  TestSaved,
  TestSummary,
} from "@whizard/protocol";
import { api } from "./account";

const path = (id: string) => `/api/tests/${encodeURIComponent(id)}`;
const attemptPath = (id: string, attempt: string) =>
  `${path(id)}/attempts/${encodeURIComponent(attempt)}`;

/** Where the organiser sees a test, and the link people take it from. */
export const testPath = (id: string) => `/tests/${encodeURIComponent(id)}`;
export const testLink = (id: string) => `${location.origin}/t/${encodeURIComponent(id)}`;

// For the organiser.
export const fetchTests = async () => (await api<{ tests: TestSummary[] }>("/api/tests")).tests;
export const fetchTest = async (id: string) => (await api<{ test: TestDetail }>(path(id))).test;
export const createTest = async (input: TestCreate) =>
  (await api<{ id: string }>("/api/tests", { method: "POST", body: input })).id;
export const setTestClosing = (id: string, closesAt: number | null) =>
  api(path(id), { method: "PATCH", body: { closesAt } });
export const deleteTest = (id: string) => api(path(id), { method: "DELETE" });
export const fetchAttempt = (id: string, attempt: string) =>
  api<{ attempt: TestAttempt; review: TestReviewItem[] }>(attemptPath(id, attempt));
export const deleteAttempt = (id: string, attempt: string) =>
  api(attemptPath(id, attempt), { method: "DELETE" });
export const resultsHref = (id: string) =>
  `${path(id)}/results?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`;

// For the people taking it.
export const fetchTestIntro = async (id: string) =>
  (await api<{ test: TestIntro }>(`${path(id)}/intro`)).test;
export const startTest = async (id: string, name: string) =>
  (await api<{ paper: TestPaper }>(`${path(id)}/start`, { method: "POST", body: { name } })).paper;
export const resumeTest = (id: string, { attemptId, key }: Place) =>
  api<TestResume>(`${attemptPath(id, attemptId)}/resume`, { method: "POST", body: { key } });
export const saveTest = (
  id: string,
  { attemptId, key }: Place,
  answers: TestAnswers,
  away: TestAway,
) =>
  api<TestSaved>(`${attemptPath(id, attemptId)}/answers`, {
    method: "PUT",
    body: { key, answers, away },
  });
export const submitTest = async (
  id: string,
  { attemptId, key }: Place,
  answers: TestAnswers,
  away: TestAway,
) =>
  (
    await api<{ result: TestResult }>(`${attemptPath(id, attemptId)}/submit`, {
      method: "POST",
      body: { key, answers, away },
    })
  ).result;

// This browser's place in a test, so a reload or a dead battery doesn't lose it -------------------

export interface Place {
  attemptId: string;
  key: string;
  /** Kept as they're picked, in case a save didn't get through. */
  answers?: TestAnswers;
  away?: TestAway;
  /** When they left the page, if they haven't come back yet. */
  leftAt?: number | null;
}

const placeKey = (id: string) => `whizard.test.${id}`;

export function loadPlace(id: string): Place | null {
  try {
    const place = JSON.parse(localStorage.getItem(placeKey(id)) ?? "null") as Place | null;
    return place && typeof place.attemptId === "string" && typeof place.key === "string"
      ? place
      : null;
  } catch {
    return null;
  }
}

export function savePlace(id: string, place: Place): void {
  try {
    localStorage.setItem(placeKey(id), JSON.stringify(place));
  } catch {
    // Not remembered, then; the server still has every save.
  }
}

export function clearPlace(id: string): void {
  try {
    localStorage.removeItem(placeKey(id));
  } catch {
    // Nothing kept, nothing to clear.
  }
}

/** "Left the page 3 times, 2 min away". */
export function awayName({ times, seconds }: TestAway): string {
  const long = seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
  return `Left the page ${times === 1 ? "once" : `${times} times`}, ${long} away`;
}

/** "Fri 2 Jan, 17:00", as this device writes it. */
export const dayTime = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export const minutesName = (minutes: number | null) =>
  minutes === null ? "No time limit" : `${minutes} minutes`;
