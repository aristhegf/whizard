import { useState, useEffect, useRef, useMemo, type FormEvent } from "react";
import type {
  BankPaperAnswer,
  BankPaperQuestion,
  PlayerBankDetail,
  PlayerBankQuestion,
} from "@whizard/protocol";
import type { QuizReviewItem } from "@whizard/game-core";
import { fetchBankPaper, fetchBankPaperAnswers } from "../../banks";
import { saveBankMistakes } from "../../storage";
import { completeGroupAssignment } from "../../social";
import { play } from "../../sounds";
import { TopLayout } from "../../ui/Chrome";
import { errorText } from "../../ui/common";
import { Icon } from "../../ui/Icon";
import { Answer, BackButton, dotted, ErrorLine, plural } from "../../ui/Study";
import { linkTo } from "../../router";
import { ExamView } from "./ExamView";
import { formatTime } from "./examTime";
import { MistakeMastery } from "./MistakeMastery";
import { ReportQuestion } from "./ReportQuestion";

export interface CbtQuestion {
  id: string;
  originalIndex: number;
  prompt: string;
  choices: string[];
  /** -1 in a homework exam until it's handed in: the answers aren't here before that. */
  correctChoiceIndex: number;
  explanation: string;
  reference: string | null;
}

export function prepareCbtQuestions(
  rawQuestions: PlayerBankQuestion[],
  count: number,
  randomizeOrder: boolean,
): CbtQuestion[] {
  const pool = rawQuestions.map((q, idx) => ({ q, originalIndex: idx }));
  if (randomizeOrder) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = temp;
    }
  }
  const selected = pool.slice(0, Math.min(count, pool.length));
  return selected.map(({ q, originalIndex }) => {
    const originalCorrect = q.choices[0] ?? "";
    const shuffledChoices = [...q.choices];
    for (let i = shuffledChoices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = shuffledChoices[i]!;
      shuffledChoices[i] = shuffledChoices[j]!;
      shuffledChoices[j] = temp;
    }
    const correctIndex = shuffledChoices.indexOf(originalCorrect);
    return {
      id: q.id,
      originalIndex,
      prompt: q.prompt,
      choices: shuffledChoices,
      correctChoiceIndex: correctIndex >= 0 ? correctIndex : 0,
      explanation: q.explanation,
      reference: q.reference ?? null,
    };
  });
}

/** A homework exam's questions, from a paper that doesn't say which answers are right. */
export function preparePaperQuestions(
  paper: BankPaperQuestion[],
  count: number,
  randomizeOrder: boolean,
): CbtQuestion[] {
  // The answers come later, so which choice this marks as correct means nothing.
  const blank = paper.map((q) => ({ ...q, explanation: "", reference: null }));
  return prepareCbtQuestions(blank, count, randomizeOrder).map((q) => ({
    ...q,
    correctChoiceIndex: -1,
  }));
}

/**
 * Fills in a handed-in homework exam's answers. A question its tutor deleted or reworded during
 * the exam can't be marked, so it's left out: `kept` holds the places of the ones that stay.
 */
export function markPaper(
  questions: CbtQuestion[],
  answers: BankPaperAnswer[],
): { questions: CbtQuestion[]; kept: number[] } {
  const byId = new Map(answers.map((a) => [a.id, a]));
  const kept: number[] = [];
  const marked = questions.flatMap((q, idx) => {
    const answer = byId.get(q.id);
    const correctChoiceIndex = answer ? q.choices.indexOf(answer.correct) : -1;
    if (!answer || correctChoiceIndex < 0) return [];
    kept.push(idx);
    return [
      {
        ...q,
        correctChoiceIndex,
        explanation: answer.explanation,
        reference: answer.reference,
      },
    ];
  });
  return { questions: marked, kept };
}

const COUNT_PRESETS = [5, 10, 15, 20, 30, 40];
const TIME_PRESETS = [5, 10, 15, 20, 30, 45, 60];

export interface CbtExamScreenProps {
  bank: PlayerBankDetail;
  onExit: () => void;
  assignmentContext?: {
    groupId: string;
    assignmentId: string;
  } | null;
}

export function CbtExamScreen({ bank, onExit, assignmentContext }: CbtExamScreenProps) {
  const totalAvailable = bank.questionCount;

  // Setup options
  const [phase, setPhase] = useState<"setup" | "exam" | "results">("setup");
  const [questionCount, setQuestionCount] = useState<number>(() =>
    Math.min(20, Math.max(5, totalAvailable)),
  );
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(() => {
    const initialQ = Math.min(20, Math.max(5, totalAvailable));
    return initialQ >= 30 ? 30 : initialQ >= 20 ? 20 : initialQ >= 15 ? 15 : 10;
  });
  const [shuffleQuestions, setShuffleQuestions] = useState(true);

  // Active exam state
  const [examQuestions, setExamQuestions] = useState<CbtQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, number | null>>({});
  const [flagged, setFlagged] = useState<Set<number>>(new Set());
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [totalTimeSeconds, setTotalTimeSeconds] = useState(0);
  const [autoSubmitted, setAutoSubmitted] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<"missed" | "all" | "flagged">("missed");
  const [drillingMistakes, setDrillingMistakes] = useState(false);
  const [assignmentSubmitted, setAssignmentSubmitted] = useState<string | null>(null);

  // Homework's questions come when the exam starts, and their answers once it's handed in.
  const [starting, setStarting] = useState(false);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Group assignment context resolution
  const resolvedAssignment = useMemo(() => {
    if (assignmentContext) return assignmentContext;
    try {
      if (typeof window !== "undefined") {
        const query = new URLSearchParams(window.location.search);
        const qGroup = query.get("group");
        const qAssign = query.get("assignment");
        if (qGroup && qAssign) return { groupId: qGroup, assignmentId: qAssign };

        if (bank.homework) return bank.homework;

        const stored = sessionStorage.getItem("whizard_active_assignment");
        if (stored) {
          const parsed = JSON.parse(stored) as { groupId: string; assignmentId: string };
          if (parsed.groupId && parsed.assignmentId) return parsed;
        }
      }
    } catch {
      // ignore
    }
    return null;
  }, [assignmentContext, bank.homework]);

  // Start Exam
  const handleStartExam = async () => {
    if (totalAvailable === 0 || starting) return;
    setError(null);
    let questions: CbtQuestion[];
    if (bank.homework) {
      setStarting(true);
      try {
        const paper = await fetchBankPaper(bank.id);
        questions = preparePaperQuestions(paper, questionCount, shuffleQuestions);
      } catch (e) {
        setError(errorText(e));
        return;
      } finally {
        setStarting(false);
      }
    } else {
      questions = prepareCbtQuestions(bank.questions, questionCount, shuffleQuestions);
    }
    setExamQuestions(questions);
    setAnswers({});
    setFlagged(new Set());
    setAutoSubmitted(false);
    setReviewFilter("missed");
    const totalSec = timeLimitMinutes * 60;
    setSecondsLeft(totalSec);
    setTotalTimeSeconds(totalSec);
    setPhase("exam");
    play("go");
  };

  // Timer countdown. The latest submit lives in a ref, so the interval runs once
  // per exam and still submits the answers given right up to the last second.
  const submitRef = useRef<() => void>(() => {});
  /** The clock has run out, or the answers are on their way: they can't change any more. */
  const locked = marking || (phase === "exam" && secondsLeft === 0);
  useEffect(() => {
    if (phase !== "exam") return;
    let left = totalTimeSeconds;
    const interval = setInterval(() => {
      left -= 1;
      setSecondsLeft(Math.max(0, left));
      if (left <= 0) {
        clearInterval(interval);
        submitRef.current();
      } else if (left === 60) {
        play("hurry");
      } else if (left <= 5) {
        play("tick");
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [phase, totalTimeSeconds]);

  // Toggle Flag
  const toggleFlag = (index: number) => {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  };

  // Submit Exam
  const handleSubmitExam = async (timeRanOut = false) => {
    // Once only: the clock and the Submit button can both get here.
    if (phase !== "exam" || marking) return;
    if (timeRanOut) setAutoSubmitted(true);
    if (!bank.homework) {
      finishExam(examQuestions, answers);
      return;
    }
    setMarking(true);
    setError(null);
    try {
      const { questions, kept } = markPaper(
        examQuestions,
        await fetchBankPaperAnswers(
          bank.id,
          examQuestions.map((q) => q.id),
        ),
      );
      const keptAnswers = Object.fromEntries(kept.map((from, to) => [to, answers[from] ?? null]));
      setExamQuestions(questions);
      setAnswers(keptAnswers);
      setFlagged((prev) => new Set(kept.flatMap((from, to) => (prev.has(from) ? [to] : []))));
      finishExam(questions, keptAnswers);
    } catch (e) {
      setError(`${errorText(e)} Your answers are still here: press Submit to try again.`);
    } finally {
      setMarking(false);
    }
  };

  /** Scores a submitted exam and shows the result. */
  const finishExam = (questions: CbtQuestion[], picked: Record<number, number | null>) => {
    setPhase("results");
    play("fanfare");

    // Calculate mistakes and save
    const missedItems: string[] = [];
    let score = 0;
    questions.forEach((q, idx) => {
      const selected = picked[idx];
      if (selected === q.correctChoiceIndex) {
        score++;
      } else {
        missedItems.push(q.id);
      }
    });

    if (missedItems.length > 0) {
      saveBankMistakes(bank.id, missedItems);
    }
    if (missedItems.length === 0) setReviewFilter("all");

    // Auto submit to study group assignment if attached
    if (resolvedAssignment) {
      void completeGroupAssignment(
        resolvedAssignment.groupId,
        resolvedAssignment.assignmentId,
        score,
        questions.length,
      );
      try {
        sessionStorage.removeItem("whizard_active_assignment");
      } catch {
        // ignore
      }
      setAssignmentSubmitted(resolvedAssignment.groupId);
    }
  };

  useEffect(() => {
    submitRef.current = () => void handleSubmitExam(true);
  });

  // Calculated Results
  const scoreCount = useMemo(() => {
    let score = 0;
    examQuestions.forEach((q, idx) => {
      if (answers[idx] === q.correctChoiceIndex) score++;
    });
    return score;
  }, [examQuestions, answers]);

  const percentage =
    examQuestions.length > 0 ? Math.round((scoreCount / examQuestions.length) * 100) : 0;
  const timeUsedSeconds = Math.max(0, totalTimeSeconds - secondsLeft);

  const reviewItems: QuizReviewItem[] = useMemo(() => {
    return examQuestions.map((q, idx) => {
      const myChoice = answers[idx] ?? null;
      const correct = myChoice === q.correctChoiceIndex;
      return {
        index: idx,
        questionId: q.id,
        prompt: q.prompt,
        choices: q.choices,
        correctChoiceIndex: q.correctChoiceIndex,
        correctChoice: q.correctChoiceIndex,
        myChoice,
        correct,
        points: correct ? 100 : 0,
        explanation: q.explanation || null,
        reference: q.reference || null,
      };
    });
  }, [examQuestions, answers]);

  const missedReviewItems = useMemo(
    () => reviewItems.filter((item) => !item.correct),
    [reviewItems],
  );

  // 1. SETUP PHASE
  if (phase === "setup") {
    const counts = COUNT_PRESETS.filter((n) => n < totalAvailable);
    return (
      <TopLayout active={null} className="study-page" column>
        <div className="study">
          <div className="study-top">
            <BackButton onClick={onExit}>{bank.name}</BackButton>
          </div>
          <div>
            <h1 className="study-title">Timed exam</h1>
            <p className="study-meta">
              {dotted(bank.exam, bank.subject, plural(totalAvailable, "question"))}
            </p>
          </div>

          <form
            className="s-form"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void handleStartExam();
            }}
          >
            <fieldset className="s-field">
              <legend className="s-label">Questions</legend>
              <div className="s-chips">
                {counts.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="s-chip"
                    aria-pressed={questionCount === n}
                    onClick={() => {
                      setQuestionCount(n);
                      // The time that suits that many questions.
                      if (n <= 10) setTimeLimitMinutes(10);
                      else if (n <= 20) setTimeLimitMinutes(20);
                      else setTimeLimitMinutes(30);
                    }}
                  >
                    {n}
                  </button>
                ))}
                {totalAvailable > 0 && (
                  <button
                    type="button"
                    className="s-chip"
                    aria-pressed={Math.min(questionCount, totalAvailable) === totalAvailable}
                    onClick={() => {
                      setQuestionCount(totalAvailable);
                      setTimeLimitMinutes(Math.max(10, Math.ceil(totalAvailable * 1.0)));
                    }}
                  >
                    All {totalAvailable}
                  </button>
                )}
              </div>
            </fieldset>

            <fieldset className="s-field">
              <legend className="s-label">Time</legend>
              <div className="s-chips">
                {TIME_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className="s-chip"
                    aria-pressed={timeLimitMinutes === mins}
                    onClick={() => setTimeLimitMinutes(mins)}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="s-check">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              Shuffle questions and answers
            </label>

            <p className="study-note">
              Answers stay hidden until you submit. When time runs out, it submits itself.
            </p>

            <ErrorLine error={error} />
            <button
              type="submit"
              className="s-btn gold big block"
              disabled={totalAvailable === 0 || starting}
            >
              <Icon name="play" size={20} fill />
              Start · {plural(Math.min(questionCount, totalAvailable), "question")},{" "}
              {timeLimitMinutes} min
            </button>
          </form>
        </div>
      </TopLayout>
    );
  }

  // 2. RESULTS & REVIEW PHASE
  if (phase === "results") {
    if (drillingMistakes && missedReviewItems.length > 0) {
      return (
        <MistakeMastery
          items={missedReviewItems}
          categoryName={bank.name}
          bankId={bank.id}
          onDone={() => setDrillingMistakes(false)}
          onExit={() => setDrillingMistakes(false)}
        />
      );
    }

    const wrongCount = missedReviewItems.filter((item) => item.myChoice !== null).length;
    const skippedCount = missedReviewItems.length - wrongCount;
    const shown = reviewItems.filter((item) =>
      reviewFilter === "missed"
        ? !item.correct
        : reviewFilter === "flagged"
          ? flagged.has(item.index)
          : true,
    );
    const filters = [
      { id: "missed", label: "Missed", count: missedReviewItems.length },
      { id: "all", label: "All", count: reviewItems.length },
      { id: "flagged", label: "Flagged", count: flagged.size },
    ] as const;

    return (
      <TopLayout active={null} className="study-page" column>
        <div className="study">
          <div className="study-top">
            <BackButton onClick={onExit}>{bank.name}</BackButton>
          </div>

          <div>
            <h1 className="study-kicker">
              {autoSubmitted
                ? "Timed exam · time ran out"
                : `Timed exam · done in ${formatTime(timeUsedSeconds)}`}
            </h1>
            <p className="s-score">
              <span className="s-score-pct">{percentage}%</span>
              <span className="s-score-of">
                {scoreCount} of {examQuestions.length}
              </span>
            </p>
          </div>

          <dl className="s-stats">
            <div className="s-stat right">
              <dt>Right</dt>
              <dd>{scoreCount}</dd>
            </div>
            <div className="s-stat wrong">
              <dt>Wrong</dt>
              <dd>{wrongCount}</dd>
            </div>
            <div className="s-stat">
              <dt>Skipped</dt>
              <dd>{skippedCount}</dd>
            </div>
          </dl>

          {missedReviewItems.length > 0 ? (
            <button
              type="button"
              className="s-btn gold big block"
              onClick={() => setDrillingMistakes(true)}
            >
              Practise the {missedReviewItems.length} you missed
            </button>
          ) : (
            <button
              type="button"
              className="s-btn gold big block"
              disabled={starting}
              onClick={() => void handleStartExam()}
            >
              <Icon name="repeat" size={20} />
              Take it again
            </button>
          )}

          <ErrorLine error={error} />
          <div className="s-actions">
            {missedReviewItems.length > 0 && (
              <button
                type="button"
                className="s-link"
                disabled={starting}
                onClick={() => void handleStartExam()}
              >
                <Icon name="repeat" size={18} />
                Take it again
              </button>
            )}
            {assignmentSubmitted && (
              <a
                className="s-link"
                {...linkTo(`/groups/${encodeURIComponent(assignmentSubmitted)}`)}
              >
                <Icon name="users" size={18} />
                Saved to your study group
              </a>
            )}
          </div>

          <div className="study-section-head">
            {/* The chips below say which answers show; the heading names them for a screen reader. */}
            <h2 className="sr-only" id="review-title">
              {reviewFilter === "missed"
                ? "Missed"
                : reviewFilter === "flagged"
                  ? "Flagged"
                  : "All answers"}
            </h2>
          </div>
          <div className="s-chips" role="group" aria-label="Show">
            {filters
              .filter((f) => f.id !== "flagged" || f.count > 0)
              .map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="s-chip"
                  aria-pressed={reviewFilter === f.id}
                  onClick={() => setReviewFilter(f.id)}
                >
                  {f.label} {f.count}
                </button>
              ))}
          </div>

          {shown.length === 0 ? (
            <p className="s-empty">Nothing here.</p>
          ) : (
            <ol className="s-list" aria-labelledby="review-title">
              {shown.map((item) => (
                <li key={item.index} className="s-card exam-review-item">
                  <p className="s-q-text" style={{ margin: 0 }}>
                    <span className="s-q-num">{item.index + 1}</span> {item.prompt}
                  </p>
                  {item.correct ? (
                    <Answer kind="right">{item.choices[item.correctChoice]}</Answer>
                  ) : (
                    <>
                      {item.myChoice === null ? (
                        <Answer kind="skipped">Skipped</Answer>
                      ) : (
                        <Answer kind="wrong">{item.choices[item.myChoice]}</Answer>
                      )}
                      <Answer kind="right">{item.choices[item.correctChoice]}</Answer>
                    </>
                  )}
                  {item.explanation && (
                    <p className="s-card-why">
                      {item.explanation}
                      {item.reference && ` (${item.reference})`}
                    </p>
                  )}
                  <ReportQuestion questionId={item.questionId} />
                </li>
              ))}
            </ol>
          )}
        </div>
      </TopLayout>
    );
  }

  // 3. THE EXAM ITSELF
  return (
    <ExamView
      title={bank.name}
      questions={examQuestions}
      answers={examQuestions.map((_, idx) => answers[idx] ?? null)}
      onAnswer={(idx, choice) => setAnswers((prev) => ({ ...prev, [idx]: choice }))}
      flagged={flagged}
      onFlag={toggleFlag}
      secondsLeft={secondsLeft}
      onSubmit={() => void handleSubmitExam(locked)}
      busy={marking}
      locked={locked}
      notice={<ErrorLine error={error} />}
    />
  );
}
