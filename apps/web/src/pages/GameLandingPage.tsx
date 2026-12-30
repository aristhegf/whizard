import { gameByAliasSlug, gameById, gameBySlug, groupById } from "@whizard/game-core";
import { useEffect, useState } from "react";
import { linkTo, navigate } from "../router";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { NotFoundPage } from "./NotFoundPage";

export function GameLandingPage({ slug }: { slug: string }) {
  const canonicalGame = gameBySlug(slug);
  const aliasGame = canonicalGame ? undefined : gameByAliasSlug(slug);
  const game = canonicalGame ?? aliasGame;

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (aliasGame) {
      navigate(aliasGame.landingPath, { replace: true });
    }
  }, [aliasGame]);

  if (!game) return <NotFoundPage />;

  const group = groupById(game.groups[0]);
  const related = game.relatedIds
    .map((id) => gameById(id))
    .filter((entry): entry is NonNullable<typeof entry> => entry !== undefined);

  const playNow = async () => {
    setStarting(true);
    setError(null);
    try {
      await startRoom(undefined, game.id);
    } catch (e) {
      setError(createFailed(e));
      setStarting(false);
    }
  };

  return (
    <TopLayout active="games" className="site-page seo-page" column>
      <div className="screen">
        <nav className="seo-crumbs" aria-label="Breadcrumb">
          <ol>
            <li>
              <a {...linkTo("/games")}>All games</a>
              <span aria-hidden="true">/</span>
            </li>
            {group && (
              <li>
                <a {...linkTo(group.path)}>{group.label}</a>
                <span aria-hidden="true">/</span>
              </li>
            )}
            <li aria-current="page">{game.name}</li>
          </ol>
        </nav>

        <section className="tray" aria-labelledby="game-landing-title">
          <div className="tray-words">
            <h1 id="game-landing-title">{game.name}</h1>
            <p>{game.longSummary}</p>
            <div className="seo-tray-meta">
              <span>{game.players}</span>
              {group && <span>{group.label}</span>}
              <span>Free · No sign-up</span>
            </div>
          </div>
          <img
            className="tray-art"
            src={game.art}
            alt={`${game.name} game artwork`}
            width={120}
            height={120}
          />
          <div className="tray-actions">
            <button
              type="button"
              className="btn btn-gold"
              disabled={starting}
              onClick={() => void playNow()}
            >
              {starting ? "Opening room…" : `Play ${game.name}`}
            </button>
            {group && (
              <a className="btn" {...linkTo(group.path)}>
                Browse {group.label}
              </a>
            )}
          </div>
        </section>

        {error && (
          <p className="seo-error-note" role="alert">
            {error}
          </p>
        )}

        <section className="panel seo-panel" aria-labelledby="game-facts-title">
          <h2 id="game-facts-title">Quick facts</h2>
          <dl className="seo-facts">
            <div>
              <dt>Players</dt>
              <dd>{game.players}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{group ? group.label : game.groups[0]}</dd>
            </div>
            <div>
              <dt>Cost</dt>
              <dd>Free in any browser</dd>
            </div>
          </dl>
          <p>{game.contentSummary}</p>
          {game.modes.length > 0 && (
            <ul className="seo-chips" aria-label="Game modes and features">
              {game.modes.map((mode) => (
                <li key={mode} className="seo-chip-static">
                  {mode}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel seo-panel" aria-labelledby="game-howto-title">
          <h2 id="game-howto-title">How to play {game.name}</h2>
          <ol className="seo-steps">
            {game.howToPlay.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>

        <section className="panel seo-panel" aria-labelledby="game-greatfor-title">
          <h2 id="game-greatfor-title">Great for</h2>
          <ul className="seo-chips">
            {game.greatFor.map((item) => (
              <li key={item} className="seo-chip-static">
                {item}
              </li>
            ))}
          </ul>
        </section>

        {game.faqs.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="game-faq-title">
            <h2 id="game-faq-title">Frequently asked questions</h2>
            <div className="seo-faq">
              {game.faqs.map((faq, idx) => (
                <details key={faq.q} open={idx === 0}>
                  <summary>{faq.q}</summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {related.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="game-related-title">
            <h2 id="game-related-title">More games to try</h2>
            <ul className="seo-chips">
              {related.map((item) => (
                <li key={item.id}>
                  <a className="seo-chip-link" {...linkTo(item.landingPath)}>
                    {item.name}
                  </a>
                </li>
              ))}
              <li>
                <a className="seo-chip-link" {...linkTo("/play-with-friends")}>
                  Play with friends guide
                </a>
              </li>
            </ul>
          </section>
        )}
      </div>
    </TopLayout>
  );
}
