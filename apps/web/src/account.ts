import {
  WebAuthnError,
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { usernameBase, usernameCandidates, usernameProblem } from "@whizard/protocol";
import type {
  AccountPasskey,
  GoogleLink,
  AccountUpdate,
  AccountUser,
  ApiErrorBody,
  MatchRecord,
  PlayerStats,
  UsernameCheck,
} from "@whizard/protocol";
import { useSyncExternalStore } from "react";
import { guestId, loadLastSignIn, saveLastSignIn } from "./storage";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** JSON request to our API. Errors come back as ApiError with a message fit to show. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}) {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      headers: init.body === undefined ? {} : { "Content-Type": "application/json" },
      body: init.body === undefined ? null : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, "offline", "Couldn’t reach Whizard. Check your connection.");
  }
  const body = (await response.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.error?.code ?? "unknown",
      body?.error?.message ?? "Something went wrong. Please try again.",
    );
  }
  return body as T;
}

// The signed-in account, shared by every screen ------------------------------------------------

export type AccountState = { status: "loading" } | { status: "ready"; user: AccountUser | null };

let state: AccountState = { status: "loading" };
const listeners = new Set<() => void>();

function setUser(user: AccountUser | null, how?: "passkey" | "google") {
  if (user) {
    const last = loadLastSignIn();
    const before = last?.username === user.username ? last.how : null;
    saveLastSignIn({ username: user.username, how: how ?? before });
  }
  state = { status: "ready", user };
  for (const listener of listeners) listener();
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

export async function loadAccount(): Promise<void> {
  try {
    const { user } = await api<{ user: AccountUser | null }>("/api/me");
    setUser(user, backFromGoogle() ? "google" : undefined);
  } catch {
    // Offline or the API is down. Whoever was signed in still is; otherwise carry on as a guest,
    // and ask again shortly, so a bad moment doesn't look like being signed out.
    if (state.status === "loading") setUser(null);
    if (state.status === "ready" && !state.user) askAgain();
  }
}

const ASK_AGAIN_MS = [2000, 6000, 15_000];
let asked = 0;
let askTimer: ReturnType<typeof setTimeout> | undefined;
function askAgain() {
  const wait = ASK_AGAIN_MS[asked];
  if (wait === undefined || askTimer !== undefined) return;
  asked++;
  askTimer = setTimeout(() => {
    askTimer = undefined;
    void loadAccount();
  }, wait);
}

// Passkeys ------------------------------------------------------------------------------------

export const passkeysSupported = (): boolean => browserSupportsWebAuthn();

/** Turns a browser passkey failure into something to show. */
function passkeyError(error: unknown): Error {
  if (error instanceof ApiError) return error;
  if (
    error instanceof WebAuthnError &&
    error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED"
  ) {
    return new Error("This device already has a passkey for your account.");
  }
  if (error instanceof Error && error.name === "NotAllowedError") {
    return new Error("That was cancelled or timed out. Try again when you’re ready.");
  }
  return new Error("Your browser couldn’t use a passkey. Try again, or use another device.");
}

interface ChallengeResponse<T> {
  challengeId: string;
  options: T;
}

export async function signUp(username: string, displayName: string): Promise<AccountUser> {
  try {
    const { challengeId, options } = await api<
      ChallengeResponse<PublicKeyCredentialCreationOptionsJSON>
    >("/api/auth/signup/options", {
      method: "POST",
      body: { username, displayName, agreed: true },
    });
    const response = await startRegistration({ optionsJSON: options });
    const { user } = await api<{ user: AccountUser }>("/api/auth/signup/verify", {
      method: "POST",
      body: { challengeId, response, guestId: guestId() },
    });
    setUser(user, "passkey");
    return user;
  } catch (error) {
    throw passkeyError(error);
  }
}

/**
 * An account with a passkey in one press: the username comes from the name they're playing under
 * (with a number on the end if it's taken), and can be changed later in Settings.
 */
export async function quickSignUp(nickname: string): Promise<AccountUser> {
  let free: string | null = null;
  for (const candidate of usernameCandidates(usernameBase(nickname))) {
    if (usernameProblem(candidate)) continue;
    if (!(await checkUsername(candidate)).available) continue;
    free = candidate;
    break;
  }
  if (!free) throw new Error("Couldn’t make an account just now. Please try again.");
  return signUp(free, nickname);
}

export async function signIn(): Promise<AccountUser> {
  try {
    const { challengeId, options } = await api<
      ChallengeResponse<PublicKeyCredentialRequestOptionsJSON>
    >("/api/auth/signin/options", { method: "POST", body: {} });
    const response = await startAuthentication({ optionsJSON: options });
    const { user } = await api<{ user: AccountUser }>("/api/auth/signin/verify", {
      method: "POST",
      body: { challengeId, response, guestId: guestId() },
    });
    setUser(user, "passkey");
    return user;
  } catch (error) {
    throw passkeyError(error);
  }
}

export async function addPasskey(): Promise<void> {
  try {
    const { challengeId, options } = await api<
      ChallengeResponse<PublicKeyCredentialCreationOptionsJSON>
    >("/api/me/passkeys/options", { method: "POST", body: {} });
    const response = await startRegistration({ optionsJSON: options });
    await api("/api/me/passkeys/verify", { method: "POST", body: { challengeId, response } });
  } catch (error) {
    throw passkeyError(error);
  }
}

// Google ----------------------------------------------------------------------------------------

const TO_GOOGLE_KEY = "whizard:to-google";

/** Whether this page load is the way back from signing in with Google. True once. */
function backFromGoogle(): boolean {
  try {
    const back = sessionStorage.getItem(TO_GOOGLE_KEY) !== null;
    sessionStorage.removeItem(TO_GOOGLE_KEY);
    return back;
  } catch {
    return false;
  }
}

/** The Google account this browser just came back with that no Whizard account uses yet. */
export const fetchNewGoogle = () =>
  api<{ google: { email: string | null; name: string } | null }>("/api/auth/google/new");

export async function createFromGoogle(): Promise<AccountUser> {
  const { user } = await api<{ user: AccountUser }>("/api/auth/google/new", {
    method: "POST",
    body: {},
  });
  setUser(user, "google");
  return user;
}

/** Adds that Google account to the account just signed in to. False if it has another one. */
export const linkNewGoogle = () =>
  api<{ linked: boolean }>("/api/auth/google/new/link", { method: "POST", body: {} });

/** Whether Sign in with Google is set up on this server. Asked once per page load. */
let googleEnabled: Promise<boolean> | null = null;
export function fetchGoogleEnabled(): Promise<boolean> {
  googleEnabled ??= api<{ enabled: boolean }>("/api/auth/google").then(
    ({ enabled }) => enabled,
    () => false,
  );
  return googleEnabled;
}

/**
 * Leaves for Google's account picker. Google sends the browser back to the server, which signs in
 * (or links) and then returns to `next` on this site.
 */
export function continueWithGoogle(mode: "signin" | "link", next?: string): void {
  const query = new URLSearchParams({ mode });
  if (next) query.set("next", next);
  if (mode === "signin") {
    query.set("guest", guestId());
    try {
      sessionStorage.setItem(TO_GOOGLE_KEY, "1");
    } catch {
      // Storage blocked: the next sign-in just won't say it was Google.
    }
  }
  location.assign(`/api/auth/google/start?${query}`);
}

export const fetchMyGoogle = () =>
  api<{ google: GoogleLink | null; enabled: boolean }>("/api/me/google");

export const unlinkGoogle = () => api("/api/me/google", { method: "DELETE", body: {} });

const GOOGLE_ERRORS: Record<string, string> = {
  unavailable: "Google sign-in isn’t available right now.",
  too_many: "That’s a lot of tries. Wait a minute, then try again.",
  state: "That sign-in took too long or started in another browser. Please try again.",
  cancelled: "Google sign-in was cancelled.",
  failed: "Google didn’t confirm who you are. Please try again.",
  unverified: "Google hasn’t verified that account’s email address, so it can’t be used here.",
  taken: "That Google account is already linked to another Whizard account.",
  other_google: "A different Google account is already linked. Unlink it first.",
  signed_out: "Sign in first, then link your Google account.",
  suspended: "This account has been suspended.",
  signups_paused: "New accounts are paused for now. You can play without one until they’re back.",
};

/**
 * What the Google round trip came back with, from `?google=` or `?google_error=`, taken out of
 * the address so a reload doesn't show it again.
 */
export function takeGoogleResult(): { ok: string } | { error: string } | null {
  const url = new URL(location.href);
  const ok = url.searchParams.get("google");
  const error = url.searchParams.get("google_error");
  if (ok === null && error === null) return null;
  url.searchParams.delete("google");
  url.searchParams.delete("google_error");
  history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  if (error !== null) {
    return { error: GOOGLE_ERRORS[error] ?? "Couldn’t sign in with Google. Please try again." };
  }
  return { ok: ok ?? "" };
}

const GOOGLE_NUDGE_KEY = "whizard:nudge-google";

/** After a passkey sign-up, the profile suggests linking Google too, once. */
export function setGoogleNudge(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(GOOGLE_NUDGE_KEY, "1");
    else sessionStorage.removeItem(GOOGLE_NUDGE_KEY);
  } catch {
    // Storage blocked: no nudge.
  }
}

export function googleNudgeDue(): boolean {
  try {
    return sessionStorage.getItem(GOOGLE_NUDGE_KEY) === "1";
  } catch {
    return false;
  }
}

// Account ---------------------------------------------------------------------------------------

export async function signOut(): Promise<void> {
  await api("/api/auth/signout", { method: "POST", body: {} });
  setUser(null);
}

export async function updateAccount(update: AccountUpdate): Promise<void> {
  const { user } = await api<{ user: AccountUser }>("/api/me", { method: "PATCH", body: update });
  setUser(user);
  if (update.displayName !== undefined) refreshSavedPasskeys(user);
}

export async function changeUsername(username: string): Promise<AccountUser> {
  const { user } = await api<{ user: AccountUser }>("/api/me/username", {
    method: "POST",
    body: { username },
  });
  setUser(user, loadLastSignIn()?.how ?? undefined);
  refreshSavedPasskeys(user);
  return user;
}

export const checkUsername = (username: string) =>
  api<UsernameCheck>(`/api/usernames/${encodeURIComponent(username)}`);

type SignalUserDetails = (details: {
  rpId: string;
  userId: string;
  name: string;
  displayName: string;
}) => Promise<void>;

/**
 * Asks the phone or password manager to show the new names beside this site's passkey, where
 * the browser supports it. Sign-in works either way; this only tidies the label.
 */
function refreshSavedPasskeys(user: AccountUser) {
  const signal = (
    globalThis.PublicKeyCredential as unknown as { signalCurrentUserDetails?: SignalUserDetails }
  )?.signalCurrentUserDetails;
  if (!signal) return;
  // The server registers passkeys with the account ID's bytes as the user handle.
  const userId = btoa(String.fromCharCode(...new TextEncoder().encode(user.id)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  signal
    .call(PublicKeyCredential, {
      rpId: location.hostname,
      userId,
      name: user.username,
      displayName: user.displayName,
    })
    .catch(() => {});
}

export async function deleteAccount(): Promise<void> {
  await api("/api/me", { method: "DELETE", body: {} });
  saveLastSignIn(null);
  setUser(null);
}

/** With the minutes this device's clock is ahead of UTC, so the streak counts its days. */
export const fetchStats = () =>
  api<{ stats: PlayerStats }>(`/api/me/stats?tz=${-new Date().getTimezoneOffset()}`);

export const fetchMatches = (before?: number) =>
  api<{ matches: MatchRecord[]; more: boolean }>(
    before === undefined ? "/api/me/matches" : `/api/me/matches?before=${before}`,
  );

export const fetchPasskeys = () => api<{ passkeys: AccountPasskey[] }>("/api/me/passkeys");

export const removePasskey = (id: string) =>
  api(`/api/me/passkeys/${encodeURIComponent(id)}`, { method: "DELETE", body: {} });
