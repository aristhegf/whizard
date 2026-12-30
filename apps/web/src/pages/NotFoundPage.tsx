import { linkTo } from "../router";
import { TopLayout } from "../ui/Chrome";

const QUICK_LINKS = [
  { href: "/games", label: "All 23 games" },
  { href: "/games/quiz", label: "Quiz topics" },
  { href: "/daily", label: "Daily Emoji Challenge" },
  { href: "/play-with-friends", label: "Play with friends guide" },
  { href: "/study-and-exams", label: "Study & exams guide" },
  { href: "/pricing", label: "Pricing" },
] as const;

export function NotFoundPage() {
  return (
    <TopLayout active={null} className="site-page seo-page" column>
      <div className="screen">
        <section className="tray" aria-labelledby="not-found-title">
          <div className="tray-words">
            <h1 id="not-found-title">Page not found</h1>
            <p>
              That link doesn’t match a live Whizard page, game, or quiz topic. Pick a game below to
              jump straight into a room.
            </p>
          </div>
          <img
            className="tray-art"
            src="/art/mascot/hero.webp"
            alt="Whizard mascot holding a wand"
            width={120}
            height={119}
          />
          <div className="tray-actions">
            <a className="btn btn-gold" {...linkTo("/games")}>
              Browse all games
            </a>
            <a className="btn" {...linkTo("/")}>
              Home
            </a>
          </div>
        </section>

        <section className="panel seo-panel" aria-labelledby="not-found-links">
          <h2 id="not-found-links">Popular places on Whizard</h2>
          <ul className="seo-chips">
            {QUICK_LINKS.map((item) => (
              <li key={item.href}>
                <a className="seo-chip-link" {...linkTo(item.href)}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </TopLayout>
  );
}
