import { MAX_PLAYERS, MAX_ROOM_PEOPLE } from "@whizard/game-core";
import { FREE_PEOPLE, PEOPLE_STEP } from "@whizard/protocol";
import { linkTo } from "../router";
import { TopLayout } from "../ui/Chrome";
import { Icon } from "../ui/Icon";
import { BIG_ROOM_GAMES } from "../bigRooms";
import { TALK_TO_US } from "./talkToUs";

const TEST_STEPS = [
  "Pick a topic, or use your own questions from Word, CSV or typed in.",
  "Set a time limit and a closing time, and send the link to your group.",
  "People type their name and answer. You see every score as it comes in.",
];

const LIVE_STEPS = [
  "Create a room and pick a quiz, one of your own question banks, or any game.",
  "Everyone joins on their phone with the room code. Nobody needs an account.",
  "Put the scores on a TV or projector and play together.",
];

const PLANS: { what: string; free: string; pro: string }[] = [
  {
    what: "People in a test",
    free: `Up to ${FREE_PEOPLE}`,
    pro: `${PEOPLE_STEP}, or more in steps of ${PEOPLE_STEP}`,
  },
  {
    what: "People in a live room",
    free: `Up to ${MAX_PLAYERS}`,
    pro: `${PEOPLE_STEP}, or more in steps of ${PEOPLE_STEP} up to ${MAX_ROOM_PEOPLE}`,
  },
  { what: "Questions", free: "Ours", pro: "Ours and your own" },
  { what: "Scores", free: "On screen", pro: "On screen and as a spreadsheet" },
  { what: "Each person’s answers", free: "No", pro: "Yes" },
];

/** `/organisations`: how a teacher, a church or a team uses Whizard, and the way into each. */
export function OrganisationsPage() {
  return (
    <TopLayout active="organisations" className="study-page" column>
      <div className="study">
        <section className="tray" aria-labelledby="org-title">
          <div className="tray-words">
            <h1 id="org-title">For schools, churches and teams</h1>
            <p>Give a test people take in their own time, or run a quiz everyone plays together.</p>
          </div>
          <img
            className="tray-art is-wide"
            src="/art/pricing/org.webp"
            alt="Schools, churches, and teams hosting live Whizard quizzes and tests"
            width={180}
            height={90}
          />
          <div className="tray-actions">
            <a className="s-btn gold big" {...linkTo("/tests/new")}>
              Give a test
            </a>
            <a className="s-btn big" {...linkTo("/study-and-exams")}>
              Study & exams guide
            </a>
          </div>
        </section>

        <Steps
          id="give"
          title="Give a test"
          lead="For homework, exams, assessments and Bible study quizzes."
          steps={TEST_STEPS}
        />
        <Steps
          id="live"
          title="Run a live quiz"
          lead="For a class, a youth meeting or a team night, all in one place."
          steps={LIVE_STEPS}
        />

        <h2 className="study-h2" id="plans-title">
          Free or Pro
        </h2>
        <p className="study-note">Only the organiser pays. Everyone else joins free.</p>
        <table className="org-plans" aria-labelledby="plans-title">
          <thead>
            <tr>
              <td />
              <th scope="col">Free</th>
              <th scope="col">Pro</th>
            </tr>
          </thead>
          <tbody>
            {PLANS.map((row) => (
              <tr key={row.what}>
                <th scope="row">{row.what}</th>
                <td>{row.free}</td>
                <td>{row.pro}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="study-note">
          {BIG_ROOM_GAMES} Other games take up to {MAX_PLAYERS} at a time.
        </p>
        <div className="s-actions">
          <a className="s-btn accent" {...linkTo("/pricing")}>
            See prices
          </a>
          <a className="s-link" href={TALK_TO_US} target="_blank" rel="noreferrer">
            <Icon name="chat" size={18} />
            Talk to us on WhatsApp
          </a>
        </div>
      </div>
    </TopLayout>
  );
}

function Steps({
  id,
  title,
  lead,
  steps,
}: {
  id: string;
  title: string;
  lead: string;
  steps: string[];
}) {
  return (
    <section className="org-how" aria-labelledby={`${id}-title`}>
      <h2 className="study-h2" id={`${id}-title`}>
        {title}
      </h2>
      <p className="study-note">{lead}</p>
      <ol className="s-list">
        {steps.map((step, i) => (
          <li key={step} className="s-row s-q">
            <span className="s-q-num" aria-hidden="true">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
