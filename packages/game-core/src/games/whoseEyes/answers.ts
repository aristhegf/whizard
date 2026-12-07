/**
 * Typed names are matched forgivingly: case, accents, spaces and punctuation don't matter
 * ("wiz kid" is "Wizkid", "Mbappe" is "Mbappé"), and small typos are let through, more of them
 * in longer names. Short names have to be exact, so "Obi" never passes for "Obe".
 */

/** Lower case a to z and digits only, accents dropped. */
export function normalizeName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Typos let through for a name this long, once normalized. */
export function typosAllowed(length: number): number {
  if (length <= 4) return 0;
  if (length <= 8) return 1;
  return 2;
}

/**
 * Edits between two strings, a swap of neighbouring letters counting as one (optimal string
 * alignment distance). Gives up past `limit`, returning limit + 1.
 */
export function editDistance(a: string, b: string, limit = Infinity): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      if (i === 0) {
        row.push(j);
        continue;
      }
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, rows[i - 2]![j - 2]! + 1);
      }
      row.push(d);
      best = Math.min(best, d);
    }
    if (i > 0 && best > limit) return limit + 1;
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/** Whether a typed guess names someone with these accepted answers. */
export function nameMatches(guess: string, answers: readonly string[]): boolean {
  const typed = normalizeName(guess);
  if (typed.length === 0) return false;
  return answers.some((answer) => {
    const target = normalizeName(answer);
    if (target.length === 0) return false;
    const allowed = typosAllowed(target.length);
    return editDistance(typed, target, allowed) <= allowed;
  });
}
