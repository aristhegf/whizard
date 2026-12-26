import type { LeaderboardEntry } from "@whizard/protocol";
import { useAccount } from "../account";
import { fetchCommunityStats } from "../api";
import { Avatar } from "../ui/Avatar";
import { CreateRoomButton, TopLayout } from "../ui/Chrome";
import { useLoaded } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Loading } from "../ui/Loading";
import { winsLabel } from "./communityStats";

/** The first three stand on blocks; everyone after them is a row in the tray underneath. */
const PODIUM = 3;

const loadStats = () => fetchCommunityStats();

/** The public leaderboard: who has won the most games with friends. In the room screen's look. */
export function LeaderboardPage() {
  const { data: stats, error, reload } = useLoaded(loadStats);
  const account = useAccount();
  const me = account.status === "ready" ? account.user?.username : undefined;
  const leaders = stats?.leaderboard;

  return (
    <TopLayout active="leaderboard" className="leaderboard-page">
      <div className="leaderboard">
        <header className="leaderboard-head">
          <h1 className="leaderboard-title">
            <span>Leader</span>
            <span className="gold">board</span>
          </h1>
          <p className="leaderboard-sub">Most wins in games with friends</p>
        </header>

        {error && !stats ? (
          <p className="error leaderboard-note" role="alert">
            Couldn’t load the leaderboard. {error}{" "}
            <button className="btn-link" onClick={reload}>
              Try again
            </button>
          </p>
        ) : !leaders ? (
          <Loading label="Loading the leaderboard" className="leaderboard-note" />
        ) : leaders.length === 0 ? (
          <div className="leaderboard-note leaderboard-empty">
            <p>
              No one’s here yet. Signed-in players appear when they win games with friends, so the
              top spot is free.
            </p>
            <CreateRoomButton className="btn btn-gold" />
          </div>
        ) : (
          <Standings leaders={leaders} me={me} />
        )}
      </div>
    </TopLayout>
  );
}

function Standings({ leaders, me }: { leaders: LeaderboardEntry[]; me: string | undefined }) {
  const rest = leaders.slice(PODIUM);
  return (
    <>
      {/* First, second, third in the page; the styles stand first in the middle. */}
      <ol className="lb-podium" aria-label="Top three">
        {leaders.slice(0, PODIUM).map((leader, i) => (
          <li key={leader.username} className={`lb-place lb-place-${i + 1}`}>
            {i === 0 && <Icon name="crown" size={44} fill className="lb-crown" />}
            <Avatar id={leader.avatar} name={leader.username} size={i === 0 ? 112 : 84} />
            <Name leader={leader} me={me} />
            <span className="lb-block">
              <span className="lb-block-rank">{i + 1}</span>
              <span className="lb-block-wins">{winsLabel(leader.wins)}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="lb-tray">
        {rest.length > 0 ? (
          <ol className="lb-rows" start={PODIUM + 1} aria-label="Everyone else">
            {rest.map((leader, i) => (
              <li
                key={leader.username}
                className={leader.username === me ? "lb-row is-me" : "lb-row"}
              >
                <span className="lb-rank">{PODIUM + 1 + i}</span>
                <Avatar id={leader.avatar} name={leader.username} size={44} />
                <Name leader={leader} me={me} />
                <span className="lb-wins">{winsLabel(leader.wins)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="lb-tray-note">Win a game with friends to join them.</p>
        )}
      </div>
    </>
  );
}

function Name({ leader, me }: { leader: LeaderboardEntry; me: string | undefined }) {
  return (
    <span className="lb-name">
      <span className="lb-name-text">{leader.displayName}</span>
      {leader.username === me && <span className="lb-you">You</span>}
    </span>
  );
}
