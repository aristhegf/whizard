import type { StaffMember, StaffPhoto } from "@whizard/protocol";
import { useState } from "react";
import { addStaff, fetchAdminStaff, removeStaff } from "../api";
import { formatNumber, timeAgo } from "../format";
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
    <section className="panel admin-panel span-12" aria-labelledby="staff-title">
      <PanelHead
        id="staff-title"
        icon="userPlus"
        title="Staff"
        subtitle="Staff can add Whose Eyes? photos and categories, and look at the analytics. Nothing else."
      />
      {members.length > 0 && (
        <ul className="user-list admins-list">
          {members.map((m) => (
            <li key={m.id} className="admin-row">
              <Avatar id={m.avatar} name={m.username} size={40} />
              <span className="user-name">
                <strong>{m.displayName}</strong>
                <span>
                  @{m.username}
                  {m.suspended && " · suspended"}
                </span>
              </span>
              <button
                className="btn btn-small btn-danger"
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
          <span className="form-label">Add someone to the staff</span>
          <input
            value={username}
            placeholder="their username"
            autoCapitalize="none"
            autoCorrect="off"
            onChange={(e) => setUsername(e.target.value)}
            required
          />
          <span className="form-hint">
            They need a Whizard account first. Then they open {window.location.host}/admin.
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

/** One person's photos: today, this week, this month and in all, day by day, and the latest. */
function Activity({ member }: { member: StaffMember }) {
  const { photos, latest } = member;
  const title = `staff-${member.id}`;
  return (
    <section className="panel admin-panel span-12 staff-activity" aria-labelledby={title}>
      <div className="admin-panel-head">
        <Avatar id={member.avatar} name={member.username} size={44} />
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
            tone: "purple",
            icon: "clock",
            label: "Today",
            value: formatNumber(photos.today.value),
            note: `${formatNumber(photos.today.previous)} yesterday`,
          },
          {
            tone: "blue",
            icon: "calendar",
            label: "This Week",
            value: formatNumber(photos.week.value),
            note: `${formatNumber(photos.week.previous)} last week`,
          },
          {
            tone: "orange",
            icon: "calendar",
            label: "This Month",
            value: formatNumber(photos.month.value),
            note: `${formatNumber(photos.month.previous)} last month`,
          },
          {
            tone: "green",
            icon: "eye",
            label: "All Time",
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
