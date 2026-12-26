import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useAccount } from "../account";
import { signOutHere } from "../pings";
import { linkTo, navigate } from "../router";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { SettingsDialog } from "./SettingsDialog";
import { useToastAction } from "./toast";

/**
 * The player's own menu. On a computer it's the avatar in the top bar: the profile or Sign in,
 * friends and Settings. On a phone it's the "Me" tab, for someone signed in: the dashboard, the
 * profile and Sign out; the rest is in the menu beside the logo.
 */
export function AccountMenu({
  variant,
  current = false,
}: {
  variant: "bar" | "tab";
  /** The tab's own page is the one showing. */
  current?: boolean;
}) {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const signingOut = useToastAction();
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // A tap anywhere else, or Escape, closes the menu.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const link = (href: string, icon: IconName, label: ReactNode) => {
    const to = linkTo(href);
    return (
      <a
        className="account-menu-item"
        href={to.href}
        onClick={(event) => {
          setOpen(false);
          to.onClick(event);
        }}
      >
        <Icon name={icon} size={20} />
        {label}
      </a>
    );
  };

  const who = user && (
    <p className="account-menu-who">
      <strong>{user.displayName}</strong>
      <span className="dim small">@{user.username}</span>
    </p>
  );

  if (variant === "tab") {
    if (!user) return null;
    return (
      <div className="account-menu in-tab" ref={root}>
        <button
          className="tab"
          aria-haspopup="true"
          aria-expanded={open}
          aria-current={current ? "page" : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="tab-face">
            <Avatar id={user.avatar} name={user.username} size={26} />
          </span>
          Me
        </button>
        {open && (
          <div className="account-menu-list panel" role="group" aria-label="Me">
            {who}
            {link("/dashboard", "chart", "Study dashboard")}
            {link("/account", "user", "My profile")}
            <button
              className="account-menu-item"
              disabled={signingOut.busy}
              onClick={() =>
                void signingOut.run(async () => {
                  await signOutHere();
                  navigate("/");
                })
              }
            >
              <Icon name="logout" size={20} />
              Sign out
            </button>
          </div>
        )}
      </div>
    );
  }

  const size = 44;
  // Guests get the mascot rather than a stranger's face.
  const face = user ? (
    <Avatar id={user.avatar} name={user.username} size={size} />
  ) : (
    <span className="guest-face" style={{ "--size": `${size}px` } as CSSProperties}>
      <img src="/art/mascot/wave.webp" alt="" width={size} height={size} />
    </span>
  );

  return (
    <div className="account-menu" ref={root}>
      <button
        className="account-chip"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={user ? `Menu for ${user.displayName}` : "Menu"}
        onClick={() => setOpen((o) => !o)}
      >
        {face}
      </button>
      {open && (
        <div className="account-menu-list panel" role="group" aria-label="Menu">
          {user ? (
            <>
              {who}
              {link("/dashboard", "chart", "Study dashboard")}
              {link("/banks", "layers", "Question banks")}
              {link("/account", "user", "My profile")}
              {link("/friends", "users", "Friends")}
            </>
          ) : (
            link("/account", "user", "Sign in")
          )}
          <button
            className="account-menu-item"
            onClick={() => {
              setOpen(false);
              setSettingsOpen(true);
            }}
          >
            <Icon name="settings" size={20} />
            Settings
          </button>
        </div>
      )}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
