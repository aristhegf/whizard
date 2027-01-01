import {
  FOLLOWER_PLATFORMS,
  GOAL_METRICS,
  type AdminGoals,
  type FollowerPlatform,
  type Goal,
  type GoalMetric,
  type GoalStatus,
} from "@whizard/protocol";
import { useCallback, useState, type CSSProperties, type ReactNode } from "react";
import { fetchAdminGoals, recordFollowers, removeGoal, saveGoal } from "../api";
import { formatNumber } from "../format";
import { Icon } from "../ui/Icon";
import { useRefreshing } from "./parts";

const REFRESH_MS = 60_000;

/** A platform's own mark, which the icon set doesn't have. */
const mark = (path: string) => (
  <svg viewBox="0 0 24 24" width={24} height={24} fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d={path} />
  </svg>
);

const METRICS: Record<GoalMetric, { name: string; colour: string; icon: ReactNode }> = {
  visitors: { name: "New visitors", colour: "#2f7bff", icon: <Icon name="globe" size={26} /> },
  games: { name: "Games", colour: "#8b3dff", icon: <Icon name="games" size={26} /> },
  accounts: { name: "Users", colour: "#0aa5a0", icon: <Icon name="users" size={26} /> },
  pro: { name: "Pro users", colour: "#e07a00", icon: <Icon name="crown" size={26} /> },
  instagram: {
    name: "Instagram",
    colour: "#d62976",
    icon: mark(
      "M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2Zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.500 4h-9ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm5.200-3.400a1.200 1.200 0 1 1 0 2.400 1.200 1.200 0 0 1 0-2.400Z",
    ),
  },
  tiktok: {
    name: "TikTok",
    colour: "#07061d",
    icon: mark(
      "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
    ),
  },
  youtube: {
    name: "YouTube",
    colour: "#e0202b",
    icon: mark(
      "M6 4.500h12a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5v-5a5 5 0 0 1 5-5Zm3.700 3.900v7.200l6.300-3.600-6.300-3.600Z",
    ),
  },
  x: {
    name: "X",
    colour: "#07061d",
    icon: mark(
      "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
    ),
  },
};

/** What a goal's colour says, for anyone who can't see it. */
const STATUS: Record<GoalStatus, string> = {
  hit: "Reached",
  "on-track": "On track",
  slipping: "Slipping",
  "off-track": "Off track",
  missed: "Missed",
  waiting: "Not started",
};

/** "2027-Q1" as people say it. */
const quarterName = (quarter: string) => `${quarter.slice(5)} ${quarter.slice(0, 4)}`;

/** `/admin/goals`: how many of each thing we have, out of how many we want. */
export function Goals() {
  const [quarter, setQuarter] = useState<string | null>(null);
  const load = useCallback(() => fetchAdminGoals(quarter), [quarter]);
  const { data, error, reload } = useRefreshing(load, REFRESH_MS);
  const [editing, setEditing] = useState(false);
  /** Set when TikTok has just sent us back here. */
  const [tiktok] = useState(() => new URLSearchParams(location.search).get("tiktok"));

  if (!data) {
    return error ? (
      <p className="error" role="alert">
        Couldn’t load the goals. {error}
      </p>
    ) : (
      <div className="goals" />
    );
  }
  if (editing) {
    return (
      <EditGoals
        key={data.quarter}
        data={data}
        onQuarter={setQuarter}
        onDone={() => {
          setEditing(false);
          reload();
        }}
      />
    );
  }
  return (
    <div className="goals">
      <div className="goals-top">
        {/* A switch only once there's another quarter to look at. */}
        {data.quarters.length > 2 || data.quarter !== data.quarters[0] ? (
          <Quarters data={data} onPick={setQuarter} />
        ) : (
          <span className="goals-quarter">{quarterName(data.quarter)}</span>
        )}
        <button
          className="btn goal-icon-button"
          aria-label="Edit goals"
          onClick={() => setEditing(true)}
        >
          <Icon name="pencil" size={18} />
        </button>
      </div>
      {tiktok === "failed" && (
        <p className="error" role="alert">
          TikTok didn’t connect. Try again.
        </p>
      )}
      {data.goals.length === 0 && <p className="admin-empty">No goals yet.</p>}
      <ul className="goal-list">
        {data.goals.map((g) => (
          <GoalTile key={g.metric} goal={g} />
        ))}
      </ul>
    </div>
  );
}

function Quarters({ data, onPick }: { data: AdminGoals; onPick: (quarter: string) => void }) {
  return (
    <div className="admin-switch" role="group" aria-label="Quarter">
      {data.quarters.map((q) => (
        <button key={q} type="button" aria-pressed={q === data.quarter} onClick={() => onPick(q)}>
          {quarterName(q)}
        </button>
      ))}
    </div>
  );
}

function Badge({ metric }: { metric: GoalMetric }) {
  const { colour, icon } = METRICS[metric];
  return (
    <span className="goal-badge" style={{ "--badge": colour } as CSSProperties}>
      {icon}
    </span>
  );
}

function GoalTile({ goal }: { goal: Goal }) {
  const { metric, target, value, status } = goal;
  const share = Math.min(1, (value ?? 0) / target);
  return (
    <li className="goal" data-status={status}>
      <Badge metric={metric} />
      <div className="goal-body">
        <h2>{METRICS[metric].name}</h2>
        <div className="goal-line">
          <strong>{value === null ? "–" : formatNumber(value)}</strong>
          <span>/ {formatNumber(target)}</span>
          <span className="goal-share">
            {status === "hit" ? (
              <Icon name="checkCircle" size={26} />
            ) : (
              // Rounded down, so it only says 100% once it's there.
              `${Math.floor(share * 100)}%`
            )}
          </span>
          <span className="sr-only">{STATUS[status]}</span>
        </div>
        <div className="goal-bar" aria-hidden="true">
          <span style={{ width: `${share * 100}%` }} />
        </div>
      </div>
    </li>
  );
}

const isPlatform = (metric: GoalMetric): metric is FollowerPlatform =>
  (FOLLOWER_PLATFORMS as readonly string[]).includes(metric);

/** Digits as typed, with or without commas. null: left empty. NaN: not a number. */
function typed(text: string): number | null {
  const digits = text.replace(/[,\s]/g, "");
  if (digits === "") return null;
  return /^\d+$/.test(digits) ? Number(digits) : NaN;
}

/** Every goal's target, and today's count for the platforms we can't read. Saved together. */
function EditGoals({
  data,
  onQuarter,
  onDone,
}: {
  data: AdminGoals;
  onQuarter: (quarter: string) => void;
  onDone: () => void;
}) {
  const goal = (metric: GoalMetric) => data.goals.find((g) => g.metric === metric);
  const follower = (metric: GoalMetric) => data.followers.find((f) => f.platform === metric);
  const [targets, setTargets] = useState<Partial<Record<GoalMetric, string>>>({});
  const [counts, setCounts] = useState<Partial<Record<GoalMetric, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const target = (metric: GoalMetric) => targets[metric] ?? String(goal(metric)?.target ?? "");
  const count = (metric: GoalMetric) => counts[metric] ?? String(follower(metric)?.count ?? "");

  const save = async () => {
    const work: (() => Promise<unknown>)[] = [];
    for (const metric of GOAL_METRICS) {
      const wanted = typed(target(metric));
      const now = typed(count(metric));
      if (Number.isNaN(wanted) || wanted === 0 || Number.isNaN(now)) {
        setProblem(`${METRICS[metric].name} needs a whole number.`);
        return;
      }
      if (isPlatform(metric) && now !== null && counts[metric] !== undefined) {
        work.push(() => recordFollowers(metric, now));
      }
      if (wanted !== null && wanted !== goal(metric)?.target) {
        work.push(() => saveGoal(data.quarter, metric, wanted));
      } else if (wanted === null && goal(metric)) {
        work.push(() => removeGoal(data.quarter, metric));
      }
    }
    setBusy(true);
    setProblem(null);
    try {
      for (const run of work) await run();
      onDone();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn’t save that.");
      setBusy(false);
    }
  };

  return (
    <form
      className="goals"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="goals-top">
        <Quarters data={data} onPick={onQuarter} />
        <button className="btn btn-primary" disabled={busy}>
          Save
        </button>
      </div>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <ul className="goal-list">
        {GOAL_METRICS.map((metric) => (
          <li key={metric} className="goal">
            <Badge metric={metric} />
            <div className="goal-body">
              <h2>{METRICS[metric].name}</h2>
              <div className="goal-fields">
                {isPlatform(metric) && !follower(metric)?.automatic && (
                  <label>
                    Now
                    <input
                      inputMode="numeric"
                      value={count(metric)}
                      onChange={(e) => setCounts({ ...counts, [metric]: e.target.value })}
                    />
                  </label>
                )}
                <label>
                  Target
                  <input
                    inputMode="numeric"
                    value={target(metric)}
                    onChange={(e) => setTargets({ ...targets, [metric]: e.target.value })}
                  />
                </label>
                {follower(metric)?.connectable && (
                  <a
                    className="btn goal-icon-button"
                    aria-label={`Connect ${METRICS[metric].name}`}
                    href="/api/admin/tiktok/start"
                  >
                    <Icon name="link" size={18} />
                  </a>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </form>
  );
}
