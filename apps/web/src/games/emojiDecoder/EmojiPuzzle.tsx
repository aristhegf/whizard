import {
  LEVEL_NAMES,
  TYPED_ANSWER_MAX_LENGTH,
  emojiCategoryName,
  normalizeAnswer,
  type EmojiPuzzleView,
  type EmojiReveal,
} from "@whizard/game-core";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useErrorShake } from "../../ui/errorShake";
import { Icon } from "../../ui/Icon";
import { Staged } from "../play";

// Emoji Decoder's own parts inside the shared rounds screens (Speed and Elimination): the
// puzzle, its reveal and its line in the review.

/** What the help is called on the puzzle's top line. */
const HELP: Record<EmojiPuzzleView["help"], string> = {
  choices: "Pick the answer",
  letters: "Type the answer",
  none: "Type the answer, no help",
};

/** The emojis, big, read out to a screen reader one by one. */
function EmojiLine({ emojis, revealed = false }: { emojis: string; revealed?: boolean }) {
  return (
    <p
      className={`emoji-line${revealed ? " revealed" : ""}`}
      role="img"
      aria-label={`Emojis: ${emojis}`}
    >
      {emojis}
    </p>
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

export function EmojiPuzzle({
  puzzle,
  tried,
  triesLeft,
  onGuess,
  onSkip,
  aside,
}: {
  puzzle: EmojiPuzzleView;
  /** Wrong tries so far, as the server keeps them (normalized). */
  tried: string[];
  triesLeft: number;
  onGuess: (answer: string) => void;
  onSkip?: () => void;
  aside?: ReactNode;
}) {
  const [typed, setTyped] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { ref: field, shake } = useErrorShake<HTMLDivElement>();
  useEffect(() => {
    if (tried.length > 0) shake();
  }, [tried.length, shake]);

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

  return (
    <div className="emoji-puzzle">
      <p className="play-task emoji-kind">
        <b>{emojiCategoryName(puzzle.category)}</b> · {HELP[puzzle.help]} ·{" "}
        {LEVEL_NAMES[puzzle.level]}
      </p>
      <Staged aside={aside}>
        <div className="emoji-board">
          <EmojiLine emojis={puzzle.emojis} />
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
              <label className="sr-only" htmlFor="emoji-guess">
                Your answer
              </label>
              <div ref={field} className="t-input emoji-field">
                <input
                  ref={input}
                  id="emoji-guess"
                  value={typed}
                  maxLength={TYPED_ANSWER_MAX_LENGTH}
                  placeholder="What does it say?"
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

/** Knocked out or joined late: the emojis, to follow along. */
export function EmojiSpectate({ puzzle, aside }: { puzzle: EmojiPuzzleView; aside?: ReactNode }) {
  return (
    <div className="emoji-puzzle">
      <p className="play-task emoji-kind">
        <b>{emojiCategoryName(puzzle.category)}</b> · {LEVEL_NAMES[puzzle.level]}
      </p>
      <Staged aside={aside}>
        <div className="emoji-board">
          <EmojiLine emojis={puzzle.emojis} />
        </div>
      </Staged>
    </div>
  );
}

/** Between rounds: the emojis, the answer and how to read it. */
export function EmojiRevealView({ reveal, aside }: { reveal: EmojiReveal; aside?: ReactNode }) {
  return (
    <div className="emoji-puzzle">
      <Staged aside={aside}>
        <div className="emoji-board">
          <EmojiLine emojis={reveal.emojis} revealed />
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

/** The review's line for a round: "🦁👑 The Lion King". */
export const emojiReviewLine = (reveal: EmojiReveal) => `${reveal.emojis} ${reveal.answer}`;
