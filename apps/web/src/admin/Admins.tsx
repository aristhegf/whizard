import type {
  AccountUser,
  AdminType,
  StaffAction,
  StaffInvite,
  StaffInviteSent,
  StaffMember,
  StaffPhoto,
} from "@whizard/protocol";
import { useState } from "react";
import {
  addStaff,
  cancelStaffInvite,
  fetchAdminStaff,
  inviteStaff,
  removeStaff,
  setStaffType,
} from "../api";
import { formatNumber, timeAgo } from "../format";
import { useAction } from "../ui/common";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { MultiSeriesChart } from "./GamesChart";
import { KpiTiles, PanelHead, useRefreshing } from "./parts";

const REFRESH_MS = 60_000;

/** `/admin/admins`: who the admins are and their types (full admins only), and the team's activity. */
export function Admins({ me }: { me: AccountUser }) {
  const { data, error, reload } = useRefreshing(fetchAdminStaff, REFRESH_MS);
  if (error && !data) {
    return (
      <p className="error" role="alert">
        Couldn’t load this page. {error}
      </p>
    );
  }
  const staff = data?.staff ?? [];
  return (
    <div className={data ? "admin-grid" : "admin-grid loading"}>
      {me.admin && data && (
        <Members members={staff.filter((m) => m.type)} me={me.id} onChange={reload} />
      )}
      {me.admin && <Invites invites={data?.invites ?? []} onChange={reload} />}
      {staff.map((m) => (
        <Activity key={m.id} member={m} />
      ))}
    </div>
  );
}

const TYPES: Record<AdminType, string> = { admin: "Full admin", "game-master": "Game master" };

/** Everyone who can open the admin pages, and which type each of them is. */
function Members({
  members,
  me,
  onChange,
}: {
  members: StaffMember[];
  me: string;
  onChange: () => void;
}) {
  const [username, setUsername] = useState("");
  const [type, setType] = useState<AdminType>("game-master");
  const action = useAction();
  return (
    <section className="admin-panel span-12" aria-labelledby="admins-title">
      <PanelHead
        id="admins-title"
        title="Who can get in"
        subtitle="A full admin can do everything. A game master runs the games, but can’t delete anything or open Users, Payments, Moderation or Settings."
      />
      <ul className="user-list admins-list">
        {members.map((m) => (
          <MemberRow key={m.id} member={m} me={m.id === me} onChange={onChange} />
        ))}
      </ul>
      <form
        className="word-form admin-add"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            await addStaff(username, type);
            setUsername("");
            onChange();
          });
        }}
      >
        <label className="form-field">
          <span className="form-label">Add someone who has an account</span>
          <input
            value={username}
            placeholder="their username"
            autoCapitalize="none"
            autoCorrect="off"
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </label>
        <label className="form-field">
          <span className="form-label">Type</span>
          <select value={type} onChange={(e) => setType(e.target.value as AdminType)}>
            <option value="game-master">{TYPES["game-master"]}</option>
            <option value="admin">{TYPES.admin}</option>
          </select>
        </label>
        <button className="btn btn-small btn-primary" disabled={action.busy || !username.trim()}>
          Add
        </button>
      </form>
      {action.error && (
        <p className="error small" role="alert">
          {action.error}
        </p>
      )}
    </section>
  );
}

function MemberRow({
  member: m,
  me,
  onChange,
}: {
  member: StaffMember;
  me: boolean;
  onChange: () => void;
}) {
  /** What was asked for and needs a second press: everything for them, or nothing. */
  const [asking, setAsking] = useState<"admin" | "remove" | null>(null);
  const action = useAction();
  const run = (task: () => Promise<unknown>) =>
    void action.run(async () => {
      await task();
      setAsking(null);
      onChange();
    });
  return (
    <li className="admin-row admin-member">
      <Avatar id={m.avatar} name={m.username} size={32} />
      <span className="user-name">
        <strong>{m.displayName}</strong>
        <span>
          @{m.username}
          {m.suspended && " · suspended"}
        </span>
      </span>
      {me ? (
        <span className="admin-member-do">
          <span className="status-pill status-admin">You · Full admin</span>
        </span>
      ) : asking ? (
        <span className="admin-member-do">
          <span>
            {asking === "admin" ? "Let them do everything?" : "Close the admin pages to them?"}
          </span>
          <button
            className={
              asking === "admin" ? "btn btn-small btn-primary" : "btn btn-small btn-danger"
            }
            disabled={action.busy}
            onClick={() =>
              run(() => (asking === "admin" ? setStaffType(m.id, "admin") : removeStaff(m.id)))
            }
          >
            {asking === "admin" ? "Make full admin" : "Yes, remove"}
          </button>
          <button className="btn btn-small" disabled={action.busy} onClick={() => setAsking(null)}>
            Cancel
          </button>
        </span>
      ) : (
        <span className="admin-member-do">
          <select
            aria-label={`Type of admin for @${m.username}`}
            value={m.type ?? ""}
            disabled={action.busy}
            onChange={(e) =>
              e.target.value === "admin"
                ? setAsking("admin")
                : run(() => setStaffType(m.id, "game-master"))
            }
          >
            {m.type === "limited" && (
              <option value="limited" disabled>
                Pick a type
              </option>
            )}
            <option value="game-master">{TYPES["game-master"]}</option>
            <option value="admin">{TYPES.admin}</option>
          </select>
          <button
            className="btn btn-small"
            disabled={action.busy}
            aria-label={`Remove @${m.username}`}
            onClick={() => setAsking("remove")}
          >
            Remove
          </button>
        </span>
      )}
      {m.type === "limited" && !asking && (
        <p className="admin-note admin-member-note">
          Still has only what was ticked for them before. Pick a type to change that.
        </p>
      )}
      {action.error && (
        <p className="error small admin-member-note" role="alert">
          {action.error}
        </p>
      )}
    </li>
  );
}

const days = (until: number) => {
  const left = Math.max(1, Math.ceil((until - Date.now()) / (24 * 60 * 60 * 1000)));
  return left === 1 ? "1 day" : `${left} days`;
};

/** Invites by email: a link that lets them sign in or sign up, and turns their access on. */
function Invites({ invites, onChange }: { invites: StaffInvite[]; onChange: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<(StaffInviteSent & { email: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  const action = useAction();
  return (
    <section className="admin-panel span-12" aria-labelledby="invites-title">
      <PanelHead
        id="invites-title"
        title="Invite a game master by email"
        subtitle="They open the link, sign in or create an account, and activate their access. It works once, for 7 days."
      />
      <form
        className="word-form"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () => {
            const to = email.trim();
            setSent({ ...(await inviteStaff(to)), email: to });
            setCopied(false);
            setEmail("");
            onChange();
          });
        }}
      >
        <label className="form-field">
          <span className="form-label">Their email address</span>
          <input
            type="email"
            value={email}
            placeholder="name@example.com"
            autoComplete="off"
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <button className="btn btn-small btn-primary" disabled={action.busy || !email.trim()}>
          {action.busy ? "Inviting…" : "Invite"}
        </button>
      </form>
      {action.error && (
        <p className="error small" role="alert">
          {action.error}
        </p>
      )}
      {sent && (
        <div className="staff-link">
          <p role="status">
            {sent.emailed
              ? `Invite sent to ${sent.email}. You can pass the link on yourself too:`
              : `The email couldn’t be sent. Send this link to ${sent.email} yourself:`}
          </p>
          <div>
            <input
              readOnly
              aria-label="Invite link"
              value={sent.link}
              onFocus={(e) => e.target.select()}
            />
            <button
              type="button"
              className="btn btn-small"
              onClick={() =>
                void navigator.clipboard.writeText(sent.link).then(
                  () => setCopied(true),
                  () => undefined,
                )
              }
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
      )}
      {invites.length > 0 && (
        <ul className="user-list admins-list" aria-label="Waiting to be accepted">
          {invites.map((i) => (
            <li key={i.id} className="admin-row staff-invite-row">
              <span className="user-name">
                <strong>{i.email}</strong>
                <span>Not accepted yet · {days(i.expiresAt)} left</span>
              </span>
              <button
                className="btn btn-small"
                disabled={action.busy}
                aria-label={`Cancel the invite to ${i.email}`}
                onClick={() =>
                  void action.run(async () => {
                    await cancelStaffInvite(i.id);
                    if (sent?.email.toLowerCase() === i.email) setSent(null);
                    onChange();
                  })
                }
              >
                Cancel
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The ones that say it all without a name. */
const DONE: Partial<Record<StaffAction["what"], string>> = {
  joined: "Joined the team",
  left: "Left the team",
  admin: "Became a full admin",
  "game-master": "Became a game master",
  "question-add": "Wrote a question",
  "question-edit": "Edited a question",
  "question-import": "Imported questions",
  "question-delete": "Deleted a question",
  "topic-add": "Added a topic",
  "topic-edit": "Edited a topic",
  "topic-delete": "Deleted a topic",
  report: "Checked a reported question",
  games: "Changed the games settings",
};

function inWords({ what, name, level, to }: StaffAction): string {
  if (what in DONE) return DONE[what]!;
  if (what === "category") return `Created the category ${name}`;
  if (what === "rename") return `Renamed the category ${name}`;
  if (what === "remove-category") return `Deleted the category ${name}`;
  if (what === "difficulty") {
    const who = name ?? "someone since removed";
    return level ? `Set ${who} to ${level}` : `Cleared the difficulty of ${who}`;
  }
  if (what === "move") {
    const who = name ?? "someone since removed";
    return to ? `Moved ${who} to ${to}` : `Moved ${who} to another category`;
  }
  if (what === "names")
    return `Changed the names that count for ${name ?? "someone since removed"}`;
  if (what === "resize") return `Resized a photo of ${name ?? "someone since removed"}`;
  if (what === "remove-photo") return "Removed a photo";
  if (what === "remove-person") return "Removed someone from the game";
  if (what === "person") return `Added ${name ?? "someone since removed"} to the game`;
  return `Added a photo of ${name ?? "someone since removed"}`;
}

/** One person's people and photos added: view as color-coded grids or a combined two-line chart. */
function Activity({ member }: { member: StaffMember }) {
  const { people, photos, latest, activity } = member;
  const [view, setView] = useState<"grid" | "chart">("grid");
  const title = `staff-${member.id}`;
  return (
    <section className="admin-panel span-12 staff-activity" aria-labelledby={title}>
      <div className="admin-panel-head">
        <Avatar id={member.avatar} name={member.username} size={32} />
        <div>
          <h2 id={title}>{member.displayName}</h2>
          <p>
            @{member.username}
            {member.type === null
              ? " · no longer an admin"
              : member.type !== "limited" && ` · ${TYPES[member.type].toLowerCase()}`}
            {latest[0] && ` · last added a photo ${timeAgo(latest[0].at)}`}
          </p>
        </div>
        <div className="admin-switch" role="group" aria-label={`View for ${member.displayName}`}>
          <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>
            Grid
          </button>
          <button type="button" aria-pressed={view === "chart"} onClick={() => setView("chart")}>
            Chart
          </button>
        </div>
      </div>
      {view === "grid" ? (
        <div className="staff-grids">
          <div
            className="staff-counts staff-counts-people"
            aria-label={`People added by ${member.displayName}`}
          >
            <h3>
              <span className="metric-dot" aria-hidden="true" />
              People
            </h3>
            <KpiTiles
              tiles={[
                {
                  label: "Today",
                  value: formatNumber(people.today.value),
                  note: `${formatNumber(people.today.previous)} yesterday`,
                },
                {
                  label: "This week",
                  value: formatNumber(people.week.value),
                  note: `${formatNumber(people.week.previous)} last week`,
                },
                {
                  label: "This month",
                  value: formatNumber(people.month.value),
                  note: `${formatNumber(people.month.previous)} last month`,
                },
                {
                  label: "All time",
                  value: formatNumber(people.total),
                  note: "people added",
                },
              ]}
            />
          </div>
          <div
            className="staff-counts staff-counts-photos"
            aria-label={`Photos added by ${member.displayName}`}
          >
            <h3>
              <span className="metric-dot" aria-hidden="true" />
              Photos
            </h3>
            <KpiTiles
              tiles={[
                {
                  label: "Today",
                  value: formatNumber(photos.today.value),
                  note: `${formatNumber(photos.today.previous)} yesterday`,
                },
                {
                  label: "This week",
                  value: formatNumber(photos.week.value),
                  note: `${formatNumber(photos.week.previous)} last week`,
                },
                {
                  label: "This month",
                  value: formatNumber(photos.month.value),
                  note: `${formatNumber(photos.month.previous)} last month`,
                },
                {
                  label: "All time",
                  value: formatNumber(photos.total),
                  note: "photos added",
                },
              ]}
            />
          </div>
        </div>
      ) : (
        <div className="chart-panel">
          <div className="staff-chart-head">
            <h3>People &amp; photos each day</h3>
            <div className="staff-chart-legend" aria-label="Chart legend">
              <span className="staff-legend-item staff-legend-people">
                <span className="metric-dot" aria-hidden="true" />
                People <strong>{formatNumber(people.total)}</strong>
              </span>
              <span className="staff-legend-item staff-legend-photos">
                <span className="metric-dot" aria-hidden="true" />
                Photos <strong>{formatNumber(photos.total)}</strong>
              </span>
            </div>
          </div>
          <MultiSeriesChart
            series={[
              {
                id: "photos",
                label: "Photos",
                color: "var(--metric-photos)",
                unit: ["photo", "photos"],
                days: photos.perDay,
              },
              {
                id: "people",
                label: "People",
                color: "var(--metric-people)",
                unit: ["person", "people"],
                days: people.perDay,
              },
            ]}
          />
        </div>
      )}
      {latest.length === 0 ? (
        <p className="admin-empty">No photos added yet.</p>
      ) : (
        <div>
          <h3>Latest photos</h3>
          <ul className="staff-photos" aria-label={`Latest photos from ${member.displayName}`}>
            {latest.map((p, i) => (
              <Photo key={`${p.at}-${i}`} photo={p} />
            ))}
          </ul>
        </div>
      )}
      {activity.length > 0 && (
        <details className="staff-log-details">
          <summary>
            <span>What they did</span>
            <span className="staff-log-meta">
              <span>{activity.length}</span>
              <Icon name="chevronDown" size={16} />
            </span>
          </summary>
          <ul className="log-list" aria-label={`What ${member.displayName} did`}>
            {activity.map((a, i) => (
              <li key={`${a.at}-${i}`}>
                {inWords(a)}
                <time dateTime={new Date(a.at).toISOString()}>{timeAgo(a.at)}</time>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Photo({ photo }: { photo: StaffPhoto }) {
  return (
    <li>
      {photo.photo ? (
        <img src={photo.photo} alt="" width={640} height={800} loading="lazy" />
      ) : (
        <span className="staff-photo-gone">Removed since</span>
      )}
      <strong>{photo.person ?? "Someone removed"}</strong>
      <span>
        {photo.newPerson ? "New person" : "Extra photo"} · {timeAgo(photo.at)}
      </span>
    </li>
  );
}
