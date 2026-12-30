import { reactionsForSeason, type ReactionEmoji } from "@whizard/protocol";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { RoomClient, RoomReaction } from "../roomClient";
import { useActiveSeason } from "../site";
import { play } from "../sounds";
import { ChatButton } from "./chat/ChatButton";

interface FloatingReaction extends RoomReaction {
  /** Horizontal lane percentage (12–82) so bursts spread naturally across the screen. */
  lane: number;
  /** Slight horizontal drift in px as it floats up. */
  drift: number;
}

const MAX_BURSTS = 16;
const BURST_LIFETIME_MS = 2500;
const COOLDOWN_MS = 500;

/**
 * Live floating emoji reactions for everyone in a room (lobby, active game, or podium).
 * Renders an unobtrusive bottom-right trigger that opens a quick 8-emoji bar, plus a
 * pointer-events-none stage where bursts float upward with the sender's nickname.
 */
export function LiveReactions({
  client,
  playerId,
  watching = false,
}: {
  client: RoomClient;
  playerId: string | null;
  /** Shows everyone's reactions without a button to send one: a television, or the lobby. */
  watching?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [bursts, setBursts] = useState<FloatingReaction[]>([]);
  const [cooling, setCooling] = useState(false);
  const laneCursor = useRef(0);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const season = useActiveSeason();
  const trayEmojis = reactionsForSeason(season);
  const closedIcon = season === "holiday" ? "🎄" : season === "new_year" ? "🥂" : "🔥";

  useEffect(() => {
    const activeTimers = timers.current;
    const off = client.onReaction((reaction) => {
      // Spread lanes deterministically with a touch of randomness so bursts never stack on one line.
      const baseLanes = [16, 68, 34, 80, 24, 56, 74, 42];
      const lane = baseLanes[laneCursor.current++ % baseLanes.length]! + (Math.random() * 8 - 4);
      const drift = Math.round(Math.random() * 36 - 18);
      const item: FloatingReaction = { ...reaction, lane, drift };

      setBursts((prev) => [...prev.slice(-(MAX_BURSTS - 1)), item]);
      if (reaction.playerId !== playerId) play("pop");

      const timer = setTimeout(() => {
        activeTimers.delete(timer);
        setBursts((prev) => prev.filter((b) => b.id !== reaction.id));
      }, BURST_LIFETIME_MS);
      activeTimers.add(timer);
    });
    return () => {
      off();
      for (const t of activeTimers) clearTimeout(t);
      activeTimers.clear();
    };
  }, [client, playerId]);

  const send = (emoji: ReactionEmoji) => {
    if (cooling) return;
    setCooling(true);
    play("pop");
    client.react(emoji);
    const activeTimers = timers.current;
    const t = setTimeout(() => {
      activeTimers.delete(t);
      setCooling(false);
    }, COOLDOWN_MS);
    activeTimers.add(t);
  };

  return (
    <>
      <div className="react-stage" aria-hidden="true">
        {bursts.map((b) => (
          <div
            key={b.id}
            className={`react-burst${b.playerId === playerId ? " mine" : ""}`}
            style={
              {
                "--lane": `${b.lane}%`,
                "--drift": `${b.drift}px`,
              } as CSSProperties
            }
          >
            <span className="react-emoji">{b.emoji}</span>
            <span className="react-who">{b.playerId === playerId ? "You" : b.nickname}</span>
          </div>
        ))}
      </div>

      <div
        className={`react-dock${open ? " open" : ""}`}
        role="region"
        aria-label="Room reactions"
        hidden={watching}
      >
        {open && (
          <div className="react-tray" role="group" aria-label="Send a reaction">
            {trayEmojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="react-pick"
                disabled={cooling}
                aria-label={`React with ${emoji}`}
                onClick={() => send(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
        <ChatButton className="react-toggle" />
        <button
          type="button"
          className="react-toggle"
          aria-expanded={open}
          aria-label={open ? "Hide reactions" : "Open reactions"}
          onClick={() => setOpen((v) => !v)}
        >
          <span aria-hidden="true">{open ? "✕" : closedIcon}</span>
        </button>
      </div>
    </>
  );
}
