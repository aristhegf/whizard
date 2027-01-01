import {
  GOAL_METRICS,
  type AdminGoals,
  type AvatarId,
  type FollowerCount,
  type FollowerPlatform,
  type Goal,
  type GoalMetric,
} from "@whizard/protocol";
import { useCallback, useState, type CSSProperties, type FormEvent } from "react";
import { fetchAdminGoals, recordFollowers, removeGoal, saveGoal } from "../api";
import { formatNumber, shortDate } from "../format";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { PanelHead, useRefreshing } from "./parts";

const REFRESH_MS = 60_000;

/** Each goal's name, what a week's worth of it is called, and who runs its lane. */
const METRICS: Record<GoalMetric, { name: string; unit: string; runner: AvatarId }> = {
  visitors: { name: "New visitors", unit: "visitors", runner: "a03" },
  games: { name: "Games started", unit: "games", runner: "a09" },
  accounts: { name: "Accounts in use", unit: "accounts", runner: "a05" },
  pro: { name: "Paying Pro members", unit: "paying members", runner: "a01" },
  instagram: { name: "Instagram", unit: "Instagram followers", runner: "a07" },
  tiktok: { name: "TikTok", unit: "TikTok followers", runner: "a17" },
  youtube: { name: "YouTube", unit: "YouTube subscribers", runner: "a15" },
  x: { name: "X", unit: "X followers", runner: "a11" },
};

/** "2027-Q1" as people say it. */
const quarterName = (quarter: string) => `${quarter.slice(5)} ${quarter.slice(0, 4)}`;

const wholeNumber = (text: string) => Number(text.replace(/[,\s]/g, "") || NaN);
const message = (error: unknown, otherwise: string) =>
  error instanceof Error ? error.message : otherwise;

/** `/admin/goals`: the quarter's targets as a race, and what each needs this week. */
export function Goals() {
  const [quarter, setQuarter] = useState<string | null>(null);
  const load = useCallback(() => fetchAdminGoals(quarter), [quarter]);
  const { data, error, reload } = useRefreshing(load, REFRESH_MS);
  /** The goal open in the form: one that exists, or "new". */
  const [editing, setEditing] = useState<GoalMetric | "new" | null>(null);

  if (!data) {
    return error ? (
      <p className="error" role="alert">
        Couldn’t load the goals. {error}
      </p>
    ) : (
      <div className="admin-grid loading" />
    );
  }
  const { goals } = data;
  const unused = GOAL_METRICS.filter((m) => !goals.some((g) => g.metric === m));
  const done = () => {
    setEditing(null);
    reload();
  };
  const form = (goal?: Goal) => (
    <GoalForm
      key={`${data.quarter} ${goal?.metric ?? "new"}`}
      quarter={data.quarter}
      {...(goal && { goal })}
      choices={goal ? [goal.metric] : unused}
      onDone={done}
      onCancel={() => setEditing(null)}
    />
  );

  return (
    <div className="admin-grid">
      <div className="span-12 goal-tools">
        <div className="admin-switch" role="group" aria-label="Quarter">
          {data.quarters.map((q) => (
            <button
              key={q}
              aria-pressed={q === data.quarter}
              onClick={() => {
                setEditing(null);
                setQuarter(q);
              }}
            >
              {quarterName(q)}
            </button>
          ))}
        </div>
        {unused.length > 0 && editing !== "new" && (
          <button className="btn btn-small btn-primary" onClick={() => setEditing("new")}>
            <Icon name="plus" size={16} />
            Add a goal
          </button>
        )}
      </div>

      {editing === "new" && (
        <section className="admin-panel span-12" aria-label="New goal">
          {form()}
        </section>
      )}

      <Race data={data} />

      {goals.length > 0 && (
        <section className="admin-panel span-8 goal-week" aria-labelledby="week-title">
          <PanelHead id="week-title" title={data.daysLeft > 0 ? "Every week" : "How it ended"} />
          <ul>
            {goals.map((g) => (
              <li key={g.metric}>
                {editing === g.metric ? (
                  form(g)
                ) : (
                  <WeekRow goal={g} onEdit={() => setEditing(g.metric)} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Followers counts={data.followers} onDone={reload} />
    </div>
  );
}

/** Every goal as a runner on its own lane. The line across them all is today. */
function Race({ data }: { data: AdminGoals }) {
  const { goals, today, daysLeft, firstDay, lastDay } = data;
  const running = today > 0 && daysLeft > 0;
  const months = [0, 1, 2].map(
    (n) => new Date(Date.UTC(Number(firstDay.slice(0, 4)), Number(firstDay.slice(5, 7)) - 1 + n)),
  );
  return (
    <section
      className="race span-12"
      aria-labelledby="race-title"
      style={{ "--today": today } as CSSProperties}
    >
      <div className="race-head">
        <h2 id="race-title">
          {daysLeft > 0
            ? `${daysLeft} days to ${shortDate(lastDay)}`
            : `Ended ${shortDate(lastDay)}`}
        </h2>
        {goals.length === 0 && (
          <p>No goals for {quarterName(data.quarter)} yet. Add the first one.</p>
        )}
      </div>
      {goals.length > 0 && (
        <>
          {running && (
            <div className="race-axis" aria-hidden="true">
              <span className="race-today">Today</span>
            </div>
          )}
          <ul className="race-lanes">
            {goals.map((g) => (
              <Lane key={g.metric} goal={g} running={running} />
            ))}
          </ul>
          <div className="race-axis race-months" aria-hidden="true">
            {months.map((m) => (
              <span key={m.getTime()}>
                {m.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** How a goal stands, in a few words. */
function standing(goal: Goal): string {
  const { value, expected, target, status } = goal;
  if (value === null) return "No count yet";
  if (status === "hit") return "Reached";
  if (status === "missed") return `${formatNumber(target - value)} short`;
  if (expected === null) return "Not started";
  const gap = value - expected;
  if (gap === 0) return "Right on time";
  return `${formatNumber(Math.abs(gap))} ${gap > 0 ? "ahead" : "behind"}`;
}

function Lane({ goal, running }: { goal: Goal; running: boolean }) {
  const { name, runner } = METRICS[goal.metric];
  const late = goal.status === "behind" || goal.status === "missed";
  return (
    <li className="lane" data-waiting={goal.place === null}>
      <strong className="lane-name">{name}</strong>
      <span className="lane-count">
        <strong>{goal.value === null ? "–" : formatNumber(goal.value)}</strong> of{" "}
        {formatNumber(goal.target)}
      </span>
      <span className={late ? "lane-gap late" : "lane-gap"}>{standing(goal)}</span>
      <span className="lane-track" aria-hidden="true">
        {running && <i />}
        <span style={{ "--place": goal.place ?? 0 } as CSSProperties}>
          <Avatar id={runner} name={name} size={40} />
        </span>
      </span>
    </li>
  );
}

/** What one goal needs each week, who leads it and what they do. */
function WeekRow({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  const { name, unit } = METRICS[goal.metric];
  return (
    <div className="week-row">
      <strong className="week-need">
        {goal.perWeek === null ? "–" : formatNumber(goal.perWeek)}
      </strong>
      <div>
        <h3>{goal.perWeek === null ? name : `more ${unit} a week`}</h3>
        <p>
          {goal.owner && <b>{goal.owner}: </b>}
          {goal.plan || (goal.owner ? "no plan yet" : "Nobody leads this yet.")}
        </p>
      </div>
      <button className="btn btn-small" aria-label={`Edit ${name}`} onClick={onEdit}>
        Edit
      </button>
    </div>
  );
}

function GoalForm({
  quarter,
  goal,
  choices,
  onDone,
  onCancel,
}: {
  quarter: string;
  goal?: Goal;
  choices: readonly GoalMetric[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? choices[0]!);
  const [target, setTarget] = useState(goal ? String(goal.target) : "");
  const [owner, setOwner] = useState(goal?.owner ?? "");
  const [plan, setPlan] = useState(goal?.plan ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      onDone();
    } catch (e) {
      setProblem(message(e, "Couldn’t save that."));
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const number = wholeNumber(target);
    if (!Number.isInteger(number) || number < 1) {
      setProblem("Enter the target as a whole number.");
      return;
    }
    void run(() => saveGoal(quarter, metric, { target: number, owner, plan }));
  };

  return (
    <form className="question-form goal-form" onSubmit={submit}>
      <div className="form-row">
        <label className="form-field">
          <span className="form-label">Goal</span>
          <select
            value={metric}
            disabled={Boolean(goal)}
            onChange={(e) => setMetric(e.target.value as GoalMetric)}
          >
            {choices.map((m) => (
              <option key={m} value={m}>
                {METRICS[m].name}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          <span className="form-label">Target</span>
          <input
            inputMode="numeric"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            required
          />
        </label>
        <label className="form-field">
          <span className="form-label">Led by</span>
          <input value={owner} maxLength={40} onChange={(e) => setOwner(e.target.value)} />
        </label>
      </div>
      <label className="form-field">
        <span className="form-label">What we do each week</span>
        <textarea rows={3} value={plan} maxLength={300} onChange={(e) => setPlan(e.target.value)} />
      </label>
      {problem && (
        <p className="error small" role="alert">
          {problem}
        </p>
      )}
      <div className="form-actions">
        <button className="btn btn-small btn-primary" disabled={busy}>
          Save goal
        </button>
        <button type="button" className="btn btn-small" onClick={onCancel}>
          Cancel
        </button>
        {goal && (
          <button
            type="button"
            className="btn btn-small btn-danger"
            disabled={busy}
            onClick={() => {
              if (confirm("Remove this goal?")) void run(() => removeGoal(quarter, goal.metric));
            }}
          >
            Remove
          </button>
        )}
      </div>
    </form>
  );
}

/** Each platform's latest count. Those we can't read are typed in, right where they're shown. */
function Followers({ counts, onDone }: { counts: FollowerCount[]; onDone: () => void }) {
  const [open, setOpen] = useState<FollowerPlatform | null>(null);
  /** How connecting TikTok went, when this page is where TikTok sent us back to. */
  const [result] = useState(() => new URLSearchParams(location.search).get("tiktok"));
  return (
    <section className="admin-panel span-4" aria-labelledby="followers-title">
      <PanelHead id="followers-title" title="Followers" />
      {result === "failed" && (
        <p className="error small" role="alert">
          Couldn’t connect TikTok. Try again, and allow everything it asks for.
        </p>
      )}
      <ul className="follower-list">
        {counts.map((c) => (
          <li key={c.platform}>
            {open === c.platform ? (
              <CountForm
                platform={c.platform}
                onDone={() => {
                  setOpen(null);
                  onDone();
                }}
                onCancel={() => setOpen(null)}
              />
            ) : (
              <>
                <span>
                  {METRICS[c.platform].name}
                  {c.day && <small>{shortDate(c.day)}</small>}
                </span>
                <strong>{c.count === null ? "–" : formatNumber(c.count)}</strong>
                {c.automatic ? (
                  <small className="follower-auto">Every night</small>
                ) : (
                  <button
                    className="btn btn-small"
                    aria-label={`Update ${METRICS[c.platform].name}`}
                    onClick={() => setOpen(c.platform)}
                  >
                    Update
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {counts.some((c) => c.connectable) && (
        <div className="form-actions">
          <a className="btn btn-small" href="/api/admin/tiktok/start">
            Connect TikTok
          </a>
        </div>
      )}
    </section>
  );
}

function CountForm({
  platform,
  onDone,
  onCancel,
}: {
  platform: FollowerPlatform;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [count, setCount] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const number = wholeNumber(count);
    if (!Number.isInteger(number) || number < 0) {
      setProblem("Enter a whole number.");
      return;
    }
    setBusy(true);
    try {
      await recordFollowers(platform, number);
      onDone();
    } catch (e) {
      setProblem(message(e, "Couldn’t save that."));
      setBusy(false);
    }
  };
  const { name } = METRICS[platform];
  return (
    <form className="count-form" onSubmit={(e) => void submit(e)}>
      <input
        inputMode="numeric"
        autoFocus
        required
        aria-label={`${name} followers today`}
        placeholder={`${name} today`}
        value={count}
        onChange={(e) => setCount(e.target.value)}
      />
      <button className="btn btn-small btn-primary" disabled={busy}>
        Save
      </button>
      <button type="button" className="btn btn-small" onClick={onCancel}>
        Cancel
      </button>
      {problem && (
        <p className="error small" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
