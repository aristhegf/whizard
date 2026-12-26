import type { AccountUser, StatsRange } from "@whizard/protocol";
import { STATS_RANGES } from "@whizard/protocol";
import { useEffect, useState } from "react";
import { useAccount } from "../account";
import { fetchAdminReports } from "../api";
import { Notice } from "../Notice";
import { linkTo } from "../router";
import { Avatar } from "../ui/Avatar";
import { Icon, type IconName } from "../ui/Icon";
import { Loading } from "../ui/Loading";
import { LogoMark } from "../ui/Logo";
import { Analytics } from "./Analytics";
import { Content } from "./Content";
import { Dashboard } from "./Dashboard";
import { Games } from "./Games";
import { Moderation } from "./Moderation";
import { Payments } from "./Payments";
import { Questions } from "./Questions";
import { Reports } from "./Reports";
import { Rooms } from "./Rooms";
import { Settings } from "./Settings";
import { Staff } from "./Staff";
import { Topics } from "./Topics";
import { WhoseEyes } from "./WhoseEyes";
import { Users } from "./Users";

interface Section {
  id: string;
  label: string;
  icon: IconName;
}

/** The menu, by what the work is about. */
const GROUPS: { name: string; sections: Section[] }[] = [
  {
    name: "Overview",
    sections: [
      { id: "dashboard", label: "Dashboard", icon: "chart" },
      { id: "analytics", label: "Analytics", icon: "globe" },
      { id: "rooms", label: "Rooms", icon: "door" },
    ],
  },
  {
    name: "Games",
    sections: [
      { id: "games", label: "Games", icon: "games" },
      { id: "topics", label: "Topics", icon: "layers" },
      { id: "content", label: "Question bank", icon: "help" },
      { id: "questions", label: "Question stats", icon: "checkCircle" },
      { id: "whose-eyes", label: "Whose Eyes?", icon: "eye" },
    ],
  },
  {
    name: "People",
    sections: [
      { id: "users", label: "Users", icon: "users" },
      { id: "payments", label: "Payments", icon: "wallet" },
      { id: "reports", label: "Reports", icon: "flag" },
      { id: "moderation", label: "Moderation", icon: "shield" },
      { id: "staff", label: "Staff", icon: "userPlus" },
      { id: "settings", label: "Settings", icon: "settings" },
    ],
  },
];

/** All that staff see. The server refuses them everything else, whatever this list says. */
const STAFF_GROUPS = GROUPS.map((g) => ({
  ...g,
  sections: g.sections.filter((s) => s.id === "whose-eyes" || s.id === "analytics"),
})).filter((g) => g.sections.length > 0);

/** `/admin`: only admins and staff get in; the server checks every request too. */
export function AdminApp({ section, item }: { section: string; item: string | null }) {
  const account = useAccount();
  if (account.status === "loading") {
    return <Loading className="admin-loading" />;
  }
  if (!account.user)
    return <Notice message="Sign in with an admin account to open the dashboard." />;
  if (!account.user.admin && !account.user.staff) {
    return <Notice message="This page is for Whizard admins." />;
  }
  return <AdminShell section={section} item={item} user={account.user} />;
}

function AdminShell({
  section,
  item,
  user,
}: {
  section: string;
  item: string | null;
  user: AccountUser;
}) {
  const [range, setRange] = useState<StatsRange>(30);
  const [openReports, setOpenReports] = useState(0);
  // On a phone the menu is folded away under the top bar until it's asked for.
  const [menuOpen, setMenuOpen] = useState(false);
  const groups = user.admin ? GROUPS : STAFF_GROUPS;
  const sections = groups.flatMap((g) => g.sections);
  const current =
    sections.find((s) => s.id === section) ??
    sections.find((s) => s.id === (user.admin ? "dashboard" : "whose-eyes"))!;
  // How many reports wait, for the menu; the pages that load them keep it up to date.
  useEffect(() => {
    if (!user.admin) return;
    fetchAdminReports().then(
      (all) => setOpenReports(all.filter((q) => q.status === "open" || q.status === "out").length),
      () => undefined,
    );
  }, [user.admin]);

  return (
    <div className="admin">
      <aside className="admin-side" data-open={menuOpen}>
        <div className="admin-side-top">
          <a className="admin-brand" aria-label="Whizard home" {...linkTo("/")}>
            <LogoMark />
            <span>{user.admin ? "Admin" : "Staff"}</span>
          </a>
          <button
            type="button"
            className="btn btn-small admin-menu-button"
            aria-expanded={menuOpen}
            aria-controls="admin-menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name={menuOpen ? "close" : "menu"} size={18} />
            Menu
          </button>
        </div>
        <div className="admin-menu" id="admin-menu" onClick={() => setMenuOpen(false)}>
          <nav className="admin-nav" aria-label="Admin">
            {groups.map((g) => (
              <div key={g.name} className="admin-nav-group" role="group" aria-label={g.name}>
                <span className="admin-nav-title" aria-hidden="true">
                  {g.name}
                </span>
                {g.sections.map((s) => (
                  <a
                    key={s.id}
                    className="admin-nav-link"
                    aria-current={s.id === current.id ? "page" : undefined}
                    {...(s.id === "reports" &&
                      openReports > 0 && { "aria-label": `Reports, ${openReports} to check` })}
                    {...linkTo(s.id === "dashboard" ? "/admin" : `/admin/${s.id}`)}
                  >
                    <Icon name={s.icon} size={18} />
                    {s.label}
                    {s.id === "reports" && openReports > 0 && (
                      <span className="admin-nav-count">{openReports}</span>
                    )}
                  </a>
                ))}
              </div>
            ))}
          </nav>
          <a className="admin-me" {...linkTo("/account")}>
            <Avatar id={user.avatar} name={user.username} size={28} />
            <span>@{user.username}</span>
          </a>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-head">
          <h1>{current.label}</h1>
          {(current.id === "dashboard" || current.id === "analytics") && (
            <div className="admin-switch" role="group" aria-label="Time range">
              {STATS_RANGES.map((r) => (
                <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>
                  {r} days
                </button>
              ))}
            </div>
          )}
        </header>

        {current.id === "dashboard" ? (
          <Dashboard range={range} onOpenReports={setOpenReports} />
        ) : current.id === "reports" ? (
          <Reports onOpenReports={setOpenReports} />
        ) : current.id === "analytics" ? (
          <Analytics range={range} />
        ) : current.id === "rooms" ? (
          <Rooms />
        ) : current.id === "users" ? (
          <Users />
        ) : current.id === "questions" ? (
          <Questions />
        ) : current.id === "content" ? (
          <Content item={item} />
        ) : current.id === "moderation" ? (
          <Moderation />
        ) : current.id === "settings" ? (
          <Settings me={user.id} />
        ) : current.id === "games" ? (
          <Games />
        ) : current.id === "topics" ? (
          <Topics />
        ) : current.id === "whose-eyes" ? (
          <WhoseEyes canChange={user.admin} />
        ) : current.id === "staff" ? (
          <Staff />
        ) : (
          <Payments />
        )}
      </div>
    </div>
  );
}
