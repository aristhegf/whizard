// Word Chain's English word list: about 270,000 words from `an-array-of-english-words` (MIT,
// derived from the Letterpress list). It's loaded on demand, the first time a Word Chain game
// needs it, so it costs nothing at a Worker's start-up and never reaches the web app.
import type { WordChainDictionary } from "@whizard/game-core";

let loading: Promise<WordChainDictionary> | null = null;

export function loadEnglishWords(): Promise<WordChainDictionary> {
  loading ??= import("an-array-of-english-words").then((module) => {
    const list = ((module as { default?: unknown }).default ?? module) as string[];
    return new Set(list.filter((word) => /^[a-z]+$/.test(word)));
  });
  return loading;
}
