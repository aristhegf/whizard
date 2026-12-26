import type { TestAway, TestIntro, TestPaper, TestResult } from "@whizard/protocol";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "./account";
import { ExamView } from "./games/quiz/ExamView";
import { play } from "./sounds";
import {
  awayName,
  clearPlace,
  dayTime,
  fetchTestIntro,
  loadPlace,
  minutesName,
  resumeTest,
  savePlace,
  saveTest,
  startTest,
  submitTest,
} from "./tests";
import { TopLayout } from "./ui/Chrome";
import { errorText, useAction } from "./ui/common";
import { Loading } from "./ui/Loading";
import { addAbsence, useAway } from "./useAway";
import { Answer, dotted, ErrorLine, Field, plural } from "./ui/Study";

type Stage =
  | { name: "loading" }
  | { name: "error"; message: string }
  | { name: "intro"; test: TestIntro }
  | { name: "paper"; paper: TestPaper }
  | { name: "done"; result: TestResult };

/** Where opening the link leads: back into a test under way, to its result, or to the start. */
async function openingStage(id: string): Promise<Stage> {
  const place = loadPlace(id);
  if (place) {
    try {
      const back = await resumeTest(id, place);
      if ("result" in back) return { name: "done", result: back.result };
      // What this browser kept is at least as new as the last save that got through.
      const kept = place.answers;
      const answers = kept?.length === back.paper.questions.length ? kept : back.paper.answers;
      const before = place.away ?? back.paper.away;
      // Closing the page and opening it again is leaving it, too.
      const away = place.leftAt ? addAbsence(before, place.leftAt, Date.now()) : before;
      savePlace(id, { ...place, answers, away, leftAt: null });
      return { name: "paper", paper: { ...back.paper, answers, away } };
    } catch (error) {
      // The organiser removed it, so this person may start again.
      if (!(error instanceof ApiError && error.code === "attempt_not_found")) throw error;
      clearPlace(id);
    }
  }
  return { name: "intro", test: await fetchTestIntro(id) };
}

/**
 * `/t/:id`: a test by link, for anyone who has it. A name, then the questions against the clock,
 * then whatever the organiser chose to show. No account at any point.
 */
export function TakeTestScreen({ id }: { id: string }) {
  const [stage, setStage] = useState<Stage>({ name: "loading" });

  const load = useCallback(() => {
    openingStage(id).then(setStage, (error: unknown) =>
      setStage({ name: "error", message: errorText(error) }),
    );
  }, [id]);
  useEffect(load, [load]);

  if (stage.name === "paper") {
    return (
      <Paper
        id={id}
        paper={stage.paper}
        onDone={(result) => setStage({ name: "done", result })}
        onGone={load}
      />
    );
  }
  return (
    <TopLayout active={null} className="study-page" column>
      <div className="study">
        {stage.name === "loading" ? (
          <Loading />
        ) : stage.name === "error" ? (
          <>
            <h1 className="study-title">Couldn’t open the test</h1>
            <ErrorLine error={stage.message} />
            <button type="button" className="s-btn block" onClick={load}>
              Try again
            </button>
          </>
        ) : stage.name === "intro" ? (
          <Intro
            test={stage.test}
            onStart={async (name) => {
              const paper = await startTest(id, name);
              savePlace(id, { attemptId: paper.attemptId, key: paper.key });
              play("go");
              setStage({ name: "paper", paper });
            }}
          />
        ) : (
          <Done
            result={stage.result}
            onAnother={() => {
              clearPlace(id);
              load();
            }}
          />
        )}
      </div>
    </TopLayout>
  );
}

function Intro({ test, onStart }: { test: TestIntro; onStart: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!action.busy) void action.run(() => onStart(name));
  };
  return (
    <section className="tray" aria-labelledby="test-title">
      <div className="tray-words">
        <p className="tray-kicker">Test from {test.organiser}</p>
        <h1 id="test-title">{test.title}</h1>
        <p>{dotted(plural(test.questionCount, "question"), minutesName(test.minutes))}</p>
      </div>
      {test.note && <p className="tray-wide tray-note">{test.note}</p>}
      {test.state === "open" ? (
        <form className="tray-wide s-form" onSubmit={submit}>
          <Field label="Your full name">
            <input
              required
              minLength={2}
              maxLength={60}
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <ErrorLine error={action.error} />
          <button type="submit" className="s-btn gold big block" disabled={action.busy}>
            {action.busy ? "Starting…" : "Start the test"}
          </button>
          <ul className="tray-points">
            <li>You can take it once.</li>
            {test.minutes !== null && <li>The clock starts now and doesn’t stop if you leave.</li>}
            {test.closesAt !== null && (
              <li>
                {test.minutes === null ? "Finish" : "Start"} before {dayTime(test.closesAt)}.
              </li>
            )}
            <li>
              Stay on this page. {test.organiser} will see your name, your score, and whether you
              left.
            </li>
          </ul>
        </form>
      ) : (
        <p className="tray-wide tray-note" role="status">
          {test.state === "closed"
            ? `This test is closed. Ask ${test.organiser} if you still need to take it.`
            : `This test is full. Let ${test.organiser} know.`}
        </p>
      )}
    </section>
  );
}

const SAVE_AFTER_MS = 1200;
const RETRY_MS = 4000;

function Paper({
  id,
  paper,
  onDone,
  onGone,
}: {
  id: string;
  paper: TestPaper;
  onDone: (result: TestResult) => void;
  /** The organiser removed this try. */
  onGone: () => void;
}) {
  const [answers, setAnswers] = useState(paper.answers);
  const [flagged, setFlagged] = useState<ReadonlySet<number>>(new Set());
  const [endsAt, setEndsAt] = useState(paper.endsAt);
  // How far this device's clock is from the server's.
  const [ahead] = useState(() => Date.now() - paper.now);
  const [left, setLeft] = useState<number | null>(() => secondsTo(paper.endsAt, ahead));
  const [sending, setSending] = useState(false);
  const [offline, setOffline] = useState(false);
  const [away, setAway] = useState<TestAway>(paper.away);
  const latest = useRef({ answers, away, leftAt: null as number | null });
  const finished = useRef(false);
  const place = { attemptId: paper.attemptId, key: paper.key };
  /** Keeps what's new on this device at once, so nothing is lost if the page goes. */
  const { attemptId, key } = paper;
  const remember = useCallback(
    (change: Partial<typeof latest.current>) => {
      Object.assign(latest.current, change);
      if (!finished.current) savePlace(id, { attemptId, key, ...latest.current });
    },
    [id, attemptId, key],
  );

  const onLeave = useCallback(() => {
    if (latest.current.leftAt === null) remember({ leftAt: Date.now() });
  }, [remember]);
  const onReturn = useCallback(() => {
    const { leftAt, away: before } = latest.current;
    if (leftAt === null) return;
    const total = addAbsence(before, leftAt, Date.now());
    remember({ leftAt: null, away: total });
    setAway(total);
  }, [remember]);
  useAway(onLeave, onReturn);

  const failed = (error: unknown): boolean => {
    if (error instanceof ApiError && error.code === "attempt_not_found") {
      finished.current = true;
      onGone();
      return true;
    }
    setOffline(true);
    return false;
  };

  const submit = async () => {
    if (finished.current || sending) return;
    setSending(true);
    // Keeps trying: the answers are safe here, and the clock on the server has them saved too.
    while (!finished.current) {
      try {
        const result = await submitTest(id, place, latest.current.answers, latest.current.away);
        finished.current = true;
        savePlace(id, place);
        play("fanfare");
        onDone(result);
      } catch (error) {
        if (failed(error)) return;
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
  };
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });

  // The clock, from the time it ends rather than counting ticks, so a sleeping phone is right.
  useEffect(() => {
    const tick = () => {
      const seconds = secondsTo(endsAt, ahead);
      setLeft(seconds);
      if (seconds === 0) void submitRef.current();
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [endsAt, ahead]);

  // Every change is kept here at once, and sent once they pause; a failed send is tried again.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    // Runs once at the start too: answers kept here may not have reached the server.
    if (sending) return;
    const timer = setTimeout(
      () => {
        saveTest(id, { attemptId, key }, latest.current.answers, latest.current.away).then(
          (saved) => {
            setOffline(false);
            setEndsAt(saved.endsAt);
          },
          (error: unknown) => {
            if (!failed(error)) setAttempt((n) => n + 1);
          },
        );
      },
      attempt === 0 ? SAVE_AFTER_MS : RETRY_MS,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `failed` only sets state
  }, [answers, away, attempt, sending, id, attemptId, key]);

  return (
    <ExamView
      title={paper.title}
      questions={paper.questions}
      answers={answers}
      onAnswer={(index, choice) => {
        const next = answers.map((a, i) => (i === index ? choice : a));
        remember({ answers: next });
        setAnswers(next);
      }}
      flagged={flagged}
      onFlag={(index) =>
        setFlagged((all) => {
          const next = new Set(all);
          if (!next.delete(index)) next.add(index);
          return next;
        })
      }
      // Days until a closing time aren't a clock; its last two hours are.
      secondsLeft={left !== null && left <= 2 * 3600 ? left : null}
      onSubmit={() => void submit()}
      busy={sending}
      noCopy
      notice={
        <>
          {offline && (
            <p className="s-error" role="status">
              No connection. Your answers are kept on this device, and we’ll keep trying.
            </p>
          )}
          {away.times > 0 && (
            <p className="exam-away" role="status">
              {awayName(away)}. The organiser can see this.
            </p>
          )}
        </>
      }
    />
  );
}

/** Whole seconds until a server time, never below zero. */
const secondsTo = (at: number | null, ahead: number): number | null =>
  at === null ? null : Math.max(0, Math.ceil((at - (Date.now() - ahead)) / 1000));

function Done({ result, onAnother }: { result: TestResult; onAnother: () => void }) {
  const percent =
    result.score === undefined ? null : Math.round((result.score / result.total) * 100);
  return (
    <>
      <div>
        <p className="study-kicker">{dotted(result.title, result.name)}</p>
        {percent === null ? (
          <h1 className="study-title">Your test is in</h1>
        ) : (
          <>
            <h1 className="sr-only">Your score</h1>
            <p className="s-score">
              <span className="s-score-pct">{percent}%</span>
              <span className="s-score-of">
                {result.score} of {result.total}
              </span>
            </p>
          </>
        )}
      </div>
      <p className="study-note">
        {percent === null
          ? "Thanks for taking it. The organiser has your answers."
          : "Your score has been sent to the organiser."}
      </p>
      {result.review && <ReviewList items={result.review} />}
      <button type="button" className="s-link" onClick={onAnother}>
        Someone else is taking it on this device
      </button>
    </>
  );
}

/** Each question with what was picked and what was right. */
export function ReviewList({ items }: { items: NonNullable<TestResult["review"]> }) {
  return (
    <ol className="s-list" aria-label="Answers">
      {items.map((item, i) => (
        <li key={i} className="s-card">
          <p className="s-q-text" style={{ margin: 0 }}>
            <span className="s-q-num">{i + 1}</span> {item.prompt}
          </p>
          {!item.correct &&
            (item.picked === null ? (
              <Answer kind="skipped">Skipped</Answer>
            ) : (
              <Answer kind="wrong">{item.picked}</Answer>
            ))}
          <Answer kind="right">{item.right}</Answer>
          {item.explanation && <p className="s-card-why">{item.explanation}</p>}
        </li>
      ))}
    </ol>
  );
}
