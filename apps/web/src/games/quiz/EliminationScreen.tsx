import {
  type EliminationStage,
  type EliminationView,
  type QuizReviewItem,
} from "@whizard/game-core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RoomClient, RoomSnapshot } from "../../roomClient";
import { play } from "../../sounds";
import { topicName, topicStyle } from "../../topics";
import { GeneratingArt } from "../../ui/GeneratingArt";
import { useServerNow } from "../../useServerNow";
import {
  Board,
  Cut,
  Done as SharedDone,
  EliminationFrame,
  eliminationRows,
  FinalIntro,
  Watching,
  type EliminationContext,
} from "../elimination/parts";
import {
  PlayFaces,
  PlayTimer,
  Staged,
  timerMs,
  CountdownNumber,
  PickVerdict,
  useVerdictSound,
} from "../play";
import { Choices, RevealedChoices } from "./QuizScreen";
import { parseQuizSettings } from "./QuizSettingsPanel";
import { ReportQuestion } from "./ReportQuestion";

type Stage<K extends EliminationStage["kind"]> = Extract<EliminationStage, { kind: K }>;

interface Props {
  view: EliminationView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

interface Context extends Props, Omit<EliminationContext, "view"> {
  categoryId: string | null;
  categoryName: string;
}

/** Elimination: everyone on the same question, knock-outs between rounds, then a final. */
export function EliminationScreen(props: Props) {
  const { view, room } = props;
  const settings = parseQuizSettings(room.game.settings);
  const categoryName = settings ? topicName(settings.category) : "Quiz";
  const style = settings ? topicStyle(settings.category) : null;
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const context: Context = {
    ...props,
    categoryId: settings?.category ?? null,
    categoryName,
    avatarOf: (id) => avatars.get(id) ?? null,
    title: `${categoryName} Quiz`,
    noun: "Question",
    art: style?.art ?? "/art/games/quiz.webp",
    colors: style?.colors ?? ["#ff8c1a", "#4a1530"],
  };
  const { stage } = view;
  switch (stage.kind) {
    case "question":
      return <Question key={`q${stage.index}`} context={context} stage={stage} />;
    case "reveal":
      return <Reveal key={`r${stage.index}`} context={context} stage={stage} />;
    case "cut":
      return <Cut key={`c${stage.round}`} context={context} stage={stage} />;
    case "final":
      return <FinalIntro context={context} stage={stage} />;
    case "done":
      return <Done context={context} stage={stage} />;
  }
}

function Question({ context, stage }: { context: Context; stage: Stage<"question"> }) {
  const { view, client } = context;
  const now = useServerNow(client.serverNow);
  const [visible, setVisible] = useState(() => client.serverNow() >= stage.startsAt);
  const shownAt = useRef<number | null>(null);
  const [picked, setPicked] = useState<number | null>(stage.myChoice);
  const countdown = Math.max(1, Math.ceil((stage.startsAt - now) / 1000));
  const remaining = Math.max(0, stage.deadline - now);
  const secondsLeft = Math.ceil(remaining / 1000);

  useEffect(() => {
    if (!visible) play("tick");
  }, [visible, countdown]);
  useEffect(() => {
    if (stage.playing && picked === null && visible && secondsLeft > 0 && secondsLeft <= 5) {
      play("hurry");
    }
  }, [stage.playing, picked, visible, secondsLeft]);
  useEffect(() => {
    if (visible) {
      shownAt.current ??= performance.now();
      return;
    }
    const timer = setTimeout(
      () => setVisible(true),
      Math.max(0, stage.startsAt - client.serverNow()),
    );
    return () => clearTimeout(timer);
  }, [visible, stage.startsAt, client]);

  useVerdictSound(`quiz:${stage.index}`, stage.playing ? stage.myCorrect : null);

  if (!visible) {
    const topic = context.categoryId ? topicStyle(context.categoryId) : null;
    return (
      <EliminationFrame context={context}>
        <div className="countdown" aria-live="polite">
          {topic ? (
            // As in Classic and Speed: the topic "generates" through the countdown.
            <GeneratingArt
              className="countdown-art"
              src={topic.art}
              colors={[topic.colors[0], "#8b24fd", "#4a8dff", topic.colors[0], "#b05bff"]}
              background={topic.colors[1]}
              reveal={countdown <= 1}
            />
          ) : (
            <img src="/art/mascot/run.webp" alt="" width={441} height={480} />
          )}
          <p className="countdown-label">Get ready</p>
          <CountdownNumber value={countdown} />
          <span className="pill pill-glow">Elimination · {context.categoryName}</span>
        </div>
      </EliminationFrame>
    );
  }

  const judged = picked === stage.myChoice ? stage.myCorrect : null;
  const pick = (choice: number) => {
    if (picked !== null || !stage.playing) return;
    setPicked(choice);
    client.act({
      type: "answer",
      index: stage.index,
      choice,
      clientElapsedMs: elapsedSince(shownAt.current),
    });
  };
  return (
    <QuizKnockout
      context={context}
      timer={<PlayTimer ms={timerMs(remaining)} low={remaining / view.timeLimitMs < 0.25} />}
    >
      <h2 className="prompt">{stage.prompt}</h2>
      <Choices
        choices={stage.choices}
        picked={picked}
        pickedCorrect={judged}
        disabled={picked !== null || !stage.playing}
        onPick={pick}
      />
      {stage.playing && picked !== null && (
        <p className="quiz-note" role="status">
          {judged === null ? (
            "Locked in"
          ) : (
            <PickVerdict correct={judged}>
              {stage.answeredCount} of {stage.aliveCount} answered
            </PickVerdict>
          )}
        </p>
      )}
    </QuizKnockout>
  );
}

/** The quiz's Elimination screens: the frame, the clock, the topic, and the board beside. */
function QuizKnockout({
  context,
  timer,
  children,
}: {
  context: Context;
  timer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <EliminationFrame context={context}>
      <div className="game-layout staged">
        <div className="game-main play-main play-column quiz-main">
          {timer}
          <Watching view={context.view} />
          <p className="play-task quiz-topic">{context.categoryName}</p>
          <Staged wide aside={<Board context={context} />}>
            {children}
          </Staged>
          <PlayFaces faces={eliminationRows(context)} playerId={context.playerId} />
        </div>
      </div>
    </EliminationFrame>
  );
}

function Reveal({ context, stage }: { context: Context; stage: Stage<"reveal"> }) {
  useVerdictSound(`quiz:${stage.index}`, stage.playing ? stage.correct : null);
  const verdict = !stage.playing
    ? `The answer: ${stage.choices[stage.correctChoice]}`
    : stage.myChoice === null
      ? "Time’s up"
      : stage.correct
        ? "Correct"
        : "Wrong";
  return (
    <QuizKnockout context={context}>
      <h2 className="prompt">{stage.prompt}</h2>
      <RevealedChoices
        choices={stage.choices}
        correct={stage.correctChoice}
        mine={stage.myChoice}
      />
      <p className={`verdict ${stage.correct || !stage.playing ? "good" : "bad"}`} role="status">
        {verdict}
        {stage.points > 0 && <span className="points">+{stage.points}</span>}
      </p>
    </QuizKnockout>
  );
}

function Done({ context, stage }: { context: Context; stage: Stage<"done"> }) {
  return (
    <SharedDone context={context} stage={stage}>
      {stage.review.length > 0 && <Review review={stage.review} />}
    </SharedDone>
  );
}

function Review({ review }: { review: QuizReviewItem[] }) {
  return (
    <section className="panel review-panel" aria-labelledby="review-title">
      <h2 className="section-title" id="review-title">
        Your answers
      </h2>
      <ol className="review">
        {review.map((item) => (
          <li key={item.index}>
            <p className="q">
              {item.index + 1}. {item.prompt}
            </p>
            {!item.correct && (
              <p className="line bad">
                ✗ {item.myChoice === null ? "No answer" : item.choices[item.myChoice]}
              </p>
            )}
            <p className="line good">✓ {item.choices[item.correctChoice]}</p>
            {item.explanation && <p className="explanation">{item.explanation}</p>}
            <ReportQuestion questionId={item.questionId} />
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Milliseconds since a `performance.now()` reading, or 0 if there isn’t one yet. */
function elapsedSince(start: number | null): number {
  return start === null ? 0 : Math.round(performance.now() - start);
}
