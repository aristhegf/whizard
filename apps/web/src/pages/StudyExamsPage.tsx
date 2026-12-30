import { guideBySlug } from "@whizard/game-core";
import { linkTo } from "../router";
import { TopLayout } from "../ui/Chrome";

const FEATURES = [
  {
    title: "Custom question banks",
    body: "Build your own banks from scratch or import Word (.docx, .doc), CSV, or plain text files. Practise solo, review missed questions, or launch a live multiplayer quiz room directly from your bank.",
  },
  {
    title: "Timed CBT exam simulation",
    body: "Rehearse under real computer-based test conditions with a countdown timer, question navigator, answer flagging, and full review once submitted.",
  },
  {
    title: "Tests by link",
    body: "Share a single link with a class, church group, or team. Participants enter their name and take the timed test from any browser with no account required, while you get organized results and CSV export.",
  },
  {
    title: "Study groups & assignments",
    body: "Assign private banks to study groups so members can practise and run timed exams without exposing answer keys ahead of submission.",
  },
] as const;

export function StudyExamsPage() {
  const guide = guideBySlug("study-and-exams")!;

  return (
    <TopLayout active="banks" className="site-page seo-page" column>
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

        <section className="tray" aria-labelledby="study-guide-title">
          <div className="tray-words">
            <h1 id="study-guide-title">{guide.h1}</h1>
            <p>{guide.intro}</p>
          </div>
          <img
            className="tray-art"
            src="/art/games/quiz.webp"
            alt="Whizard study and quiz tools illustration"
            width={120}
            height={120}
          />
          <div className="tray-actions">
            <a className="btn btn-gold" {...linkTo("/banks")}>
              Open question banks
            </a>
            <a className="btn" {...linkTo("/tests")}>
              Tests by link
            </a>
          </div>
        </section>

        <section className="panel seo-panel" aria-labelledby="study-features-title">
          <h2 id="study-features-title">Everything included for study & assessment</h2>
          <dl className="seo-facts">
            {FEATURES.map((item) => (
              <div key={item.title}>
                <dt>{item.title}</dt>
                <dd>{item.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="panel seo-panel" aria-labelledby="study-links-title">
          <h2 id="study-links-title">Next steps</h2>
          <ul className="seo-chips">
            <li>
              <a className="seo-chip-link" {...linkTo("/organisations")}>
                For schools, churches & teams
              </a>
            </li>
            <li>
              <a className="seo-chip-link" {...linkTo("/pricing")}>
                Free & Pro pricing
              </a>
            </li>
            <li>
              <a className="seo-chip-link" {...linkTo("/games/quiz")}>
                Browse ready-made quiz topics
              </a>
            </li>
            <li>
              <a className="seo-chip-link" {...linkTo("/dashboard")}>
                Study dashboard
              </a>
            </li>
          </ul>
        </section>

        {guide.faqs.length > 0 && (
          <section className="panel seo-panel" aria-labelledby="study-faq-title">
            <h2 id="study-faq-title">Frequently asked questions</h2>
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
