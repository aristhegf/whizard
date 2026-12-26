/** "09:41", or "1:05:00" from an hour up. */
export function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const mmss = `${String(m).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
}
