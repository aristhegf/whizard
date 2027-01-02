import { StatefulButton, type ButtonState } from "@/components/motion/button/stateful";
import { Tooltip } from "@/components/motion/tooltip";
import type { GameId } from "@whizard/game-core";
import { useEffect, useState, type ReactNode } from "react";
import { useAccount } from "../account";
import { createRoom, ServerRefusal } from "../api";
import { linkTo, navigate, roomPath } from "../router";
import { AccountMenu } from "./AccountMenu";
import { FestiveTopTrim } from "./Festive";
import { Icon } from "./Icon";
import { JoinRoomBox } from "./JoinRoomBox";
import { LogoMark } from "./Logo";
import {
  BottomBar,
  MenuButton,
  SidePanel,
  usePhoneNav,
  useSidePanel,
  type PanelSection,
} from "./SidePanel";
import { useToast } from "./toast";
import { usePageReveal } from "./usePageReveal";
import { useActiveSeason } from "../site";

export type Section =
  | "home"
  | "welcome"
  | "games"
  | "topics"
  | "friends"
  | "profile"
  | "pricing"
  | "about"
  | "stats"
  | "leaderboard"
  | "dashboard"
  | "daily"
  | "rooms"
  | "privacy"
  | "photo-credits"
  | "settings"
  | "banks"
  | "tests"
  | "organisations"
  | null;

export function Backdrop() {
  return <div className="backdrop" aria-hidden="true" />;
}

export function Brand() {
  const season = useActiveSeason();
  const title =
    season === "holiday"
      ? "Happy Holidays from Whizard ✨"
      : season === "new_year"
        ? "Happy New Year from Whizard ✨"
        : undefined;
  return (
    <a
      className={season ? "brand is-festive" : "brand"}
      translate="no"
      title={title}
      {...linkTo("/")}
      aria-label="Whizard home"
    >
      <LogoMark season={season} />
      <span>Whizard</span>
    </a>
  );
}

/** Opens a new room and goes to its lobby. */
export async function startRoom(settings?: Record<string, unknown>, game?: GameId) {
  navigate(roomPath(await createRoom(settings, game)));
}

const CREATE_FAILED = "Couldn’t create a room. Check your connection and try again.";

/** What to tell someone whose room couldn't be made: the server's reason, if it gave one. */
export const createFailed = (error: unknown) =>
  error instanceof ServerRefusal ? error.message : CREATE_FAILED;

/**
 * Renders again when web fonts finish loading or the window changes size. The stateful button
 * measures its label once per render, so a label measured in the fallback font, or before the
 * screen width changed its font size, would stay too narrow and clip its last letter.
 */
function useRemeasure() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    document.fonts.addEventListener("loadingdone", bump);
    void document.fonts.ready.then(bump);
    window.addEventListener("resize", bump);
    return () => {
      document.fonts.removeEventListener("loadingdone", bump);
      window.removeEventListener("resize", bump);
    };
  }, []);
}

/** "Create a Room": says it's working, and offers to try again if the room couldn't be made. */
export function CreateRoomButton({
  className,
  label = "Create a Room",
  arrow = true,
}: {
  className: string;
  label?: string;
  /** The arrow after the label. */
  arrow?: boolean;
}) {
  const [state, setState] = useState<ButtonState>("idle");
  const toast = useToast();
  useRemeasure();
  return (
    <StatefulButton
      className={className}
      state={state}
      loadingText="Creating…"
      errorText="Try again"
      icon={arrow ? <Icon name="arrowRight" size={24} stroke={2.4} /> : undefined}
      onClick={() => {
        setState("loading");
        startRoom().catch((error: unknown) => {
          setState("error");
          toast.show({ title: createFailed(error), status: "error" });
        });
      }}
    >
      {label}
    </StatefulButton>
  );
}

/** Where a page sits in the side panel. */
const panelSection = (active: Section): PanelSection => {
  if (active === "home" || active === "games" || active === "topics") return "games";
  if (active === "welcome") return null;
  return active;
};

/** Starts a room, and says so if it couldn't. */
function useCreateRoom() {
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const create = () => {
    setCreating(true);
    startRoom().catch((error: unknown) => {
      setCreating(false);
      toast.show({ title: createFailed(error), status: "error" });
    });
  };
  return { creating, create };
}

/**
 * The bar across the top of every page outside a game: the menu button (which opens the side
 * panel with everything else), the logo, then the room-code box, friend requests and the
 * account menu on the right. On a phone the account is in the bottom bar instead, so the
 * room-code box ends the bar.
 */
export function TopNav() {
  const account = useAccount();
  const signedIn = account.status === "ready" && !!account.user;
  const phone = usePhoneNav();
  const season = useActiveSeason();
  return (
    <header className="topnav app-bar">
      <div className="topnav-start">
        <MenuButton />
        <Brand />
      </div>
      <FestiveTopTrim season={season} />
      <div className="topnav-end">
        <JoinRoomBox />
        {!phone && (
          <div className="nav-end">
            {signedIn && (
              <Tooltip content="Friend requests" side="bottom">
                <a
                  className="icon-btn bell-btn"
                  {...linkTo("/friends")}
                  aria-label="Friend requests"
                >
                  <Icon name="bell" size={24} />
                </a>
              </Tooltip>
            )}
            <AccountMenu variant="bar" />
          </div>
        )}
      </div>
    </header>
  );
}

/**
 * Every page outside a game: the top bar, the side panel and the page. The links about the site
 * (About, Pricing, Privacy) are in the side panel.
 * `column` sets the page out as one column of panels, as the account and topic pages do.
 */
export function TopLayout({
  active,
  className,
  column = false,
  screen = false,
  reveal = false,
  children,
}: {
  active: Section;
  className?: string;
  column?: boolean;
  /** Fits the screen, like an app, with no scrolling. */
  screen?: boolean;
  /** Shows the screen all at once when its pictures and fonts are ready, not piece by piece. */
  reveal?: boolean;
  children: ReactNode;
}) {
  const { ref, ready } = usePageReveal(reveal);
  const { creating, create } = useCreateRoom();
  const panelOpen = useSidePanel();
  const phone = usePhoneNav();
  // The page moves over for the strip while it shows, and up for a phone's bottom bar (see
  // `html[data-rail]` in base.css).
  useEffect(() => {
    document.documentElement.dataset.rail = phone ? "phone" : panelOpen ? "shown" : "hidden";
    return () => {
      delete document.documentElement.dataset.rail;
    };
  }, [panelOpen, phone]);
  const section = panelSection(active);
  return (
    <>
      <SidePanel active={section} onCreate={create} creating={creating} />
      {phone && <BottomBar active={section} />}
      <div
        ref={ref}
        className={`page site-page${screen ? " app-screen" : ""}${reveal ? ` reveal${ready ? " is-ready" : ""}` : ""} ${className ?? ""}`}
      >
        <TopNav />
        {column ? <div className="page-main">{children}</div> : children}
      </div>
    </>
  );
}
