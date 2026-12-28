import {
  LEVEL_NAMES,
  TYPED_ANSWER_MAX_LENGTH,
  normalizeAnswer,
  sayWhatClueSummary,
  sayWhatTypeName,
  type RebusClue,
  type RebusToken,
  type SayWhatPuzzleView,
  type SayWhatReveal,
} from "@whizard/game-core";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { useErrorShake } from "../../ui/errorShake";
import { Icon } from "../../ui/Icon";
import { Staged } from "../play";

// Say What?'s own parts inside the shared rounds screens (Speed and Elimination): the
// Gibberish or Rebus clue card, the optional "Say it" spoken hint, the reveal and review line.

const HELP: Record<SayWhatPuzzleView["help"], string> = {
  choices: "Pick the phrase",
  letters: "Type the phrase",
  none: "Type the phrase, no help",
};

const speechAvailable = () =>
  typeof window !== "undefined" &&
  "speechSynthesis" in window &&
  typeof SpeechSynthesisUtterance !== "undefined";

function speakClue(text: string) {
  if (!speechAvailable()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.15;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis failures on restricted browsers.
  }
}

function RebusPiece({ token }: { token: RebusToken }) {
  const classes = [
    "rebus-token",
    token.size ? `size-${token.size}` : "size-md",
    token.color ? `color-${token.color}` : "",
    token.strike ? "is-strike" : "",
    token.box ? "is-box" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const style: CSSProperties | undefined = token.rotate
    ? { transform: `rotate(${token.rotate}deg)` }
    : undefined;
  const text = token.reverse ? [...token.text].reverse().join("") : token.text;
  return (
    <span className={classes} style={style}>
      {text}
    </span>
  );
}

function RebusVisual({ clue, revealed = false }: { clue: RebusClue; revealed?: boolean }) {
  const label = `Rebus clue: ${sayWhatClueSummary({ type: "rebus", clue })}`;
  return (
    <div
      className={`saywhat-card saywhat-rebus layout-${clue.layout}${revealed ? " revealed" : ""}`}
      role="img"
      aria-label={label}
    >
      {clue.layout === "stack" && (
        <div className={`rebus-stack${clue.divider ? " has-divider" : ""}`}>
          {clue.items.map((item, i) => (
            <div key={i} className="rebus-stack-row">
              {clue.divider && i > 0 && <span className="rebus-divider" aria-hidden="true" />}
              <RebusPiece token={item} />
            </div>
          ))}
        </div>
      )}

      {clue.layout === "repeat" && (
        <div className={`rebus-repeat dir-${clue.direction ?? "row"}`}>
          {Array.from({ length: clue.count }, (_, i) => (
            <span key={i} className="rebus-token size-md">
              {clue.text}
            </span>
          ))}
        </div>
      )}

      {clue.layout === "vertical" && (
        <div className={`rebus-vertical dir-${clue.direction ?? "down"}`}>
          <span className="rebus-arrow" aria-hidden="true">
            {clue.direction === "up" ? "↑" : "↓"}
          </span>
          <span className="rebus-vertical-word">
            {[...clue.text].map((ch, i) => (
              <span key={i} className="rebus-vletter">
                {ch}
              </span>
            ))}
          </span>
        </div>
      )}

      {clue.layout === "scramble" && (
        <div className="rebus-scramble">
          {clue.letters
            .replace(/\s+/g, "")
            .split("")
            .map((ch, i) => (
              <span key={i} className={`rebus-tile tilt-${i % 4}`}>
                {ch}
              </span>
            ))}
        </div>
      )}

      {clue.layout === "row" && (
        <div className={`rebus-row gap-${clue.gap ?? "normal"}`}>
          {clue.items.map((item, i) => (
            <RebusPiece key={i} token={item} />
          ))}
        </div>
      )}

      {clue.layout === "inside" && (
        <div className="rebus-inside">
          <span className="rebus-outer">{clue.left}</span>
          <span className="rebus-inner">{clue.inner}</span>
          <span className="rebus-outer">{clue.right}</span>
        </div>
      )}
    </div>
  );
}

function ClueDisplay({
  puzzle,
  revealed = false,
}: {
  puzzle: { type: "gibberish"; clue: string } | { type: "rebus"; clue: RebusClue };
  revealed?: boolean;
}) {
  if (puzzle.type === "rebus") {
    return <RebusVisual clue={puzzle.clue} revealed={revealed} />;
  }
  return (
    <div className={`saywhat-card saywhat-gibberish${revealed ? " revealed" : ""}`}>
      <p className="gibberish-text">“{puzzle.clue}”</p>
      {!revealed && <span className="gibberish-tip">Say it out loud quickly</span>}
    </div>
  );
}

/** Medium's help: one box per letter, a gap between words. */
function LetterCount({ words, typed }: { words: number[]; typed: string }) {
  const letters = [...normalizeAnswer(typed).replace(/ /g, "")];
  let at = 0;
  return (
    <div
      className="emoji-letters"
      aria-label={`${words.length === 1 ? "One word" : `${words.length} words`}: ${words.join(", ")} letters`}
    >
      {words.map((count, w) => (
        <span key={w} className="emoji-word" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => {
            const letter = letters[at++];
            return (
              <span key={i} className={`emoji-box${letter ? " filled" : ""}`}>
                {letter ?? ""}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

export function SayWhatPuzzle({
  puzzle,
  tried,
  triesLeft,
  hintUsed = false,
  onGuess,
  onHint,
  onSkip,
  aside,
}: {
  puzzle: SayWhatPuzzleView;
  tried: string[];
  triesLeft: number;
  hintUsed?: boolean;
  onGuess: (answer: string) => void;
  onHint?: () => void;
  onSkip?: () => void;
  aside?: ReactNode;
}) {
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { ref: field, shake } = useErrorShake<HTMLDivElement>();
  const canSpeak = puzzle.type === "gibberish" && puzzle.canSayIt && speechAvailable();

  useEffect(() => {
    if (tried.length > 0) shake();
  }, [tried.length, shake]);

  useEffect(() => {
    return () => {
      if (speechAvailable()) window.speechSynthesis.cancel();
    };
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = typed.trim();
    if (!text) return;
    if (tried.includes(normalizeAnswer(text))) {
      shake();
      return;
    }
    onGuess(text);
    setTyped("");
    input.current?.focus();
  };

  const sayIt = () => {
    if (puzzle.type !== "gibberish" || !puzzle.canSayIt) return;
    if (!hintUsed) onHint?.();
    speakClue(puzzle.clue);
  };

  return (
    <div className="emoji-puzzle saywhat-puzzle">
      <p className="play-task emoji-kind">
        <b>{sayWhatTypeName(puzzle.type)}</b> · {HELP[puzzle.help]} · {LEVEL_NAMES[puzzle.level]}
      </p>
      <Staged aside={aside}>
        <div className="emoji-board">
          <ClueDisplay puzzle={puzzle} />
          {canSpeak && (
            <div className="saywhat-hint-row">
              <button
                type="button"
                className={`saywhat-say-btn${hintUsed ? " used" : ""}`}
                onClick={sayIt}
              >
                <Icon name="sound" size={18} />
                <span>{hintUsed ? "Say it again" : "Say it (−20% pts)"}</span>
              </button>
            </div>
          )}
          {puzzle.help === "choices" ? (
            <div className="emoji-choices" role="group" aria-label="Answers">
              {puzzle.choices.map((choice) => {
                const wrong = tried.includes(normalizeAnswer(choice));
                return (
                  <button
                    key={choice}
                    type="button"
                    className={`play-tile emoji-choice${wrong ? " wrong" : ""}`}
                    disabled={wrong}
                    onClick={() => onGuess(choice)}
                  >
                    {choice}
                  </button>
                );
              })}
            </div>
          ) : (
            <form className="emoji-guess" onSubmit={submit}>
              {puzzle.help === "letters" && <LetterCount words={puzzle.words} typed={typed} />}
              <label className="sr-only" htmlFor="saywhat-guess">
                Your answer
              </label>
              <div ref={field} className="t-input emoji-field">
                <input
                  ref={input}
                  id="saywhat-guess"
                  value={typed}
                  maxLength={TYPED_ANSWER_MAX_LENGTH}
                  placeholder="What phrase is it?"
                  autoFocus
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  onChange={(event) => setTyped(event.target.value)}
                />
                <button className="btn btn-primary emoji-go" type="submit" disabled={!typed.trim()}>
                  Check
                </button>
              </div>
            </form>
          )}
          <p className="emoji-tries dim small" aria-live="polite">
            {tried.length > 0 && (
              <>
                Not it:{" "}
                {tried.map((t) => (
                  <s key={t}>{t}</s>
                ))}{" "}
                · {triesLeft} {triesLeft === 1 ? "try" : "tries"} left
              </>
            )}
          </p>
        </div>
      </Staged>
      {onSkip && (
        <div className="play-actions">
          <button type="button" className="play-pill" onClick={onSkip}>
            <Icon name="skip" size={20} />
            Give up
          </button>
        </div>
      )}
    </div>
  );
}

/** Knocked out or joined late: the clue card, to follow along. */
export function SayWhatSpectate({
  puzzle,
  aside,
}: {
  puzzle: SayWhatPuzzleView;
  aside?: ReactNode;
}) {
  return (
    <div className="emoji-puzzle saywhat-puzzle">
      <p className="play-task emoji-kind">
        <b>{sayWhatTypeName(puzzle.type)}</b> · {LEVEL_NAMES[puzzle.level]}
      </p>
      <Staged aside={aside}>
        <div className="emoji-board">
          <ClueDisplay puzzle={puzzle} />
        </div>
      </Staged>
    </div>
  );
}

/** Between rounds: the clue card, the answer in gold, and how to read it. */
export function SayWhatRevealView({ reveal, aside }: { reveal: SayWhatReveal; aside?: ReactNode }) {
  return (
    <div className="emoji-puzzle saywhat-puzzle">
      <Staged aside={aside}>
        <div className="emoji-board">
          <ClueDisplay puzzle={reveal} revealed />
          <h2 className="emoji-answer">{reveal.answer}</h2>
          <p className="emoji-how">
            <Icon name="bulb" size={18} />
            <span>{reveal.how}</span>
          </p>
        </div>
      </Staged>
    </div>
  );
}

/** The review's line for a round: "Isle Of View → I love you" or "I / STAND → I understand". */
export const sayWhatReviewLine = (reveal: SayWhatReveal) =>
  `${sayWhatClueSummary(reveal)} → ${reveal.answer}`;
