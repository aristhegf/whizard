import { useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useAccount } from "../account";
import { GAME_GROUPS } from "../catalog";
import { linkTo, useSearchParam } from "../router";
import { Avatar } from "./Avatar";
import { useMediaQuery } from "./common";
import { Icon, type IconName } from "./Icon";
import { SettingsDialog } from "./SettingsDialog";

/**
 * The side panel, after CrazyGames' sidebar: a narrow strip of icons down the left, under the top
 * bar, with the page beside it. Resting the pointer on it (or tabbing into it) widens it over the
 * page with every item's name; nothing behind it moves, dims or blurs. The button beside the logo
 * hides the strip altogether, and the page takes the room; pressed again, it comes back.
 * Remembered on this device.
 *
 * Phones, as on CrazyGames' phone site: no strip. A bar along the bottom has Games, Create,
 * Leaderboard and Me (BottomBar), and the button beside the logo slides the rest in from the left
 * as a menu with every name, over the page; a tap outside it, a link in it, or Escape closes it.
 */

/** Phones get the bottom bar and the slide-in menu instead of the strip. */
const PHONE = "(max-width: 799px)";
export const usePhoneNav = () => useMediaQuery(PHONE);

const STORAGE_KEY = "whizard.sidePanel";
const listeners = new Set<() => void>();

function isShown(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "hidden";
  } catch {
    return true;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSidePanel(shown: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, shown ? "shown" : "hidden");
  } catch {
    // Not remembered, then; it still hides and shows.
  }
  for (const listener of listeners) listener();
}

/** The phone's slide-in menu: open or not, not remembered. */
let drawerOpen = false;
const drawerListeners = new Set<() => void>();

export function setDrawer(open: boolean) {
  drawerOpen = open;
  for (const listener of drawerListeners) listener();
}

function useDrawer(): boolean {
  return useSyncExternalStore(
    (listener) => {
      drawerListeners.add(listener);
      return () => drawerListeners.delete(listener);
    },
    () => drawerOpen,
    () => false,
  );
}

/** Whether the strip is showing, kept up to date. */
export function useSidePanel(): boolean {
  return useSyncExternalStore(subscribe, isShown, () => true);
}

/** The button beside the logo: hides the strip, or brings it back; on a phone, opens the menu. */
export function MenuButton() {
  const shown = useSidePanel();
  const phone = usePhoneNav();
  const open = useDrawer();
  if (phone) {
    return (
      <button
        className="icon-btn menu-toggle"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="side-panel"
        onClick={() => setDrawer(!open)}
      >
        <Icon name={open ? "close" : "menu"} size={24} />
      </button>
    );
  }
  return (
    <button
      className="icon-btn menu-toggle"
      aria-label={shown ? "Hide menu" : "Show menu"}
      aria-expanded={shown}
      aria-controls="side-panel"
      onClick={() => setSidePanel(!shown)}
    >
      <Icon name={shown ? "railHide" : "railShow"} size={24} />
    </button>
  );
}

/** Which part of the site a page is in, for the panel to light up. */
export type PanelSection =
  | "games"
  | "stats"
  | "leaderboard"
  | "pricing"
  | "about"
  | "privacy"
  | "profile"
  | "friends"
  | "dashboard"
  | "daily"
  | "rooms"
  | null;

export function SidePanel({
  active,
  onCreate,
  creating,
}: {
  active: PanelSection;
  onCreate: () => void;
  creating: boolean;
}) {
  const shown = useSidePanel();
  const phone = usePhoneNav();
  const open = useDrawer();
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const kind = useSearchParam("kind");
  const [settingsOpen, setSettingsOpen] = useState(false);

  // The phone's menu closes on Escape, and when the screen grows past a phone's.
  useEffect(() => {
    if (!phone) {
      setDrawer(false);
      return;
    }
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phone, open]);

  const link = (href: string, icon: IconName, label: string, current = false, group?: string) => {
    const { onClick, ...rest } = linkTo(href);
    return (
      <a
        className="rail-item"
        data-group={group}
        aria-current={current ? "page" : undefined}
        {...rest}
        onClick={(event: MouseEvent<HTMLAnchorElement>) => {
          // Following a link closes the phone's menu.
          setDrawer(false);
          onClick(event);
        }}
      >
        <Icon name={icon} size={20} />
        <span className="rail-label">{label}</span>
      </a>
    );
  };

  const onGames = active === "games";
  const kinds = GAME_GROUPS.filter((g) => g.id !== "all").map((g) => (
    <span key={g.id} className="rail-kind">
      {link(`/games?kind=${g.id}`, g.icon ?? "grid", g.name, onGames && kind === g.id, g.id)}
    </span>
  ));
  const settings = (
    <button
      className="rail-item"
      onClick={() => {
        setDrawer(false);
        setSettingsOpen(true);
      }}
    >
      <Icon name="settings" size={20} />
      <span className="rail-label">Settings</span>
    </button>
  );
  const create = (
    <button
      className="rail-item rail-create"
      disabled={creating}
      onClick={() => {
        setDrawer(false);
        onCreate();
      }}
    >
      <Icon name="plusCircle" size={20} />
      <span className="rail-label">{creating ? "Creating…" : "Create a room"}</span>
    </button>
  );
  const about = (
    <>
      {link("/about", "info", "About", active === "about")}
      {link("/privacy", "lock", "Privacy", active === "privacy")}
      <p className="rail-label rail-copy">© {new Date().getFullYear()} Whizard</p>
    </>
  );

  // A phone's menu leaves out what the bottom bar has (Dashboard, Games' page, Me) and Stats,
  // which is for computers. A game starts its own room; Create a room opens one to pick in.
  const nav = phone ? (
    <nav className="rail-nav" aria-label="Main">
      {link("/games", "games", "Games", onGames && !kind)}
      {kinds}
      {create}
      <hr />
      {link("/daily", "bolt", "Daily Challenge", active === "daily")}
      {link("/rooms", "users", "Open Rooms", active === "rooms")}
      {link("/leaderboard", "trophy", "Leaderboard", active === "leaderboard")}
      {link("/pricing", "wallet", "Pricing", active === "pricing")}
      {user && (
        <>
          {link("/friends", "users", "Friends", active === "friends")}
          {link("/banks", "layers", "Question banks")}
        </>
      )}
      {settings}
      <hr />
      {about}
    </nav>
  ) : (
    <nav className="rail-nav" aria-label="Main">
      {link("/games", "games", "Games", onGames && !kind)}
      {/* The kinds of game, under Games: each picks the games on the Games page. */}
      {kinds}
      {create}
      <hr />
      {link("/daily", "bolt", "Daily Challenge", active === "daily")}
      {link("/rooms", "users", "Open Rooms", active === "rooms")}
      {link("/leaderboard", "trophy", "Leaderboard", active === "leaderboard")}
      {link("/stats", "chart", "Stats", active === "stats")}
      {link("/pricing", "wallet", "Pricing", active === "pricing")}
      <hr />
      {link(
        user ? "/dashboard" : "/account?next=/dashboard",
        "layout",
        "Dashboard",
        active === "dashboard",
      )}
      {user ? (
        <>
          {link("/account", "user", "My profile", active === "profile")}
          {link("/friends", "users", "Friends", active === "friends")}
          {link("/banks", "layers", "Question banks")}
        </>
      ) : (
        link("/account", "user", "Sign in", active === "profile")
      )}
      {settings}
      <hr />
      {about}
    </nav>
  );

  return (
    <>
      {phone && open && (
        // A tap outside the menu closes it; the page behind doesn't blur.
        <div className="drawer-scrim" aria-hidden="true" onClick={() => setDrawer(false)} />
      )}
      <aside
        id="side-panel"
        className={`side-rail${phone ? " is-drawer" : ""}`}
        hidden={phone ? !open : !shown}
        aria-label="Menu"
      >
        {nav}
      </aside>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </>
  );
}

/**
 * The bar along the bottom of a phone's screen, as on CrazyGames' phone site: Dashboard, Games, and
 * Sign in, which becomes the player's own avatar once they're signed in. A game starts a room
 * itself, so there's no Create here; everything else is in the menu. Signed out, Dashboard leads
 * to signing in first.
 */
export function BottomBar({ active }: { active: PanelSection }) {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const tab = (href: string, icon: ReactNode, label: string, current: boolean) => (
    <a className="tab" aria-current={current ? "page" : undefined} {...linkTo(href)}>
      {icon}
      {label}
    </a>
  );
  return (
    <nav className="bottom-bar" aria-label="Quick links">
      {tab(
        user ? "/dashboard" : "/account?next=/dashboard",
        <Icon name="layout" size={24} />,
        "Dashboard",
        active === "dashboard",
      )}
      {tab("/games", <Icon name="games" size={24} />, "Games", active === "games")}
      {user
        ? tab(
            "/account",
            <span className="tab-face">
              <Avatar id={user.avatar} name={user.username} size={26} />
            </span>,
            "Me",
            active === "profile",
          )
        : tab("/account", <Icon name="user" size={24} />, "Sign in", active === "profile")}
    </nav>
  );
}
