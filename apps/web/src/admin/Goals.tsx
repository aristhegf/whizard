import {
  FOLLOWER_PLATFORMS,
  GOAL_METRICS,
  type FollowerCount,
  type FollowerPlatform,
  type Goal,
  type GoalMetric,
  type GoalStatus,
} from "@whizard/protocol";
import { useCallback, useState, type FormEvent } from "react";
import { fetchAdminGoals, recordFollowers, removeGoal, saveGoal } from "../api";
import { formatNumber, shortDate } from "../format";
import { KpiTiles, PanelHead, useRefreshing } from "./parts";

const REFRESH_MS = 60_000;

const METRICS: Record<GoalMetric, { name: string; counts: string }> = {
  visitors: { name: "New visitors", counts: "People who opened Whizard for the first time" },
  games: { name: "Games started", counts: "Every game started this quarter" },
  accounts: { name: "Accounts in use", counts: "Accounts that have done something on Whizard" },
  pro: { name: "Paying Pro members", counts: "On paid Pro today; free Pro isn’t counted" },
  instagram: { name: "Instagram followers", counts: "From the latest count" },
  tiktok: { name: "TikTok followers", counts: "From the latest count" },
  youtube: { name: "YouTube subscribers", counts: "From the latest count" },
  x: { name: "X followers", counts: "From the latest count" },
};

const PLATFORMS: Record<FollowerPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X",
};

const STATUS: Record<GoalStatus, { text: string; style: string }> = {
  hit: { text: "Reached", style: "status-kept" },
  "on-track": { text: "On track", style: "status-kept" },
  behind: { text: "Behind", style: "status-out" },
  missed: { text: "Missed", style: "status-out" },
  waiting: { text: "Waiting", style: "status-wait" },
};

/** "2027-Q1" as people say it. */
const quarterName = (quarter: string) => `${quarter.slice(5)} ${quarter.slice(0, 4)}`;

const wholeNumber = (text: string) => Number(text.replace(/[,\s]/g, "") || NaN);
const message = (error: unknown, otherwise: string) =>
  error instanceof Error ? error.message : otherwise;

/** `/admin/goals`: the quarter's targets, and how close each is right now. */
export function Goals() {
  const [quarter, setQuarter] = useState<string | null>(null);
  const load = useCallback(() => fetchAdminGoals(quarter), [quarter]);
  const { data, error, reload } = useRefreshing(load, REFRESH_MS);
  /** The goal open in the form: one that exists, or "new". */
  const [editing, setEditing] = useState<GoalMetric | "new" | null>(null);

  if (error && !data) {
    return (
      <p className="error" role="alert">
        Couldn’t load the goals. {error}
      </p>
    );
  }
  const goals = data?.goals ?? [];
  const going = goals.filter((g) => g.status === "hit" || g.status === "on-track").length;
  const unused = GOAL_METRICS.filter((m) => !goals.some((g) => g.metric === m));
  const done = () => {
    setEditing(null);
    reload();
  };

  return (
    <div className={data ? "admin-grid" : "admin-grid loading"}>
      {data && (
        <div className="span-12 goal-quarters">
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
        </div>
      )}
      <KpiTiles
        tiles={[
          {
            label: "On track or reached",
            value: data ? `${going} of ${goals.length}` : "–",
            note: "goals this quarter",
          },
          {
            label: "Behind",
            value: data ? formatNumber(goals.filter((g) => g.status === "behind").length) : "–",
            note: "against a steady climb",
          },
          {
            label: "Days left",
            value: data ? formatNumber(data.daysLeft) : "–",
            note: data ? `${shortDate(data.firstDay)} to ${shortDate(data.lastDay)}` : "",
          },
        ]}
      />

      <section className="admin-panel span-8 goal-panel" aria-labelledby="goals-title">
        <PanelHead
          id="goals-title"
          title="Targets"
          subtitle="The line on each bar is where a steady climb would be today."
        >
          {data && unused.length > 0 && editing !== "new" && (
            <button className="btn btn-small btn-primary" onClick={() => setEditing("new")}>
              Add a goal
            </button>
          )}
        </PanelHead>
        {data && editing === "new" && (
          <GoalForm
            key={data.quarter}
            quarter={data.quarter}
            choices={unused}
            onDone={done}
            onCancel={() => setEditing(null)}
          />
        )}
        {data && goals.length === 0 && editing !== "new" && (
          <p className="admin-empty">No goals for {quarterName(data.quarter)} yet.</p>
        )}
        {data && (
          <ul className="goal-list">
            {goals.map((g) => (
              <li key={g.metric} className="goal-row">
                {editing === g.metric ? (
                  <GoalForm
                    quarter={data.quarter}
                    goal={g}
                    choices={[g.metric]}
                    onDone={done}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <GoalView goal={g} onEdit={() => setEditing(g.metric)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="span-4 editor-side">
        {data && <Followers counts={data.followers} onDone={reload} />}
      </div>
    </div>
  );
}

function GoalView({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  const { name, counts } = METRICS[goal.metric];
  const share = (n: number) => Math.min(100, Math.max(0, (n / goal.target) * 100));
  const status = STATUS[goal.status];
  return (
    <>
      <div className="goal-top">
        <div>
          <h3>{name}</h3>
          <p>{counts}</p>
        </div>
        <span className={`status-pill ${status.style}`}>{status.text}</span>
      </div>
      <p className="goal-count">
        <strong>{goal.value === null ? "–" : formatNumber(goal.value)}</strong> of{" "}
        {formatNumber(goal.target)}
      </p>
      <div
        className="goal-bar"
        role="progressbar"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={goal.target}
        aria-valuenow={Math.min(goal.value ?? 0, goal.target)}
      >
        <span style={{ width: `${share(goal.value ?? 0)}%` }} />
        {goal.expected !== null && <i style={{ left: `${share(goal.expected)}%` }} />}
      </div>
      <p className="goal-next">
        {goal.value === null
          ? "Enter today’s count to start."
          : goal.perWeek !== null
            ? `${formatNumber(goal.perWeek)} more a week gets there. A steady climb would be at ${formatNumber(goal.expected ?? 0)} today.`
            : goal.status === "hit"
              ? "Target reached."
              : goal.status === "missed"
                ? `Ended ${formatNumber(goal.target - goal.value)} short.`
                : "This quarter hasn’t started."}
      </p>
      {goal.plan && <p className="goal-plan">{goal.plan}</p>}
      <div className="goal-foot">
        <span>{goal.owner ? `Led by ${goal.owner}` : "Nobody leads this yet"}</span>
        <button className="btn btn-small" aria-label={`Edit ${name}`} onClick={onEdit}>
          Edit
        </button>
      </div>
    </>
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

/** Each platform's latest count, and a box to type today's for those we can't read. */
function Followers({ counts, onDone }: { counts: FollowerCount[]; onDone: () => void }) {
  const typed = FOLLOWER_PLATFORMS.filter((p) => !counts.find((c) => c.platform === p)?.automatic);
  const [platform, setPlatform] = useState<FollowerPlatform>(typed[0] ?? "instagram");
  const [count, setCount] = useState("");
  /** How connecting TikTok went, when this page is where TikTok sent us back to. */
  const [result] = useState(() => new URLSearchParams(location.search).get("tiktok"));
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaved(null);
    setProblem(null);
    const number = wholeNumber(count);
    if (!Number.isInteger(number) || number < 0) {
      setProblem("Enter the count as a whole number.");
      return;
    }
    setBusy(true);
    try {
      await recordFollowers(platform, number);
      setSaved(`${PLATFORMS[platform]} is at ${formatNumber(number)}.`);
      setCount("");
      onDone();
    } catch (e) {
      setProblem(message(e, "Couldn’t save that."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="admin-panel" aria-labelledby="followers-title">
      <PanelHead id="followers-title" title="Followers" />
      <dl className="follower-list">
        {counts.map((c) => (
          <div key={c.platform}>
            <dt>{PLATFORMS[c.platform]}</dt>
            <dd>
              <strong>{c.count === null ? "–" : formatNumber(c.count)}</strong>
              <span>
                {c.automatic
                  ? c.day
                    ? `read ${shortDate(c.day)}, updates every night`
                    : "updates itself from tonight"
                  : c.day
                    ? `typed in ${shortDate(c.day)}`
                    : "not entered yet"}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      {result && (
        <p
          className={result === "connected" ? "form-saved small" : "error small"}
          role={result === "connected" ? "status" : "alert"}
        >
          {result === "connected"
            ? "TikTok is connected."
            : "Couldn’t connect TikTok. Try again, and allow everything it asks for."}
        </p>
      )}
      {counts.some((c) => c.platform === "tiktok" && c.connectable) && (
        <div className="form-actions">
          <a className="btn btn-small" href="/api/admin/tiktok/start">
            Connect TikTok
          </a>
        </div>
      )}
      {typed.length > 0 && (
        <form className="question-form" onSubmit={(e) => void submit(e)}>
          <div className="form-row two">
            <label className="form-field">
              <span className="form-label">Platform</span>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as FollowerPlatform)}
              >
                {typed.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORMS[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span className="form-label">Followers today</span>
              <input
                inputMode="numeric"
                value={count}
                onChange={(e) => setCount(e.target.value)}
                required
              />
            </label>
          </div>
          {problem && (
            <p className="error small" role="alert">
              {problem}
            </p>
          )}
          {saved && (
            <p className="form-saved small" role="status">
              {saved}
            </p>
          )}
          <div className="form-actions">
            <button className="btn btn-small" disabled={busy}>
              Save count
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
