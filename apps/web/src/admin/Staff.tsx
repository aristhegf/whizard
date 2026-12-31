import {
  STAFF_PERMISSIONS,
  type StaffAction,
  type StaffInvite,
  type StaffInviteSent,
  type StaffMember,
  type StaffPermission,
  type StaffPhoto,
} from "@whizard/protocol";
import { useState } from "react";
import {
  addStaff,
  cancelStaffInvite,
  fetchAdminStaff,
  inviteStaff,
  removeStaff,
  setStaffPermissions,
} from "../api";
import { formatNumber, timeAgo } from "../format";
import { useAction } from "../ui/common";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { MultiSeriesChart } from "./GamesChart";
import { KpiTiles, PanelHead, useRefreshing } from "./parts";

const REFRESH_MS = 60_000;

/** `/admin/staff`: who's on the staff (admins only), and the Whose Eyes? tracker for the team. */
export function Staff({ admin }: { admin: boolean }) {
  const { data, error, reload } = useRefreshing(fetchAdminStaff, REFRESH_MS);
  if (error && !data) {
    return (
      <p className="error" role="alert">
        Couldn’t load the tracker. {error}
      </p>
    );
  }
  const staff = data?.staff ?? [];
  return (
    <div className={data ? "admin-grid" : "admin-grid loading"}>
      {admin && <Members members={staff.filter((m) => !m.admin && m.active)} onChange={reload} />}
      {admin && <Invites invites={data?.invites ?? []} onChange={reload} />}
      {staff.map((m) => (
        <Activity key={m.id} member={m} />
      ))}
    </div>
  );
}

function Members({ members, onChange }: { members: StaffMember[]; onChange: () => void }) {
  const [username, setUsername] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await task();
      onChange();
      return true;
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn’t do that.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="admin-panel span-12" aria-labelledby="staff-title">
      <PanelHead
        id="staff-title"
        title="Staff"
        subtitle="Tick what each person can do. They see nothing else, and changes count straight away."
      />
      {members.length > 0 && (
        <ul className="user-list admins-list">
          {members.map((m) => (
            <li key={m.id} className="admin-row staff-member">
              <Avatar id={m.avatar} name={m.username} size={32} />
              <span className="user-name">
                <strong>{m.displayName}</strong>
                <span>
                  @{m.username}
                  {m.suspended && " · suspended"}
                </span>
              </span>
              <button
                className="btn btn-small"
                disabled={busy}
                aria-label={`Remove @${m.username} from staff`}
                onClick={() => void run(() => removeStaff(m.id))}
              >
                Remove
              </button>
              <Permissions member={m} onChange={onChange} />
            </li>
          ))}
        </ul>
      )}
      <form
        className="word-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => addStaff(username)).then((ok) => ok && setUsername(""));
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
          <span className="form-hint">
            They start with adding photos, creating categories and seeing the analytics, at{" "}
            {window.location.host}/admin.
          </span>
        </label>
        <button className="btn btn-small btn-primary" disabled={busy || !username.trim()}>
          Add to staff
        </button>
      </form>
      {problem && (
        <p className="error small" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

/** The permissions as an admin reads them, under the part of Whizard they're for. */
const PERMISSIONS: { part: string; choices: Partial<Record<StaffPermission, string>> }[] = [
  {
    part: "Whose Eyes?",
    choices: {
      "whose-eyes:photos": "Add photos and people",
      "whose-eyes:categories": "Create categories",
      "whose-eyes:rename": "Rename categories",
      "whose-eyes:difficulty": "Set how hard people are",
      "whose-eyes:country": "Set which countries people are for",
      "whose-eyes:move": "Move people to another category",
      "whose-eyes:names": "Change people’s names",
      "whose-eyes:remove": "Remove photos, people and empty categories",
    },
  },
  { part: "Whizard", choices: { analytics: "See the analytics" } },
];

/** What one person may do, ticked on or off; each tick is saved as it's made. */
function Permissions({ member, onChange }: { member: StaffMember; onChange: () => void }) {
  // Shown at once; the server's answer comes back with the next load.
  const [can, setCan] = useState(member.can);
  const action = useAction();
  const toggle = (permission: StaffPermission, on: boolean) => {
    const before = can;
    const next = STAFF_PERMISSIONS.filter((p) => (p === permission ? on : can.includes(p)));
    setCan(next);
    void action.run(async () => {
      try {
        await setStaffPermissions(member.id, next);
      } catch (cause) {
        setCan(before);
        throw cause;
      }
      onChange();
    });
  };
  return (
    <div className="staff-can">
      {PERMISSIONS.map(({ part, choices }) => (
        <fieldset key={part} disabled={action.busy}>
          <legend>{part}</legend>
          {STAFF_PERMISSIONS.filter((p) => p in choices).map((p) => (
            <label key={p} className="check">
              <input
                type="checkbox"
                checked={can.includes(p)}
                onChange={(e) => toggle(p, e.target.checked)}
              />
              <span>{choices[p]}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {action.error && (
        <p className="error small" role="alert">
          {action.error}
        </p>
      )}
    </div>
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
        title="Invite by email"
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

function inWords({ what, name, level, to }: StaffAction): string {
  if (what === "joined") return "Joined the staff";
  if (what === "left") return "Left the staff";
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
            {member.admin && " · admin"}
            {!member.admin && !member.active && " · no longer on the staff"}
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
