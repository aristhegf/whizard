import {
  generateSeekRoom,
  SEEK_THEME_DEFINITIONS,
  type SeekAndFindView,
  type SeekStanding,
} from "@whizard/game-core";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePrefersStill } from "../../display";
import type { RoomClient, RoomSnapshot } from "../../roomClient";
import { play } from "../../sounds";
import { Avatar } from "../../ui/Avatar";
import { ChatButton } from "../../ui/chat/ChatButton";
import { Icon } from "../../ui/Icon";
import { Podium } from "../../ui/Podium";
import { ProCheckoutDialog } from "../../ui/ProGate";
import { SettingsButton } from "../../ui/SettingsDialog";
import { useServerNow } from "../../useServerNow";
import { CountdownNumber } from "../play";
import type { HintIndicator, HoverHint, SeekEngineHandle } from "./engine/seekEngine";
import { SeekItemIcon } from "./SeekIcons";
import { VirtualJoystick } from "./VirtualJoystick";

interface Props {
  view: SeekAndFindView;
  client: RoomClient;
  room: RoomSnapshot;
  playerId: string;
  isHost: boolean;
  latency: ReactNode;
  onQuit: () => void;
}

function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function SeekAndFindScreen(props: Props) {
  const { view } = props;
  const access = view.me?.access;
  const trialBlocked = access !== undefined && (access.tier === "locked" || access.trialExpired);
  const [dismissedPaywall, setDismissedPaywall] = useState(false);

  if (view.final && (!trialBlocked || dismissedPaywall)) {
    return <SeekResults {...props} />;
  }

  return (
    <SeekPlay
      {...props}
      trialBlocked={trialBlocked}
      dismissedPaywall={dismissedPaywall}
      onDismissPaywall={() => setDismissedPaywall(true)}
    />
  );
}

function SeekPlay({
  view,
  client,
  room,
  playerId,
  isHost,
  latency,
  onQuit,
  trialBlocked,
  dismissedPaywall,
  onDismissPaywall,
}: Props & {
  trialBlocked: boolean;
  dismissedPaywall: boolean;
  onDismissPaywall: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SeekEngineHandle | null>(null);
  const still = usePrefersStill();
  const serverNow = useCallback(() => client.serverNow(), [client]);
  const now = useServerNow(serverNow, true, 200);

  const [engineReady, setEngineReady] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoverHint, setHoverHint] = useState<HoverHint | null>(null);
  const [hintArrow, setHintArrow] = useState<HintIndicator>({ visible: false, arrowAngle: null });
  const [toast, setToast] = useState<{ text: string; tone: "good" | "bad" | "info" } | null>(null);
  const [boardOpen, setBoardOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const toastTimer = useRef<number>(0);
  const showToast = useCallback((text: string, tone: "good" | "bad" | "info" = "info") => {
    window.clearTimeout(toastTimer.current);
    setToast({ text, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // Deterministic 3D room derived locally from the exact same server seed
  const generatedRoom = useMemo(
    () => generateSeekRoom(view.seed, view.theme, view.difficulty),
    [view.seed, view.theme, view.difficulty],
  );
  const themeName = SEEK_THEME_DEFINITIONS[view.theme].name;

  const me = view.me;
  const countdownMs = Math.max(0, view.startsAt - now);
  const inCountdown = countdownMs > 0;
  const playing =
    !inCountdown &&
    !view.final &&
    !trialBlocked &&
    me !== null &&
    !me.spectator &&
    !me.finished &&
    !me.outOfTime;

  const missStunned = me !== null && now < me.missCooldownUntil;
  const hintCooldownSec = me ? Math.ceil(Math.max(0, me.hintCooldownUntil - now) / 1000) : 0;

  // Trial countdown remaining (ms) for free trial players
  const trialLeftMs =
    me?.access.tier === "trial" && me.access.trialEndsAt !== null
      ? Math.max(0, me.access.trialEndsAt - now)
      : null;

  // Keep latest callbacks in refs so the WebGL engine mounts once per room seed
  const clientRef = useRef(client);
  const showToastRef = useRef(showToast);
  const missStunRef = useRef(missStunned);
  useEffect(() => {
    clientRef.current = client;
    showToastRef.current = showToast;
    missStunRef.current = missStunned;
  });

  // Lazy-load Three.js POV engine only when entering Seek & Find
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    void import("./engine/seekEngine")
      .then(({ createSeekEngine }) => {
        if (cancelled || !canvasRef.current) return;
        const handle = createSeekEngine(canvasRef.current, generatedRoom, still, {
          onOpenContainer(containerId, pos) {
            play("pop");
            clientRef.current.act({ type: "open", containerId, pos });
          },
          onGrabTarget(itemId, pos) {
            play("correct");
            const item = generatedRoom.props.find((p) => p.id === itemId);
            showToastRef.current(`Found ${item?.label ?? "item"}! +200`, "good");
            clientRef.current.act({ type: "found", itemId, pos });
          },
          onWrongGrab(propLabel) {
            if (missStunRef.current) return;
            play("wrong");
            showToastRef.current(`${propLabel} isn’t on your list (-25)`, "bad");
            clientRef.current.act({ type: "miss" });
          },
          onTooFar() {
            showToastRef.current("Move closer to open that", "info");
          },
          onHover: setHoverHint,
          onHintArrow: setHintArrow,
          onReady: () => setEngineReady(true),
          onError: (msg) => setWebglError(msg),
        });
        engineRef.current = handle;
      })
      .catch(() => {
        if (!cancelled) setWebglError("Could not load the 3D scene. Please refresh and try again.");
      });

    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
      window.clearTimeout(toastTimer.current);
    };
  }, [generatedRoom, still]);

  // Sync authoritative server state (found items, opened containers, active hint, interactive gate)
  useEffect(() => {
    engineRef.current?.syncState({
      foundIds: me?.foundIds ?? [],
      openedContainers: me?.openedContainers ?? [],
      activeHint:
        me?.activeHint && now < me.activeHint.expiresAt
          ? { itemId: me.activeHint.itemId, containerId: me.activeHint.containerId }
          : null,
      interactive: playing && !missStunned && !boardOpen && !checkoutOpen,
    });
  }, [
    me?.foundIds,
    me?.openedContainers,
    me?.activeHint,
    now,
    playing,
    missStunned,
    boardOpen,
    checkoutOpen,
  ]);

  // Keyboard shortcut: H triggers Magic Pulse
  const triggerHint = useCallback(() => {
    if (!playing || hintCooldownSec > 0) return;
    play("pop");
    client.act({ type: "hint" });
    showToast("Magic Pulse activated! Follow the glow (-100)", "info");
  }, [playing, hintCooldownSec, client, showToast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === "h" &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(document.activeElement instanceof HTMLTextAreaElement)
      ) {
        triggerHint();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triggerHint]);

  const myStanding = view.standings.find((s) => s.playerId === playerId);
  const remainingClockMs =
    view.mode === "speed" ? Math.max(0, view.endsAt - now) : Math.max(0, now - view.startsAt);
  const lowTime = view.mode === "speed" && remainingClockMs <= 20_000 && !inCountdown;

  // Sort checklist so unfound targets stay first and found items slide smoothly to the right
  const orderedChecklist = useMemo(() => {
    const unfound = view.checklist.filter((c) => !c.found);
    const found = view.checklist.filter((c) => c.found);
    return [...unfound, ...found];
  }, [view.checklist]);

  const avatars = useMemo(() => new Map(room.players.map((p) => [p.id, p.avatar])), [room.players]);

  const showPaywallOverlay = trialBlocked && !dismissedPaywall;

  return (
    <div className={`seek-viewport${missStunned ? " seek-stunned" : ""}`}>
      <canvas
        ref={canvasRef}
        className="seek-canvas"
        aria-label={`Seek and Find 3D room: ${themeName}`}
      />

      {/* Top floating translucent HUD */}
      <header className="seek-hud-top">
        <div className="seek-hud-left">
          <span className="seek-pill seek-pill-progress" aria-label="Items found">
            <Icon name="search" size={16} />
            <strong>
              {me?.foundIds.length ?? 0}/{view.totalTargets}
            </strong>
          </span>
          <span
            className={`seek-pill seek-pill-timer${lowTime ? " low" : ""}`}
            role="timer"
            aria-label={view.mode === "speed" ? "Time remaining" : "Elapsed time"}
          >
            <Icon name="clock" size={15} />
            <strong>{inCountdown ? "Ready" : formatClock(remainingClockMs)}</strong>
          </span>
          <span className="seek-pill seek-pill-score">
            <strong>{(me?.score ?? 0).toLocaleString("en-US")}</strong>
            <span>pts</span>
          </span>
          {trialLeftMs !== null && !trialBlocked && (
            <button
              type="button"
              className={`seek-pill seek-pill-trial${trialLeftMs <= 10_000 ? " low" : ""}`}
              onClick={() => setCheckoutOpen(true)}
            >
              <Icon name="crown" size={14} fill />
              <span>
                Trial {me!.access.trialsUsed}/{me!.access.trialsMax} · {formatClock(trialLeftMs)}
              </span>
            </button>
          )}
        </div>

        <div className="seek-hud-right">
          {playing && (
            <button
              type="button"
              className={`seek-pill seek-pill-hint${hintCooldownSec > 0 ? " cooling" : ""}`}
              disabled={hintCooldownSec > 0}
              onClick={triggerHint}
              title="Magic Pulse hint (H) — costs 100 pts"
            >
              <Icon name="star" size={16} fill />
              <span>{hintCooldownSec > 0 ? `${hintCooldownSec}s` : "Pulse"}</span>
            </button>
          )}
          <button
            type="button"
            className="seek-pill seek-pill-rank"
            onClick={() => setBoardOpen((v) => !v)}
            aria-expanded={boardOpen}
          >
            <Icon name="trophy" size={15} />
            <strong>#{myStanding?.rank ?? "-"}</strong>
            <span className="seek-rank-count">· {view.standings.length}</span>
          </button>
          <span className="seek-hud-icons">
            <span className="seek-latency">{latency}</span>
            <ChatButton />
            <SettingsButton iconOnly />
            <button type="button" className="icon-btn play-quit" aria-label="Quit" onClick={onQuit}>
              <Icon name="logout" size={20} />
            </button>
          </span>
        </div>
      </header>

      {/* Subtle room title + controls cue while playing */}
      {playing && hoverHint && (
        <div className={`seek-hover-chip action-${hoverHint.action}`} aria-live="polite">
          {hoverHint.label}
        </div>
      )}

      {/* Off-screen Magic Pulse directional arrow */}
      {hintArrow.visible && hintArrow.arrowAngle !== null && (
        <div
          className="seek-hint-compass"
          style={{ transform: `translate(-50%, -50%) rotate(${hintArrow.arrowAngle}rad)` }}
          aria-hidden="true"
        >
          <span>▲</span>
        </div>
      )}

      {/* Feedback toast */}
      {toast && (
        <div className={`seek-toast tone-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}

      {/* Collapsible live leaderboard drawer */}
      {boardOpen && (
        <aside className="seek-drawer" aria-label="Live standings">
          <div className="seek-drawer-head">
            <h3>{themeName}</h3>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setBoardOpen(false)}
              aria-label="Close standings"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <ol className="seek-drawer-list">
            {view.standings.map((s) => (
              <li
                key={s.playerId}
                className={`seek-drawer-row${s.playerId === playerId ? " me" : ""}`}
              >
                <span className="seek-drawer-rank">#{s.rank}</span>
                <Avatar id={avatars.get(s.playerId) ?? null} name={s.nickname} size={26} />
                <span className="seek-drawer-name">{s.nickname}</span>
                <span className="seek-drawer-stat">
                  {s.locked ? (
                    "Pro"
                  ) : (
                    <>
                      <b>
                        {s.found}/{s.total}
                      </b>
                      {s.timeMs !== null ? ` · ${formatClock(s.timeMs)}` : ""}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </aside>
      )}

      {/* Mobile virtual thumbstick (bottom-left above checklist strip) */}
      {playing && (
        <VirtualJoystick
          disabled={!playing || missStunned}
          onMove={(x, y) => engineRef.current?.setJoystick(x, y)}
        />
      )}

      {/* Controls helper pill on desktop */}
      {playing && engineReady && (
        <div className="seek-controls-hint" aria-hidden="true">
          WASD move · Drag to look · Click to grab/open · H for Pulse
        </div>
      )}

      {/* Always-visible slim bottom checklist strip */}
      <footer className="seek-checklist-bar" aria-label="Items to find">
        <ul className="seek-checklist">
          {orderedChecklist.map((item) => {
            const isHard = view.difficulty === "hard";
            const isMedium = view.difficulty === "medium";
            return (
              <li
                key={item.id}
                className={`seek-chip${item.found ? " found" : ""}${isHard ? " clue" : ""}`}
              >
                {item.found ? (
                  <span className="seek-chip-check" aria-hidden="true">
                    <Icon name="check" size={15} />
                  </span>
                ) : !isHard ? (
                  <SeekItemIcon
                    name={item.icon}
                    color={item.color}
                    monochrome={isMedium}
                    size={18}
                  />
                ) : (
                  <span className="seek-chip-clue-dot" aria-hidden="true">
                    ?
                  </span>
                )}
                <span className="seek-chip-text">
                  {isHard && !item.found ? item.clue : item.label}
                </span>
              </li>
            );
          })}
        </ul>
      </footer>

      {/* 3-2-1 Get Ready countdown overlay */}
      {inCountdown && !showPaywallOverlay && (
        <div className="seek-overlay">
          <div className="seek-overlay-card">
            <p className="seek-overlay-kicker">{themeName}</p>
            <CountdownNumber value={Math.max(1, Math.ceil(countdownMs / 1000))} />
            <p className="seek-overlay-sub">
              Find all {view.totalTargets}{" "}
              {view.difficulty === "hard" ? "relics from their clues" : "hidden items"}!
            </p>
          </div>
        </div>
      )}

      {/* Finished waiting overlay (Speed mode while other players finish) */}
      {!view.final && me?.finished && !showPaywallOverlay && (
        <div className="seek-overlay">
          <div className="seek-overlay-card">
            <span className="seek-badge-gold">
              <Icon name="trophy" size={24} />
            </span>
            <h2>Room Cleared!</h2>
            <p className="seek-overlay-sub">
              All {view.totalTargets} items found in <strong>{formatClock(me.timeMs ?? 0)}</strong>{" "}
              · <strong>{me.score.toLocaleString("en-US")} pts</strong>
            </p>
            <p className="seek-overlay-muted">Waiting for the rest of the room to finish…</p>
            <button type="button" className="s-btn" onClick={() => setBoardOpen(true)}>
              View Live Standings
            </button>
          </div>
        </div>
      )}

      {/* Pro + 3-Trial Timeout / Locked Overlay */}
      {showPaywallOverlay && me && (
        <div className="seek-overlay seek-overlay-pro" role="dialog" aria-modal="true">
          <div className="seek-overlay-card seek-pro-card">
            <span className="pro-dialog-crown" aria-hidden="true">
              <Icon name="crown" size={28} fill />
            </span>
            <h2>{me.access.tier === "locked" ? "Free Trials Used Up" : "Free Trial Time’s Up!"}</h2>
            <p className="seek-overlay-sub">
              {me.access.tier === "locked"
                ? `You’ve used all ${me.access.trialsMax} free trials of Seek & Find 3D. Subscribe to Pro to unlock unlimited full rooms with friends.`
                : `You found ${me.foundIds.length} of ${view.totalTargets} items during Trial ${me.access.trialsUsed} of ${me.access.trialsMax}. Subscribe to Pro to keep searching without a trial timer!`}
            </p>
            {me.access.tier === "trial" && me.access.trialsUsed < me.access.trialsMax && (
              <p className="seek-overlay-muted">
                {me.access.trialsMax - me.access.trialsUsed}{" "}
                {me.access.trialsMax - me.access.trialsUsed === 1 ? "free trial" : "free trials"}{" "}
                remaining after this room.
              </p>
            )}
            <div className="seek-overlay-actions">
              <button
                type="button"
                className="s-btn gold big"
                onClick={() => setCheckoutOpen(true)}
              >
                Subscribe to Pro
              </button>
              {view.standings.length > 1 && (
                <button type="button" className="s-btn" onClick={onDismissPaywall}>
                  {view.final ? "See Final Results" : "Watch Standings"}
                </button>
              )}
              <button
                type="button"
                className="s-btn"
                onClick={() => (isHost ? client.backToLobby() : onQuit())}
              >
                Back to Room
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WebGL fallback notice */}
      {webglError && (
        <div className="seek-overlay" role="alert">
          <div className="seek-overlay-card">
            <h2>3D View Unavailable</h2>
            <p className="seek-overlay-sub">{webglError}</p>
            <button type="button" className="s-btn gold" onClick={onQuit}>
              Back to Room
            </button>
          </div>
        </div>
      )}

      {/* Seamless in-room Pro checkout */}
      {checkoutOpen && (
        <ProCheckoutDialog
          title="Unlock Seek & Find 3D"
          returnTo={`/room/${room.code}`}
          onClose={() => setCheckoutOpen(false)}
        >
          Play unlimited 3D Seek &amp; Find rooms with friends — no trial timer, full Wizard’s
          Workshop &amp; Treasure Vault access, plus all Whizard Pro perks.
        </ProCheckoutDialog>
      )}
    </div>
  );
}

function SeekResults({ view, client, room, playerId, isHost, onQuit }: Props) {
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const avatars = useMemo(() => new Map(room.players.map((p) => [p.id, p.avatar])), [room.players]);
  const themeName = SEEK_THEME_DEFINITIONS[view.theme].name;
  const me = view.me;
  const topThree = view.standings.slice(0, 3).map((s: SeekStanding) => ({
    playerId: s.playerId,
    nickname: s.nickname,
    label: `${s.found}/${s.total}`,
    unit: s.timeMs !== null ? formatClock(s.timeMs) : `${s.score.toLocaleString("en-US")} pts`,
  }));

  return (
    <div className="seek-results-page">
      <div className="seek-results-shell">
        <header className="seek-results-head">
          <p className="seek-overlay-kicker">{themeName} · Seek &amp; Find</p>
          <h1>Hunt Complete</h1>
        </header>

        {topThree.length > 0 && (
          <Podium entries={topThree} avatarOf={(id) => avatars.get(id) ?? null} />
        )}

        <div className="tray seek-results-tray">
          <ol className="seek-results-list">
            {view.standings.map((s) => (
              <li
                key={s.playerId}
                className={`seek-results-row${s.playerId === playerId ? " me" : ""}`}
              >
                <span className="seek-drawer-rank">#{s.rank}</span>
                <Avatar id={avatars.get(s.playerId) ?? null} name={s.nickname} size={32} />
                <span className="seek-drawer-name">
                  {s.nickname}
                  {s.playerId === playerId && <em className="seek-you">You</em>}
                </span>
                <span className="seek-results-metric">
                  <strong>
                    {s.found}/{s.total}
                  </strong>{" "}
                  items
                  {s.timeMs !== null
                    ? ` · ${formatClock(s.timeMs)}`
                    : s.trialExpired
                      ? " · Trial ended"
                      : ""}
                </span>
                <span className="seek-results-pts">{s.score.toLocaleString("en-US")} pts</span>
              </li>
            ))}
          </ol>

          {me && me.access.tier !== "pro" && (
            <div className="seek-results-upsell">
              <p>
                {me.access.trialsUsed >= me.access.trialsMax
                  ? "You’ve used all 3 free trials of Seek & Find."
                  : `You have ${me.access.trialsMax - me.access.trialsUsed} free trial${me.access.trialsMax - me.access.trialsUsed === 1 ? "" : "s"} left.`}
              </p>
              <button type="button" className="s-btn gold" onClick={() => setCheckoutOpen(true)}>
                Subscribe to Pro
              </button>
            </div>
          )}

          <div className="seek-results-actions">
            {isHost ? (
              <>
                <button type="button" className="s-btn gold big" onClick={() => client.start()}>
                  New Random Room
                </button>
                <button type="button" className="s-btn" onClick={() => client.backToLobby()}>
                  Change Settings
                </button>
              </>
            ) : (
              <p className="seek-overlay-muted">Waiting for the host to start the next room…</p>
            )}
            <button type="button" className="s-btn" onClick={onQuit}>
              Leave Room
            </button>
          </div>
        </div>
      </div>

      {checkoutOpen && (
        <ProCheckoutDialog
          title="Unlock Seek & Find 3D"
          returnTo={`/room/${room.code}`}
          onClose={() => setCheckoutOpen(false)}
        >
          Unlimited full-length 3D Seek &amp; Find hunts with friends — no trial timer.
        </ProCheckoutDialog>
      )}
    </div>
  );
}
