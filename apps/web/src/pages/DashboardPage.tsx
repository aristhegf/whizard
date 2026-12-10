import { useEffect, useState, type ReactNode } from "react";
import type { MatchRecord, PlayerBank, PlayerStats } from "@whizard/protocol";
import { fetchMatches, fetchStats, useAccount } from "../account";
import { createRoom } from "../api";
import { fetchBanks } from "../banks";
import { CATALOG, isPlayable } from "../catalog";
import { useFavourites } from "../favourites";
import { gameInfo } from "../matchInfo";
import { linkTo, navigate, playerPath, roomPath } from "../router";
import { fetchFriends } from "../social";
import { getAllBankMistakes } from "../storage";
import { isComingSoon } from "../topicTiles";
import { artSrc, useTopics } from "../topics";
import { Avatar } from "../ui/Avatar";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { useLoaded } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { Loading } from "../ui/Loading";
import { ProDialog } from "../ui/ProGate";
import { dotted, roomCount } from "../ui/Study";
import { useToast } from "../ui/toast";

/**
 * `/dashboard`: the player's own corner of Whizard, the first tab of a phone's bottom bar. Who
 * they are and their plan, their streak and record, the games they play most, their friends,
 * their question banks and what's left to review, and the tools: Pro ones (creating a custom quiz,
 * uploading a question paper) locked for a free player, with a prompt to subscribe. Signed out,
 * it sends them to sign in first, and back here after.
 */
export function DashboardPage() {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const toast = useToast();

  const [banks, setBanks] = useState<PlayerBank[] | null>(null);
  const [matches, setMatches] = useState<MatchRecord[] | null>(null);
  const [practicingId, setPracticingId] = useState<string | null>(null);
  const statsLoad = useLoaded(fetchStats);

  // Signed out: straight to signing in, and back here after.
  useEffect(() => {
    if (account.status === "ready" && !user)
      navigate("/account?next=/dashboard", { replace: true });
  }, [account.status, user]);

  useEffect(() => {
    if (!user) return;

    let active = true;
    void Promise.allSettled([fetchBanks(), fetchMatches()]).then(([banksRes, matchesRes]) => {
      if (!active) return;
      setBanks(banksRes.status === "fulfilled" ? banksRes.value : []);
      setMatches(matchesRes.status === "fulfilled" ? matchesRes.value.matches : []);
    });

    return () => {
      active = false;
    };
  }, [user]);

  const loading = account.status === "loading" || (Boolean(user) && banks === null);

  if (loading) {
    return (
      <TopLayout active="dashboard" className="study-page" column>
        <Loading />
      </TopLayout>
    );
  }

  if (!user) {
    return (
      <TopLayout active="dashboard" className="study-page" column>
        <Loading />
      </TopLayout>
    );
  }

  const allMistakes = getAllBankMistakes();
  const stats = statsLoad.data?.stats ?? null;
  const bankList = banks ?? [];
  const mistakesIn = (bank: PlayerBank) => allMistakes[bank.id]?.length ?? 0;
  const totalMistakes = bankList.reduce((sum, b) => sum + mistakesIn(b), 0);
  const totalQuestions = bankList.reduce((sum, b) => sum + b.questionCount, 0);
  const soloMatches = (matches ?? []).filter((m) => m.players.length === 1);
  const weakBanks = bankList.filter((b) => mistakesIn(b) > 0);

  const handlePractice = async (bank: PlayerBank) => {
    if (practicingId || bank.questionCount === 0) return;
    setPracticingId(bank.id);
    try {
      const code = await createRoom(
        {
          bankId: bank.id,
          bankName: bank.name,
          category: "general-knowledge",
          difficulty: "easy",
          count: roomCount(bank.questionCount),
        },
        "quiz",
      );
      navigate(roomPath(code));
    } catch (e) {
      setPracticingId(null);
      toast.show({
        title: e instanceof Error ? e.message : "Couldn't launch practice room.",
        status: "error",
      });
    }
  };

  const plan = user.isPro
    ? user.proUntil
      ? `Pro until ${new Date(user.proUntil).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
      : "Pro"
    : "Free plan";

  return (
    <TopLayout active="dashboard" className="study-page dash-page" column>
      <div className="study dash">
        <header className="dash-hero">
          <Avatar id={user.avatar} name={user.username} size={64} />
          <div className="dash-who">
            <h1 className="study-title">{user.displayName}</h1>
            <p className="study-meta">
              @{user.username} ·{" "}
              {user.isPro ? (
                <span className="s-pro">
                  <Icon name="crown" size={14} fill /> {plan}
                </span>
              ) : (
                <>
                  {plan} ·{" "}
                  <a className="dash-pro" {...linkTo("/pricing")}>
                    Go Pro
                  </a>
                </>
              )}
            </p>
          </div>
        </header>

        <Record stats={stats} mistakes={totalMistakes} />

        <FavouriteGames />

        <TopGames stats={stats} />

        <FriendsRow />

        <section className="dash-section" aria-labelledby="tools-title">
          <h2 className="study-h2" id="tools-title">
            Make and practise
          </h2>
          <Tools isPro={Boolean(user.isPro)} />
        </section>

        {weakBanks.length > 0 && (
          <section className="dash-section" aria-labelledby="review-title">
            <h2 className="study-h2" id="review-title">
              To review
            </h2>
            <ul className="s-list">
              {weakBanks.map((b) => (
                <li key={b.id} className="s-row">
                  <a
                    className="s-row-main"
                    style={{ textDecoration: "none" }}
                    {...linkTo(`/banks/${encodeURIComponent(b.id)}`)}
                  >
                    <span className="s-row-name">{b.name}</span>
                    <span className="s-row-sub">{mistakesIn(b)} missed</span>
                  </a>
                  <button
                    type="button"
                    className="s-btn small s-row-end"
                    disabled={practicingId === b.id}
                    onClick={() => void handlePractice(b)}
                  >
                    Practise
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="dash-section" aria-labelledby="banks-title">
          <div className="study-section-head" style={{ marginTop: 0 }}>
            <h2 className="study-h2" id="banks-title">
              Your question banks
            </h2>
            {bankList.length > 0 && (
              <a className="s-link" {...linkTo("/banks")}>
                All banks
              </a>
            )}
          </div>
          <p className="study-meta">
            {bankList.length} {bankList.length === 1 ? "bank" : "banks"} ·{" "}
            {totalQuestions.toLocaleString()} questions · {soloMatches.length} solo rounds
          </p>
          {bankList.length === 0 ? (
            <p className="s-empty">No banks yet.</p>
          ) : (
            <ul className="s-list">
              {bankList.slice(0, 6).map((bank) => (
                <li key={bank.id}>
                  <a className="s-row" {...linkTo(`/banks/${encodeURIComponent(bank.id)}`)}>
                    <span className="s-row-main">
                      <span className="s-row-name">{bank.name}</span>
                      <span className="s-row-sub">
                        {dotted(bank.exam, bank.subject) || "Your bank"}
                      </span>
                    </span>
                    <span className="s-row-count">
                      {bank.questionCount}
                      <span className="sr-only">
                        {" "}
                        {bank.questionCount === 1 ? "question" : "questions"}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </TopLayout>
  );
}

/** The player's record: their streak first, then games, wins and what's left to review. */
function Record({ stats, mistakes }: { stats: PlayerStats | null; mistakes: number }) {
  const streak = stats?.streak ?? { current: 0, best: 0 };
  return (
    <dl className="s-stats four dash-record" aria-busy={!stats}>
      <div className="s-stat dash-streak">
        <dt>Day streak · best {streak.best}</dt>
        <dd>
          {streak.current}
          {streak.current > 0 && <Icon name="flame" size={22} fill className="flame" />}
        </dd>
      </div>
      <div className="s-stat">
        <dt>Games</dt>
        <dd>{stats?.played ?? "–"}</dd>
      </div>
      <div className="s-stat">
        <dt>Wins</dt>
        <dd>{stats?.wins ?? "–"}</dd>
      </div>
      <div className={`s-stat${mistakes > 0 ? " wrong" : ""}`}>
        <dt>To review</dt>
        <dd>{mistakes}</dd>
      </div>
    </dl>
  );
}

/** One favourite as the Dashboard shows it: a catalogue game or a quiz topic, ready to play. */
interface Favourite {
  id: string;
  name: string;
  art: string;
  kind: string;
  href: string | null;
  play: () => Promise<void>;
}

/**
 * The games and quiz topics the player hearted on the Games page, newest first, each a tap from a
 * new room, with the heart to take it off. Ones that are no longer playable are left out.
 */
function FavouriteGames() {
  const toast = useToast();
  const { ids, loading, toggle } = useFavourites();
  const topics = useTopics("public");
  const favourites: Favourite[] = [];
  for (const id of ids) {
    if (id.startsWith("quiz:")) {
      const topic = topics.topics.find((t) => t.id === id.slice(5));
      if (!topic || isComingSoon(topic, topics.loading)) continue;
      favourites.push({
        id,
        name: topic.name,
        art: artSrc(topic),
        kind: "Quiz",
        href: null,
        play: () => startRoom({ category: topic.id }),
      });
    } else {
      const game = CATALOG.find((c) => c.id === id);
      if (!game || !isPlayable(game)) continue;
      favourites.push({
        id,
        name: game.name,
        art: game.art,
        kind: "Game",
        href: game.href,
        play: () => startRoom(undefined, game.starts),
      });
    }
  }
  const busy = loading || (topics.loading && ids.some((id) => id.startsWith("quiz:")));
  return (
    <section className="dash-section" aria-labelledby="favourites-title">
      <h2 className="study-h2" id="favourites-title">
        Your favourites
      </h2>
      {!busy && favourites.length === 0 ? (
        <p className="dash-empty">
          Tap the heart on any game to keep it here. <a {...linkTo("/games")}>Find games</a>
        </p>
      ) : (
        <ul className="dash-games" aria-busy={busy} aria-label="Your favourite games">
          {favourites.map((f) => {
            const body = (
              <>
                <img src={f.art} alt="" width={56} height={56} loading="lazy" />
                <span className="dash-game-name">{f.name}</span>
                <span className="dash-game-sub">{f.kind}</span>
              </>
            );
            return (
              <li key={f.id} className="dash-fav">
                {f.href ? (
                  <a className="dash-game" {...linkTo(f.href)} aria-label={`Play ${f.name}`}>
                    {body}
                  </a>
                ) : (
                  <button
                    type="button"
                    className="dash-game"
                    aria-label={`Play ${f.name}`}
                    onClick={() =>
                      void f
                        .play()
                        .catch((error: unknown) =>
                          toast.show({ title: createFailed(error), status: "error" }),
                        )
                    }
                  >
                    {body}
                  </button>
                )}
                <button
                  type="button"
                  className="dash-unfav"
                  aria-label={`Remove ${f.name} from favourites`}
                  onClick={() =>
                    void toggle(f.id).catch(() =>
                      toast.show({ title: "Couldn't remove that just now.", status: "error" }),
                    )
                  }
                >
                  <Icon name="heart" size={14} stroke={2.4} fill />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The games the player plays most, each a tap from a new room. */
function TopGames({ stats }: { stats: PlayerStats | null }) {
  const toast = useToast();
  const games = (stats?.games ?? []).slice(0, 6);
  if (stats && games.length === 0) return null;
  return (
    <section className="dash-section" aria-labelledby="top-games-title">
      <h2 className="study-h2" id="top-games-title">
        Your games
      </h2>
      <ul className="dash-games" aria-busy={!stats}>
        {games.map((g) => {
          const info = gameInfo(g.game);
          const entry = CATALOG.find((c) => c.id === g.game);
          const body = (
            <>
              <img src={info.art} alt="" width={56} height={56} loading="lazy" />
              <span className="dash-game-name">{info.name}</span>
              <span className="dash-game-sub">
                {g.played} {g.played === 1 ? "game" : "games"}
              </span>
            </>
          );
          return (
            <li key={g.game}>
              {entry?.href ? (
                <a className="dash-game" {...linkTo(entry.href)} aria-label={`Play ${info.name}`}>
                  {body}
                </a>
              ) : (
                <button
                  type="button"
                  className="dash-game"
                  aria-label={`Play ${info.name}`}
                  onClick={() =>
                    void startRoom(undefined, entry?.starts).catch((error: unknown) =>
                      toast.show({ title: createFailed(error), status: "error" }),
                    )
                  }
                >
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Friends: a few faces and the way to all of them. */
function FriendsRow() {
  const { data } = useLoaded(fetchFriends);
  const friends = data?.friends ?? [];
  return (
    <section className="dash-section" aria-labelledby="dash-friends-title">
      <div className="study-section-head" style={{ marginTop: 0 }}>
        <h2 className="study-h2" id="dash-friends-title">
          Friends
        </h2>
        <a className="s-link" {...linkTo("/friends")}>
          {friends.length === 0 ? "Add friends" : `All ${friends.length}`}
        </a>
      </div>
      {friends.length > 0 && (
        <ul className="dash-friends">
          {friends.slice(0, 8).map((f) => (
            <li key={f.username}>
              <a {...linkTo(playerPath(f.username))}>
                <Avatar id={f.avatar} name={f.username} size={48} />
                <span>{f.displayName}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface Tool {
  title: string;
  sub: string;
  icon: IconName;
  href: string;
  /** For Pro: what the subscribe prompt says it does. */
  pro?: string;
}

const TOOLS: Tool[] = [
  {
    title: "Create a custom quiz",
    sub: "Your own questions, for practice or a room",
    icon: "plus",
    href: "/banks?new=1",
    pro: "Pro lets you create your own custom quizzes, with your own questions, to practise alone or play with friends.",
  },
  {
    title: "Upload a question paper",
    sub: "Word, CSV or text, straight into a quiz",
    icon: "upload",
    href: "/banks?new=1&import=1",
    pro: "Pro reads your question papers (Word, CSV or text files) straight into a quiz you can practise or play with friends.",
  },
  {
    title: "Community question banks",
    sub: "Practise what others have shared",
    icon: "globe",
    href: "/banks?tab=community",
  },
  {
    title: "Quiz topics",
    sub: "Bible, History, Music and more",
    icon: "help",
    href: "/games?kind=quiz",
  },
];

/** What the player can make and practise; the Pro tools are locked on the free plan. */
function Tools({ isPro }: { isPro: boolean }) {
  const [locked, setLocked] = useState<Tool | null>(null);
  const card = (tool: Tool, inside: ReactNode) =>
    tool.pro && !isPro ? (
      <button type="button" className="dash-tool is-locked" onClick={() => setLocked(tool)}>
        {inside}
      </button>
    ) : (
      <a className="dash-tool" {...linkTo(tool.href)}>
        {inside}
      </a>
    );
  return (
    <>
      <ul className="dash-tools">
        {TOOLS.map((tool) => (
          <li key={tool.title}>
            {card(
              tool,
              <>
                <span className="dash-tool-icon">
                  <Icon name={tool.icon} size={22} stroke={2.2} />
                </span>
                <span className="dash-tool-text">
                  <span className="dash-tool-title">{tool.title}</span>
                  <span className="dash-tool-sub">{tool.sub}</span>
                </span>
                {tool.pro && (
                  <span className="s-pro dash-tool-pro">
                    <Icon name={isPro ? "crown" : "lock"} size={13} fill={isPro} />
                    Pro
                  </span>
                )}
              </>,
            )}
          </li>
        ))}
      </ul>
      {locked && (
        <ProDialog title={`${locked.title} with Pro`} onClose={() => setLocked(null)}>
          {locked.pro} Subscribe to Pro to get access.
        </ProDialog>
      )}
    </>
  );
}
