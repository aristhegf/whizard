import { useState, type ReactNode } from "react";
import { HorizontalAlert } from "@/components/styled-alert";
import { BottomSheet } from "../../ui/BottomSheet";
import { Icon } from "../../ui/Icon";
import { plural } from "../../ui/Study";
import { formatTime } from "./examTime";

const letter = (i: number) => String.fromCharCode(65 + i);

/**
 * The exam while the clock runs, full screen: one question at a time, flags, the map of every
 * question, and Submit. A bank's timed exam and a test by link both use it; they keep the
 * answers and decide what submitting does.
 */
export function ExamView({
  title,
  questions,
  answers,
  onAnswer,
  flagged,
  onFlag,
  secondsLeft,
  onSubmit,
  busy = false,
  locked = busy,
  notice,
  noCopy = false,
}: {
  title: string;
  questions: readonly { prompt: string; choices: readonly string[] }[];
  /** The choice picked for each question. */
  answers: readonly (number | null)[];
  onAnswer: (index: number, choice: number | null) => void;
  flagged: ReadonlySet<number>;
  onFlag: (index: number) => void;
  /** Null: no clock. */
  secondsLeft: number | null;
  onSubmit: () => void;
  /** Submitting. */
  busy?: boolean;
  /** Answers can't change any more, so Submit sends them without asking. */
  locked?: boolean;
  /** A line above the question, such as that saving failed. */
  notice?: ReactNode;
  /** The questions can't be selected, copied or printed. */
  noCopy?: boolean;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  const currentQ = questions[currentIndex];
  if (!currentQ) return null;

  const answeredCount = answers.filter((a) => a !== null).length;
  const unansweredCount = questions.length - answeredCount;
  const currentAnswer = answers[currentIndex] ?? null;
  const isCurrentFlagged = flagged.has(currentIndex);
  const isLast = currentIndex === questions.length - 1;
  const submit = () => (locked ? onSubmit() : setConfirming(true));
  const summary = `${answeredCount} answered · ${flagged.size} flagged`;

  const stateOf = (idx: number) => ({
    done: (answers[idx] ?? null) !== null,
    flag: flagged.has(idx),
    cur: idx === currentIndex,
  });

  const map = (onPick: (idx: number) => void) => (
    <div className="exam-map">
      {questions.map((_, idx) => {
        const s = stateOf(idx);
        return (
          <button
            key={idx}
            type="button"
            className={`exam-num${s.done ? " is-done" : ""}${s.flag ? " is-flag" : ""}${s.cur ? " is-cur" : ""}`}
            aria-label={[
              `Question ${idx + 1}`,
              s.done ? "answered" : "not answered",
              s.flag ? "flagged" : "",
            ]
              .filter(Boolean)
              .join(", ")}
            aria-current={s.cur ? "step" : undefined}
            onClick={() => onPick(idx)}
          >
            {idx + 1}
          </button>
        );
      })}
    </div>
  );

  return (
    <div
      className={noCopy ? "exam no-copy" : "exam"}
      onCopy={noCopy ? (event) => event.preventDefault() : undefined}
      onContextMenu={noCopy ? (event) => event.preventDefault() : undefined}
    >
      <header className="exam-top">
        <span className="exam-bank">{title}</span>
        {secondsLeft === null ? (
          <span />
        ) : (
          <p
            className={`exam-timer${secondsLeft <= 60 ? " critical" : secondsLeft <= 180 ? " low" : ""}`}
            role="timer"
            aria-label="Time left"
          >
            {formatTime(secondsLeft)}
          </p>
        )}
        <button type="button" className="s-btn gold" disabled={busy} onClick={submit}>
          {busy ? "Submitting…" : "Submit"}
        </button>
      </header>

      <div className="exam-body">
        <main className="exam-main">
          <button
            type="button"
            className="exam-strip"
            aria-haspopup="dialog"
            onClick={() => setMapOpen(true)}
          >
            <span className="exam-strip-row">
              <span>{summary}</span>
              <span>
                All questions <Icon name="grid" size={16} />
              </span>
            </span>
            <span className="exam-bars" aria-hidden="true">
              {questions.map((_, idx) => {
                const s = stateOf(idx);
                return (
                  <span
                    key={idx}
                    className={
                      s.cur ? "is-cur" : s.flag ? "is-flag" : s.done ? "is-done" : undefined
                    }
                  />
                );
              })}
            </span>
          </button>

          {notice}

          <p className="exam-count">
            Question {currentIndex + 1} of {questions.length}
          </p>
          <h1 className="exam-prompt">{currentQ.prompt}</h1>

          <div className="exam-choices" role="group" aria-label="Answers">
            {currentQ.choices.map((choiceText, cIdx) => (
              <button
                key={cIdx}
                type="button"
                className="exam-choice"
                aria-pressed={currentAnswer === cIdx}
                disabled={locked}
                // Picking the chosen answer again clears it.
                onClick={() => onAnswer(currentIndex, currentAnswer === cIdx ? null : cIdx)}
              >
                <span className="letter" aria-hidden="true">
                  {letter(cIdx)}
                </span>
                <span>{choiceText}</span>
              </button>
            ))}
          </div>

          <div className="exam-nav">
            <button
              type="button"
              className="s-btn"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
            >
              <Icon name="chevronLeft" size={18} stroke={2.2} />
              Back
            </button>
            <button
              type="button"
              className="s-btn"
              aria-pressed={isCurrentFlagged}
              onClick={() => onFlag(currentIndex)}
            >
              <Icon name="flag" size={18} fill={isCurrentFlagged} />
              {isCurrentFlagged ? "Flagged" : "Flag"}
            </button>
            <span className="grow" />
            <button
              type="button"
              className="s-btn accent"
              disabled={busy && isLast}
              onClick={() => {
                if (isLast) submit();
                else setCurrentIndex((idx) => idx + 1);
              }}
            >
              {isLast ? "Finish" : "Next"}
              <Icon name="chevronRight" size={18} stroke={2.2} />
            </button>
          </div>
        </main>

        <aside className="exam-rail" aria-label="All questions">
          <p className="exam-map-summary">{summary}</p>
          {map(setCurrentIndex)}
        </aside>
      </div>

      {mapOpen && (
        <BottomSheet
          labelledBy="exam-map-title"
          className="s-sheet exam-sheet"
          onClose={() => setMapOpen(false)}
          header={() => (
            <h2 id="exam-map-title" className="s-sheet-title">
              {summary}
            </h2>
          )}
        >
          {(close) =>
            map((idx) => {
              setCurrentIndex(idx);
              close();
            })
          }
        </BottomSheet>
      )}

      <HorizontalAlert
        open={confirming}
        onOpenChange={setConfirming}
        tone="gold"
        title="Submit your exam?"
        description={
          unansweredCount > 0
            ? `${plural(unansweredCount, "question")} still unanswered. You can’t change answers after this.`
            : "You can’t change answers after this."
        }
        confirmLabel="Submit"
        cancelLabel="Keep going"
        onConfirm={() => {
          setConfirming(false);
          onSubmit();
        }}
      />
    </div>
  );
}
