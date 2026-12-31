import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  STAGE_HEIGHT,
  STAGE_WIDTH,
  WORKSHOP_RELICS,
  WORKSHOP_VIEWPOINTS,
  type HotspotDefinition,
  type PlacedSceneObject,
  type WorkshopViewpointId,
} from "./workshopScene";

interface Transform {
  scale: number;
  x: number;
  y: number;
}

interface Point {
  x: number;
  y: number;
}

type Gesture =
  | { kind: "pan"; pointerId: number; start: Point; origin: Transform; moved: boolean }
  | { kind: "pinch"; distance: number; origin: Transform; mid: Point };

const TAP_SLOP = 8;
const MAX_ZOOM_MULT = 3.8;

const DUST_MOTES = [
  { left: "16%", top: "28%", delay: "0s" },
  { left: "24%", top: "46%", delay: "1.4s" },
  { left: "48%", top: "34%", delay: "0.7s" },
  { left: "66%", top: "26%", delay: "2.1s" },
  { left: "78%", top: "52%", delay: "1.1s" },
  { left: "36%", top: "62%", delay: "2.8s" },
];

export interface ActiveSceneHint {
  objectId: string;
  viewpoint: WorkshopViewpointId;
  coverId?: string;
}

export interface SceneViewportHandle {
  zoomBy: (factor: number) => void;
  resetView: () => void;
}

interface Props {
  viewpoint: WorkshopViewpointId;
  lastVisitedFromOverview: Exclude<WorkshopViewpointId, "overview"> | null;
  placements: PlacedSceneObject[];
  foundIds: ReadonlySet<string>;
  openedCovers: ReadonlySet<string>;
  activeHint: ActiveSceneHint | null;
  still: boolean;
  onEnterHotspot: (target: Exclude<WorkshopViewpointId, "overview">) => void;
  onOpenCover: (coverId: string, label: string) => void;
  onDiscoverTarget: (obj: PlacedSceneObject, label: string) => void;
  onTapDecoy: (obj: PlacedSceneObject, label: string) => void;
  onRegisterControls?: (controls: SceneViewportHandle) => void;
}

export function SceneViewport({
  viewpoint,
  lastVisitedFromOverview,
  placements,
  foundIds,
  openedCovers,
  activeHint,
  still,
  onEnterHotspot,
  onOpenCover,
  onDiscoverTarget,
  onTapDecoy,
  onRegisterControls,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<Transform>({ scale: 1, x: 0, y: 0 });
  const userZoomedRef = useRef(false);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number>(0);

  const [isPanning, setIsPanning] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [collectingIds, setCollectingIds] = useState<ReadonlySet<string>>(new Set());
  const [recentlyRevealedCover, setRecentlyRevealedCover] = useState<string | null>(null);

  const transitionTimerRef = useRef<number>(0);
  const shakeTimerRef = useRef<number>(0);

  const viewDef = WORKSHOP_VIEWPOINTS[viewpoint];

  // Preload close-up backdrops eagerly during idle moments so hotspot transitions never flash blank
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const vp of Object.values(WORKSHOP_VIEWPOINTS)) {
        const img = new Image();
        img.src = vp.src;
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, []);

  const bounds = useCallback(() => wrapRef.current?.getBoundingClientRect() ?? null, []);

  const computeScales = useCallback(() => {
    const r = bounds();
    if (!r || r.width === 0 || r.height === 0) {
      return { minScale: 0.5, defaultScale: 1, maxScale: 3 };
    }
    const fitAll = Math.min(r.width / STAGE_WIDTH, r.height / STAGE_HEIGHT);
    const coverAll = Math.max(r.width / STAGE_WIDTH, r.height / STAGE_HEIGHT);
    const isPortrait = r.height > r.width * 1.05;
    if (!isPortrait) {
      return {
        minScale: fitAll,
        defaultScale: coverAll,
        maxScale: coverAll * MAX_ZOOM_MULT,
      };
    }
    // On portrait mobile, defaultScale fills the screen top-to-bottom for true fullscreen
    // panoramic exploration (pan left/right), while minScale allows pinching/tapping Fit to see full width.
    return {
      minScale: fitAll,
      defaultScale: coverAll,
      maxScale: coverAll * 2.8,
    };
  }, [bounds]);

  const clampTransform = useCallback(
    (next: Transform): Transform => {
      const r = bounds();
      if (!r) return next;
      const { minScale, maxScale } = computeScales();
      const scale = Math.min(Math.max(next.scale, minScale), maxScale);
      const w = STAGE_WIDTH * scale;
      const h = STAGE_HEIGHT * scale;

      const x = w <= r.width ? (r.width - w) / 2 : Math.min(Math.max(next.x, r.width - w), 0);
      const y = h <= r.height ? (r.height - h) / 2 : Math.min(Math.max(next.y, r.height - h), 0);
      return { scale, x, y };
    },
    [bounds, computeScales],
  );

  const applyTransform = useCallback((next: Transform, durationMs = 0) => {
    transformRef.current = next;
    const el = stageRef.current;
    if (!el) return;
    el.style.transition =
      durationMs > 0 ? `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)` : "none";
    el.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`;
  }, []);

  const computeCenteredDefault = useCallback((): Transform => {
    const r = bounds();
    if (!r) return { scale: 1, x: 0, y: 0 };
    const { defaultScale } = computeScales();
    return clampTransform({
      scale: defaultScale,
      x: (r.width - STAGE_WIDTH * defaultScale) / 2,
      y: (r.height - STAGE_HEIGHT * defaultScale) / 2,
    });
  }, [bounds, clampTransform, computeScales]);

  const resetToDefault = useCallback(
    (animate = false, fitFullWidth = false) => {
      const r = bounds();
      if (!r) return;
      const { minScale, defaultScale } = computeScales();
      const targetScale = fitFullWidth ? minScale : defaultScale;
      userZoomedRef.current = fitFullWidth;
      applyTransform(
        clampTransform({
          scale: targetScale,
          x: (r.width - STAGE_WIDTH * targetScale) / 2,
          y: (r.height - STAGE_HEIGHT * targetScale) / 2,
        }),
        animate && !still ? 240 : 0,
      );
    },
    [applyTransform, bounds, clampTransform, computeScales, still],
  );

  const zoomAtScreenPoint = useCallback(
    (screen: Point, nextScale: number, animate = false) => {
      const cur = transformRef.current;
      const worldX = (screen.x - cur.x) / cur.scale;
      const worldY = (screen.y - cur.y) / cur.scale;
      userZoomedRef.current = true;
      applyTransform(
        clampTransform({
          scale: nextScale,
          x: screen.x - worldX * nextScale,
          y: screen.y - worldY * nextScale,
        }),
        animate && !still ? 200 : 0,
      );
    },
    [applyTransform, clampTransform, still],
  );

  // Expose +/-/Fit controls to top/floating HUD
  useEffect(() => {
    onRegisterControls?.({
      zoomBy(factor: number) {
        const r = bounds();
        if (!r) return;
        zoomAtScreenPoint(
          { x: r.width / 2, y: r.height / 2 },
          transformRef.current.scale * factor,
          true,
        );
      },
      resetView() {
        const { minScale, defaultScale } = computeScales();
        // If already near defaultScale on portrait mobile, toggle out to full-room fit
        const cur = transformRef.current.scale;
        const nearDefault = Math.abs(cur - defaultScale) < 0.04 && defaultScale > minScale * 1.08;
        resetToDefault(true, nearDefault);
      },
    });
  }, [bounds, computeScales, onRegisterControls, resetToDefault, zoomAtScreenPoint]);

  // Reframe when viewpoint changes (with reverse zoom-out continuity when returning to overview)
  useLayoutEffect(() => {
    userZoomedRef.current = false;
    const def = computeCenteredDefault();

    if (viewpoint === "overview" && lastVisitedFromOverview && !still) {
      const hs = WORKSHOP_VIEWPOINTS.overview.hotspots.find(
        (h) => h.targetViewpoint === lastVisitedFromOverview,
      );
      const r = bounds();
      if (hs && r) {
        const startScale = Math.min(def.scale * 1.45, computeScales().maxScale);
        const cx = hs.x + hs.width / 2;
        const cy = hs.y + hs.height / 2;
        applyTransform(
          clampTransform({
            scale: startScale,
            x: r.width / 2 - cx * startScale,
            y: r.height / 2 - cy * startScale,
          }),
          0,
        );
        const raf = requestAnimationFrame(() => {
          applyTransform(def, 320);
        });
        return () => cancelAnimationFrame(raf);
      }
    }

    applyTransform(def, 0);
    return undefined;
  }, [
    applyTransform,
    bounds,
    clampTransform,
    computeCenteredDefault,
    computeScales,
    lastVisitedFromOverview,
    still,
    viewpoint,
  ]);

  // Keep stage responsive when window or orientation resizes
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (userZoomedRef.current) {
        applyTransform(clampTransform(transformRef.current), 0);
      } else {
        applyTransform(computeCenteredDefault(), 0);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyTransform, clampTransform, computeCenteredDefault]);

  // Desktop mouse-wheel / trackpad pinch zoom toward cursor
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (transitioning) return;
      const r = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016));
      zoomAtScreenPoint(
        { x: e.clientX - r.left, y: e.clientY - r.top },
        transformRef.current.scale * factor,
        false,
      );
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [transitioning, zoomAtScreenPoint]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      window.clearTimeout(transitionTimerRef.current);
      window.clearTimeout(shakeTimerRef.current);
      window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  const holdClickSuppression = (ms = 240) => {
    suppressClickRef.current = true;
    window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
    }, ms);
  };

  // Multi-pointer pan & pinch-to-zoom without stealing native tap/click until drag > TAP_SLOP
  const pointersRef = useRef(new Map<number, Point>());
  const gestureRef = useRef<Gesture | null>(null);

  const toLocal = (e: { clientX: number; clientY: number }): Point => {
    const r = bounds();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };

  const beginPinch = () => {
    const [a, b] = [...pointersRef.current.values()] as [Point, Point];
    const cur = transformRef.current;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    gestureRef.current = {
      kind: "pinch",
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      origin: cur,
      mid: { x: (mid.x - cur.x) / cur.scale, y: (mid.y - cur.y) / cur.scale },
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (transitioning || e.button > 0) return;
    const pt = toLocal(e);
    pointersRef.current.set(e.pointerId, pt);

    if (pointersRef.current.size === 2) {
      for (const pid of pointersRef.current.keys()) {
        try {
          e.currentTarget.setPointerCapture(pid);
        } catch {
          // Pointer may already be released
        }
      }
      setIsPanning(true);
      holdClickSuppression(450);
      beginPinch();
    } else if (pointersRef.current.size === 1) {
      gestureRef.current = {
        kind: "pan",
        pointerId: e.pointerId,
        start: pt,
        origin: transformRef.current,
        moved: false,
      };
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId) || transitioning) return;
    const pt = toLocal(e);
    pointersRef.current.set(e.pointerId, pt);
    const g = gestureRef.current;
    if (!g) return;

    if (g.kind === "pan") {
      const dx = pt.x - g.start.x;
      const dy = pt.y - g.start.y;
      if (!g.moved) {
        if (Math.hypot(dx, dy) < TAP_SLOP) return;
        g.moved = true;
        setIsPanning(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if synthetic event
        }
      }
      userZoomedRef.current = true;
      holdClickSuppression(320);
      applyTransform(
        clampTransform({
          scale: g.origin.scale,
          x: g.origin.x + dx,
          y: g.origin.y + dy,
        }),
        0,
      );
    } else if (pointersRef.current.size >= 2) {
      const [a, b] = [...pointersRef.current.values()] as [Point, Point];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const scale = (g.origin.scale * Math.hypot(a.x - b.x, a.y - b.y)) / g.distance;
      userZoomedRef.current = true;
      holdClickSuppression(350);
      applyTransform(
        clampTransform({
          scale,
          x: mid.x - g.mid.x * scale,
          y: mid.y - g.mid.y * scale,
        }),
        0,
      );
    }
  };

  const onPointerUpOrCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.delete(e.pointerId)) return;
    if (pointersRef.current.size === 1) {
      const [remainingId, remainingPt] = [...pointersRef.current.entries()][0]!;
      gestureRef.current = {
        kind: "pan",
        pointerId: remainingId,
        start: remainingPt,
        origin: transformRef.current,
        moved: true,
      };
      return;
    }
    if (pointersRef.current.size === 0) {
      if (gestureRef.current?.kind === "pan" && gestureRef.current.moved) {
        holdClickSuppression(220);
      }
      gestureRef.current = null;
      setIsPanning(false);
    }
  };

  // Smoothly zoom camera into clicked hotspot on overview, then cross-fade into close-up scene
  const handleHotspotClick = (hs: HotspotDefinition) => {
    if (suppressClickRef.current || transitioning) return;
    if (still) {
      onEnterHotspot(hs.targetViewpoint);
      return;
    }
    const r = bounds();
    if (!r) {
      onEnterHotspot(hs.targetViewpoint);
      return;
    }
    setTransitioning(true);
    const targetScale = Math.min(
      Math.min(r.width / hs.width, r.height / hs.height) * 0.88,
      computeScales().maxScale,
    );
    const cx = hs.x + hs.width / 2;
    const cy = hs.y + hs.height / 2;
    applyTransform(
      clampTransform({
        scale: targetScale,
        x: r.width / 2 - cx * targetScale,
        y: r.height / 2 - cy * targetScale,
      }),
      260,
    );
    window.clearTimeout(transitionTimerRef.current);
    transitionTimerRef.current = window.setTimeout(() => {
      setTransitioning(false);
      onEnterHotspot(hs.targetViewpoint);
    }, 250);
  };

  const handleCoverClick = (coverId: string, label: string) => {
    if (suppressClickRef.current || transitioning || openedCovers.has(coverId)) return;
    setRecentlyRevealedCover(coverId);
    onOpenCover(coverId, label);
  };

  const handleObjectClick = (obj: PlacedSceneObject) => {
    if (suppressClickRef.current || transitioning) return;
    if (obj.coverId && !openedCovers.has(obj.coverId)) return;
    const relic = WORKSHOP_RELICS[obj.relicId];
    const label = relic?.label ?? "Relic";

    if (obj.isTarget) {
      if (foundIds.has(obj.id) || collectingIds.has(obj.id)) return;
      setCollectingIds((prev) => new Set(prev).add(obj.id));
      window.setTimeout(() => {
        setCollectingIds((prev) => {
          const next = new Set(prev);
          next.delete(obj.id);
          return next;
        });
      }, 560);
      onDiscoverTarget(obj, label);
    } else {
      window.clearTimeout(shakeTimerRef.current);
      setShakingId(obj.id);
      shakeTimerRef.current = window.setTimeout(() => setShakingId(null), 380);
      onTapDecoy(obj, label);
    }
  };

  // Objects belonging to this viewpoint that haven't completed collection
  const viewObjects = useMemo(
    () => placements.filter((p) => p.viewpoint === viewpoint),
    [placements, viewpoint],
  );

  // Track which hotspots still contain unfound targets so cleared zones show a subtle emerald dot
  const remainingByViewpoint = useMemo(() => {
    const counts = new Map<WorkshopViewpointId, number>();
    for (const p of placements) {
      if (p.isTarget && !foundIds.has(p.id)) {
        counts.set(p.viewpoint, (counts.get(p.viewpoint) ?? 0) + 1);
      }
    }
    return counts;
  }, [foundIds, placements]);

  return (
    <div
      ref={wrapRef}
      className={`seek2-canvas-wrap${isPanning ? " is-panning" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUpOrCancel}
      onPointerCancel={onPointerUpOrCancel}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        const { defaultScale } = computeScales();
        if (transformRef.current.scale > defaultScale * 1.35) {
          resetToDefault(true, false);
        } else {
          zoomAtScreenPoint(toLocal(e), transformRef.current.scale * 1.85, true);
        }
      }}
    >
      <div
        ref={stageRef}
        className={`seek2-stage${transitioning ? " is-transitioning" : ""}`}
        role="region"
        aria-label={`Scene: ${viewDef.title}`}
      >
        <div key={viewpoint} className="seek2-view-fade">
          <picture>
            <source
              media="(max-width: 640px)"
              srcSet={`${viewDef.srcMobile} 960w, ${viewDef.src} 1600w`}
            />
            <img
              className="seek2-backdrop"
              src={viewDef.src}
              alt={viewDef.title}
              draggable={false}
            />
          </picture>

          {/* Overview zoomable hotspots */}
          {viewDef.hotspots.map((hs) => {
            const remaining = remainingByViewpoint.get(hs.targetViewpoint) ?? 0;
            const isHinted = activeHint !== null && activeHint.viewpoint === hs.targetViewpoint;
            return (
              <button
                key={hs.id}
                type="button"
                className={`seek2-hotspot${remaining === 0 ? " is-cleared" : ""}${
                  isHinted ? " is-hinted" : ""
                }`}
                style={{
                  left: `${hs.x}px`,
                  top: `${hs.y}px`,
                  width: `${hs.width}px`,
                  height: `${hs.height}px`,
                }}
                aria-label={`Inspect ${hs.label}`}
                onClick={() => handleHotspotClick(hs)}
              >
                <span
                  className="seek2-hotspot-beacon"
                  style={{
                    left: `${(hs.beaconX ?? 0.5) * 100}%`,
                    top: `${(hs.beaconY ?? 0.5) * 100}%`,
                  }}
                >
                  <span className="seek2-hotspot-dot" />
                  {hs.label}
                </span>
              </button>
            );
          })}

          {/* Interactive container covers & hitboxes */}
          {viewDef.covers.map((cov) => {
            const isOpen = openedCovers.has(cov.id);
            const isHinted =
              !isOpen &&
              activeHint !== null &&
              activeHint.viewpoint === viewpoint &&
              activeHint.coverId === cov.id;
            return (
              <div key={cov.id}>
                <div
                  className={`seek2-cover-layer mode-${cov.mode}${isOpen ? " is-open" : ""}`}
                  style={{
                    left: `${cov.x}px`,
                    top: `${cov.y}px`,
                    width: `${cov.width}px`,
                    height: `${cov.height}px`,
                  }}
                  aria-hidden="true"
                >
                  <img src={cov.src} alt="" draggable={false} />
                </div>
                {!isOpen && (
                  <button
                    type="button"
                    className={`seek2-cover-hitbox${isHinted ? " is-hinted" : ""}`}
                    style={{
                      left: `${cov.hitX}px`,
                      top: `${cov.hitY}px`,
                      width: `${cov.hitWidth}px`,
                      height: `${cov.hitHeight}px`,
                    }}
                    aria-label={cov.label}
                    onClick={() => handleCoverClick(cov.id, cov.label)}
                  >
                    <span className="seek2-cover-badge">{cov.label}</span>
                  </button>
                )}
              </div>
            );
          })}

          {/* Placed target relics & decoys */}
          {viewObjects.map((obj) => {
            const relic = WORKSHOP_RELICS[obj.relicId];
            if (!relic) return null;
            const isFound = foundIds.has(obj.id);
            const isCollecting = collectingIds.has(obj.id);
            // Once found and collection animation finished, don't render in scene on revisit
            if (isFound && !isCollecting) return null;

            const isCovered = Boolean(obj.coverId && !openedCovers.has(obj.coverId));
            const justRevealed = Boolean(obj.coverId && recentlyRevealedCover === obj.coverId);
            const isHinted = !isCovered && activeHint !== null && activeHint.objectId === obj.id;

            const height = Math.round(obj.width * relic.aspect);
            const itemTransform = `rotate(${obj.rotation}deg)`;
            const style = {
              left: `${Math.round(obj.x - obj.width / 2)}px`,
              top: `${Math.round(obj.y - height / 2)}px`,
              width: `${obj.width}px`,
              height: `${height}px`,
              transform: itemTransform,
              "--item-transform": itemTransform,
              "--item-filter": obj.filter ?? "none",
              "--item-clip": obj.clipPath ?? "none",
              "--shadow-offset": obj.shadowOffset ?? "translate(4px, 5px)",
            } as CSSProperties;

            return (
              <button
                key={obj.id}
                type="button"
                className={[
                  "seek2-item",
                  obj.coverId ? "in-cavity" : "",
                  isCovered ? "is-covered" : "",
                  !isCovered && justRevealed ? "is-revealed" : "",
                  isCollecting ? "is-found" : "",
                  shakingId === obj.id ? "is-shaking" : "",
                  isHinted ? "is-hinted" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={style}
                aria-label={relic.label}
                disabled={isCovered || isFound}
                onClick={() => handleObjectClick(obj)}
              >
                {obj.groundShadow !== false && <span className="seek2-item-shadow" />}
                <img className="seek2-item-img" src={relic.sprite} alt="" draggable={false} />
              </button>
            );
          })}

          {/* Subtle ambient firelight/moonlight mood & magical dust motes */}
          <div className="seek2-atmosphere seek2-atmosphere-warm" />
          {DUST_MOTES.map((m, idx) => (
            <span
              key={idx}
              className="seek2-mote"
              style={{ left: m.left, top: m.top, animationDelay: m.delay }}
            />
          ))}
          <div className="seek2-vignette" />
        </div>
      </div>
    </div>
  );
}
