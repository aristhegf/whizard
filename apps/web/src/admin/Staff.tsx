import type {
  StaffAction,
  StaffInvite,
  StaffInviteSent,
  StaffMember,
  StaffPhoto,
} from "@whizard/protocol";
import { useState } from "react";
import { addStaff, cancelStaffInvite, fetchAdminStaff, inviteStaff, removeStaff } from "../api";
import { formatNumber, timeAgo } from "../format";
import { useAction } from "../ui/common";
import { Avatar } from "../ui/Avatar";
import { GamesChart } from "./GamesChart";
import { KpiTiles, PanelHead, useRefreshing } from "./parts";

const REFRESH_MS = 60_000;

/** `/admin/staff`: who's on the staff, and the Whose Eyes? photos each has added. Admins only. */
export function Staff() {
  const { data, error, reload } = useRefreshing(fetchAdminStaff, REFRESH_MS);
  if (error && !data) {
    return (
      <p className="error" role="alert">
        Couldn’t load the staff. {error}
      </p>
    );
  }
  const staff = data?.staff ?? [];
  return (
    <div className={data ? "admin-grid" : "admin-grid loading"}>
      <Members members={staff.filter((m) => m.active)} onChange={reload} />
      <Invites invites={data?.invites ?? []} onChange={reload} />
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
        subtitle="Everyone here has the same role: Whose Eyes? only. They can add photos and categories, and look at the analytics. Nothing else."
      />
      {members.length > 0 && (
        <ul className="user-list admins-list">
          {members.map((m) => (
            <li key={m.id} className="admin-row">
              <Avatar id={m.avatar} name={m.username} size={32} />
              <span className="user-name">
                <strong>{m.displayName}</strong>
                <span>
                  @{m.username}
                  {m.suspended && " · suspended"}
                </span>
                <span className="status-pill status-pro">Whose Eyes? only</span>
              </span>
              <button
                className="btn btn-small"
                disabled={busy}
                aria-label={`Remove @${m.username} from staff`}
                onClick={() => void run(() => removeStaff(m.id))}
              >
                Remove
              </button>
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
            They’re on the staff straight away, and work at {window.location.host}/admin.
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

function inWords({ what, name }: StaffAction): string {
  if (what === "joined") return "Joined the staff";
  if (what === "left") return "Left the staff";
  if (what === "category") return `Created the category ${name}`;
  if (what === "person") return `Added ${name ?? "someone since removed"} to the game`;
  return `Added a photo of ${name ?? "someone since removed"}`;
}

/** One person's photos: today, this week, this month and in all, day by day, and the latest. */
function Activity({ member }: { member: StaffMember }) {
  const { photos, latest, activity } = member;
  const title = `staff-${member.id}`;
  return (
    <section className="admin-panel span-12 staff-activity" aria-labelledby={title}>
      <div className="admin-panel-head">
        <Avatar id={member.avatar} name={member.username} size={32} />
        <div>
          <h2 id={title}>{member.displayName}</h2>
          <p>
            @{member.username}
            {!member.active && " · no longer on the staff"}
            {latest[0] && ` · last added a photo ${timeAgo(latest[0].at)}`}
          </p>
        </div>
      </div>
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
      {latest.length === 0 ? (
        <p className="admin-empty">No photos added yet.</p>
      ) : (
        <>
          <div className="chart-panel">
            <h3>Photos added each day</h3>
            <GamesChart days={photos.perDay} unit={["photo", "photos"]} what="photos added" />
          </div>
          <div>
            <h3>Latest photos</h3>
            <ul className="staff-photos" aria-label={`Latest photos from ${member.displayName}`}>
              {latest.map((p, i) => (
                <Photo key={`${p.at}-${i}`} photo={p} />
              ))}
            </ul>
          </div>
        </>
      )}
      {activity.length > 0 && (
        <div>
          <h3>What they did</h3>
          <ul className="log-list" aria-label={`What ${member.displayName} did`}>
            {activity.map((a, i) => (
              <li key={`${a.at}-${i}`}>
                {inWords(a)}
                <time dateTime={new Date(a.at).toISOString()}>{timeAgo(a.at)}</time>
              </li>
            ))}
          </ul>
        </div>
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
