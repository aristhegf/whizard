import {
  FOLLOWER_PLATFORMS,
  GOAL_METRICS,
  type AdminGoals,
  type FollowerPlatform,
  type Goal,
  type GoalMetric,
  type GoalTargets,
} from "@whizard/protocol";
import { useCallback, useState } from "react";
import { fetchAdminGoals, recordFollowers, removeGoal, saveGoal } from "../api";
import { formatNumber } from "../format";
import { Icon } from "../ui/Icon";
import { GoalSheet, GoalTasks } from "./GoalTasks";
import { GoalBadge, METRICS, STATUS, typed } from "./goalParts";
import { useRefreshing } from "./parts";

const REFRESH_MS = 60_000;

/** 50,000 as "50K". */
const short = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 });

/**
 * `/admin/goals`: how many of each thing we have, out of how many we want, and what the team does
 * about it today and this week.
 */
export function Goals({ admin }: { admin: boolean }) {
  const [year, setYear] = useState<number | null>(null);
  const load = useCallback(() => fetchAdminGoals(year), [year]);
  const { data, error, reload } = useRefreshing(load, REFRESH_MS);
  /** Goals a link came with, for an admin to look over and save. */
  const [filled, setFilled] = useState(() => (admin ? filledIn(location.hash) : {}));
  const [editing, setEditing] = useState(Object.keys(filled).length > 0);
  /** The goal that's open. */
  const [open, setOpen] = useState<GoalMetric | null>(null);
  /** On a phone, one at a time; a computer shows both. */
  const [view, setView] = useState<"goals" | "tasks">("goals");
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
        key={data.year}
        data={data}
        filled={filled}
        onYear={setYear}
        onDone={() => {
          setFilled({});
          history.replaceState(history.state, "", location.pathname + location.search);
          setEditing(false);
          reload();
        }}
      />
    );
  }
  const opened = data.goals.find((g) => g.metric === open);
  const done = data.tasks.filter((t) => t.done).length;
  return (
    <div className="goals">
      <div className="goals-top">
        <Years data={data} onPick={setYear} />
        <div className="admin-switch goals-view" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === "goals"} onClick={() => setView("goals")}>
            Goals
          </button>
          <button type="button" aria-pressed={view === "tasks"} onClick={() => setView("tasks")}>
            Tasks {done}/{data.tasks.length}
          </button>
        </div>
        {admin && (
          <button
            className="btn goal-icon-button"
            aria-label="Edit goals"
            onClick={() => setEditing(true)}
          >
            <Icon name="pencil" size={18} />
          </button>
        )}
      </div>
      {tiktok === "failed" && (
        <p className="error" role="alert">
          TikTok didn’t connect. Try again.
        </p>
      )}
      <div className="goals-columns" data-view={view}>
        {data.goals.length === 0 ? (
          <p className="admin-empty goal-list">No goals yet.</p>
        ) : (
          <ul className="goal-list">
            {data.goals.map((g) => (
              <GoalTile
                key={g.metric}
                goal={g}
                quarter={data.quarter}
                onOpen={() => setOpen(g.metric)}
              />
            ))}
          </ul>
        )}
        <GoalTasks tasks={data.tasks} canEdit={admin} onChanged={reload} />
      </div>
      {opened && (
        <GoalSheet
          key={opened.metric}
          goal={opened}
          canEdit={admin}
          target={opened.targets[data.quarter - 1]!}
          ends={data.ends}
          tasks={data.tasks.filter((t) => t.metric === opened.metric)}
          onChanged={reload}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

/** The quarter and year on show, or a switch once there's another year to look at. */
function Years({ data, onPick }: { data: AdminGoals; onPick: (year: number) => void }) {
  if (data.years.length === 1) {
    return (
      <span className="goals-quarter">
        Q{data.quarter} {data.year}
      </span>
    );
  }
  return (
    <div className="admin-switch" role="group" aria-label="Year">
      {data.years.map((y) => (
        <button key={y} type="button" aria-pressed={y === data.year} onClick={() => onPick(y)}>
          {y}
        </button>
      ))}
    </div>
  );
}

/** How much of the step from one quarter's target to the next is done, 0 to 1. */
function stepDone(value: number, from: number, to: number): number {
  if (value >= to) return 1;
  return Math.max(0, (value - from) / (to - from));
}

function GoalTile({ goal, quarter, onOpen }: { goal: Goal; quarter: number; onOpen: () => void }) {
  const { metric, targets, value, status } = goal;
  const target = targets[quarter - 1]!;
  return (
    <li className="goal" data-status={status}>
      <GoalBadge metric={metric} />
      <div className="goal-body">
        <h2>
          {/* The whole tile takes the press. */}
          <button type="button" className="goal-open" onClick={onOpen}>
            {METRICS[metric].name}
          </button>
        </h2>
        <div className="goal-line">
          <strong>{value === null ? "–" : formatNumber(value)}</strong>
          <span>/ {formatNumber(target)}</span>
          <span className="goal-share">
            {status === "hit" ? (
              <Icon name="checkCircle" size={26} />
            ) : (
              // Rounded down, so it only says 100% once it's there.
              `${Math.floor(Math.min(1, (value ?? 0) / target) * 100)}%`
            )}
          </span>
          <span className="sr-only">{STATUS[status]}</span>
        </div>
      </div>
      {/* The year in four steps, one a quarter, ending at the year's goal. */}
      <ol className="goal-year">
        {targets.map((to, i) => (
          <li key={i} aria-current={i === quarter - 1 ? "step" : undefined}>
            <span className="goal-bar" aria-hidden="true">
              <span style={{ width: `${stepDone(value ?? 0, targets[i - 1] ?? 0, to) * 100}%` }} />
            </span>
            <span className="goal-step">
              <span className="sr-only">{i === 3 ? "Year" : `Q${i + 1}`} </span>
              {short.format(to)}
            </span>
          </li>
        ))}
      </ol>
    </li>
  );
}

const isPlatform = (metric: GoalMetric): metric is FollowerPlatform =>
  (FOLLOWER_PLATFORMS as readonly string[]).includes(metric);

/** How much of the year should be done by the end of each quarter. Growth builds on itself. */
const SPLIT = [0.1, 0.3, 0.6];

/** The first three quarters' targets for a year's goal, as round numbers. */
function splitYear(year: number): number[] {
  return SPLIT.map((share) =>
    Math.min(year, Math.max(1, Math.round(Number((year * share).toPrecision(2))))),
  );
}

const inputs = (targets: readonly number[]) => targets.map(formatNumber);

/**
 * The goals for the year in a link, as in `/admin/goals#fill=games:5000,x:800`, with their
 * quarters. They sit after the `#` so they never reach a server, and nothing is saved by opening it.
 */
function filledIn(hash: string): Partial<Record<GoalMetric, string[]>> {
  const filled: Partial<Record<GoalMetric, string[]>> = {};
  for (const part of hash.startsWith("#fill=") ? hash.slice(6).split(",") : []) {
    const [name, count = ""] = part.split(":");
    const metric = GOAL_METRICS.find((m) => m === name);
    const year = typed(count);
    if (metric && year) filled[metric] = inputs([...splitYear(year), year]);
  }
  return filled;
}

/** Every goal for the year and its quarters, and today's count for the platforms we can't read. */
function EditGoals({
  data,
  filled,
  onYear,
  onDone,
}: {
  data: AdminGoals;
  /** Goals to start from. One that's already set stays as it is. */
  filled: Partial<Record<GoalMetric, string[]>>;
  onYear: (year: number) => void;
  onDone: () => void;
}) {
  const goal = (metric: GoalMetric) => data.goals.find((g) => g.metric === metric);
  const follower = (metric: GoalMetric) => data.followers.find((f) => f.platform === metric);
  /** What's in the four boxes, the year's last, for each goal that has been touched. */
  const [edits, setEdits] = useState<Partial<Record<GoalMetric, string[]>>>(() =>
    Object.fromEntries(Object.entries(filled).filter(([m]) => !goal(m as GoalMetric))),
  );
  const [counts, setCounts] = useState<Partial<Record<GoalMetric, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const boxes = (metric: GoalMetric) =>
    edits[metric] ?? inputs(goal(metric)?.targets ?? []).concat(goal(metric) ? [] : [""]);
  const count = (metric: GoalMetric) => {
    const known = follower(metric)?.count;
    return counts[metric] ?? (known == null ? "" : formatNumber(known));
  };

  /** A new goal for the year fills in its quarters, which can then be changed. */
  const setYearGoal = (metric: GoalMetric, text: string) => {
    const year = typed(text);
    setEdits({ ...edits, [metric]: year ? [...inputs(splitYear(year)), text] : [text] });
  };
  const setQuarterGoal = (metric: GoalMetric, i: number, text: string) =>
    setEdits({ ...edits, [metric]: boxes(metric).map((old, at) => (at === i ? text : old)) });

  const save = async () => {
    const work: (() => Promise<unknown>)[] = [];
    for (const metric of GOAL_METRICS) {
      const { name } = METRICS[metric];
      const now = typed(count(metric));
      const wanted = boxes(metric).map(typed);
      const removed = wanted.length === 1 && wanted[0] === null;
      if (Number.isNaN(now) || (!removed && !wanted.every((n) => n !== null && n > 0))) {
        setProblem(`${name} needs whole numbers.`);
        return;
      }
      const targets = wanted as GoalTargets;
      if (!removed && targets.some((target, i) => i > 0 && target < targets[i - 1]!)) {
        setProblem(`${name} can’t go down from one quarter to the next.`);
        return;
      }
      if (isPlatform(metric) && now !== null && counts[metric] !== undefined) {
        work.push(() => recordFollowers(metric, now));
      }
      if (removed) {
        if (goal(metric)) work.push(() => removeGoal(data.year, metric));
      } else if (targets.some((target, i) => target !== goal(metric)?.targets[i])) {
        work.push(() => saveGoal(data.year, metric, targets));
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

  const box = (label: string, value: string, onChange: (text: string) => void) => (
    <label key={label}>
      {label}
      <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );

  return (
    <form
      className="goals"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="goals-top">
        <Years data={data} onPick={onYear} />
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
        {GOAL_METRICS.map((metric) => {
          const values = boxes(metric);
          return (
            <li key={metric} className="goal">
              <GoalBadge metric={metric} />
              <div className="goal-body">
                <h2>{METRICS[metric].name}</h2>
                <div className="goal-fields">
                  {box(String(data.year), values.at(-1)!, (text) => setYearGoal(metric, text))}
                  {isPlatform(metric) &&
                    !follower(metric)?.automatic &&
                    box("Now", count(metric), (text) => setCounts({ ...counts, [metric]: text }))}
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
              {values.length === 4 && (
                <div className="goal-fields goal-quarters">
                  {SPLIT.map((_, i) =>
                    box(`Q${i + 1}`, values[i]!, (text) => setQuarterGoal(metric, i, text)),
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </form>
  );
}
