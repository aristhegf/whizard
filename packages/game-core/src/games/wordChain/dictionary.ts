// The English word list Word Chain checks words against. It is far too big for the room's saved
// state and must never reach the web app, so the server hands it in once loaded
// (`setWordChainDictionary`), and tests hand in a small one. Until then, words are refused with
// a message, never judged.

export interface WordChainDictionary {
  /** Whether a lower-case word made of a to z is a real word. */
  has(word: string): boolean;
}

let dictionary: WordChainDictionary | null = null;

export function setWordChainDictionary(next: WordChainDictionary | null): void {
  dictionary = next;
}

export const wordChainDictionary = (): WordChainDictionary | null => dictionary;
