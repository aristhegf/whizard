import type { AccountUser, StatsRange } from "@whizard/protocol";
import { STATS_RANGES } from "@whizard/protocol";
import { useState } from "react";
import { useAccount } from "../account";
import { Notice } from "../Notice";
import { linkTo } from "../router";
import { Avatar } from "../ui/Avatar";
import { Brand } from "../ui/Chrome";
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

const SUBTITLES: Record<string, string> = {
  dashboard: "Overview of your platform’s activity, growth and performance.",
  reports: "Questions players reported, and what’s been decided.",
  rooms: "Rooms open right now and what they’re playing.",
  users: "Accounts, sign-ups and removing abusive ones.",
  analytics: "Who visits, where they come from and what they look at.",
  questions: "The bank by topic and level, and how each question plays.",
  content: "Browse, edit and add questions. Changes reach new games within a minute.",
  moderation: "The names players choose, and the words they can’t use.",
  settings: "Site switches, admins, and what admins have done.",
  games: "Which games and topics are on, and what new rooms start with.",
  topics: "The catalogue of subjects: names, colours, pictures and questions.",
  "whose-eyes": "The famous people in Whose Eyes?, and adding more from a photo.",
  staff: "Who can add to Whose Eyes?, and how many photos they’ve added.",
  payments: "Pro members, and payments recorded by hand.",
};

const SECTIONS: Section[] = [
  { id: "dashboard", label: "Dashboard", icon: "chart" },
  { id: "games", label: "Games", icon: "games" },
  { id: "topics", label: "Topics", icon: "star" },
  { id: "whose-eyes", label: "Whose Eyes?", icon: "eye" },
  { id: "questions", label: "Questions", icon: "help" },
  { id: "rooms", label: "Rooms", icon: "door" },
  { id: "users", label: "Users", icon: "users" },
  { id: "staff", label: "Staff", icon: "userPlus" },
  { id: "analytics", label: "Analytics", icon: "repeat" },
  { id: "reports", label: "Reports", icon: "flag" },
  { id: "content", label: "Content", icon: "layers" },
  { id: "moderation", label: "Moderation", icon: "shield" },
  { id: "payments", label: "Payments", icon: "wallet" },
  { id: "settings", label: "Settings", icon: "settings" },
];

/** All that staff see. The server refuses them everything else, whatever this list says. */
const STAFF_SECTIONS = SECTIONS.filter((s) => s.id === "whose-eyes" || s.id === "analytics");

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
  const sections = user.admin ? SECTIONS : STAFF_SECTIONS;
  const current = sections.find((s) => s.id === section) ?? sections[0]!;

  return (
    <div className="admin">
      <aside className="admin-side">
        <Brand />
        <nav className="admin-nav" aria-label="Admin">
          {sections.map((s) => (
            <a
              key={s.id}
              className="admin-nav-link"
              aria-current={s.id === current.id ? "page" : undefined}
              {...linkTo(s.id === "dashboard" ? "/admin" : `/admin/${s.id}`)}
            >
              <Icon name={s.icon} size={22} />
              {s.label}
            </a>
          ))}
        </nav>
        <div className="admin-cheer">
          <img src="/art/mascot/wave.webp" alt="" width={451} height={520} />
          <div className="panel admin-cheer-card">
            <strong>Keep Whizard amazing! 🚀</strong>
            <span>Monitor, manage and grow the community.</span>
          </div>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-head">
          <LogoMark className="admin-head-mark" />
          <div className="admin-head-text">
            <h1>{current.id === "dashboard" ? "Admin Dashboard" : current.label}</h1>
            <p>{SUBTITLES[current.id]}</p>
          </div>
          <div className="admin-head-end">
            {(current.id === "dashboard" || current.id === "analytics") && (
              <label className="admin-range">
                <Icon name="calendar" size={20} />
                <span className="sr-only">Time range</span>
                <select
                  value={range}
                  onChange={(e) => setRange(Number(e.target.value) as StatsRange)}
                >
                  {STATS_RANGES.map((r) => (
                    <option key={r} value={r}>
                      Last {r} days
                    </option>
                  ))}
                </select>
                <Icon name="chevronDown" size={18} />
              </label>
            )}
            {user.admin && (
              <a
                className="icon-btn admin-bell"
                aria-label={
                  openReports > 0
                    ? `${openReports} reported questions to check`
                    : "Reported questions"
                }
                {...linkTo("/admin/reports")}
              >
                <Icon name="bell" size={24} />
                {openReports > 0 && <span className="admin-bell-dot" aria-hidden="true" />}
              </a>
            )}
            <a className="admin-me" {...linkTo("/account")}>
              <Avatar id={user.avatar} name={user.username} size={44} />
              <span className="admin-me-text">
                <strong>{user.admin ? "Admin" : "Staff"}</strong>
                <span className="admin-online">
                  <span className="live-dot" aria-hidden="true" />
                  Online
                </span>
              </span>
              <Icon name="chevronDown" size={18} className="admin-me-chevron" />
            </a>
          </div>
        </header>

        {current.id === "dashboard" ? (
          <Dashboard range={range} onRange={setRange} onOpenReports={setOpenReports} />
        ) : current.id === "reports" ? (
          <Reports onOpenReports={setOpenReports} />
        ) : current.id === "analytics" ? (
          <Analytics range={range} onRange={setRange} />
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
