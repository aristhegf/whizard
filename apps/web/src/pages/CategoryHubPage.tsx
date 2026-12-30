import { CATALOG_GAMES, GAME_GROUPS, groupBySlug } from "@whizard/game-core";
import { useState } from "react";
import { linkTo } from "../router";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";
import { NotFoundPage } from "./NotFoundPage";

export function CategoryHubPage({ slug }: { slug: string }) {
  const group = groupBySlug(slug);
  const [starting, setStarting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!group || group.id === "all") return <NotFoundPage />;

  const games = CATALOG_GAMES.filter((g) => g.groups[0] === group.id);
  const otherGroups = GAME_GROUPS.filter((g) => g.id !== "all" && g.id !== group.id);
  const firstGame = games[0];

  const playGame = async (gameId: (typeof CATALOG_GAMES)[number]["id"]) => {
    setStarting(gameId);
    setError(null);
    try {
      await startRoom(undefined, gameId);
    } catch (e) {
      setError(createFailed(e));
      setStarting(null);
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
            <li aria-current="page">{group.label}</li>
          </ol>
        </nav>

        <section className="tray" aria-labelledby="category-hub-title">
          <div className="tray-words">
            <h1 id="category-hub-title">{group.label}</h1>
            <p>{group.intro}</p>
            <div className="seo-tray-meta">
              <span>{games.length} live games</span>
              <span>Free · No download</span>
            </div>
          </div>
          {firstGame && (
            <img
              className="tray-art"
              src={firstGame.art}
              alt={`${firstGame.name} artwork`}
              width={120}
              height={120}
            />
          )}
          <div className="tray-actions">
            {firstGame ? (
              <button
                type="button"
                className="btn btn-gold"
                disabled={starting !== null}
                onClick={() => void playGame(firstGame.id)}
              >
                {starting === firstGame.id ? "Opening…" : `Play ${firstGame.name}`}
              </button>
            ) : (
              <a className="btn btn-gold" {...linkTo("/games")}>
                Explore games
              </a>
            )}
            <a className="btn" {...linkTo("/games")}>
              All games
            </a>
          </div>
        </section>

        {error && (
          <p className="seo-error-note" role="alert">
            {error}
          </p>
        )}

        <section className="panel seo-panel" aria-labelledby="category-games-title">
          <h2 id="category-games-title">{group.label} games on Whizard</h2>
          <ul className="seo-grid">
            {games.map((game) => (
              <li key={game.id} className="seo-card">
                <div className="seo-card-media">
                  <img
                    src={game.cover ?? game.ogImage}
                    alt={`${game.name} preview`}
                    loading="lazy"
                    decoding="async"
                  />
                </div>
                <div className="seo-card-body">
                  <h3>{game.name}</h3>
                  <p>{game.description}</p>
                  <p>{game.players}</p>
                </div>
                <div className="seo-card-actions">
                  <button
                    type="button"
                    className="btn btn-gold"
                    disabled={starting !== null}
                    onClick={() => void playGame(game.id)}
                  >
                    {starting === game.id ? "Opening…" : "Play now"}
                  </button>
                  <a className="btn" {...linkTo(game.landingPath)}>
                    How to play
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel seo-panel" aria-labelledby="category-compare-title">
          <h2 id="category-compare-title">Compare {group.label.toLowerCase()} games</h2>
          <div className="seo-table-wrap">
            <table className="seo-table">
              <thead>
                <tr>
                  <th scope="col">Game</th>
                  <th scope="col">Players</th>
                  <th scope="col">Modes</th>
                </tr>
              </thead>
              <tbody>
                {games.map((game) => (
                  <tr key={game.id}>
                    <td>
                      <a {...linkTo(game.landingPath)}>{game.name}</a>
                    </td>
                    <td>{game.players}</td>
                    <td>{game.modes.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {group.faqs.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="category-faq-title">
            <h2 id="category-faq-title">Frequently asked questions</h2>
            <div className="seo-faq">
              {group.faqs.map((faq, idx) => (
                <details key={faq.q} open={idx === 0}>
                  <summary>{faq.q}</summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <section className="panel seo-panel" aria-labelledby="category-other-title">
          <h2 id="category-other-title">Explore other categories</h2>
          <ul className="seo-chips">
            {otherGroups.map((other) => (
              <li key={other.id}>
                <a className="seo-chip-link" {...linkTo(other.path)}>
                  {other.label}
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
      </div>
    </TopLayout>
  );
}
