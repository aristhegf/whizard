import {
  FREE_PEOPLE,
  TEST_MINUTES,
  TEST_NOTE_MAX,
  TEST_QUESTIONS_MAX,
  TEST_TITLE_MAX,
  type AccountUser,
  type TestAttempt,
  type TestCreate,
  type TestDetail,
  type TestLevel,
  type TestShows,
  type TestSummary,
} from "@whizard/protocol";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, useAccount } from "./account";
import { fetchBanks } from "./banks";
import { linkTo, navigate, useSearchParam } from "./router";
import { ReviewList } from "./TakeTestScreen";
import {
  awayName,
  createTest,
  dayTime,
  deleteAttempt,
  deleteTest,
  fetchAttempt,
  fetchTest,
  fetchTests,
  minutesName,
  resultsHref,
  setTestClosing,
  testLink,
  testPath,
} from "./tests";
import { useTopics } from "./topics";
import { BottomSheet } from "./ui/BottomSheet";
import { TopLayout } from "./ui/Chrome";
import { errorText, useAction, useLoaded } from "./ui/common";
import { useConfirm } from "./ui/ConfirmDialog";
import { Icon } from "./ui/Icon";
import { Loading } from "./ui/Loading";
import { ProDialog } from "./ui/ProGate";
import { QrCode } from "./ui/QrCode";
import { Answer, BackLink, dotted, ErrorLine, Field, plural } from "./ui/Study";
import { useToast, useToastAction } from "./ui/toast";

const ProTag = () => (
  <span className="s-pro">
    <Icon name="lock" size={13} />
    Pro
  </span>
);

/** The page's frame; signed out, it asks for signing in first and comes back here after. */
function Page({ children }: { children: (user: AccountUser) => ReactNode }) {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const here = location.pathname + location.search;
  return (
    <TopLayout active="tests" className="study-page" column>
      <div className="study">
        {account.status === "loading" ? (
          <Loading />
        ) : user ? (
          children(user)
        ) : (
          <>
            <h1 className="study-title">Tests</h1>
            <p className="study-note">
              Sign in to give a test. The people taking it don’t need an account.
            </p>
            <a
              className="s-btn gold big block"
              {...linkTo(`/account?next=${encodeURIComponent(here)}`)}
            >
              Sign in or create an account
            </a>
          </>
        )}
      </div>
    </TopLayout>
  );
}

// The list ----------------------------------------------------------------------------------------

/** `/tests`: the tests this player gives. */
export function TestsScreen() {
  return <Page>{() => <TestList />}</Page>;
}

function TestList() {
  const tests = useLoaded(fetchTests);
  return (
    <>
      <h1 className="study-title">Tests</h1>
      <section className="tray" aria-labelledby="give-title">
        <div className="tray-words">
          <h2 id="give-title">Give a test</h2>
          <p>Share one link. Everyone takes it in their own time, and you get the scores.</p>
        </div>
        <img className="tray-art" src="/art/games/quiz.webp" alt="" width={120} height={120} />
        <div className="tray-actions">
          <a className="s-btn gold big" {...linkTo("/tests/new")}>
            <Icon name="plus" size={18} stroke={2.4} />
            New test
          </a>
          <a className="s-btn big" {...linkTo("/organisations")}>
            How it works
          </a>
        </div>
      </section>
      <ErrorLine error={tests.error} />
      {tests.data === null ? (
        tests.error ? null : (
          <Loading />
        )
      ) : tests.data.length === 0 ? (
        <p className="s-empty">No tests yet.</p>
      ) : (
        <ul className="s-list" aria-label="Your tests">
          {tests.data.map((test) => (
            <li key={test.id}>
              <a className="s-row" {...linkTo(testPath(test.id))}>
                <span className="s-row-main">
                  <span className="s-row-name">{test.title}</span>
                  <span className="s-row-sub">
                    {dotted(stateName(test), plural(test.questionCount, "question"))}
                  </span>
                </span>
                <span className="test-count">
                  <b>{test.finished}</b> done
                </span>
                <Icon name="chevronRight" size={20} stroke={2.2} className="s-go" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function stateName({ state, closesAt }: Pick<TestSummary, "state" | "closesAt">): string {
  if (state === "closed") return "Closed";
  if (state === "full") return "Full";
  return closesAt === null ? "Open" : `Open until ${dayTime(closesAt)}`;
}

// A new one ---------------------------------------------------------------------------------------

const LEVELS: Record<TestLevel, string> = {
  auto: "Mixed",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

const SHOWS: Record<TestShows, string> = {
  nothing: "Only that it’s in",
  score: "Their score",
  answers: "Score and right answers",
};

/** `/tests/new`, with `?bank=` to start from one of your banks. */
export function NewTestScreen() {
  return <Page>{(user) => <NewTest isPro={Boolean(user.isPro)} />}</Page>;
}

function NewTest({ isPro }: { isPro: boolean }) {
  const bankAsked = useSearchParam("bank");
  const banks = useLoaded(fetchBanks);
  const { topics } = useTopics("public");
  const [own, setOwn] = useState(bankAsked !== null && isPro);
  const [showPro, setShowPro] = useState(bankAsked !== null && !isPro);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [topicPicked, setTopic] = useState("");
  const [bankPicked, setBank] = useState(bankAsked ?? "");
  const [level, setLevel] = useState<TestLevel>("auto");
  const [count, setCount] = useState("20");
  const [minutes, setMinutes] = useState<number | null>(30);
  const [closes, setCloses] = useState("");
  const [shows, setShows] = useState<TestShows>("score");
  const [error, setError] = useState<string | null>(null);
  const create = useAction(setError);

  const usable = (banks.data ?? []).filter((b) => b.questionCount > 0);
  const bank = usable.find((b) => b.id === bankPicked) ?? usable[0];
  const topic = topics.find((t) => t.id === topicPicked) ?? topics[0];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (create.busy) return;
    const source: TestCreate["source"] | null = own
      ? bank
        ? { kind: "bank", id: bank.id }
        : null
      : topic
        ? { kind: "topic", id: topic.id, level }
        : null;
    if (!source) {
      setError(own ? "Make a question bank first." : "Pick a topic.");
      return;
    }
    void create.run(async () => {
      try {
        const id = await createTest({
          title: title.trim(),
          note: note.trim() || undefined,
          source,
          count: Number(count),
          minutes,
          closesAt: closes ? new Date(closes).getTime() : null,
          shows,
        });
        navigate(testPath(id), { replace: true });
      } catch (e) {
        if (e instanceof ApiError && e.code === "pro_required") setShowPro(true);
        else throw e;
      }
    });
  };

  return (
    <>
      <div className="study-top">
        <BackLink to="/tests">Tests</BackLink>
      </div>
      <h1 className="study-title">New test</h1>
      <form className="s-form" onSubmit={submit}>
        <Field label="Name of the test">
          <input
            required
            maxLength={TEST_TITLE_MAX}
            placeholder="e.g. Biology, first term"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>

        <div className="s-field">
          <span className="s-label">Questions</span>
          <div className="s-seg" role="group" aria-label="Whose questions">
            <button type="button" aria-pressed={!own} onClick={() => setOwn(false)}>
              From Whizard
            </button>
            <button
              type="button"
              aria-pressed={own}
              onClick={() => (isPro ? setOwn(true) : setShowPro(true))}
            >
              My own {!isPro && <ProTag />}
            </button>
          </div>
        </div>

        {!own ? (
          <>
            <Field label="Topic">
              <select value={topic?.id ?? ""} onChange={(event) => setTopic(event.target.value)}>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Chips
              label="Level"
              options={Object.entries(LEVELS) as [TestLevel, string][]}
              value={level}
              onPick={setLevel}
            />
          </>
        ) : banks.data === null ? (
          banks.error ? (
            <ErrorLine error={banks.error} />
          ) : (
            <Loading />
          )
        ) : bank ? (
          <Field label="Question bank">
            <select value={bank.id} onChange={(event) => setBank(event.target.value)}>
              {usable.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({plural(b.questionCount, "question")})
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <div>
            <p className="s-empty">You have no questions of your own yet.</p>
            <a className="s-link gold" {...linkTo("/banks?new=1&import=1")}>
              Upload a question paper
            </a>
          </div>
        )}

        <div className="s-pair">
          <Field label="How many questions">
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={
                own && bank ? Math.min(bank.questionCount, TEST_QUESTIONS_MAX) : TEST_QUESTIONS_MAX
              }
              value={count}
              onChange={(event) => setCount(event.target.value)}
            />
          </Field>
          <Field label="Time limit">
            <select
              value={minutes ?? ""}
              onChange={(event) =>
                setMinutes(event.target.value === "" ? null : Number(event.target.value))
              }
            >
              <option value="">{minutesName(null)}</option>
              {TEST_MINUTES.map((m) => (
                <option key={m} value={m}>
                  {minutesName(m)}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Closes (leave empty to close it yourself)">
          <input
            type="datetime-local"
            value={closes}
            onChange={(event) => setCloses(event.target.value)}
          />
        </Field>

        <Chips
          label="What people see when they finish"
          options={Object.entries(SHOWS) as [TestShows, string][]}
          value={shows}
          onPick={setShows}
        />
        {shows === "answers" && (
          <p className="study-note">
            The first to finish could pass the answers on. Pick another if others are still to take
            it.
          </p>
        )}

        <Field label="Note for them (optional)">
          <textarea
            rows={2}
            maxLength={TEST_NOTE_MAX}
            placeholder="e.g. No calculators. Good luck!"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>

        <ErrorLine error={error} />
        <button type="submit" className="s-btn gold big block" disabled={create.busy}>
          {create.busy ? "Making the link…" : "Get the link"}
        </button>
      </form>
      {showPro && (
        <ProDialog title="Use your own questions with Pro" onClose={() => setShowPro(false)}>
          Upload or type your own questions and give them as a test, for up to 50 people or more.
        </ProDialog>
      )}
    </>
  );
}

function Chips<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <div className="s-field">
      <span className="s-label">{label}</span>
      <div className="s-chips" role="group" aria-label={label}>
        {options.map(([id, name]) => (
          <button
            key={id}
            type="button"
            className="s-chip"
            aria-pressed={value === id}
            onClick={() => onPick(id)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

// One test ----------------------------------------------------------------------------------------

const REFRESH_MS = 15_000;

/** `/tests/:id`: the link to share, and everyone's results as they come in. */
export function TestScreen({ id }: { id: string }) {
  return <Page>{(user) => <Test id={id} isPro={Boolean(user.isPro)} />}</Page>;
}

function Test({ id, isPro }: { id: string; isPro: boolean }) {
  const [test, setTest] = useState<TestDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      fetchTest(id).then(
        (next) => {
          setTest(next);
          setError(null);
        },
        (e: unknown) => setError(errorText(e)),
      ),
    [id],
  );
  // Results come in while the page is open, so it keeps itself up to date.
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <>
      <div className="study-top">
        <BackLink to="/tests">Tests</BackLink>
      </div>
      {test ? <Details test={test} isPro={isPro} reload={load} /> : !error && <Loading />}
      {!test && <ErrorLine error={error} />}
    </>
  );
}

function Details({
  test,
  isPro,
  reload,
}: {
  test: TestDetail;
  isPro: boolean;
  reload: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const action = useToastAction();
  const [gate, setGate] = useState<string | null>(null);
  const [opened, setOpened] = useState<TestAttempt | null>(null);
  const url = testLink(test.id);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.show({ title: "Link copied", status: "success" });
    } catch {
      toast.show({ title: "Couldn’t copy. Press and hold the link instead.", status: "error" });
    }
  };
  const close = (closesAt: number | null) =>
    void action.run(async () => {
      await setTestClosing(test.id, closesAt);
      await reload();
    });

  const done = test.attempts.filter((a) => a.score !== null);
  const average = done.length
    ? Math.round(
        (done.reduce((sum, a) => sum + (a.score ?? 0), 0) / done.length / test.questionCount) * 100,
      )
    : null;
  // The best first; people still answering at the end.
  const ranked = [...test.attempts].sort(
    (a, b) => (b.score ?? -1) - (a.score ?? -1) || a.startedAt - b.startedAt,
  );

  return (
    <>
      <section className="tray" aria-labelledby="test-title">
        <div className="tray-words">
          <h1 id="test-title">{test.title}</h1>
          <p>
            {dotted(
              test.sourceName,
              plural(test.questionCount, "question"),
              minutesName(test.minutes),
            )}
          </p>
          <p>{stateName(test)}</p>
        </div>
        {test.state !== "closed" && (
          <>
            <div className="tray-art test-qr">
              <QrCode value={url} label="QR code that opens this test" />
            </div>
            <p className="tray-wide test-link" translate="no">
              {url.replace(/^https?:\/\//, "")}
            </p>
            <div className="tray-actions">
              <button type="button" className="s-btn gold big" onClick={() => void copy()}>
                <Icon name="copy" size={18} />
                Copy link
              </button>
              <a
                className="s-btn big"
                href={`https://wa.me/?text=${encodeURIComponent(`${test.title}: take the test here. ${url}`)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp
              </a>
            </div>
          </>
        )}
      </section>

      {test.state === "full" && (
        <div className="s-card test-full" role="status">
          <p>
            <b>
              {test.started} of {test.peopleLimit} people have started, so nobody new can join.
            </b>{" "}
            {isPro
              ? "Pick a bigger size to let more in. The link stays the same."
              : `Free tests are for up to ${FREE_PEOPLE} people. The link stays the same when you go Pro.`}
          </p>
          <a className="s-btn accent" {...linkTo("/pricing")}>
            {isPro ? "Add more people" : "See Pro"}
          </a>
        </div>
      )}

      <div className="study-section-head">
        <h2 className="study-h2" id="results-title">
          Results
        </h2>
        {test.attempts.length > 0 &&
          (isPro ? (
            <a className="s-link gold" href={resultsHref(test.id)} download>
              Download
            </a>
          ) : (
            <button
              type="button"
              className="s-link gold"
              onClick={() => setGate("Download results with Pro")}
            >
              Download <ProTag />
            </button>
          ))}
      </div>
      <dl className="s-stats">
        <div className="s-stat">
          <dt>of {test.peopleLimit} started</dt>
          <dd>{test.started}</dd>
        </div>
        <div className="s-stat">
          <dt>finished</dt>
          <dd>{test.finished}</dd>
        </div>
        <div className="s-stat">
          <dt>average</dt>
          <dd>{average === null ? "–" : `${average}%`}</dd>
        </div>
      </dl>
      {ranked.length === 0 ? (
        <p className="s-empty">Nobody has started yet. Results show up here as they come in.</p>
      ) : (
        <ul className="s-list" aria-labelledby="results-title">
          {ranked.map((attempt) => (
            <li key={attempt.id}>
              <button type="button" className="s-row" onClick={() => setOpened(attempt)}>
                <span className="s-row-main">
                  <span className="s-row-name">{attempt.name}</span>
                  <span className="s-row-sub">
                    {attempt.finishedAt === null
                      ? `Answering now, ${attempt.answered} of ${test.questionCount}`
                      : `Finished ${dayTime(attempt.finishedAt)}`}
                  </span>
                  {attempt.away.times > 0 && (
                    <span className="test-away">{awayName(attempt.away)}</span>
                  )}
                </span>
                {attempt.score !== null && (
                  <span className="test-count">
                    <b>{Math.round((attempt.score / test.questionCount) * 100)}%</b> {attempt.score}
                    /{test.questionCount}
                  </span>
                )}
                <Icon name="chevronRight" size={20} stroke={2.2} className="s-go" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <details className="s-dupes">
        <summary className="s-link">See the questions</summary>
        <ol className="s-list">
          {test.questions.map((question, i) => (
            <li key={i} className="s-card">
              <span>
                {i + 1}. {question.prompt}
              </span>
              <Answer kind="right">{question.choices[0]}</Answer>
            </li>
          ))}
        </ol>
      </details>

      <div className="s-actions">
        {test.state === "closed" ? (
          <button
            type="button"
            className="s-btn"
            disabled={action.busy}
            onClick={() => close(null)}
          >
            Open it again
          </button>
        ) : (
          <button
            type="button"
            className="s-btn"
            disabled={action.busy}
            onClick={() =>
              confirm({
                title: "Close this test?",
                text:
                  test.minutes === null
                    ? "Nobody new can start, and anyone still answering is stopped with what they have."
                    : "Nobody new can start. Anyone still answering can finish.",
                yes: "Close it",
                run: () => close(Date.now()),
              })
            }
          >
            Close it now
          </button>
        )}
        <button
          type="button"
          className="s-link bad"
          disabled={action.busy}
          onClick={() =>
            confirm({
              title: "Delete this test?",
              text: "The link stops working and everyone’s results are deleted for good.",
              yes: "Delete",
              tone: "danger",
              run: () =>
                void action.run(async () => {
                  await deleteTest(test.id);
                  navigate("/tests", { replace: true });
                }),
            })
          }
        >
          Delete test
        </button>
      </div>

      {opened && (
        <Person
          test={test}
          attempt={opened}
          isPro={isPro}
          onClose={() => setOpened(null)}
          onRemoved={reload}
        />
      )}
      {gate && (
        <ProDialog title={gate} onClose={() => setGate(null)}>
          Pro gives you a spreadsheet of everyone’s scores, each person’s answers, and tests for 50
          people or more.
        </ProDialog>
      )}
    </>
  );
}

/** One person's result: what they answered (Pro), and letting them start again. */
function Person({
  test,
  attempt,
  isPro,
  onClose,
  onRemoved,
}: {
  test: TestDetail;
  attempt: TestAttempt;
  isPro: boolean;
  onClose: () => void;
  onRemoved: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const action = useToastAction();
  const remove = (close: () => void) =>
    confirm({
      title: `Let ${attempt.name} start again?`,
      text: "Their result is deleted for good, and they can open the same link and take it again.",
      yes: "Delete result",
      tone: "danger",
      run: () =>
        void action.run(async () => {
          await deleteAttempt(test.id, attempt.id);
          await onRemoved();
          close();
        }),
    });
  return (
    <BottomSheet
      labelledBy="person-title"
      className="s-sheet"
      onClose={onClose}
      header={() => (
        <h2 id="person-title" className="s-sheet-title">
          {attempt.score === null
            ? attempt.name
            : `${attempt.name}, ${attempt.score} of ${test.questionCount}`}
        </h2>
      )}
    >
      {(close) => (
        <div className="test-person">
          {attempt.away.times > 0 && (
            <p className="study-note">
              <span className="test-away">{awayName(attempt.away)}.</span> It could be another app,
              but also a call or a locked screen, so ask before you decide.
            </p>
          )}
          {!attempt.done ? (
            <p className="study-note">Still answering.</p>
          ) : isPro ? (
            <Answers testId={test.id} attemptId={attempt.id} />
          ) : (
            <div className="s-card">
              <p className="study-note">See which questions each person got right with Pro.</p>
              <a className="s-btn gold" {...linkTo("/pricing")}>
                See Pro
              </a>
            </div>
          )}
          <button
            type="button"
            className="s-link bad"
            disabled={action.busy}
            onClick={() => remove(close)}
          >
            Let them start again
          </button>
        </div>
      )}
    </BottomSheet>
  );
}

function Answers({ testId, attemptId }: { testId: string; attemptId: string }) {
  const load = useCallback(() => fetchAttempt(testId, attemptId), [testId, attemptId]);
  const { data, error } = useLoaded(load);
  if (error) return <ErrorLine error={error} />;
  return data ? <ReviewList items={data.review} /> : <Loading />;
}
