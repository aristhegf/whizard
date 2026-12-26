import { useRef, type PointerEvent } from "react";

const HOLD_MS = 420;
/** Moving further than this is a scroll or a swipe, not a hold. */
const STILL_PX = 9;
/** How far right a message slides to answer it, and the furthest it goes. */
const REPLY_PX = 54;
const FURTHEST_PX = 76;

/** A small tap from phones that can. */
const buzz = () => navigator.vibrate?.(12);

/**
 * Press and hold a message for its reactions, or slide it to the right to answer it. The slide is
 * drawn straight onto the element, which follows the finger without the chat redrawing.
 */
export function useMessageGestures({
  onHold,
  onReply,
}: {
  onHold: (row: HTMLElement) => void;
  onReply: () => void;
}) {
  const press = useRef<{
    id: number;
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
    sliding: boolean;
    held: boolean;
    slid: number;
  } | null>(null);
  // The click that follows a hold or a slide isn't a tap on what's under the finger.
  const swallowClick = useRef(false);

  const slideTo = (row: HTMLElement, px: number) => {
    row.style.setProperty("--slide", `${px}px`);
    row.style.setProperty("--slid", String(Math.min(1, px / REPLY_PX)));
  };

  const end = (event: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const from = press.current;
    if (from?.id !== event.pointerId) return;
    clearTimeout(from.timer);
    press.current = null;
    swallowClick.current = from.held || from.sliding;
    event.currentTarget.classList.remove("sliding");
    slideTo(event.currentTarget, 0);
    if (!cancelled && from.sliding && from.slid >= REPLY_PX) onReply();
  };

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      swallowClick.current = false;
      if (!event.isPrimary || event.button !== 0) return;
      const row = event.currentTarget;
      const timer = setTimeout(() => {
        if (!press.current) return;
        press.current.held = true;
        buzz();
        onHold(row);
      }, HOLD_MS);
      press.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        timer,
        sliding: false,
        held: false,
        slid: 0,
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const from = press.current;
      if (from?.id !== event.pointerId || from.held) return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      if (!from.sliding) {
        if (Math.hypot(dx, dy) < STILL_PX) return;
        clearTimeout(from.timer);
        // A mouse drags to select the words; only a finger slides.
        if (event.pointerType === "mouse" || dx < Math.abs(dy)) {
          press.current = null;
          return;
        }
        from.sliding = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.classList.add("sliding");
      }
      // Past the point where it will answer, it pulls back harder.
      const wanted = Math.max(0, dx - STILL_PX);
      const slid = Math.min(
        FURTHEST_PX,
        wanted < REPLY_PX ? wanted : REPLY_PX + (wanted - REPLY_PX) / 4,
      );
      if (slid >= REPLY_PX && from.slid < REPLY_PX) buzz();
      from.slid = slid;
      slideTo(event.currentTarget, slid);
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => end(event, false),
    // A mouse that has gone off it isn't holding it. A finger keeps hold of what it touched.
    onPointerLeave: (event: PointerEvent<HTMLElement>) => end(event, true),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => end(event, true),
    onClickCapture: (event: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
