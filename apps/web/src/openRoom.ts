/**
 * Which rooms are open in this browser right now, over all its tabs. Opening the site in a new
 * tab takes a player back into their room, but not when that would pull it out of another tab.
 */

const lockName = (code: string) => `whizard:room:${code}`;

/** Marks a room as open in this tab until the returned function is called, or the tab closes. */
export function holdRoom(code: string): () => void {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  navigator.locks?.request(lockName(code), { mode: "shared" }, () => held).catch(() => {});
  return release;
}

export async function openInAnotherTab(code: string): Promise<boolean> {
  try {
    const { held } = await navigator.locks.query();
    return !!held?.some((lock) => lock.name === lockName(code));
  } catch {
    // Too old a browser to say.
    return false;
  }
}
