import { CATALOG_GAMES, GAME_GROUPS, guideBySlug } from "@whizard/game-core";
import { useState } from "react";
import { linkTo } from "../router";
import { createFailed, startRoom, TopLayout } from "../ui/Chrome";

const OCCASION_ROWS = [
  {
    group: "Couples & pairs (2 players)",
    picks: ["how-well", "predict-me", "would-you-rather", "sudoku"],
    note: "Private rooms work straight from two phones with zero sign-up.",
  },
  {
    group: "Small friend groups (3–8 players)",
    picks: ["impostor", "bluff-master", "most-likely-to", "draw-and-guess"],
    note: "Live voting, bluffing, and drawing with instant round scores.",
  },
  {
    group: "Big groups, classrooms & churches (10–20+)",
    picks: ["quiz", "word-rush", "emoji-decoder", "spot-it"],
    note: "Everyone plays simultaneously, with optional TV Mode (/tv) for the room screen.",
  },
] as const;

export function PlayWithFriendsPage() {
  const guide = guideBySlug("play-with-friends")!;
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openRoom = async () => {
    setCreating(true);
    setError(null);
    try {
      await startRoom();
    } catch (e) {
      setError(createFailed(e));
      setCreating(false);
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
            <li aria-current="page">{guide.title}</li>
          </ol>
        </nav>

        <section className="tray" aria-labelledby="pwf-title">
          <div className="tray-words">
            <h1 id="pwf-title">{guide.h1}</h1>
            <p>{guide.intro}</p>
          </div>
          <img
            className="tray-art"
            src="/art/mascot/crew.webp"
            alt="Whizard crew celebrating a multiplayer game night"
            width={120}
            height={120}
          />
          <div className="tray-actions">
            <button
              type="button"
              className="btn btn-gold"
              disabled={creating}
              onClick={() => void openRoom()}
            >
              {creating ? "Creating…" : "Create a room"}
            </button>
            <a className="btn" {...linkTo("/tv")}>
              TV Mode
            </a>
          </div>
        </section>

        {error && (
          <p className="seo-error-note" role="alert">
            {error}
          </p>
        )}

        <section className="panel seo-panel" aria-labelledby="pwf-steps">
          <h2 id="pwf-steps">Start a game night in 3 steps</h2>
          <ol className="seo-steps">
            <li>Pick any game or quiz topic — Whizard opens a live room instantly.</li>
            <li>
              Share the invite link, 6-character code, or QR code (or put it on a TV with /tv).
            </li>
            <li>Everyone plays together on their own phone or computer with live scores.</li>
          </ol>
        </section>

        <section className="panel seo-panel" aria-labelledby="pwf-matrix">
          <h2 id="pwf-matrix">Best games by group size</h2>
          <div className="seo-table-wrap">
            <table className="seo-table">
              <thead>
                <tr>
                  <th scope="col">Group size</th>
                  <th scope="col">Top picks</th>
                  <th scope="col">Why it fits</th>
                </tr>
              </thead>
              <tbody>
                {OCCASION_ROWS.map((row) => (
                  <tr key={row.group}>
                    <td>{row.group}</td>
                    <td>
                      {row.picks.map((id, i) => {
                        const game = CATALOG_GAMES.find((g) => g.id === id);
                        if (!game) return null;
                        return (
                          <span key={id}>
                            {i > 0 ? ", " : ""}
                            <a {...linkTo(game.landingPath)}>{game.name}</a>
                          </span>
                        );
                      })}
                    </td>
                    <td>{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel seo-panel" aria-labelledby="pwf-cats">
          <h2 id="pwf-cats">Browse by category</h2>
          <ul className="seo-chips">
            {GAME_GROUPS.filter((g) => g.id !== "all").map((group) => (
              <li key={group.id}>
                <a className="seo-chip-link" {...linkTo(group.path)}>
                  {group.label}
                </a>
              </li>
            ))}
          </ul>
        </section>

        {guide.faqs.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="pwf-faq">
            <h2 id="pwf-faq">Frequently asked questions</h2>
            <div className="seo-faq">
              {guide.faqs.map((faq, idx) => (
                <details key={faq.q} open={idx === 0}>
                  <summary>{faq.q}</summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}
      </div>
    </TopLayout>
  );
}
