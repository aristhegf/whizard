import type {
  WouldYouRatherSide,
  WouldYouRatherStage,
  WouldYouRatherView,
} from "@whizard/game-core";
import { useEffect, useState, type ReactNode } from "react";
import { AddFromGame } from "../../FriendsScreen";
import { CATALOG } from "../../catalog";
import { formatPoints } from "../../matchInfo";
import type { RoomClient, RoomSnapshot } from "../../roomClient";
import { buildCard } from "../../share/outcomes";
import { useShareResults } from "../../share/ShareResults";
import { play } from "../../sounds";
import { useServerNow } from "../../useServerNow";
import { Avatar } from "../../ui/Avatar";
import { Brand } from "../../ui/Chrome";
import { NextGameButton, WaitingForNextGame } from "../../ui/gameQueue";
import { Icon } from "../../ui/Icon";
import { Podium } from "../../ui/Podium";
import { Voters } from "../mostLikelyTo/MostLikelyToScreen";
import {
  CountdownNumber,
  PlayBoard,
  PlayFrame,
  PlayScreen,
  PlayTimer,
  rowsFrom,
  Staged,
  timerMs,
  type Face,
} from "../play";
import { wyrPackName } from "./WouldYouRatherSettingsRows";

interface Props {
  view: WouldYouRatherView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

type CountdownStage = Extract<WouldYouRatherStage, { kind: "countdown" }>;
type VoteStage = Extract<WouldYouRatherStage, { kind: "vote" }>;
type RevealStage = Extract<WouldYouRatherStage, { kind: "reveal" }>;

const NAME = "Would You Rather";
const ART = "/art/games/most-likely-to.webp";

export function WouldYouRatherScreen(props: Props) {
  const { view } = props;
  switch (view.stage.kind) {
    case "done":
      return <Results {...props} />;
    case "countdown":
      return <Countdown {...props} stage={view.stage} />;
    case "vote":
      return <Vote key={`v${view.stage.round}`} {...props} stage={view.stage} />;
    case "reveal":
      return <Reveal key={`r${view.stage.round}`} {...props} stage={view.stage} />;
  }
}

const rowsOf = ({ view, room }: Props): Face[] => {
  const top = Math.max(1, ...view.standings.map((s) => s.points));
  return rowsFrom(view.standings, room, (s) => formatPoints(s.points)).map((row, i) => ({
    ...row,
    bar: view.standings[i]!.points / top,
  }));
};

function LiveBoard(props: Props) {
  const scored = props.view.standings.some((s) => s.points > 0);
  return <PlayBoard rows={rowsOf(props)} playerId={props.playerId} medals={scored} />;
}

const roundLabel = (round: number, rounds: number) => (
  <>
    Round <b>{round + 1}</b> of {rounds}
  </>
);

function usePeople({ room, view, playerId }: Props) {
  const avatars = new Map(room.players.map((p) => [p.id, p.avatar]));
  const names = new Map(view.standings.map((s) => [s.playerId, s.nickname]));
  return {
    avatarOf: (id: string) => avatars.get(id) ?? null,
    nameOf: (id: string) => (id === playerId ? "You" : (names.get(id) ?? "")),
  };
}

function Countdown(props: Props & { stage: CountdownStage }) {
  const { client, stage } = props;
  const now = useServerNow(client.serverNow);
  const count = Math.max(1, Math.ceil((stage.startsAt - now) / 1000));
  useEffect(() => play("tick"), [count]);
  return (
    <PlayFrame
      game="would-you-rather"
      label={roundLabel(stage.round, props.view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
    >
      <div className="countdown" aria-live="polite">
        <img className="countdown-game-art" src={ART} alt="" />
        <p className="countdown-label">Get ready</p>
        <CountdownNumber value={count} />
        <span className="pill pill-glow">{NAME}</span>
      </div>
    </PlayFrame>
  );
}

function Vote(props: Props & { stage: VoteStage }) {
  const { view, client, stage } = props;
  const now = useServerNow(client.serverNow);
  const { avatarOf } = usePeople(props);
  const [picked, setPicked] = useState<WouldYouRatherSide | null>(view.myVote);
  const mine = view.myVote ?? picked;
  const remaining = Math.max(0, stage.deadline - now);
  const locked = !view.canVote || mine !== null || remaining === 0;

  useEffect(() => play("go"), []);

  const pick = (side: WouldYouRatherSide) => {
    if (locked) return;
    setPicked(side);
    play("place");
    client.act({ type: "vote", side });
  };

  const votedSet = new Set(stage.voted);
  return (
    <PlayScreen
      game="would-you-rather"
      label={roundLabel(stage.round, view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="wyr-main"
    >
      <PlayTimer
        ms={timerMs(remaining)}
        totalMs={stage.deadline - stage.startsAt}
        low={remaining / Math.max(1, stage.deadline - stage.startsAt) < 0.25}
      />
      <Staged aside={<LiveBoard {...props} />}>
        <p className="wyr-lead">Would you rather…</p>
        <div className="wyr-arena">
          <button
            type="button"
            className={`wyr-card wyr-a${mine === "a" ? " picked" : ""}${mine === "b" ? " dim" : ""}`}
            aria-pressed={mine === "a"}
            disabled={locked && mine !== "a"}
            onClick={() => pick("a")}
          >
            <span className="wyr-tag">A</span>
            <span className="wyr-text">{stage.prompt.a}</span>
          </button>

          <span className="wyr-vs" aria-hidden="true">
            OR
          </span>

          <button
            type="button"
            className={`wyr-card wyr-b${mine === "b" ? " picked" : ""}${mine === "a" ? " dim" : ""}`}
            aria-pressed={mine === "b"}
            disabled={locked && mine !== "b"}
            onClick={() => pick("b")}
          >
            <span className="wyr-tag">B</span>
            <span className="wyr-text">{stage.prompt.b}</span>
          </button>
        </div>

        <p className="wyr-progress" role="status">
          {mine
            ? `Locked in! Waiting for ${Math.max(0, stage.voters - stage.voted.length)} more…`
            : `${stage.voted.length} of ${stage.voters} picked`}
        </p>

        <ul className="wyr-voted" aria-label={`${stage.voted.length} of ${stage.voters} voted`}>
          {view.standings
            .filter((s) => !s.left)
            .map((s) => (
              <li key={s.playerId} className={votedSet.has(s.playerId) ? "" : "wait"}>
                <Avatar id={avatarOf(s.playerId)} name={s.nickname} size={32} />
              </li>
            ))}
        </ul>
      </Staged>
    </PlayScreen>
  );
}

function Reveal(props: Props & { stage: RevealStage }) {
  const { view, stage } = props;
  const people = usePeople(props);

  useEffect(() => {
    if (view.myPoints && view.myPoints > 0) play("correct");
    else play("tick");
  }, [view.myPoints]);

  const verdict =
    stage.majority === "tie"
      ? `50 / 50 Split Mind! +${stage.pointsAwarded} pts for everyone`
      : view.myPoints && view.myPoints > 0
        ? `You read the room! +${view.myPoints} pts`
        : stage.majority === null
          ? "Nobody voted this round"
          : "Outvoted this round!";

  return (
    <PlayScreen
      game="would-you-rather"
      label={roundLabel(stage.round, view.rounds)}
      latency={props.latency}
      onQuit={props.onQuit}
      className="wyr-main"
    >
      <Staged aside={<LiveBoard {...props} />}>
        <p className="wyr-verdict" role="status">
          {verdict}
        </p>

        <div className="wyr-split-bar" aria-label={`${stage.percentA}% vs ${stage.percentB}%`}>
          <div className="wyr-bar-a" style={{ width: `${stage.percentA}%` }}>
            {stage.percentA >= 15 ? `${stage.percentA}%` : ""}
          </div>
          <div className="wyr-bar-b" style={{ width: `${stage.percentB}%` }}>
            {stage.percentB >= 15 ? `${stage.percentB}%` : ""}
          </div>
        </div>

        <div className="wyr-arena reveal">
          <div
            className={`wyr-card wyr-a${stage.majority === "a" || stage.majority === "tie" ? " winner" : ""}${view.myVote === "a" ? " picked" : ""}`}
          >
            <div className="wyr-rev-head">
              <span className="wyr-tag">A</span>
              <strong className="wyr-pct">{stage.percentA}%</strong>
            </div>
            <span className="wyr-text">{stage.prompt.a}</span>
            <span className="wyr-count">
              {stage.countA} {stage.countA === 1 ? "vote" : "votes"}
            </span>
            {stage.votersA && stage.votersA.length > 0 && (
              <Voters ids={stage.votersA} size={28} people={people} label="Picked A" />
            )}
          </div>

          <div
            className={`wyr-card wyr-b${stage.majority === "b" || stage.majority === "tie" ? " winner" : ""}${view.myVote === "b" ? " picked" : ""}`}
          >
            <div className="wyr-rev-head">
              <span className="wyr-tag">B</span>
              <strong className="wyr-pct">{stage.percentB}%</strong>
            </div>
            <span className="wyr-text">{stage.prompt.b}</span>
            <span className="wyr-count">
              {stage.countB} {stage.countB === 1 ? "vote" : "votes"}
            </span>
            {stage.votersB && stage.votersB.length > 0 && (
              <Voters ids={stage.votersB} size={28} people={people} label="Picked B" />
            )}
          </div>
        </div>
      </Staged>
    </PlayScreen>
  );
}

function Results(props: Props) {
  const { view, client, room, playerId, isHost, onQuit } = props;
  const entry = CATALOG.find((g) => g.id === "would-you-rather");
  const { avatarOf } = usePeople(props);

  useEffect(() => play("fanfare"), []);

  const rows = view.standings
    .filter((s) => !s.left)
    .map((s) => ({
      playerId: s.playerId,
      nickname: s.nickname,
      avatar: avatarOf(s.playerId),
      value: s.points,
      label: formatPoints(s.points),
    }));

  const me = view.me;
  const card = buildCard({
    title: NAME,
    subtitle: wyrPackName(view.pack),
    art: entry?.art ?? ART,
    colors: entry?.colors ?? ["#ff4f8b", "#3a1060"],
    rows,
    me: playerId,
    score: { value: String(me?.points ?? 0), unit: "points" },
    correct: null,
    items: view.history.length,
    facts: [
      { icon: "layers", value: wyrPackName(view.pack), label: "Pack" },
      { icon: "users", value: String(view.standings.length), label: "Players" },
    ],
  });
  const share = useShareResults(
    card,
    `We just played Would You Rather on Whizard! I scored ${me?.points ?? 0} pts.`,
  );

  const podiumRows = view.standings.slice(0, 3).map((s) => ({
    playerId: s.playerId,
    nickname: s.nickname,
    avatar: avatarOf(s.playerId),
    rank: s.rank,
    label: formatPoints(s.points),
  }));
  const usernames = room.players
    .filter((p) => p.id !== playerId && p.username)
    .map((p) => p.username!);

  return (
    <div className="results">
      <header className="results-bar">
        <Brand />
        <span className="bar-end">
          <button className="btn bar-pill" onClick={share.open}>
            <Icon name="share" size={20} />
            <span>Share</span>
          </button>
          <button className="btn bar-pill" onClick={onQuit}>
            <Icon name="home" size={20} />
            <span>Home</span>
          </button>
        </span>
      </header>

      <div className="results-layout">
        <section className="results-main">
          <div className="results-head">
            <h2 className="display results-title">{NAME} Results</h2>
            <span className="pill">
              <Icon name="users" size={18} />
              {wyrPackName(view.pack)}
            </span>
          </div>

          <Podium entries={podiumRows} avatarOf={avatarOf} />

          {isHost ? (
            <div className="results-actions">
              <button className="btn btn-primary" onClick={() => client.startGame()}>
                <Icon name="play" size={20} fill />
                Play Again
              </button>
              <NextGameButton />
              <button className="btn" onClick={() => client.backToLobby()}>
                <Icon name="games" size={22} />
                Change Settings
              </button>
            </div>
          ) : (
            <WaitingForNextGame />
          )}

          {view.history.length > 0 && (
            <section className="panel wyr-recap" aria-label="Round recap">
              <h3 className="section-title">How the room split</h3>
              <ol className="wyr-recap-list">
                {view.history.map((r) => (
                  <li key={r.round} className="wyr-recap-row">
                    <span className="wyr-recap-pct a">{r.percentA}%</span>
                    <div className="wyr-recap-mid">
                      <span>{r.prompt.a}</span>
                      <em className="dim small">vs</em>
                      <span>{r.prompt.b}</span>
                    </div>
                    <span className="wyr-recap-pct b">{r.percentB}%</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </section>

        <aside className="panel rankings" aria-labelledby="rankings-title">
          <h2 className="rankings-title" id="rankings-title">
            <Icon name="trophy" size={24} />
            Final Rankings
          </h2>
          <ol className="board">
            {view.standings.map((s) => (
              <li
                key={s.playerId}
                className={[
                  s.rank === 1 && !s.left ? "first" : "",
                  s.playerId === playerId ? "me" : "",
                  s.left ? "gone" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className={`rank rank-${s.rank}`}>{s.rank}</span>
                <Avatar id={avatarOf(s.playerId)} name={s.nickname} size={40} />
                <span className="name">{s.nickname}</span>
                <span className="pts">{formatPoints(s.points)}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>

      <AddFromGame usernames={usernames} />
      {share.dialog}
    </div>
  );
}
