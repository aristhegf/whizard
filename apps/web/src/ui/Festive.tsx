import type { GameId } from "@whizard/game-core";
import type { ActiveSeason } from "@whizard/protocol";
import { useState, type CSSProperties } from "react";
import { usePrefersStill } from "../display";
import { useActiveSeason } from "../site";
import { Icon } from "./Icon";
import { useToast } from "./toast";

interface BulbSpec {
  color: string;
  glow: string;
  delay: string;
  desktopOnly?: boolean;
}

const HOLIDAY_BULBS: BulbSpec[] = [
  { color: "#fbbf24", glow: "rgb(251 191 36 / 55%)", delay: "0s" },
  { color: "#34d399", glow: "rgb(52 211 153 / 50%)", delay: "1.1s", desktopOnly: true },
  { color: "#fb7185", glow: "rgb(251 113 133 / 55%)", delay: "2.2s" },
  { color: "#fef08a", glow: "rgb(254 240 138 / 55%)", delay: "0.6s", desktopOnly: true },
  { color: "#34d399", glow: "rgb(52 211 153 / 50%)", delay: "1.8s" },
  { color: "#fbbf24", glow: "rgb(251 191 36 / 55%)", delay: "2.9s", desktopOnly: true },
  { color: "#fb7185", glow: "rgb(251 113 133 / 55%)", delay: "0.4s" },
  { color: "#93c5fd", glow: "rgb(147 197 253 / 50%)", delay: "1.5s", desktopOnly: true },
  { color: "#fbbf24", glow: "rgb(251 191 36 / 55%)", delay: "2.5s" },
  { color: "#34d399", glow: "rgb(52 211 153 / 50%)", delay: "0.9s", desktopOnly: true },
  { color: "#fb7185", glow: "rgb(251 113 133 / 55%)", delay: "1.9s" },
  { color: "#fef08a", glow: "rgb(254 240 138 / 55%)", delay: "3.2s", desktopOnly: true },
];

const NEW_YEAR_BULBS: BulbSpec[] = HOLIDAY_BULBS.map((b, i) => ({
  ...b,
  color: i % 2 === 0 ? "#fde047" : "#ddd6fe",
  glow: i % 2 === 0 ? "rgb(253 224 71 / 58%)" : "rgb(196 181 253 / 52%)",
}));

type ParticleKind = "soft" | "flake" | "glitter";
type ParticleTone = "snow" | "gold" | "champagne" | "lilac";

interface ParticleSpec {
  x: string;
  size: string;
  dur: string;
  delay: string;
  sway: string;
  drift: string;
  opacity: number;
  kind: ParticleKind;
  tone: ParticleTone;
  twinkleDur?: string;
  desktopOnly?: boolean;
}

const AMBIENT_PARTICLES: ParticleSpec[] = [
  // Far layer: soft out-of-focus snow bokeh for atmospheric depth
  {
    x: "3%",
    size: "7px",
    dur: "24s",
    delay: "-4s",
    sway: "22px",
    drift: "16px",
    opacity: 0.34,
    kind: "soft",
    tone: "snow",
  },
  {
    x: "11%",
    size: "6px",
    dur: "26s",
    delay: "-15s",
    sway: "-18px",
    drift: "12px",
    opacity: 0.3,
    kind: "soft",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "20%",
    size: "8px",
    dur: "22s",
    delay: "-9s",
    sway: "24px",
    drift: "18px",
    opacity: 0.32,
    kind: "soft",
    tone: "champagne",
  },
  {
    x: "29%",
    size: "6px",
    dur: "25s",
    delay: "-19s",
    sway: "-20px",
    drift: "14px",
    opacity: 0.28,
    kind: "soft",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "38%",
    size: "7px",
    dur: "23s",
    delay: "-2s",
    sway: "18px",
    drift: "10px",
    opacity: 0.34,
    kind: "soft",
    tone: "snow",
  },
  {
    x: "48%",
    size: "8px",
    dur: "27s",
    delay: "-13s",
    sway: "-24px",
    drift: "16px",
    opacity: 0.3,
    kind: "soft",
    tone: "gold",
    desktopOnly: true,
  },
  {
    x: "57%",
    size: "6px",
    dur: "21s",
    delay: "-17s",
    sway: "20px",
    drift: "12px",
    opacity: 0.32,
    kind: "soft",
    tone: "snow",
  },
  {
    x: "66%",
    size: "7px",
    dur: "25s",
    delay: "-6s",
    sway: "-19px",
    drift: "18px",
    opacity: 0.29,
    kind: "soft",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "76%",
    size: "8px",
    dur: "22s",
    delay: "-11s",
    sway: "22px",
    drift: "14px",
    opacity: 0.34,
    kind: "soft",
    tone: "champagne",
  },
  {
    x: "85%",
    size: "6px",
    dur: "26s",
    delay: "-21s",
    sway: "-16px",
    drift: "12px",
    opacity: 0.3,
    kind: "soft",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "93%",
    size: "7px",
    dur: "23s",
    delay: "-8s",
    sway: "18px",
    drift: "16px",
    opacity: 0.32,
    kind: "soft",
    tone: "snow",
  },
  {
    x: "98%",
    size: "6px",
    dur: "24s",
    delay: "-16s",
    sway: "-14px",
    drift: "10px",
    opacity: 0.28,
    kind: "soft",
    tone: "gold",
    desktopOnly: true,
  },

  // Mid/Foreground layer: crisp falling snowflakes
  {
    x: "6%",
    size: "4.5px",
    dur: "14s",
    delay: "-2s",
    sway: "26px",
    drift: "22px",
    opacity: 0.78,
    kind: "flake",
    tone: "snow",
  },
  {
    x: "13%",
    size: "3.5px",
    dur: "16s",
    delay: "-10s",
    sway: "-20px",
    drift: "18px",
    opacity: 0.68,
    kind: "flake",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "19%",
    size: "5px",
    dur: "12.5s",
    delay: "-6.5s",
    sway: "24px",
    drift: "20px",
    opacity: 0.84,
    kind: "flake",
    tone: "snow",
  },
  {
    x: "26%",
    size: "4px",
    dur: "15.5s",
    delay: "-13s",
    sway: "-22px",
    drift: "16px",
    opacity: 0.72,
    kind: "flake",
    tone: "champagne",
    desktopOnly: true,
  },
  {
    x: "33%",
    size: "4.5px",
    dur: "13.5s",
    delay: "-3.5s",
    sway: "20px",
    drift: "24px",
    opacity: 0.8,
    kind: "flake",
    tone: "snow",
  },
  {
    x: "41%",
    size: "3.5px",
    dur: "17s",
    delay: "-11.5s",
    sway: "-18px",
    drift: "14px",
    opacity: 0.66,
    kind: "flake",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "49%",
    size: "5px",
    dur: "12s",
    delay: "-8s",
    sway: "28px",
    drift: "20px",
    opacity: 0.86,
    kind: "flake",
    tone: "snow",
  },
  {
    x: "55%",
    size: "4px",
    dur: "15s",
    delay: "-1.5s",
    sway: "-24px",
    drift: "18px",
    opacity: 0.74,
    kind: "flake",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "63%",
    size: "4.5px",
    dur: "13s",
    delay: "-9.5s",
    sway: "22px",
    drift: "22px",
    opacity: 0.82,
    kind: "flake",
    tone: "snow",
  },
  {
    x: "71%",
    size: "3.5px",
    dur: "16.5s",
    delay: "-5s",
    sway: "-20px",
    drift: "16px",
    opacity: 0.7,
    kind: "flake",
    tone: "champagne",
    desktopOnly: true,
  },
  {
    x: "78%",
    size: "5px",
    dur: "12.5s",
    delay: "-11s",
    sway: "25px",
    drift: "24px",
    opacity: 0.84,
    kind: "flake",
    tone: "snow",
  },
  {
    x: "86%",
    size: "4px",
    dur: "15s",
    delay: "-4s",
    sway: "-22px",
    drift: "18px",
    opacity: 0.74,
    kind: "flake",
    tone: "snow",
    desktopOnly: true,
  },
  {
    x: "92%",
    size: "4.5px",
    dur: "14s",
    delay: "-7.5s",
    sway: "20px",
    drift: "20px",
    opacity: 0.8,
    kind: "flake",
    tone: "snow",
  },
  {
    x: "97%",
    size: "3.5px",
    dur: "16s",
    delay: "-12.5s",
    sway: "-16px",
    drift: "14px",
    opacity: 0.68,
    kind: "flake",
    tone: "snow",
    desktopOnly: true,
  },

  // Twinkling 4-point glitter sparkles drifting gently downward
  {
    x: "8%",
    size: "10px",
    dur: "15s",
    delay: "-5.5s",
    sway: "24px",
    drift: "18px",
    opacity: 0.86,
    kind: "glitter",
    tone: "gold",
    twinkleDur: "2.6s",
  },
  {
    x: "16%",
    size: "8px",
    dur: "18s",
    delay: "-12s",
    sway: "-18px",
    drift: "14px",
    opacity: 0.74,
    kind: "glitter",
    tone: "champagne",
    twinkleDur: "3.1s",
    desktopOnly: true,
  },
  {
    x: "24%",
    size: "11px",
    dur: "14s",
    delay: "-1.8s",
    sway: "22px",
    drift: "20px",
    opacity: 0.88,
    kind: "glitter",
    tone: "gold",
    twinkleDur: "2.4s",
  },
  {
    x: "32%",
    size: "8px",
    dur: "17s",
    delay: "-10.5s",
    sway: "-24px",
    drift: "16px",
    opacity: 0.76,
    kind: "glitter",
    tone: "snow",
    twinkleDur: "2.9s",
    desktopOnly: true,
  },
  {
    x: "40%",
    size: "10px",
    dur: "15.5s",
    delay: "-7.2s",
    sway: "20px",
    drift: "22px",
    opacity: 0.84,
    kind: "glitter",
    tone: "champagne",
    twinkleDur: "2.7s",
  },
  {
    x: "47%",
    size: "9px",
    dur: "19s",
    delay: "-14.5s",
    sway: "-20px",
    drift: "14px",
    opacity: 0.78,
    kind: "glitter",
    tone: "gold",
    twinkleDur: "3.3s",
    desktopOnly: true,
  },
  {
    x: "54%",
    size: "11px",
    dur: "13.5s",
    delay: "-3.2s",
    sway: "26px",
    drift: "18px",
    opacity: 0.88,
    kind: "glitter",
    tone: "gold",
    twinkleDur: "2.3s",
  },
  {
    x: "61%",
    size: "8px",
    dur: "17.5s",
    delay: "-11.8s",
    sway: "-22px",
    drift: "16px",
    opacity: 0.74,
    kind: "glitter",
    tone: "lilac",
    twinkleDur: "3.0s",
    desktopOnly: true,
  },
  {
    x: "69%",
    size: "10px",
    dur: "15s",
    delay: "-6.4s",
    sway: "22px",
    drift: "20px",
    opacity: 0.86,
    kind: "glitter",
    tone: "champagne",
    twinkleDur: "2.5s",
  },
  {
    x: "75%",
    size: "9px",
    dur: "18.5s",
    delay: "-15.2s",
    sway: "-18px",
    drift: "14px",
    opacity: 0.76,
    kind: "glitter",
    tone: "gold",
    twinkleDur: "3.2s",
    desktopOnly: true,
  },
  {
    x: "82%",
    size: "11px",
    dur: "14.5s",
    delay: "-2.6s",
    sway: "24px",
    drift: "22px",
    opacity: 0.9,
    kind: "glitter",
    tone: "gold",
    twinkleDur: "2.4s",
  },
  {
    x: "89%",
    size: "8px",
    dur: "17s",
    delay: "-9.8s",
    sway: "-20px",
    drift: "16px",
    opacity: 0.78,
    kind: "glitter",
    tone: "snow",
    twinkleDur: "2.8s",
    desktopOnly: true,
  },
  {
    x: "94%",
    size: "10px",
    dur: "16s",
    delay: "-13.4s",
    sway: "18px",
    drift: "18px",
    opacity: 0.84,
    kind: "glitter",
    tone: "champagne",
    twinkleDur: "2.6s",
  },
  {
    x: "44%",
    size: "9px",
    dur: "16.5s",
    delay: "-8.6s",
    sway: "-16px",
    drift: "16px",
    opacity: 0.8,
    kind: "glitter",
    tone: "lilac",
    twinkleDur: "3.1s",
    desktopOnly: true,
  },
];

/** Subtle fairy-light / starlight seam along the bottom edge of the top navigation bar. */
export function FestiveTopTrim({ season }: { season: ActiveSeason }) {
  if (!season) return null;
  const bulbs = season === "new_year" ? NEW_YEAR_BULBS : HOLIDAY_BULBS;
  return (
    <div
      className={`festive-top-trim${season === "new_year" ? " is-new-year" : ""}`}
      aria-hidden="true"
    >
      <div className="festive-top-wire" />
      <div className="festive-bulbs">
        {bulbs.map((b, i) => (
          <span
            key={i}
            className={`festive-bulb${b.desktopOnly ? " desktop-only" : ""}`}
            style={
              {
                "--bulb-color": b.color,
                "--bulb-glow": b.glow,
                "--bulb-delay": b.delay,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Layered GPU-composited snowfall & twinkling 4-point glitter backdrop that replaces the
 * year-round cursor ring field on browse pages and the pre-game lobby during a festive season.
 * Completely unmounted during active gameplay, timed exams, admin, and reduced motion.
 */
export function FestiveAmbient() {
  const season = useActiveSeason();
  const still = usePrefersStill();
  if (!season || still) return null;

  const isNewYear = season === "new_year";

  return (
    <div className={`festive-ambient${isNewYear ? " is-new-year" : ""}`} aria-hidden="true">
      {AMBIENT_PARTICLES.map((p, i) => {
        // In New Year mode, snow flakes shift into warm gold/champagne/lilac stardust & glitters.
        const tone: ParticleTone = isNewYear
          ? i % 3 === 0
            ? "gold"
            : i % 3 === 1
              ? "champagne"
              : "lilac"
          : p.tone;
        const kind: ParticleKind =
          isNewYear && p.kind === "flake" && i % 2 === 0 ? "glitter" : p.kind;
        return (
          <span
            key={i}
            className={[
              "festive-drop",
              `is-${kind}`,
              `tone-${tone}`,
              p.desktopOnly ? "desktop-only" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={
              {
                "--drop-x": p.x,
                "--drop-size": kind === "glitter" && p.kind !== "glitter" ? "8.5px" : p.size,
                "--drop-dur": p.dur,
                "--drop-delay": p.delay,
                "--drop-sway": p.sway,
                "--drop-drift": p.drift,
                "--drop-opacity": p.opacity,
                "--twinkle-dur": p.twinkleDur ?? "2.8s",
              } as CSSProperties
            }
          >
            <span className="festive-particle" />
          </span>
        );
      })}
    </div>
  );
}

const DISMISS_STORAGE_KEY = "whizard:festive-spotlight-dismissed";

const PARTY_PICKS: { label: string; game: GameId }[] = [
  { label: "Most Likely To", game: "most-likely-to" },
  { label: "Draw & Guess", game: "draw-and-guess" },
  { label: "Say What?!", game: "say-what" },
];

/**
 * Featured "Holiday Game Night" / "New Year Game Night" event spotlight on the All Games page,
 * launching the dedicated Holiday & Christmas Trivia quiz or top group party games in one tap.
 */
export function HolidaySpotlight({
  onStartRoom,
  formatError,
}: {
  onStartRoom: (settings?: Record<string, unknown>, game?: GameId) => Promise<void>;
  formatError: (error: unknown) => string;
}) {
  const season = useActiveSeason();
  const toast = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [dismissedFor, setDismissedFor] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(DISMISS_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  if (!season || dismissedFor === season) return null;

  const isNewYear = season === "new_year";

  const launch = (key: string, settings?: Record<string, unknown>, game?: GameId) => {
    if (busyKey) return;
    setBusyKey(key);
    onStartRoom(settings, game).catch((error: unknown) => {
      setBusyKey(null);
      toast.show({ title: formatError(error), status: "error" });
    });
  };

  return (
    <aside
      className={`festive-spotlight${isNewYear ? " is-new-year" : ""}`}
      aria-label={isNewYear ? "New Year Game Night" : "Holiday Game Night"}
    >
      <button
        type="button"
        className="festive-spotlight-close"
        aria-label="Dismiss festive spotlight"
        onClick={() => {
          setDismissedFor(season);
          try {
            sessionStorage.setItem(DISMISS_STORAGE_KEY, season);
          } catch {
            // Ignore storage restrictions
          }
        }}
      >
        ×
      </button>

      <div className="festive-spotlight-main">
        <span className="festive-kicker">
          <span aria-hidden="true">{isNewYear ? "✨" : "🎄"}</span>
          {isNewYear ? "New Year Edition" : "Festive Season"}
        </span>
        <h2 className="festive-spotlight-title">
          {isNewYear ? "New Year Game Night" : "Holiday Game Night"}
        </h2>
        <p className="festive-spotlight-copy">
          {isNewYear
            ? "Ring in the New Year together — share a room code for Holiday & New Year Trivia or fire up a live party round."
            : "Gather friends and family with one room code — test everyone on Holiday & Christmas Trivia or jump into a party favourite."}
        </p>
        <div className="festive-spotlight-actions">
          <button
            type="button"
            className="festive-cta-gold"
            disabled={busyKey !== null}
            onClick={() => launch("holiday-quiz", { category: "holiday" })}
          >
            <span>{busyKey === "holiday-quiz" ? "Opening…" : "Play Holiday Trivia"}</span>
            <Icon name="arrowRight" size={17} stroke={2.5} />
          </button>
          {PARTY_PICKS.map((pick) => (
            <button
              key={pick.game}
              type="button"
              className="festive-pick-chip"
              disabled={busyKey !== null}
              onClick={() => launch(pick.game, undefined, pick.game)}
            >
              {busyKey === pick.game ? "Opening…" : pick.label}
            </button>
          ))}
        </div>
      </div>

      <img
        className="festive-spotlight-art"
        src="/art/topics/holiday.webp"
        alt=""
        width={112}
        height={112}
      />
    </aside>
  );
}

/** Compact festive pill on the guest Welcome hero launching Holiday Trivia in one tap. */
export function HolidayWelcomePill({
  onStartRoom,
  formatError,
}: {
  onStartRoom: (settings?: Record<string, unknown>, game?: GameId) => Promise<void>;
  formatError: (error: unknown) => string;
}) {
  const season = useActiveSeason();
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  if (!season) return null;

  const isNewYear = season === "new_year";

  return (
    <button
      type="button"
      className={`festive-welcome-pill${isNewYear ? " is-new-year" : ""}`}
      disabled={opening}
      onClick={() => {
        setOpening(true);
        onStartRoom({ category: "holiday" }).catch((error: unknown) => {
          setOpening(false);
          toast.show({ title: formatError(error), status: "error" });
        });
      }}
    >
      <span className="festive-welcome-dot" aria-hidden="true">
        {isNewYear ? "✨" : "🎄"}
      </span>
      <span>
        {opening
          ? "Starting Holiday Trivia…"
          : isNewYear
            ? "New Year Edition · Play Holiday Trivia"
            : "Festive Season · Play Holiday & Christmas Trivia"}
      </span>
      <Icon name="arrowRight" size={15} stroke={2.4} />
    </button>
  );
}
