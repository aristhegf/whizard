import { useRef, useState } from "react";

interface Props {
  onMove(x: number, y: number): void;
  disabled?: boolean;
}

const MAX_RADIUS = 38;

/**
 * Mobile virtual thumbstick floating bottom-left above the slim checklist strip.
 * Uses pointer capture so walking with the left thumb and dragging to look with the right thumb
 * work smoothly at the same time.
 */
export function VirtualJoystick({ onMove, disabled = false }: Props) {
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<[number, number]>([0, 0]);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(MAX_RADIUS, dist);
    const nx = dist > 0.001 ? (dx / dist) * (clamped / MAX_RADIUS) : 0;
    const ny = dist > 0.001 ? (dy / dist) * (clamped / MAX_RADIUS) : 0;
    setKnob([nx * MAX_RADIUS, ny * MAX_RADIUS]);
    onMove(nx, ny);
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnob([0, 0]);
    onMove(0, 0);
  };

  return (
    <div
      ref={baseRef}
      className={`seek-joystick${disabled ? " disabled" : ""}`}
      role="group"
      aria-label="Move"
      onPointerDown={(e) => {
        if (disabled || pointerIdRef.current !== null) return;
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        e.currentTarget.releasePointerCapture?.(e.pointerId);
        reset();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
    >
      <div
        className="seek-joystick-knob"
        style={{ transform: `translate(${knob[0]}px, ${knob[1]}px)` }}
      />
    </div>
  );
}
