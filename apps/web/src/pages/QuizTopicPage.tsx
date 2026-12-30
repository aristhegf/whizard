import { topicSeoFor } from "@whizard/game-core";
import { useEffect, useState } from "react";
import { quizTopicPath, linkTo } from "../router";
import { applyRouteSeo } from "../seo";
import { resolveRouteSeo } from "@whizard/game-core";
import { artSrc, useTopics } from "../topics";
import { isComingSoon } from "../topicTiles";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { NotFoundPage } from "./NotFoundPage";

export function QuizTopicPage({ topicId }: { topicId: string }) {
  const { topics, loading } = useTopics("public");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const playableTopics = topics.filter((row) => !isComingSoon(row, loading));
  const topic = topics.find((row) => row.id === topicId);
  const total = topic ? topic.questions.easy + topic.questions.medium + topic.questions.hard : 0;

  useEffect(() => {
    if (!topic) return;
    const seo = resolveRouteSeo(`/quiz/${encodeURIComponent(topic.id)}`, "", {
      liveTopics: playableTopics.map((row) => ({
        id: row.id,
        name: row.name,
        tagline: row.tagline,
        questionCount: row.questions.easy + row.questions.medium + row.questions.hard,
      })),
    });
    applyRouteSeo(seo);
  }, [topic, playableTopics]);

  if (!topic && !loading) return <NotFoundPage />;
  if (topic && !loading && total === 0) return <NotFoundPage />;
  if (!topic) return null;

  const info = topicSeoFor({
    id: topic.id,
    name: topic.name,
    tagline: topic.tagline,
    questionCount: total,
  });
  const siblings = playableTopics.filter((row) => row.id !== topic.id);

  const playTopic = async () => {
    setStarting(true);
    setError(null);
    try {
      await startRoom({ category: topic.id });
    } catch (e) {
      setError(createFailed(e));
      setStarting(false);
    }
  };

  return (
    <TopLayout active="topics" className="site-page seo-page" column>
      <div className="screen">
        <nav className="seo-crumbs" aria-label="Breadcrumb">
          <ol>
            <li>
              <a {...linkTo("/games")}>All games</a>
              <span aria-hidden="true">/</span>
            </li>
            <li>
              <a {...linkTo("/games/quiz")}>Quiz</a>
              <span aria-hidden="true">/</span>
            </li>
            <li aria-current="page">{topic.name}</li>
          </ol>
        </nav>

        <section className="tray" aria-labelledby="topic-page-title">
          <div className="tray-words">
            <h1 id="topic-page-title">{topic.name} Quiz</h1>
            <p>{info.longSummary}</p>
            <div className="seo-tray-meta">
              {total > 0 && <span>{total} questions</span>}
              <span>1–20+ players</span>
              <span>Free · No sign-up</span>
            </div>
          </div>
          <img
            className="tray-art"
            src={artSrc(topic)}
            alt={`${topic.name} quiz artwork`}
            width={120}
            height={120}
          />
          <div className="tray-actions">
            <button
              type="button"
              className="btn btn-gold"
              disabled={starting}
              onClick={() => void playTopic()}
            >
              {starting ? "Opening room…" : `Play ${topic.name} Quiz`}
            </button>
            <a className="btn" {...linkTo("/games/quiz")}>
              All quiz topics
            </a>
          </div>
        </section>

        {error && (
          <p className="seo-error-note" role="alert">
            {error}
          </p>
        )}

        <section className="panel seo-panel" aria-labelledby="topic-breakdown-title">
          <h2 id="topic-breakdown-title">Question breakdown</h2>
          <dl className="seo-facts">
            <div>
              <dt>Total playable</dt>
              <dd>{total > 0 ? total : "Live bank"}</dd>
            </div>
            <div>
              <dt>Easy</dt>
              <dd>{topic.questions.easy}</dd>
            </div>
            <div>
              <dt>Medium</dt>
              <dd>{topic.questions.medium}</dd>
            </div>
            <div>
              <dt>Hard</dt>
              <dd>{topic.questions.hard}</dd>
            </div>
          </dl>
        </section>

        {info.covers.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="topic-covers-title">
            <h2 id="topic-covers-title">What’s covered</h2>
            <ul className="seo-chips">
              {info.covers.map((item) => (
                <li key={item} className="seo-chip-static">
                  {item}
                </li>
              ))}
            </ul>
          </section>
        )}

        {info.faqs.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="topic-faq-title">
            <h2 id="topic-faq-title">Frequently asked questions</h2>
            <div className="seo-faq">
              {info.faqs.map((faq, idx) => (
                <details key={faq.q} open={idx === 0}>
                  <summary>{faq.q}</summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {siblings.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="topic-more-title">
            <h2 id="topic-more-title">More quiz topics</h2>
            <ul className="seo-chips">
              {siblings.map((row) => (
                <li key={row.id}>
                  <a className="seo-chip-link" {...linkTo(quizTopicPath(row.id))}>
                    {row.name}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </TopLayout>
  );
}
