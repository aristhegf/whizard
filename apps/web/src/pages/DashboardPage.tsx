import { useEffect, useState, type ReactNode } from "react";
import type { PlayerBank } from "@whizard/protocol";
import { useAccount } from "../account";
import { createRoom } from "../api";
import { fetchBanks } from "../banks";
import { linkTo, navigate, roomPath } from "../router";
import { getBankMistakes } from "../storage";
import { isComingSoon } from "../topicTiles";
import { artSrc, topicCover, useTopics, type TopicInfo } from "../topics";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { errorText, useLoaded } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { Loading } from "../ui/Loading";
import { ProDialog } from "../ui/ProGate";
import { dotted, ErrorLine, plural, roomCount } from "../ui/Study";
import { useToast } from "../ui/toast";

const bankPath = (id: string) => `/banks/${encodeURIComponent(id)}`;

/** Your banks the dashboard lists before "All banks". */
const BANKS_SHOWN = 4;

/**
 * `/dashboard`, the Study dashboard: only studying. First the one thing to do next, on a purple
 * tray; then your question banks and the two ways to make one (Pro, locked on the free plan with
 * a prompt to subscribe); then what's ready-made: the quiz topics and the community's banks. The
 * player's record, games and friends are on their profile, and favourite games on the Games page.
 * Signed out, it sends them to sign in first, and back here after.
 */
export function DashboardPage() {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;

  // Signed out: straight to signing in, and back here after.
  useEffect(() => {
    if (account.status === "ready" && !user)
      navigate("/account?next=/dashboard", { replace: true });
  }, [account.status, user]);

  return (
    <TopLayout active="dashboard" className="study-page dash-page" column>
      {user ? <Study isPro={Boolean(user.isPro)} /> : <Loading />}
    </TopLayout>
  );
}

function Study({ isPro }: { isPro: boolean }) {
  const { data, error } = useLoaded(fetchBanks);
  if (!data && !error) return <Loading />;
  const banks = data ?? [];
  return (
    <div className="study dash">
      <h1 className="study-title">Study dashboard</h1>

      {/* Without the banks there's no telling what comes next, so the tray waits for them. */}
      {data && <NextUp bank={nextBank(banks)} />}

      <section className="dash-section" aria-labelledby="banks-title">
        <div className="dash-head">
          <h2 className="dash-h2" id="banks-title">
            Your question banks
          </h2>
          {banks.length > 0 && (
            <a className="s-link" {...linkTo("/banks")}>
              {banks.length > BANKS_SHOWN ? `All ${banks.length}` : "All banks"}
            </a>
          )}
        </div>
        <ErrorLine error={error} />
        {banks.length > 0 && (
          <ul className="s-list" aria-label="Your question banks">
            {banks.slice(0, BANKS_SHOWN).map((bank) => (
              <BankRow key={bank.id} bank={bank} />
            ))}
          </ul>
        )}
        {data && banks.length === 0 && (
          <p className="study-note">Your own questions, to practise alone or play with friends.</p>
        )}
        <Tools isPro={isPro} />
      </section>

      <section className="dash-section" aria-labelledby="ready-title">
        <div className="dash-head">
          <h2 className="dash-h2" id="ready-title">
            Ready-made quizzes
          </h2>
          <a className="s-link" {...linkTo("/games?kind=quiz")}>
            All topics
          </a>
        </div>
        <Topics />
        <a className="s-row" {...linkTo("/banks?tab=community")}>
          <Icon name="globe" size={22} stroke={2.2} />
          <span className="s-row-main">
            <span className="s-row-name">Community question banks</span>
            <span className="s-row-sub">Practise what others have shared</span>
          </span>
          <Icon name="chevronRight" size={20} stroke={2.2} className="dash-go" />
        </a>
      </section>
    </div>
  );
}

/**
 * The bank to practise next: the one with the most missed questions, or else the one changed
 * last. An empty bank can't be practised.
 */
function nextBank(banks: PlayerBank[]): PlayerBank | null {
  const missed = (bank: PlayerBank) => getBankMistakes(bank.id).length;
  return (
    banks
      .filter((bank) => bank.questionCount > 0)
      .sort((a, b) => missed(b) - missed(a) || b.updatedAt - a.updatedAt)[0] ?? null
  );
}

/** The one thing to do next, with the page's only gold button. */
function NextUp({ bank }: { bank: PlayerBank | null }) {
  const toast = useToast();
  const [opening, setOpening] = useState(false);

  const practise = async (chosen: PlayerBank) => {
    if (opening) return;
    setOpening(true);
    try {
      const code = await createRoom(
        {
          bankId: chosen.id,
          bankName: chosen.name,
          category: "general-knowledge",
          difficulty: "easy",
          count: roomCount(chosen.questionCount),
        },
        "quiz",
      );
      navigate(roomPath(code));
    } catch (e) {
      setOpening(false);
      toast.show({ title: errorText(e), status: "error" });
    }
  };

  const missed = bank ? getBankMistakes(bank.id).length : 0;
  return (
    <section className="dash-next" aria-labelledby="next-title">
      <div className="dash-next-text">
        <h2 id="next-title">{bank ? bank.name : "Start with a quiz"}</h2>
        <p>
          {!bank
            ? "Pick a topic and see how much you know."
            : missed > 0
              ? `${plural(missed, "missed question")} to review`
              : dotted(bank.exam, bank.subject, plural(bank.questionCount, "question"))}
        </p>
      </div>
      <img className="dash-next-art" src="/art/games/quiz.webp" alt="" width={120} height={120} />
      <div className="dash-next-actions">
        {bank ? (
          <>
            <button
              type="button"
              className="s-btn gold big"
              disabled={opening}
              onClick={() => void practise(bank)}
            >
              <Icon name="play" size={20} fill />
              Practise
            </button>
            <a className="s-btn big" {...linkTo(`${bankPath(bank.id)}/exam`)}>
              Timed exam
            </a>
          </>
        ) : (
          <a className="s-btn gold big" {...linkTo("/games?kind=quiz")}>
            Pick a topic
          </a>
        )}
      </div>
    </section>
  );
}

function BankRow({ bank }: { bank: PlayerBank }) {
  const missed = getBankMistakes(bank.id).length;
  const sub = dotted(
    plural(bank.questionCount, "question"),
    bank.exam,
    bank.subject,
    missed > 0 && `${missed} to review`,
  );
  return (
    <li>
      <a className="s-row" {...linkTo(bankPath(bank.id))}>
        <span className="s-row-main">
          <span className="s-row-name">{bank.name}</span>
          <span className="s-row-sub">{sub}</span>
        </span>
        <Icon name="chevronRight" size={20} stroke={2.2} className="dash-go" />
      </a>
    </li>
  );
}

/** The quiz's topics as pictures in a row that slides; each starts a quiz on it. */
function Topics() {
  const toast = useToast();
  const { topics, loading } = useTopics("public");
  const [opening, setOpening] = useState<string | null>(null);
  const start = (topic: TopicInfo) => {
    setOpening(topic.id);
    startRoom({ category: topic.id }).catch((error: unknown) => {
      setOpening(null);
      toast.show({ title: createFailed(error), status: "error" });
    });
  };
  return (
    <ul className="dash-topics" aria-label="Quiz topics">
      {topics
        .filter((topic) => !isComingSoon(topic, loading))
        .map((topic) => {
          const cover = topicCover(topic);
          return (
            <li key={topic.id}>
              <button
                type="button"
                className="dash-topic"
                aria-label={`Play ${topic.name} quiz`}
                disabled={opening !== null}
                onClick={() => start(topic)}
              >
                <span
                  className={cover ? "dash-topic-art is-cover" : "dash-topic-art"}
                  style={{
                    background: `linear-gradient(160deg, ${topic.colors[0]}, ${topic.colors[1]})`,
                  }}
                >
                  <img src={cover ?? artSrc(topic)} alt="" loading="lazy" />
                </span>
                {opening === topic.id ? "Opening…" : topic.name}
              </button>
            </li>
          );
        })}
    </ul>
  );
}

interface Tool {
  title: string;
  sub: string;
  icon: IconName;
  href: string;
  /** What the subscribe prompt says it does. */
  pro: string;
}

const TOOLS: Tool[] = [
  {
    title: "Create a custom quiz",
    sub: "Type in your own questions",
    icon: "plus",
    href: "/banks?new=1",
    pro: "Pro lets you create your own custom quizzes, with your own questions, to practise alone or play with friends.",
  },
  {
    title: "Upload a question paper",
    sub: "From Word, CSV or text",
    icon: "upload",
    href: "/banks?new=1&import=1",
    pro: "Pro reads your question papers (Word, CSV or text files) straight into a quiz you can practise or play with friends.",
  },
];

/** The two ways to make a bank, both Pro: locked on the free plan. */
function Tools({ isPro }: { isPro: boolean }) {
  const [locked, setLocked] = useState<Tool | null>(null);
  const card = (tool: Tool, inside: ReactNode) =>
    !isPro ? (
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
                <span className="s-pro dash-tool-pro">
                  <Icon name={isPro ? "crown" : "lock"} size={13} fill={isPro} />
                  Pro
                </span>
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
