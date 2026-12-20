import { useEffect, useState, type FormEvent } from "react";
import { play } from "../sounds";
import { startRoom, TopLayout } from "../ui/Chrome";
import { Icon } from "../ui/Icon";
import { useToast } from "../ui/toast";

interface DailyPuzzle {
  index: number;
  category: string;
  level: "easy" | "medium" | "hard";
  emojis: string;
  choices: string[] | null;
  shape: string;
  maxTries: number;
}

interface DailyPayload {
  date: string;
  dayNumber: number;
  puzzles: DailyPuzzle[];
}

type PuzzleOutcome = {
  solved: boolean;
  attempts: number;
  answer: string;
  explain: string;
};

interface SavedDaily {
  date: string;
  outcomes: (PuzzleOutcome | null)[];
  streak: number;
  bestStreak: number;
  lastCompletedDate: string | null;
}

const STORAGE_KEY = "whizard:daily";

function loadSaved(date: string): SavedDaily {
  const empty: SavedDaily = {
    date,
    outcomes: [null, null, null, null, null],
    streak: 0,
    bestStreak: 0,
    lastCompletedDate: null,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<SavedDaily>;
    const streak = typeof parsed.streak === "number" ? parsed.streak : 0;
    const bestStreak = typeof parsed.bestStreak === "number" ? parsed.bestStreak : streak;
    const lastCompletedDate =
      typeof parsed.lastCompletedDate === "string" ? parsed.lastCompletedDate : null;
    if (parsed.date === date && Array.isArray(parsed.outcomes) && parsed.outcomes.length === 5) {
      return {
        date,
        outcomes: parsed.outcomes,
        streak,
        bestStreak,
        lastCompletedDate,
      };
    }
    return { ...empty, streak, bestStreak, lastCompletedDate };
  } catch {
    return empty;
  }
}

function saveDaily(data: SavedDaily): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues.
  }
}

function yesterdayOf(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const ms = Date.UTC(y!, (m ?? 1) - 1, d ?? 1) - 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function squareFor(outcome: PuzzleOutcome | null): string {
  if (!outcome) return "⬜";
  if (!outcome.solved) return "🟥";
  return outcome.attempts === 1 ? "🟩" : "🟨";
}

function buildShareText(dayNumber: number, outcomes: (PuzzleOutcome | null)[], streak: number) {
  const grid = outcomes.map(squareFor).join("");
  const score = outcomes.filter((o) => o?.solved).length;
  const streakPart = streak > 1 ? ` · ${streak}-day streak` : "";
  return `Whizard Daily #${dayNumber}\n${grid} ${score}/5${streakPart}\nPlay today's: ${location.origin}/daily`;
}

export function DailyPage() {
  const toast = useToast();
  const [daily, setDaily] = useState<DailyPayload | null>(null);
  const [saved, setSaved] = useState<SavedDaily | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [wrongPicks, setWrongPicks] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [shaking, setShaking] = useState(false);
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [startingRoom, setStartingRoom] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/daily")
      .then((res) => {
        if (!res.ok) throw new Error("Could not load today's challenge.");
        return res.json() as Promise<DailyPayload>;
      })
      .then((data) => {
        if (!active) return;
        setDaily(data);
        setSaved(loadSaved(data.date));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load today's challenge.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentIndex = saved ? saved.outcomes.findIndex((o) => o === null) : -1;
  const finished = saved !== null && currentIndex === -1;
  const puzzle = daily && currentIndex >= 0 ? daily.puzzles[currentIndex]! : null;

  const recordOutcome = (index: number, outcome: PuzzleOutcome) => {
    if (!saved || !daily) return;
    const nextOutcomes = saved.outcomes.map((o, i) => (i === index ? outcome : o));
    const nowDone = nextOutcomes.every((o) => o !== null);
    let streak = saved.streak;
    let bestStreak = saved.bestStreak;
    let lastCompletedDate = saved.lastCompletedDate;
    if (nowDone && lastCompletedDate !== daily.date) {
      streak = lastCompletedDate === yesterdayOf(daily.date) ? streak + 1 : 1;
      bestStreak = Math.max(bestStreak, streak);
      lastCompletedDate = daily.date;
      play("fanfare");
    }
    const next: SavedDaily = {
      date: daily.date,
      outcomes: nextOutcomes,
      streak,
      bestStreak,
      lastCompletedDate,
    };
    setSaved(next);
    saveDaily(next);
    setTries(0);
    setWrongPicks([]);
    setTyped("");
  };

  const submitGuess = async (guess: string, giveUp = false) => {
    if (!daily || !puzzle || checking) return;
    const trimmed = guess.trim();
    if (!giveUp && !trimmed) return;
    const attempt = tries + 1;
    setChecking(true);
    try {
      const res = await fetch("/api/daily/guess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: daily.date,
          index: puzzle.index,
          guess: trimmed,
          attempt,
          giveUp,
        }),
      });
      if (!res.ok) throw new Error("Could not check your answer.");
      const data = (await res.json()) as {
        correct: boolean;
        done: boolean;
        answer?: string;
        explain?: string;
      };
      if (data.correct) {
        play("correct");
        recordOutcome(puzzle.index, {
          solved: true,
          attempts: attempt,
          answer: data.answer ?? trimmed,
          explain: data.explain ?? "",
        });
      } else if (data.done) {
        play("wrong");
        recordOutcome(puzzle.index, {
          solved: false,
          attempts: attempt,
          answer: data.answer ?? "",
          explain: data.explain ?? "",
        });
      } else {
        play("wrong");
        setTries(attempt);
        setWrongPicks((prev) => [...prev, trimmed]);
        setShaking(true);
        setTimeout(() => setShaking(false), 380);
      }
    } catch {
      toast.show({ title: "Could not check your answer. Try again.", status: "error" });
    } finally {
      setChecking(false);
    }
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submitGuess(typed);
  };

  const shareText =
    daily && saved ? buildShareText(daily.dayNumber, saved.outcomes, saved.streak) : "";

  const copyResult = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      play("pop");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.show({ title: "Couldn’t copy to clipboard.", status: "error" });
    }
  };

  const challengeFriends = () => {
    if (startingRoom) return;
    setStartingRoom(true);
    startRoom(undefined, "emoji-decoder").catch(() => {
      setStartingRoom(false);
      toast.show({ title: "Couldn’t open a room right now.", status: "error" });
    });
  };

  const solvedCount = saved ? saved.outcomes.filter((o) => o?.solved).length : 0;

  return (
    <TopLayout active="daily" className="daily-page">
      <div className="daily-shell">
        <header className="daily-head">
          <span className="pill pill-glow">
            <Icon name="bolt" size={14} />
            {daily ? `Daily Challenge #${daily.dayNumber}` : "Daily Challenge"}
          </span>
          <h1 className="daily-title">Crack today’s 5 Emoji Puzzles</h1>
          <p className="daily-sub">
            Same five puzzles for everyone today. Keep your streak alive and drop your grid in the
            group chat.
          </p>
          {saved && saved.streak > 0 && (
            <div className="daily-streak-row">
              <span className="daily-streak-pill">
                <Icon name="bolt" size={14} />
                {saved.streak}-day streak
              </span>
              {saved.bestStreak > saved.streak && (
                <span className="daily-best">Best: {saved.bestStreak}</span>
              )}
            </div>
          )}
        </header>

        {saved && (
          <ol className="daily-dots" aria-label="Today's progress">
            {saved.outcomes.map((o, i) => {
              const state = !o
                ? i === currentIndex
                  ? "now"
                  : "todo"
                : o.solved
                  ? o.attempts === 1
                    ? "first"
                    : "second"
                  : "miss";
              return (
                <li
                  key={i}
                  className={`daily-dot ${state}`}
                  aria-label={`Puzzle ${i + 1}: ${state}`}
                >
                  {i + 1}
                </li>
              );
            })}
          </ol>
        )}

        {loading && (
          <div className="panel daily-card">
            <p className="muted center">Loading today’s puzzles…</p>
          </div>
        )}

        {error && (
          <div className="panel daily-card">
            <p className="error center" role="alert">
              {error}
            </p>
          </div>
        )}

        {!loading && !error && puzzle && (
          <section className={`panel daily-card${shaking ? " shake" : ""}`} aria-live="polite">
            <div className="daily-meta">
              <span className="daily-cat">{puzzle.category}</span>
              <span className="daily-tries">
                {puzzle.maxTries - tries} {puzzle.maxTries - tries === 1 ? "try" : "tries"} left
              </span>
            </div>

            <p className="daily-emojis" aria-label="Emoji clue">
              {puzzle.emojis}
            </p>

            {puzzle.choices ? (
              <div className="daily-choices">
                {puzzle.choices.map((choice) => {
                  const tried = wrongPicks.includes(choice);
                  return (
                    <button
                      key={choice}
                      type="button"
                      className={`play-tile daily-choice${tried ? " wrong" : ""}`}
                      disabled={checking || tried}
                      onClick={() => void submitGuess(choice)}
                    >
                      {choice}
                    </button>
                  );
                })}
              </div>
            ) : (
              <form className="daily-form" onSubmit={onFormSubmit}>
                <p className="daily-shape" aria-label="Letter count hint">
                  {puzzle.shape}
                </p>
                <div className="daily-input-row">
                  <input
                    className="daily-input"
                    type="text"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder="Type the phrase…"
                    autoComplete="off"
                    autoFocus
                    disabled={checking}
                  />
                  <button
                    type="submit"
                    className="btn btn-gold"
                    disabled={checking || !typed.trim()}
                  >
                    Guess
                  </button>
                </div>
                {wrongPicks.length > 0 && (
                  <p className="daily-wrongs">
                    Not quite:{" "}
                    {wrongPicks.map((w, i) => (
                      <s key={i} className="daily-wrong-word">
                        {w}
                      </s>
                    ))}
                  </p>
                )}
                <button
                  type="button"
                  className="btn-link daily-giveup"
                  disabled={checking}
                  onClick={() => void submitGuess("", true)}
                >
                  Skip &amp; reveal answer
                </button>
              </form>
            )}
          </section>
        )}

        {!loading && !error && finished && daily && saved && (
          <section className="panel daily-card daily-done">
            <p className="daily-grid" aria-label={`Result grid: ${solvedCount} out of 5`}>
              {saved.outcomes.map(squareFor).join(" ")}
            </p>
            <h2 className="daily-score">
              {solvedCount} / 5{" "}
              {solvedCount === 5 ? "Flawless!" : solvedCount >= 3 ? "Nice run!" : "Tough set!"}
            </h2>
            <p className="muted center">Come back tomorrow for a fresh set of five.</p>

            <div className="daily-share-actions">
              <button type="button" className="btn btn-gold" onClick={() => void copyResult()}>
                <Icon name="share" size={18} />
                {copied ? "Copied grid!" : "Copy Result Grid"}
              </button>
              <a
                className="btn"
                href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Share on WhatsApp
              </a>
              <button
                type="button"
                className="btn"
                disabled={startingRoom}
                onClick={challengeFriends}
              >
                <Icon name="users" size={18} />
                {startingRoom ? "Opening room…" : "Play Emoji Decoder with Friends"}
              </button>
            </div>

            <ol className="daily-recap">
              {daily.puzzles.map((p, i) => {
                const o = saved.outcomes[i];
                return (
                  <li key={p.index} className="daily-recap-row">
                    <span className="daily-recap-sq">{squareFor(o ?? null)}</span>
                    <span className="daily-recap-emoji">{p.emojis}</span>
                    <div className="daily-recap-text">
                      <strong>{o?.answer}</strong>
                      {o?.explain && <span className="dim small">{o.explain}</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
      </div>
    </TopLayout>
  );
}
