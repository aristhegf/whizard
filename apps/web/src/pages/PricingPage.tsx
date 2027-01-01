import { MAX_PLAYERS, MAX_ROOM_PEOPLE } from "@whizard/game-core";
import {
  FREE_PEOPLE,
  MAX_PEOPLE,
  PEOPLE_SIZES,
  PEOPLE_STEP,
  proPrice,
  type CheckoutResponse,
  type PlanCurrency,
} from "@whizard/protocol";
import { ActionSwapCascadeText } from "@/components/motion/action-swap-cascade";
import { useEffect, useState } from "react";
import { api, useAccount } from "../account";
import { linkTo, navigate } from "../router";
import { TopLayout } from "../ui/Chrome";
import { Icon } from "../ui/Icon";
import { BIG_ROOM_GAMES } from "../bigRooms";
import { TALK_TO_US } from "./talkToUs";

const money = (amount: number, currency: PlanCurrency) =>
  `${currency === "NGN" ? "₦" : "$"}${amount.toLocaleString("en-US")}`;

const FREE_FEATURES = [
  "Every game",
  `Rooms of up to ${MAX_PLAYERS}`,
  "Quiz topics and community banks",
  "Solo practice",
  `Tests by link for up to ${FREE_PEOPLE} people`,
];

const proFeatures = (people: number) => [
  "Everything in Free",
  "Nobody in your room needs an account",
  "Custom rounds up to 500 in any round-based game",
  `Live rooms of up to ${Math.min(people, MAX_ROOM_PEOPLE)} people`,
  `Tests by link for up to ${people} people`,
  "Your own questions, typed in or from Word, CSV and text files",
  "Everyone’s test scores as a spreadsheet",
  "Each person’s answers",
];

const FAQ: { q: string; a: string }[] = [
  {
    q: "Do my friends need to pay?",
    a: "No. Anyone joins your room or takes your test for free. They play one game without an account, then sign in, also free, to play more. In a Pro host’s room nobody needs an account at all.",
  },
  {
    q: "What files can I import?",
    a: "Word documents (.docx and .doc), CSV files and plain text.",
  },
  {
    q: "Do I need an account for Pro?",
    a: "Yes. Pro belongs to your account, so sign in first. Your first game doesn’t need one, and after that a free account does.",
  },
  {
    q: "Which games work in a big room?",
    a: `${BIG_ROOM_GAMES} Other games take up to ${MAX_PLAYERS}, and everyone else in the room watches. The biggest live room is ${MAX_ROOM_PEOPLE} people; a test can take more.`,
  },
  {
    q: "What if my group grows?",
    a: "Pick a bigger size any time. What’s left of the month you paid for counts towards it.",
  },
  {
    q: "Does it renew by itself?",
    a: "No. You pay for one month at a time, and nothing is charged unless you pay again.",
  },
];

/** A best first guess at the visitor's currency, before the server says where they are. */
function guessCurrency(): PlanCurrency {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz?.includes("Lagos")) return "NGN";
  } catch {
    // Default to USD when timezone detection fails
  }
  return "USD";
}

export function PricingPage() {
  const [currency, setCurrency] = useState<PlanCurrency>(guessCurrency);

  useEffect(() => {
    fetch("/api/geo")
      .then((res) => (res.ok ? (res.json() as Promise<{ currency?: PlanCurrency }>) : null))
      .then((data) => {
        if (data?.currency === "NGN" || data?.currency === "USD") {
          setCurrency(data.currency);
        }
      })
      .catch(() => {
        // Fallback to initial currency if geo lookup fails
      });
  }, []);

  const searchParams =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const paymentStatus = searchParams?.get("payment");
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const [picked, setPicked] = useState<number | null>(null);
  // Someone with Pro starts from the size they have.
  const people = picked ?? (user?.isPro ? (user.people ?? PEOPLE_STEP) : PEOPLE_STEP);

  return (
    <TopLayout active="pricing">
      <div className="pricing">
        {paymentStatus === "success" && (
          <aside className="pricing-banner pricing-banner-success" aria-label="Payment successful">
            <Icon name="crown" size={28} fill />
            <div>
              <strong>Welcome to Whizard Pro</strong>
              <p>
                You can now use your own questions and give tests to more people. If Pro isn’t
                showing yet, reload in a minute.
              </p>
            </div>
            <a className="btn btn-gold btn-small" {...linkTo("/tests/new")}>
              Give a test
            </a>
          </aside>
        )}

        {paymentStatus === "cancelled" && (
          <aside className="pricing-banner pricing-banner-cancelled" aria-label="Payment cancelled">
            <p>Checkout was cancelled. Your card or account was not charged.</p>
          </aside>
        )}

        <section className="pricing-hero" aria-labelledby="pricing-title">
          <div className="pricing-hero-copy">
            <h1 id="pricing-title" className="display pricing-title">
              Playing is free
            </h1>
            <p className="pricing-lead">Go Pro for your own questions and bigger groups.</p>
          </div>
          <div className="currency-toggle" role="group" aria-label="Select currency">
            <button
              type="button"
              className="currency-btn"
              aria-pressed={currency === "NGN"}
              onClick={() => setCurrency("NGN")}
            >
              ₦ NGN
            </button>
            <button
              type="button"
              className="currency-btn"
              aria-pressed={currency === "USD"}
              onClick={() => setCurrency("USD")}
            >
              $ USD
            </button>
          </div>
        </section>

        <ul className="plans" aria-label="Plans">
          <li className="plan">
            <h2 className="plan-name">Free</h2>
            <p className="plan-price">
              <strong>{money(0, currency)}</strong>
            </p>
            <Ticks items={FREE_FEATURES} />
            <a className="btn btn-block plan-btn plan-btn-quiet" {...linkTo("/games")}>
              Play now
            </a>
          </li>
          <li className="plan plan-pro">
            <img className="plan-art" src="/art/pricing/pro.webp" alt="" width={900} height={447} />
            <h2 className="plan-name">Pro</h2>
            <p className="plan-price">
              <strong>{money(proPrice(people, currency), currency)}</strong>
              <span>a month</span>
            </p>
            <label className="plan-people">
              <span>People</span>
              <select value={people} onChange={(event) => setPicked(Number(event.target.value))}>
                {PEOPLE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    Up to {size}
                  </option>
                ))}
              </select>
            </label>
            <Ticks items={proFeatures(people)} />
            <ProButton currency={currency} people={people} />
          </li>
        </ul>

        <section className="pricing-org" aria-labelledby="org-title">
          <p>
            <strong id="org-title">Running a school, church or team?</strong>{" "}
            <span>See how it works, or talk to us about more than {MAX_PEOPLE} people.</span>
          </p>
          <a className="btn pricing-org-btn" {...linkTo("/organisations")}>
            How it works
          </a>
          <a className="btn pricing-org-btn" href={TALK_TO_US} target="_blank" rel="noreferrer">
            Talk to us
          </a>
        </section>

        <section className="pricing-faq" aria-labelledby="faq-title">
          <h2 id="faq-title" className="display pricing-faq-title">
            Questions
          </h2>
          {FAQ.map((item, i) => (
            <details key={item.q} className="faq-item" open={i === 0}>
              <summary>
                {item.q}
                <Icon name="chevronDown" size={18} stroke={2.2} className="faq-chevron" />
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </section>
      </div>
    </TopLayout>
  );
}

function Ticks({ items }: { items: string[] }) {
  return (
    <ul className="plan-ticks">
      {items.map((text) => (
        <li key={text}>
          <Icon name="check" size={20} stroke={2.6} className="plan-check" />
          {text}
        </li>
      ))}
    </ul>
  );
}

const endDay = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** "Go Pro", or another month or size for someone who has it: signs a guest in first, then hands over to the Bachs checkout. */
function ProButton({ currency, people }: { currency: PlanCurrency; people: number }) {
  const account = useAccount();
  const user = account.status === "ready" ? account.user : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const has = user?.isPro ? (user.people ?? PEOPLE_STEP) : null;
  // Pro that was given for good has nothing to pay for.
  const unending = has !== null && user?.proUntil === null;

  const handleUpgrade = async () => {
    if (!user) {
      navigate(`/account?next=${encodeURIComponent("/pricing")}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<CheckoutResponse>("/api/payments/bachs/checkout", {
        method: "POST",
        body: { currency, people },
      });
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      } else {
        throw new Error("Checkout URL was not received.");
      }
    } catch (err: unknown) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Could not start checkout. Please try again.");
    }
  };

  const label =
    has === null
      ? "Go Pro"
      : has === people
        ? "Add another month"
        : `Change to ${people} people for a month`;

  return (
    <div className="pro-action">
      {has !== null && (
        <p className="plan-now">
          <Icon name="crown" size={18} fill />
          You have Pro for up to {has} people
          {user?.proUntil ? `, until ${endDay(user.proUntil)}` : ""}
        </p>
      )}
      {!unending && (
        <button
          className="btn btn-gold btn-block plan-btn"
          onClick={() => void handleUpgrade()}
          disabled={busy}
        >
          <ActionSwapCascadeText value={busy ? "starting" : label}>
            {busy ? "Starting checkout…" : label}
          </ActionSwapCascadeText>
        </button>
      )}
      {error && (
        <p className="pro-error error small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
