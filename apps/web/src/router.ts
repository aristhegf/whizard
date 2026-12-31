import { useSyncExternalStore } from "react";

export type Route =
  | { name: "home" }
  | { name: "games" }
  | { name: "topics" }
  | { name: "jigsaw" }
  | { name: "room"; code: string }
  | { name: "account" }
  /** The full settings page, for guests too. (A room's gear opens a short dialog instead.) */
  | { name: "settings" }
  /** The avatar creator. Its `?back=` is where Save and Cancel go. */
  | { name: "avatar" }
  | { name: "friends" }
  | { name: "add"; username: string }
  /** One of the player's own question banks. */
  | { name: "banks" }
  | { name: "bank"; id: string }
  | { name: "bankExam"; id: string }
  /** Another player's profile. */
  | { name: "player"; username: string }
  | { name: "group"; id: string }
  | { name: "privacy" }
  | { name: "stats" }
  | { name: "leaderboard" }
  | { name: "pricing" }
  | { name: "about" }
  | { name: "dashboard" }
  | { name: "daily" }
  /** Tests by link, for whoever gives them. */
  | { name: "tests" }
  | { name: "newTest" }
  | { name: "test"; id: string }
  /** Taking one, from its link. */
  | { name: "takeTest"; id: string }
  /** How schools, churches and teams use Whizard. */
  | { name: "organisations" }
  | { name: "rooms" }
  /** A room on a television. Without a code, it asks for one. */
  | { name: "tv"; code: string | null }
  /** An invite to join the staff, with its code in `?code=`. */
  | { name: "staffInvite" }
  /** Phase 1 standalone 2.5D hidden-object prototype for Seek & Find. */
  | { name: "seekPrototype" }
  /** `item` is one thing in the section, e.g. the question being edited. */
  | { name: "admin"; section: string; item: string | null };

const ROOM_PATH = /^\/r\/([^/]+)\/?$/;

function subscribe(listener: () => void): () => void {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

/** One `?name=` of the address, kept up to date as the app moves around. */
export function useSearchParam(name: string): string | null {
  return useSyncExternalStore(subscribe, () => new URLSearchParams(location.search).get(name));
}

export function useRoute(): Route {
  const path = useSyncExternalStore(subscribe, () => location.pathname);
  const match = ROOM_PATH.exec(path);
  if (match) return { name: "room", code: decodeURIComponent(match[1] ?? "") };
  if (/^\/games\/?$/.test(path)) return { name: "games" };
  if (/^\/games\/quiz\/?$/.test(path)) return { name: "topics" };
  if (/^\/games\/jigsaw\/?$/.test(path)) return { name: "jigsaw" };
  if (/^\/account\/?$/.test(path)) return { name: "account" };
  // `/account/settings` is where it was before; old links and the server still use it.
  if (/^\/(?:account\/)?settings\/?$/.test(path)) return { name: "settings" };
  if (/^\/avatar\/?$/.test(path)) return { name: "avatar" };
  if (/^\/friends\/?$/.test(path)) return { name: "friends" };
  if (/^\/banks\/?$/.test(path)) return { name: "banks" };
  const bankExam = /^\/banks\/([^/]+)\/exam\/?$/.exec(path);
  if (bankExam) return { name: "bankExam", id: decodeURIComponent(bankExam[1] ?? "") };
  const bank = /^\/banks\/([^/]+)\/?$/.exec(path);
  if (bank) return { name: "bank", id: decodeURIComponent(bank[1] ?? "") };
  const add = /^\/add\/([^/]+)\/?$/.exec(path);
  if (add) return { name: "add", username: decodeURIComponent(add[1] ?? "") };
  const player = /^\/u\/([^/]+)\/?$/.exec(path);
  if (player) return { name: "player", username: decodeURIComponent(player[1] ?? "") };
  const group = /^\/groups\/([^/]+)\/?$/.exec(path);
  if (group) return { name: "group", id: decodeURIComponent(group[1] ?? "") };
  if (/^\/privacy\/?$/.test(path)) return { name: "privacy" };
  if (/^\/stats\/?$/.test(path)) return { name: "stats" };
  if (/^\/leaderboard\/?$/.test(path)) return { name: "leaderboard" };
  if (/^\/pricing\/?$/.test(path)) return { name: "pricing" };
  if (/^\/about\/?$/.test(path)) return { name: "about" };
  if (/^\/dashboard\/?$/.test(path)) return { name: "dashboard" };
  if (/^\/daily\/?$/.test(path)) return { name: "daily" };
  if (/^\/rooms\/?$/.test(path)) return { name: "rooms" };
  if (/^\/tests\/?$/.test(path)) return { name: "tests" };
  if (/^\/tests\/new\/?$/.test(path)) return { name: "newTest" };
  const test = /^\/tests\/([^/]+)\/?$/.exec(path);
  if (test) return { name: "test", id: decodeURIComponent(test[1] ?? "") };
  const takeTest = /^\/t\/([^/]+)\/?$/.exec(path);
  if (takeTest) return { name: "takeTest", id: decodeURIComponent(takeTest[1] ?? "") };
  // Both spellings, since people type it.
  if (/^\/organi[sz]ations\/?$/.test(path)) return { name: "organisations" };
  const tv = /^\/tv(?:\/([^/]+))?\/?$/.exec(path);
  if (tv) return { name: "tv", code: tv[1] ? decodeURIComponent(tv[1]) : null };
  if (/^\/staff-invite\/?$/.test(path)) return { name: "staffInvite" };
  if (/^\/prototype\/seek\/?$/.test(path)) return { name: "seekPrototype" };
  const admin = /^\/admin(?:\/([a-z-]+)(?:\/([a-z0-9_-]+))?)?\/?$/.exec(path);
  if (admin) return { name: "admin", section: admin[1] ?? "dashboard", item: admin[2] ?? null };
  return { name: "home" };
}

export function roomPath(code: string): string {
  return `/r/${encodeURIComponent(code)}`;
}

/** A room on a television, or the page that asks which one. */
export function tvPath(code?: string): string {
  return code ? `/tv/${encodeURIComponent(code)}` : "/tv";
}

/** Someone's profile page. */
export function playerPath(username: string): string {
  return `/u/${encodeURIComponent(username)}`;
}

/** Goes to a path in the app; `replace` swaps the current history entry rather than adding one. */
export function navigate(path: string, { replace = false }: { replace?: boolean } = {}): void {
  const [target, hash] = path.split("#");
  if (path !== location.pathname + location.search + location.hash) {
    if (replace) history.replaceState(null, "", path);
    else history.pushState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  if (hash) {
    // Wait a frame so the page for the new path has rendered.
    requestAnimationFrame(() =>
      document.getElementById(hash)?.scrollIntoView({ behavior: "smooth" }),
    );
  } else if (target !== undefined) {
    window.scrollTo(0, 0);
  }
}

/** Props for an in-app link: a real href, handled without a page load. */
export function linkTo(path: string) {
  return {
    href: path,
    onClick: (event: { preventDefault(): void; metaKey: boolean; ctrlKey: boolean }) => {
      if (event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      navigate(path);
    },
  };
}
