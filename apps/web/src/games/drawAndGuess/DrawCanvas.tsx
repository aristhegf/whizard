import {
  DRAW_CANVAS_H,
  DRAW_CANVAS_W,
  DRAW_COLORS,
  DRAW_SIZES,
  type DrawStroke,
} from "@whizard/game-core";
import { useEffect, useRef, useState, type PointerEvent } from "react";

interface Props {
  strokes: DrawStroke[];
  editable: boolean;
  onStroke?: (stroke: DrawStroke) => void;
  onUndo?: () => void;
  onClear?: () => void;
}

function paintStroke(ctx: CanvasRenderingContext2D, stroke: DrawStroke) {
  const pts = stroke.points;
  if (pts.length < 2) return;
  ctx.strokeStyle = DRAW_COLORS[stroke.color] ?? DRAW_COLORS[0];
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = DRAW_SIZES[stroke.size] ?? DRAW_SIZES[1];
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (pts.length === 2) {
    ctx.beginPath();
    ctx.arc(pts[0]!, pts[1]!, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) {
    ctx.lineTo(pts[i]!, pts[i + 1]!);
  }
  ctx.stroke();
}

/**
 * Shared 600x400 drawing board. Guessers see streamed strokes live; the drawer gets smooth
 * touch/mouse drawing with a 10-colour palette, 3 brush sizes, undo, and clear.
 */
export function DrawCanvas({ strokes, editable, onStroke, onUndo, onClear }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  const draft = useRef<number[] | null>(null);
  const [draftCount, setDraftCount] = useState(0);

  // Redraw server strokes + any in-progress local draft whenever strokes change.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, DRAW_CANVAS_W, DRAW_CANVAS_H);
    for (const s of strokes) paintStroke(ctx, s);
    if (draft.current && draft.current.length >= 2) {
      paintStroke(ctx, { color, size, points: draft.current });
    }
  }, [strokes, color, size, draftCount]);

  const toCanvasPoint = (event: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / Math.max(1, rect.width)) * DRAW_CANVAS_W);
    const y = Math.round(((event.clientY - rect.top) / Math.max(1, rect.height)) * DRAW_CANVAS_H);
    return [Math.max(0, Math.min(DRAW_CANVAS_W, x)), Math.max(0, Math.min(DRAW_CANVAS_H, y))];
  };

  const flushDraft = (keepLast: boolean) => {
    const pts = draft.current;
    if (!pts || pts.length < 2) {
      draft.current = null;
      return;
    }
    onStroke?.({ color, size, points: pts });
    if (keepLast) {
      draft.current = [pts[pts.length - 2]!, pts[pts.length - 1]!];
    } else {
      draft.current = null;
    }
    setDraftCount((n) => n + 1);
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!editable) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const [x, y] = toCanvasPoint(event);
    draft.current = [x, y];
    setDraftCount((n) => n + 1);
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!editable || !draft.current) return;
    const [x, y] = toCanvasPoint(event);
    const pts = draft.current;
    const lx = pts[pts.length - 2]!;
    const ly = pts[pts.length - 1]!;
    // Skip tiny sub-4px jitters so strokes stay compact over WebSocket.
    if (Math.hypot(x - lx, y - ly) < 4) return;
    pts.push(x, y);
    if (pts.length >= 36) {
      // Stream mid-stroke so guessers see the drawing appear live as you sketch!
      flushDraft(true);
    } else {
      setDraftCount((n) => n + 1);
    }
  };

  const onPointerUp = () => {
    if (!editable || !draft.current) return;
    flushDraft(false);
  };

  return (
    <div className="draw-board-wrap">
      <canvas
        ref={canvasRef}
        width={DRAW_CANVAS_W}
        height={DRAW_CANVAS_H}
        className={`draw-canvas${editable ? " editable" : ""}`}
        aria-label={editable ? "Drawing canvas" : "Live drawing"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />

      {editable && (
        <div className="draw-tools" role="toolbar" aria-label="Drawing tools">
          <div className="draw-colors" role="group" aria-label="Colours">
            {DRAW_COLORS.map((hex, i) => (
              <button
                key={hex}
                type="button"
                className={`draw-swatch${color === i ? " active" : ""}${i === 1 ? " eraser" : ""}`}
                style={{ backgroundColor: hex }}
                aria-label={i === 1 ? "Eraser" : `Colour ${i + 1}`}
                aria-pressed={color === i}
                onClick={() => setColor(i)}
              />
            ))}
          </div>

          <div className="draw-tool-right">
            <div className="draw-sizes" role="group" aria-label="Brush size">
              {DRAW_SIZES.map((px, i) => (
                <button
                  key={px}
                  type="button"
                  className={`draw-size-btn${size === i ? " active" : ""}`}
                  aria-label={`Brush size ${i + 1}`}
                  aria-pressed={size === i}
                  onClick={() => setSize(i)}
                >
                  <span style={{ width: Math.min(18, px + 4), height: Math.min(18, px + 4) }} />
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn draw-act-btn"
              disabled={strokes.length === 0}
              onClick={onUndo}
            >
              Undo
            </button>
            <button
              type="button"
              className="btn draw-act-btn"
              disabled={strokes.length === 0}
              onClick={onClear}
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
