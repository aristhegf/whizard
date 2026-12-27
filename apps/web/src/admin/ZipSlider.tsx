import { useRef, type PointerEvent } from "react";

/** How far one arrow key press moves it. */
const KEY_STEP = 0.02;

/**
 * An upright slider like a zip, as tall as what's beside it: the pull goes up for less and down
 * for more. `value` runs from 0 at the top to 1 at the bottom.
 */
export function ZipSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  /** How far from the pull's middle it was taken hold of, so it doesn't jump. */
  const grip = useRef<number | null>(null);

  const at = (event: PointerEvent) => {
    const rect = track.current!.getBoundingClientRect();
    return (event.clientY - rect.top) / rect.height;
  };
  const go = (to: number) => onChange(Math.min(Math.max(to, 0), 1));
  const release = () => {
    grip.current = null;
  };

  return (
    <div
      className="zip-slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const onPull = (event.target as Element).closest(".zip-pull") !== null;
        grip.current = onPull ? value - at(event) : 0;
        if (!onPull) go(at(event));
      }}
      onPointerMove={(event) => {
        if (grip.current !== null) go(at(event) + grip.current);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(event) => {
        const to: Record<string, number> = {
          ArrowUp: value - KEY_STEP,
          ArrowLeft: value - KEY_STEP,
          ArrowDown: value + KEY_STEP,
          ArrowRight: value + KEY_STEP,
          PageUp: value - KEY_STEP * 5,
          PageDown: value + KEY_STEP * 5,
          Home: 0,
          End: 1,
        };
        const next = to[event.key];
        if (next === undefined) return;
        event.preventDefault();
        go(next);
      }}
    >
      <div ref={track} className="zip-track">
        <span className="zip-pull" style={{ top: `${value * 100}%` }} />
      </div>
    </div>
  );
}
