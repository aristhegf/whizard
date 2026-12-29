import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePrefersStill } from "../../display";
import { navigate } from "../../router";
import { play } from "../../sounds";
import { Icon } from "../../ui/Icon";
import { SettingsButton } from "../../ui/SettingsDialog";
import {
  SceneViewport,
  type ActiveSceneHint,
  type SceneViewportHandle,
} from "./scene/SceneViewport";
import {
  PROTOTYPE_PLACEMENTS,
  WORKSHOP_RELICS,
  WORKSHOP_VIEWPOINTS,
  type PlacedSceneObject,
  type WorkshopViewpointId,
} from "./scene/workshopScene";

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
}

export function SeekPrototypePage() {
  const still = usePrefersStill();
  const [viewpoint, setViewpoint] = useState<WorkshopViewpointId>("overview");
  const [lastVisited, setLastVisited] = useState<Exclude<WorkshopViewpointId, "overview"> | null>(
    null,
  );
  const [foundIds, setFoundIds] = useState<ReadonlySet<string>>(() => new Set());
  const [openedCovers, setOpenedCovers] = useState<ReadonlySet<string>>(() => new Set());
  const [silhouetteMode, setSilhouetteMode] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [finishedAt, setFinishedAt] = useState<number | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [misses, setMisses] = useState(0);
  const [activeHint, setActiveHint] = useState<ActiveSceneHint | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "good" | "bad" | "info" } | null>(null);

  const controlsRef = useRef<SceneViewportHandle | null>(null);
  const toastTimerRef = useRef<number>(0);
  const hintTimerRef = useRef<number>(0);

  const targets = useMemo(() => PROTOTYPE_PLACEMENTS.filter((p) => p.isTarget), []);
  const totalTargets = targets.length;
  const completed = foundIds.size >= totalTargets;

  useEffect(() => {
    if (finishedAt !== null) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [finishedAt]);

  useEffect(() => {
    return () => {
      window.clearTimeout(toastTimerRef.current);
      window.clearTimeout(hintTimerRef.current);
    };
  }, []);

  const showToast = useCallback((text: string, tone: "good" | "bad" | "info" = "info") => {
    window.clearTimeout(toastTimerRef.current);
    setToast({ text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2300);
  }, []);

  const goBackToOverview = useCallback(() => {
    if (viewpoint === "overview") return;
    play("tick");
    setViewpoint("overview");
  }, [viewpoint]);

  const enterHotspot = useCallback((target: Exclude<WorkshopViewpointId, "overview">) => {
    play("tick");
    setLastVisited(target);
    setViewpoint(target);
  }, []);

  const handleOpenCover = useCallback(
    (coverId: string, label: string) => {
      play("pop");
      setOpenedCovers((prev) => new Set(prev).add(coverId));
      const cleanName = label.replace(/^(Open|Unlock|Lift)\s+/i, "");
      showToast(`Opened ${cleanName}`, "info");
    },
    [showToast],
  );

  const handleDiscoverTarget = useCallback(
    (obj: PlacedSceneObject, label: string) => {
      play("correct");
      setFoundIds((prev) => {
        if (prev.has(obj.id)) return prev;
        const next = new Set(prev);
        next.add(obj.id);
        if (next.size >= totalTargets) {
          play("fanfare");
          setFinishedAt(Date.now());
        }
        return next;
      });
      setActiveHint((prev) => (prev?.objectId === obj.id ? null : prev));
      showToast(`Found ${label}!`, "good");
    },
    [showToast, totalTargets],
  );

  const handleTapDecoy = useCallback(
    (_obj: PlacedSceneObject, label: string) => {
      play("wrong");
      setMisses((m) => m + 1);
      showToast(`${label} isn’t on your list`, "bad");
    },
    [showToast],
  );

  const triggerMagicPulse = useCallback(() => {
    if (completed) return;
    const unfound = targets.filter((t) => !foundIds.has(t.id));
    if (unfound.length === 0) return;

    // Prefer an unfound target in the current viewpoint first; otherwise guide to another area
    const inCurrent = unfound.find((t) => t.viewpoint === viewpoint);
    const chosen = inCurrent ?? unfound[0]!;
    play("pop");
    setHintsUsed((h) => h + 1);
    setActiveHint({
      objectId: chosen.id,
      viewpoint: chosen.viewpoint,
      ...(chosen.coverId ? { coverId: chosen.coverId } : {}),
    });
    window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setActiveHint(null), 5500);

    if (chosen.viewpoint === viewpoint) {
      if (chosen.coverId && !openedCovers.has(chosen.coverId)) {
        showToast("Magic Pulse: Something glimmers inside this closed compartment!", "info");
      } else {
        showToast("Magic Pulse: Follow the golden shimmer!", "info");
      }
    } else if (chosen.viewpoint === "overview") {
      showToast("Magic Pulse: Return to the main workshop floor to spot this relic!", "info");
    } else {
      const zoneTitle = WORKSHOP_VIEWPOINTS[chosen.viewpoint].title;
      if (viewpoint !== "overview") {
        setViewpoint("overview");
      }
      showToast(`Magic Pulse: Inspect the ${zoneTitle}!`, "info");
    }
  }, [completed, foundIds, openedCovers, showToast, targets, viewpoint]);

  // Keyboard shortcuts: Escape returns to overview; H activates Magic Pulse
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "Escape" && viewpoint !== "overview") {
        e.preventDefault();
        goBackToOverview();
      } else if (e.key.toLowerCase() === "h") {
        triggerMagicPulse();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBackToOverview, triggerMagicPulse, viewpoint]);

  const resetMission = () => {
    play("go");
    setViewpoint("overview");
    setLastVisited(null);
    setFoundIds(new Set());
    setOpenedCovers(new Set());
    setHintsUsed(0);
    setMisses(0);
    setActiveHint(null);
    setFinishedAt(null);
    const t = Date.now();
    setStartedAt(t);
    setNow(t);
  };

  // Unfound items stay first; discovered items glide cleanly to the end of the checklist
  const orderedChecklist = useMemo(() => {
    const unfound = targets.filter((t) => !foundIds.has(t.id));
    const found = targets.filter((t) => foundIds.has(t.id));
    return [...unfound, ...found];
  }, [foundIds, targets]);

  const elapsedMs = (finishedAt ?? now) - startedAt;
  const viewDef = WORKSHOP_VIEWPOINTS[viewpoint];

  return (
    <div className={`seek2-root${still ? " is-still" : ""}`}>
      <SceneViewport
        viewpoint={viewpoint}
        lastVisitedFromOverview={lastVisited}
        placements={PROTOTYPE_PLACEMENTS}
        foundIds={foundIds}
        openedCovers={openedCovers}
        activeHint={activeHint}
        still={still}
        onEnterHotspot={enterHotspot}
        onOpenCover={handleOpenCover}
        onDiscoverTarget={handleDiscoverTarget}
        onTapDecoy={handleTapDecoy}
        onRegisterControls={(c) => {
          controlsRef.current = c;
        }}
      />

      {/* Top HUD */}
      <header className="seek2-hud-top">
        <div className="seek2-hud-group">
          {viewpoint !== "overview" && (
            <button
              type="button"
              className="seek2-pill seek2-pill-back"
              onClick={goBackToOverview}
              aria-label="Back to Wizard's Workshop overview"
            >
              <Icon name="arrowLeft" size={16} />
              <span>Back</span>
            </button>
          )}

          <span className="seek2-pill seek2-pill-progress" aria-label="Relics found">
            <Icon name="search" size={15} />
            <strong>
              {foundIds.size}/{totalTargets}
            </strong>
          </span>

          <span className="seek2-pill" role="timer" aria-label="Elapsed time">
            <Icon name="clock" size={15} />
            <strong>{formatClock(elapsedMs)}</strong>
          </span>

          <nav className="seek2-breadcrumb" aria-label="Current location">
            {viewpoint === "overview" ? (
              <span>{viewDef.title}</span>
            ) : (
              <>
                <button type="button" className="seek2-breadcrumb-link" onClick={goBackToOverview}>
                  Wizard’s Workshop
                </button>
                <Icon name="chevronRight" size={14} />
                <span>{viewDef.title}</span>
              </>
            )}
          </nav>
        </div>

        <div className="seek2-hud-group">
          <button
            type="button"
            className="seek2-pill seek2-pill-hint"
            onClick={triggerMagicPulse}
            disabled={completed}
            title="Magic Pulse hint (H)"
          >
            <Icon name="star" size={15} fill />
            <span>Pulse</span>
          </button>

          <button
            type="button"
            className="seek2-pill seek2-hide-xs"
            onClick={() => setSilhouetteMode((s) => !s)}
            aria-pressed={silhouetteMode}
            aria-label="Toggle checklist silhouette mode"
            title="Toggle checklist icon vs silhouette preview"
          >
            <Icon name="eye" size={15} />
            <span className="seek2-hide-mobile">{silhouetteMode ? "Silhouettes" : "Icons"}</span>
          </button>

          <button
            type="button"
            className="seek2-pill seek2-hide-mobile"
            onClick={resetMission}
            aria-label="Reset Workshop"
            title="Reset Workshop"
          >
            <Icon name="repeat" size={15} />
          </button>

          <span className="seek-hud-icons">
            <SettingsButton iconOnly />
            <button
              type="button"
              className="icon-btn play-quit"
              aria-label="Exit prototype"
              onClick={() => navigate("/games")}
            >
              <Icon name="logout" size={19} />
            </button>
          </span>
        </div>
      </header>

      {/* Toast message */}
      {toast && (
        <div className={`seek2-toast tone-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}

      {/* Compact Zoom +/-/Fit Controls */}
      <div className="seek2-zoom-cluster" role="group" aria-label="Zoom controls">
        <button
          type="button"
          className="seek2-zoom-btn"
          aria-label="Zoom out"
          onClick={() => controlsRef.current?.zoomBy(0.76)}
        >
          −
        </button>
        <button
          type="button"
          className="seek2-zoom-btn"
          aria-label="Reset zoom"
          onClick={() => controlsRef.current?.resetView()}
        >
          Fit
        </button>
        <button
          type="button"
          className="seek2-zoom-btn"
          aria-label="Zoom in"
          onClick={() => controlsRef.current?.zoomBy(1.32)}
        >
          +
        </button>
      </div>

      {/* Bottom Checklist Strip */}
      <footer className="seek2-checklist-bar" aria-label="Target checklist">
        <ul className="seek2-checklist">
          {orderedChecklist.map((item) => {
            const relic = WORKSHOP_RELICS[item.relicId];
            if (!relic) return null;
            const found = foundIds.has(item.id);
            return (
              <li
                key={item.id}
                className={[
                  "seek2-chip",
                  found ? "is-found" : "",
                  !found && silhouetteMode ? "is-silhouette" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {found ? (
                  <span className="seek2-chip-check">
                    <Icon name="check" size={13} />
                  </span>
                ) : (
                  <img className="seek2-chip-thumb" src={relic.sprite} alt="" draggable={false} />
                )}
                <span>{relic.label}</span>
              </li>
            );
          })}
        </ul>
      </footer>

      {/* Mission Complete Celebration Overlay */}
      {completed && (
        <div className="seek2-complete-modal" role="dialog" aria-modal="true">
          <div className="seek2-complete-card">
            <p className="seek2-complete-kicker">Wizard’s Workshop Cleared</p>
            <h2>Every Relic Discovered!</h2>
            <div className="seek2-complete-stats">
              <div className="seek2-stat-box">
                <span>Time</span>
                <strong>{formatClock(elapsedMs)}</strong>
              </div>
              <div className="seek2-stat-box">
                <span>Relics</span>
                <strong>
                  {foundIds.size}/{totalTargets}
                </strong>
              </div>
              <div className="seek2-stat-box">
                <span>Pulses / Misses</span>
                <strong>
                  {hintsUsed} / {misses}
                </strong>
              </div>
            </div>
            <button type="button" className="seek2-gold-btn" onClick={resetMission}>
              <Icon name="repeat" size={18} />
              <span>Explore Again</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
