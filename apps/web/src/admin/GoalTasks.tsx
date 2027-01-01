import type { Goal, GoalMetric, GoalTask } from "@whizard/protocol";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { addGoalTask, markGoalTask, removeGoalTask } from "../api";
import { formatNumber } from "../format";
import { Avatar } from "../ui/Avatar";
import { errorText } from "../ui/common";
import { Icon } from "../ui/Icon";
import { GoalBadge, METRICS } from "./goalParts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The team's list: what to do today and this week, and who has done it. */
export function GoalTasks({
  tasks,
  canEdit,
  onChanged,
}: {
  tasks: GoalTask[];
  canEdit: boolean;
  onChanged: () => void;
}) {
  return (
    <section className="goal-tasks" aria-label="Tasks">
      {(["day", "week"] as const).map((every) => {
        const list = tasks.filter((t) => t.every === every);
        if (list.length === 0) return null;
        return (
          <div key={every} className="goal-tasks-part">
            <h2>
              {every === "day" ? "Today" : "This week"}
              <span>
                {list.filter((t) => t.done).length} / {list.length}
              </span>
            </h2>
            <ul>
              {list.map((t) => (
                <TaskRow key={t.id} task={t} onChanged={onChanged}>
                  <GoalBadge metric={t.metric} />
                </TaskRow>
              ))}
            </ul>
          </div>
        );
      })}
      {tasks.length === 0 && (
        <p className="admin-empty">No tasks yet.{canEdit && " Press a goal to add one."}</p>
      )}
    </section>
  );
}

/** One task. Pressing it marks it done for everyone; only whoever did it can take that back. */
function TaskRow({
  task,
  onChanged,
  children,
}: {
  task: GoalTask;
  onChanged: () => void;
  children?: ReactNode;
}) {
  const { done } = task;
  /** What was just pressed, until the list comes back with it. */
  const [pressed, setPressed] = useState<{ before: GoalTask["done"]; now: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isDone = pressed && pressed.before === done ? pressed.now : done !== null;

  const press = async () => {
    setPressed({ before: done, now: !isDone });
    setProblem(null);
    try {
      await markGoalTask(task.id, !isDone);
      onChanged();
    } catch (cause) {
      setPressed(null);
      setProblem(errorText(cause));
    }
  };

  return (
    <li className="goal-task" data-done={isDone}>
      <button
        type="button"
        role="checkbox"
        aria-checked={isDone}
        className="goal-task-press"
        disabled={done !== null && !done.you}
        onClick={() => void press()}
      >
        <span className="goal-tick">{isDone && <Icon name="check" size={14} />}</span>
        <span className="goal-task-title">{task.title}</span>
        {isDone && done && (
          <span className="goal-task-who">
            <span className="sr-only">Done by </span>
            <span className="goal-task-name">{done.you ? "You" : done.name || done.username}</span>
            <Avatar id={done.avatar} name={done.username} size={22} />
          </span>
        )}
      </button>
      {children}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </li>
  );
}

/** The goal as a SMART one, and the tasks that get us there. */
export function GoalSheet({
  goal,
  canEdit,
  target,
  ends,
  tasks,
  onChanged,
  onClose,
}: {
  goal: Goal;
  /** Full admins add and remove tasks; everyone else only ticks them. */
  canEdit: boolean;
  /** This quarter's. */
  target: number;
  ends: string;
  tasks: GoalTask[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { metric, value } = goal;
  const { name, why } = METRICS[metric];
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const remove = async (id: number) => {
    setProblem(null);
    try {
      await removeGoalTask(id);
      onChanged();
    } catch (cause) {
      setProblem(errorText(cause));
    }
  };

  return (
    <dialog
      ref={dialog}
      className="app-dialog goal-sheet"
      aria-labelledby="goal-sheet-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close();
      }}
    >
      <div className="goal-sheet-body">
        <header>
          <GoalBadge metric={metric} />
          <h2 id="goal-sheet-title">{name}</h2>
          {canEdit && (
            <button
              type="button"
              className="btn goal-icon-button"
              aria-label="Edit tasks"
              aria-pressed={editing}
              onClick={() => setEditing(!editing)}
            >
              <Icon name="pencil" size={18} />
            </button>
          )}
          <button
            type="button"
            className="btn goal-icon-button"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" size={18} />
          </button>
        </header>
        <dl className="goal-smart">
          <div>
            <dt>Specific</dt>
            <dd>{wanted(metric, target)}</dd>
          </div>
          <div>
            <dt>Measurable</dt>
            <dd>{value === null ? "No count yet" : `${formatNumber(value)} so far`}</dd>
          </div>
          <div>
            <dt>Achievable</dt>
            <dd>{pace(value, target, ends)}</dd>
          </div>
          <div>
            <dt>Relevant</dt>
            <dd>{why}</dd>
          </div>
          <div>
            <dt>Time-bound</dt>
            <dd>{deadline(ends)}</dd>
          </div>
        </dl>
        {(["day", "week"] as const).map((every) => {
          const list = tasks.filter((t) => t.every === every);
          return (
            list.length > 0 && (
              <div key={every} className="goal-tasks-part">
                <h3>{every === "day" ? "Every day" : "Every week"}</h3>
                <ul>
                  {list.map((t) => (
                    <TaskRow key={t.id} task={t} onChanged={onChanged}>
                      {editing && (
                        <button
                          type="button"
                          className="btn goal-icon-button"
                          aria-label={`Remove ${t.title}`}
                          onClick={() => void remove(t.id)}
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      )}
                    </TaskRow>
                  ))}
                </ul>
              </div>
            )
          );
        })}
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        {canEdit && (editing || tasks.length === 0) && (
          <AddTask metric={metric} onAdded={onChanged} />
        )}
      </div>
    </dialog>
  );
}

function AddTask({ metric, onAdded }: { metric: GoalMetric; onAdded: () => void }) {
  const [title, setTitle] = useState("");
  const [every, setEvery] = useState<GoalTask["every"]>("day");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="goal-add"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setProblem(null);
        addGoalTask({ metric, title, every })
          .then(() => {
            setTitle("");
            onAdded();
          })
          .catch((cause: unknown) => setProblem(errorText(cause)))
          .finally(() => setBusy(false));
      }}
    >
      <input
        aria-label="New task"
        placeholder="New task"
        maxLength={80}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="admin-switch" role="group" aria-label="How often">
        <button type="button" aria-pressed={every === "day"} onClick={() => setEvery("day")}>
          Daily
        </button>
        <button type="button" aria-pressed={every === "week"} onClick={() => setEvery("week")}>
          Weekly
        </button>
      </div>
      <button className="btn btn-primary" disabled={busy || !title.trim()}>
        Add
      </button>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}

/** "5,000 users", "1,000 followers on TikTok". */
function wanted(metric: GoalMetric, target: number): string {
  const { name } = METRICS[metric];
  const count = formatNumber(target);
  switch (metric) {
    case "pro":
      return `${count} Pro users`;
    case "visitors":
    case "games":
    case "accounts":
      return `${count} ${name.toLowerCase()}`;
    default:
      return `${count} followers on ${name}`;
  }
}

/** Days until the end of the quarter, counting today. 0 once it's over. */
const daysLeft = (ends: string) =>
  Math.max(0, Math.ceil((Date.parse(`${ends}T00:00:00Z`) + DAY_MS - Date.now()) / DAY_MS));

/** How many more it takes each week from here. */
function pace(value: number | null, target: number, ends: string): string {
  const left = target - (value ?? 0);
  const days = daysLeft(ends);
  if (left <= 0) return "Reached";
  if (days === 0) return `${formatNumber(left)} short`;
  if (days <= 7) return `${formatNumber(left)} more this week`;
  return `${formatNumber(Math.ceil((left / days) * 7))} more a week`;
}

function deadline(ends: string): string {
  const day = new Date(`${ends}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const days = daysLeft(ends);
  if (days === 0) return `Ended ${day}`;
  return `By ${day}, ${days} ${days === 1 ? "day" : "days"} left`;
}
