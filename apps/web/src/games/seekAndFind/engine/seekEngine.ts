import {
  AmbientLight,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PMREMGenerator,
  PerspectiveCamera,
  PointLight,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  SEEK_MAX_WALK_SPEED_MPS,
  SEEK_PLAYER_RADIUS_M,
  SEEK_REACH_CLIENT_M,
  SEEK_THEME_DEFINITIONS,
  type Aabb2D,
  type GeneratedRoom,
} from "@whizard/game-core";
import { buildSeekScene, ResourceBin, type BuiltScene } from "./props";

export interface HoverHint {
  label: string;
  action: "open" | "too_far" | "grab";
}

export interface HintIndicator {
  /** Angle in radians around screen center (0 = up, +PI/2 = right) when off-screen, or null when on-screen. */
  arrowAngle: number | null;
  visible: boolean;
}

export interface SeekEngineCallbacks {
  onOpenContainer(containerId: string, pos: [number, number]): void;
  onGrabTarget(itemId: string, pos: [number, number]): void;
  onWrongGrab(propLabel: string): void;
  onTooFar(): void;
  onHover(hint: HoverHint | null): void;
  onHintArrow(indicator: HintIndicator): void;
  onReady(): void;
  onError(message: string): void;
}

export interface SeekEngineHandle {
  syncState(opts: {
    foundIds: readonly string[];
    openedContainers: readonly string[];
    activeHint: { itemId: string; containerId: string | null } | null;
    interactive: boolean;
  }): void;
  setJoystick(x: number, y: number): void;
  getPosition(): [number, number];
  dispose(): void;
}

const EYE_HEIGHT = 1.56;
const DRAG_THRESHOLD_PX = 8;
const MAX_PITCH = 1.15; // ~66 degrees
const LOOK_SENSITIVITY = 0.0046;

function collides(
  x: number,
  z: number,
  bounds: { width: number; depth: number },
  colliders: readonly Aabb2D[],
): boolean {
  const halfW = bounds.width / 2 - SEEK_PLAYER_RADIUS_M;
  const halfD = bounds.depth / 2 - SEEK_PLAYER_RADIUS_M;
  if (x < -halfW || x > halfW || z < -halfD || z > halfD) return true;
  for (const box of colliders) {
    if (
      x > box.minX - SEEK_PLAYER_RADIUS_M &&
      x < box.maxX + SEEK_PLAYER_RADIUS_M &&
      z > box.minZ - SEEK_PLAYER_RADIUS_M &&
      z < box.maxZ + SEEK_PLAYER_RADIUS_M
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Fullscreen 3D POV engine for Seek & Find:
 * - WASD / Arrows + mobile virtual thumbstick with smooth AABB collision sliding
 * - Click-and-drag 360° look (>8px threshold) with direct cursor click/tap
 * - Occluded raycasting (items behind walls or closed doors cannot be clicked)
 * - Adaptive pixel ratio for smooth mobile FPS + clean GPU disposal
 */
export function createSeekEngine(
  canvas: HTMLCanvasElement,
  room: GeneratedRoom,
  reducedMotion: boolean,
  callbacks: SeekEngineCallbacks,
): SeekEngineHandle {
  const bin = new ResourceBin();
  const theme = SEEK_THEME_DEFINITIONS[room.theme];
  const palette = theme.palettes[room.paletteIndex % theme.palettes.length]!;

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    callbacks.onError("Your browser could not start 3D WebGL graphics for Seek & Find.");
    return {
      syncState: () => {},
      setJoystick: () => {},
      getPosition: () => [room.spawn.x, room.spawn.z],
      dispose: () => {},
    };
  }

  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const gpuName = [
    String(gl.getParameter(gl.RENDERER) ?? ""),
    dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? "") : "",
  ].join(" ");
  const isSoftwareGpu = /swiftshader|llvmpipe|softpipe|software|basic render|angle.*swift/i.test(
    gpuName,
  );
  const isTouchDevice =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth < 800);
  let targetDpr = isSoftwareGpu
    ? 0.75
    : Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.25 : 1.5);
  renderer.setPixelRatio(targetDpr);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new Scene();
  scene.background = new Color(palette.fog);
  scene.fog = new FogExp2(palette.fog, 0.032);

  let pmrem: PMREMGenerator | null = null;
  let envRoom: RoomEnvironment | null = null;
  let envTarget: ReturnType<PMREMGenerator["fromScene"]> | null = null;
  if (!isSoftwareGpu) {
    pmrem = new PMREMGenerator(renderer);
    envRoom = new RoomEnvironment();
    envTarget = pmrem.fromScene(envRoom, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.65;
  }

  // Lightweight lighting rig (zero shadow-map overhead for 60fps mobile rendering)
  scene.add(new AmbientLight("#ffffff", isSoftwareGpu ? 0.85 : 0.45));
  scene.add(new HemisphereLight("#f5eaff", "#22143d", isSoftwareGpu ? 0.95 : 0.45));
  const key = new DirectionalLight(palette.keyLight, 1.9);
  key.position.set(-3, 7, 5);
  scene.add(key);

  const rim = new PointLight(palette.rimLight, 26, 22, 1.4);
  rim.position.set(3.5, 3.2, -3.5);
  scene.add(rim);

  const fill = new PointLight(palette.fillLight, 22, 22, 1.4);
  fill.position.set(-3.5, 2.8, 3.5);
  scene.add(fill);

  const built: BuiltScene = buildSeekScene(bin, room, palette);
  scene.add(built.root);

  // Magic Pulse golden beacon group
  const beacon = new Group();
  beacon.visible = false;
  const beaconOrb = new Mesh(
    bin.geo(new SphereGeometry(0.16, 14, 14)),
    bin.mat(new MeshBasicMaterial({ color: "#fde047", transparent: true, opacity: 0.75 })),
  );
  const beaconRing = new Mesh(
    bin.geo(new RingGeometry(0.24, 0.33, 24)),
    bin.mat(new MeshBasicMaterial({ color: "#fbbf24", transparent: true, opacity: 0.85, side: 2 })),
  );
  beaconRing.rotation.x = Math.PI / 2;
  beacon.add(beaconOrb, beaconRing);
  scene.add(beacon);

  const camera = new PerspectiveCamera(64, 1, 0.08, 45);
  camera.rotation.order = "YXZ";

  // Player state
  let px = room.spawn.x;
  let pz = room.spawn.z;
  let yaw = room.spawn.yaw;
  let pitch = -0.06;
  let walkPhase = 0;
  let interactive = false;
  let openedSet = new Set<string>();
  let activeHintPos: Vector3 | null = null;
  let disposed = false;

  // Input state
  const keys = new Set<string>();
  let joyX = 0;
  let joyY = 0;

  let dragPointerId: number | null = null;
  let downX = 0;
  let downY = 0;
  let lastX = 0;
  let lastY = 0;
  let dragging = false;

  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const tempVec = new Vector3();

  const updateSize = () => {
    const w = canvas.clientWidth || window.innerWidth || 1;
    const h = canvas.clientHeight || window.innerHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  updateSize();

  const pickAt = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(built.raycastTargets, true);
    for (const hit of hits) {
      const data = hit.object.userData as {
        kind?: string;
        propId?: string;
        containerId?: string | null;
        isTarget?: boolean;
        label?: string;
      };
      if (data.kind === "prop" && data.propId) {
        const prop = built.props.get(data.propId);
        if (!prop || prop.collected) continue;
        // Double-guard: never allow grabbing an item whose parent container is still closed
        if (prop.containerId && !openedSet.has(prop.containerId)) continue;
        return { type: "prop" as const, prop };
      }
      if (data.kind === "container" && data.containerId) {
        const container = built.containers.get(data.containerId);
        if (!container) continue;
        // If already open, let ray continue through to items inside!
        if (openedSet.has(container.id)) continue;
        return { type: "container" as const, container };
      }
      // Hit solid wall/floor/furniture first -> occluded! Stop ray.
      if (data.kind === "room" || data.kind === "furniture") {
        return null;
      }
    }
    return null;
  };

  const onPointerDown = (e: PointerEvent) => {
    if (dragPointerId !== null) return;
    dragPointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastX = e.clientX;
    lastY = e.clientY;
    dragging = false;
    canvas.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (dragPointerId === e.pointerId) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      if (!dragging && Math.hypot(e.clientX - downX, e.clientY - downY) > DRAG_THRESHOLD_PX) {
        dragging = true;
      }
      if (dragging) {
        yaw -= dx * LOOK_SENSITIVITY;
        pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch - dy * LOOK_SENSITIVITY));
      }
      lastX = e.clientX;
      lastY = e.clientY;
      return;
    }

    // Desktop hover hint
    if (e.pointerType === "mouse" && interactive) {
      const picked = pickAt(e.clientX, e.clientY);
      if (!picked) {
        callbacks.onHover(null);
        canvas.style.cursor = "grab";
      } else if (picked.type === "container") {
        const dist = Math.hypot(px - picked.container.anchor[0], pz - picked.container.anchor[2]);
        callbacks.onHover({
          label: dist <= SEEK_REACH_CLIENT_M ? picked.container.label : "Move closer",
          action: dist <= SEEK_REACH_CLIENT_M ? "open" : "too_far",
        });
        canvas.style.cursor = "pointer";
      } else {
        callbacks.onHover({ label: "Inspect", action: "grab" });
        canvas.style.cursor = "pointer";
      }
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (dragPointerId !== e.pointerId) return;
    const wasDrag = dragging;
    dragPointerId = null;
    dragging = false;
    canvas.releasePointerCapture?.(e.pointerId);

    if (wasDrag || !interactive) return;
    const picked = pickAt(e.clientX, e.clientY);
    if (!picked) return;

    if (picked.type === "container") {
      const dist = Math.hypot(px - picked.container.anchor[0], pz - picked.container.anchor[2]);
      if (dist > SEEK_REACH_CLIENT_M) {
        callbacks.onTooFar();
        return;
      }
      // Optimistically open locally for snappy feel while server validates
      picked.container.targetProgress = 1;
      openedSet.add(picked.container.id);
      callbacks.onOpenContainer(picked.container.id, [
        Math.round(px * 100) / 100,
        Math.round(pz * 100) / 100,
      ]);
      return;
    }

    if (picked.type === "prop") {
      if (picked.prop.isTarget) {
        picked.prop.collected = true;
        callbacks.onGrabTarget(picked.prop.id, [
          Math.round(px * 100) / 100,
          Math.round(pz * 100) / 100,
        ]);
      } else {
        picked.prop.shakeTimer = 0.45;
        callbacks.onWrongGrab(picked.prop.label);
      }
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (
      document.activeElement instanceof HTMLInputElement ||
      document.activeElement instanceof HTMLTextAreaElement
    ) {
      return;
    }
    const k = e.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
      keys.add(k);
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key.toLowerCase());
  };

  const onBlur = () => keys.clear();

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  const resizeObserver = new ResizeObserver(updateSize);
  resizeObserver.observe(canvas);

  let raf = 0;
  let lastNow = performance.now();
  let fpsFrames = 0;
  let fpsAccum = 0;
  let readySent = false;

  const step = (now: number) => {
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;

    // Adaptive quality check on mobile/low-end GPUs
    fpsFrames++;
    fpsAccum += dt;
    if (fpsFrames >= 45) {
      const fps = fpsFrames / fpsAccum;
      if (fps < 35 && targetDpr > 1) {
        targetDpr = 1;
        renderer.setPixelRatio(1);
        updateSize();
      }
      fpsFrames = 0;
      fpsAccum = 0;
    }

    // 1. Movement with smooth AABB collision sliding
    let fwd = 0;
    let strafe = 0;
    if (interactive) {
      if (keys.has("w") || keys.has("arrowup")) fwd += 1;
      if (keys.has("s") || keys.has("arrowdown")) fwd -= 1;
      if (keys.has("d") || keys.has("arrowright")) strafe += 1;
      if (keys.has("a") || keys.has("arrowleft")) strafe -= 1;
      fwd += -joyY;
      strafe += joyX;
    }

    const mag = Math.hypot(fwd, strafe);
    if (mag > 0.01) {
      const scale = Math.min(1, mag) / mag;
      fwd *= scale;
      strafe *= scale;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      const vx = (-sinY * fwd + cosY * strafe) * SEEK_MAX_WALK_SPEED_MPS * dt;
      const vz = (-cosY * fwd - sinY * strafe) * SEEK_MAX_WALK_SPEED_MPS * dt;

      if (!collides(px + vx, pz, room.bounds, room.colliders)) px += vx;
      if (!collides(px, pz + vz, room.bounds, room.colliders)) pz += vz;
      walkPhase += dt * 9.5;
    }

    const bob = !reducedMotion && mag > 0.05 ? Math.sin(walkPhase) * 0.028 : 0;
    camera.position.set(px, EYE_HEIGHT + bob, pz);
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;

    // 2. Animate containers (smooth easing open)
    for (const c of built.containers.values()) {
      if (Math.abs(c.progress - c.targetProgress) > 0.001) {
        c.progress += (c.targetProgress - c.progress) * Math.min(1, dt * 8.5);
        if (c.kind === "drawer") {
          c.pivot.position.set(c.closedPos[0], c.closedPos[1], c.closedPos[2] + c.progress * 0.42);
        } else if (c.kind === "cabinet") {
          c.pivot.rotation.y = c.closedRot[1] - c.progress * 1.95;
        } else {
          c.pivot.rotation.x = c.closedRot[0] - c.progress * 1.62;
        }
      }
    }

    // 3. Animate props (reveal when container opens, subtle float on targets, collect burst, shake)
    const tSec = now * 0.001;
    for (const p of built.props.values()) {
      if (p.collected) {
        if (p.collectAnim < 1) {
          p.collectAnim = Math.min(1, p.collectAnim + dt * 3.8);
          p.group.position.y = p.baseY + p.collectAnim * 0.55;
          p.group.rotation.y += dt * 9;
          const s = Math.max(0.001, 1 - p.collectAnim);
          p.group.scale.setScalar(s);
          if (p.collectAnim >= 1) p.group.visible = false;
        }
        continue;
      }
      if (p.containerId) {
        const container = built.containers.get(p.containerId);
        const openProgress = container?.progress ?? 0;
        p.group.visible = openProgress > 0.12;
        if (!p.group.visible) continue;
        if (container?.kind === "drawer") {
          const slide = openProgress * 0.24;
          p.group.position.x = p.baseX + Math.sin(container.facing) * slide;
          p.group.position.z = p.baseZ + Math.cos(container.facing) * slide;
        }
      }
      if (p.shakeTimer > 0) {
        p.shakeTimer = Math.max(0, p.shakeTimer - dt);
        p.group.rotation.z = Math.sin(p.shakeTimer * 48) * 0.16 * (p.shakeTimer / 0.45);
      } else {
        p.group.rotation.z = 0;
      }
      if (!reducedMotion && p.isTarget) {
        p.group.position.y = p.baseY + Math.sin(tSec * 2.4 + p.baseY * 4) * 0.012;
      }
    }

    // 4. Magic Pulse beacon & screen-edge directional compass
    if (activeHintPos) {
      beacon.visible = true;
      beacon.position.set(
        activeHintPos.x,
        activeHintPos.y + 0.34 + (reducedMotion ? 0 : Math.sin(tSec * 5) * 0.08),
        activeHintPos.z,
      );
      beaconRing.rotation.z = tSec * 2.5;
      const pulse = 1 + Math.sin(tSec * 6) * 0.15;
      beacon.scale.setScalar(pulse);

      tempVec.copy(activeHintPos).project(camera);
      const inFront = tempVec.z < 1;
      const onScreen = inFront && Math.abs(tempVec.x) <= 0.88 && Math.abs(tempVec.y) <= 0.85;
      if (onScreen) {
        callbacks.onHintArrow({ visible: true, arrowAngle: null });
      } else {
        const dx = activeHintPos.x - px;
        const dz = activeHintPos.z - pz;
        const worldAngle = Math.atan2(dx, -dz);
        const rel = worldAngle + yaw;
        callbacks.onHintArrow({ visible: true, arrowAngle: rel });
      }
    } else if (beacon.visible) {
      beacon.visible = false;
      callbacks.onHintArrow({ visible: false, arrowAngle: null });
    }

    renderer.render(scene, camera);
    if (!readySent) {
      readySent = true;
      callbacks.onReady();
    }
    raf = requestAnimationFrame(step);
  };

  void renderer
    .compileAsync(scene, camera)
    .catch(() => {})
    .finally(() => {
      if (disposed) return;
      lastNow = performance.now();
      raf = requestAnimationFrame(step);
    });

  return {
    syncState({ foundIds, openedContainers, activeHint, interactive: nextInteractive }) {
      interactive = nextInteractive;
      openedSet = new Set(openedContainers);
      for (const c of built.containers.values()) {
        if (openedSet.has(c.id)) c.targetProgress = 1;
      }
      const foundSet = new Set(foundIds);
      for (const p of built.props.values()) {
        if (foundSet.has(p.id) && !p.collected) {
          p.collected = true;
        }
      }
      if (activeHint) {
        const target = built.props.get(activeHint.itemId);
        const container =
          activeHint.containerId && !openedSet.has(activeHint.containerId)
            ? built.containers.get(activeHint.containerId)
            : null;
        if (container) {
          activeHintPos = new Vector3(
            container.anchor[0],
            container.anchor[1],
            container.anchor[2],
          );
        } else if (target) {
          activeHintPos = new Vector3(
            target.group.position.x,
            target.baseY,
            target.group.position.z,
          );
        } else {
          activeHintPos = null;
        }
      } else {
        activeHintPos = null;
      }
    },
    setJoystick(x: number, y: number) {
      joyX = Math.max(-1, Math.min(1, x));
      joyY = Math.max(-1, Math.min(1, y));
    },
    getPosition() {
      return [Math.round(px * 100) / 100, Math.round(pz * 100) / 100];
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      bin.dispose();
      envTarget?.dispose();
      pmrem?.dispose();
      envRoom?.dispose();
      renderer.dispose();
    },
  };
}
