import { useRef } from "react";

/**
 * Keeps the hook contract for TopLayout without blocking first paint: pages render immediately
 * instead of staying blank while images decode.
 */
export function usePageReveal(enabled?: boolean) {
  void enabled;
  const ref = useRef<HTMLDivElement>(null);
  return { ref, ready: true };
}
