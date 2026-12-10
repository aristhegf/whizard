// Checking typed answers, for games where players type what they think the answer is (Mind
// Reader, Emoji Decoder). Generous but fair: case, accents, punctuation, spacing and a leading
// "the", "a" or "an" never matter, every listed alias counts, and a longer answer forgives a
// small typo. A short answer has to be spelt right, so "cat" never passes for "car".

/** The longest answer a player may type. */
export const TYPED_ANSWER_MAX_LENGTH = 40;

const ARTICLES = new Set(["the", "a", "an"]);

/**
 * An answer in a standard form: lower case, no accents, "&" read as "and", only letters and
 * digits, single spaces, and no leading article. "  The Lion-King! " → "lion king".
 */
export function normalizeAnswer(text: string): string {
  const words = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (words.length > 1 && ARTICLES.has(words[0]!)) words.shift();
  return words.join(" ");
}

/** The form answers are compared in: normalized, with the spaces gone ("spider man" = "spiderman"). */
export const answerKey = (text: string) => normalizeAnswer(text).replace(/ /g, "");

/** Edits allowed for an answer this long (its key's length): none when short, more when long. */
export function typoAllowance(length: number): number {
  if (length < 5) return 0;
  if (length < 9) return 1;
  return 2;
}

/**
 * Optimal string alignment distance: insertions, deletions, substitutions and swaps of two
 * neighbouring letters each cost one. Stops early once it's over `max`.
 */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d = Math.min(d, rows[i - 2]![j - 2]! + 1);
      }
      row.push(d);
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/**
 * Whether a typed guess matches the answer or one of its aliases: the same once normalized, or
 * within the typo allowance of an accepted form long enough to have one.
 */
export function matchesAnswer(guess: string, accepted: readonly string[]): boolean {
  const key = answerKey(guess);
  if (key.length === 0) return false;
  return accepted.some((answer) => {
    const target = answerKey(answer);
    if (target.length === 0) return false;
    if (key === target) return true;
    const allowed = typoAllowance(target.length);
    return allowed > 0 && editDistance(key, target, allowed) <= allowed;
  });
}
