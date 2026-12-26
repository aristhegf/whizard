import { OLD_ORIGIN, OLD_PASSKEY_PARAM, SITE_ORIGIN, WWW_ORIGIN } from "@whizard/protocol";
import { currentSubscription } from "./pings";
import { OLD_PUSH_KEY } from "./storage";

// Whizard moved from its workers.dev address to its own. The old one still serves the whole site,
// and its pages pass each browser on, with what it keeps there (see apps/server/src/move.ts).

const REACH_TIMEOUT_MS = 4000;
const STAY_KEY = "whizard:stay";
/** After failing to reach the new address, how long a tab goes before asking again. */
const STAY_MS = 5 * 60_000;
/** Pages that lose nothing by being swapped for the same one at the new address. */
const BROWSING = new Set(["/", "/games", "/leaderboard", "/stats", "/dashboard", "/about"]);

export type Address = "site" | "www" | "old" | "other";

export function addressOf(origin: string): Address {
  if (origin === SITE_ORIGIN) return "site";
  if (origin === WWW_ORIGIN) return "www";
  return origin === OLD_ORIGIN ? "old" : "other";
}

/** Whether this is the old address's page for signing in with a passkey made there. */
export function onOldPasskeyPage(): boolean {
  return (
    addressOf(location.origin) === "old" &&
    location.pathname === "/account" &&
    new URLSearchParams(location.search).has(OLD_PASSKEY_PARAM)
  );
}

/**
 * Where to sign in with a passkey made at the old address, which browsers only offer there. Null
 * anywhere but the new address.
 */
export function oldPasskeyLink(next: string | null): string | null {
  if (addressOf(location.origin) !== "site") return null;
  const query = new URLSearchParams({ [OLD_PASSKEY_PARAM]: "1" });
  if (next) query.set("next", next);
  return `${OLD_ORIGIN}/account?${query}`;
}

/** An app on the home screen: leaving its address would open it as a web page instead. */
function isInstalledApp(): boolean {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Some school and office networks block newer addresses; people there stay where they are. */
async function newAddressWorks(): Promise<boolean> {
  try {
    if (Date.now() - Number(sessionStorage.getItem(STAY_KEY)) < STAY_MS) return false;
  } catch {
    // Storage blocked: ask each time.
  }
  try {
    const response = await fetch(`${SITE_ORIGIN}/api/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REACH_TIMEOUT_MS),
    });
    return ((await response.json()) as { ok?: unknown }).ok === true;
  } catch {
    try {
      // Not again for a while, so a network that never answers doesn't slow every page.
      sessionStorage.setItem(STAY_KEY, String(Date.now()));
    } catch {
      // As above.
    }
    return false;
  }
}

/** Everything the site keeps in this browser. */
function savedDetails(): Record<string, string> {
  const data: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const value = key?.startsWith("whizard") ? localStorage.getItem(key) : null;
      if (key && value !== null) data[key] = value;
    }
  } catch {
    // localStorage blocked: nothing to bring.
  }
  return data;
}

/** Goes to `next` at the new address, taking this browser's details and sign-in along. */
export async function moveOver(next: string, signIn = false): Promise<void> {
  const [code, push] = await Promise.all([
    fetch("/api/move/code", { method: "POST" })
      .then((response) => response.json() as Promise<{ code?: string | null }>)
      .then((body) => body.code ?? "")
      .catch(() => ""),
    currentSubscription().catch(() => null),
  ]);
  const data = savedDetails();
  if (push) data[OLD_PUSH_KEY] = JSON.stringify(push.endpoint);

  const form = document.createElement("form");
  form.method = "post";
  form.action = `${SITE_ORIGIN}/api/move`;
  form.enctype = "multipart/form-data";
  form.hidden = true;
  const fields = { next, code, signIn: signIn ? "1" : "", data: JSON.stringify(data) };
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("textarea");
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

/** Sends the browser on if this isn't the new address. True if it's leaving. */
export async function leaveOldAddress(): Promise<boolean> {
  const here = location.pathname + location.search + location.hash;
  const address = addressOf(location.origin);
  if (address === "www") {
    location.replace(SITE_ORIGIN + here);
    return true;
  }
  if (address !== "old" || onOldPasskeyPage() || isInstalledApp()) return false;
  if (!(await newAddressWorks())) return false;
  // Nothing is drawn while leaving, so coming Back to this page needs a fresh start.
  addEventListener("pageshow", (event) => {
    if (event.persisted) location.reload();
  });
  await moveOver(here);
  return true;
}

/**
 * For a tab that stayed on the old address: tries again when the player comes back to it, since
 * phones keep tabs open for weeks without loading them anew. Never in the middle of anything.
 */
export function leaveLater(): void {
  if (addressOf(location.origin) !== "old") return;
  let leaving = false;
  document.addEventListener("visibilitychange", () => {
    if (leaving || document.hidden || !BROWSING.has(location.pathname)) return;
    leaving = true;
    void leaveOldAddress().then((left) => (leaving = left));
  });
}
